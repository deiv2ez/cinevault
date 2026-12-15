import React, { useEffect, useMemo, useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'sonner';
import { Film, RefreshCw, PenLine, Plus, Check, Loader2, ArrowLeft, CheckCircle2, Clock, Star } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { fetchDetails, getTmdbKey } from '@/lib/tmdb';
import { buildTaste, scoreAisles, fetchShelf, QUESTIONS } from '@/lib/videoclub';

// Tipografía de rótulo de neón (solo en esta página).
const SIGN_FONT = { fontFamily: "'Bungee', 'Inter', system-ui, sans-serif" };
function useSignFont() {
  useEffect(() => {
    if (document.getElementById('cv-bungee')) return;
    const l = document.createElement('link');
    l.id = 'cv-bungee'; l.rel = 'stylesheet';
    l.href = 'https://fonts.googleapis.com/css2?family=Bungee&display=swap';
    document.head.appendChild(l);
  }, []);
}

const neon = (c) => ({ color: c, textShadow: `0 0 6px ${c}99, 0 0 18px ${c}55` });
const DEFAULT_ANSWERS = { time: 'any', era: 'any', vibe: 'any' };

// Elige N pendientes del pasillo, con más peso a las de mejor nota pública.
function pickPending(list, n, seed, answers) {
  let pool = list;
  if (answers.era === 'new') pool = pool.filter((i) => !i.year || Number(i.year) >= 2010);
  if (answers.era === 'old') pool = pool.filter((i) => i.year && Number(i.year) < 2000);
  const scored = pool.map((i, idx) => ({
    i, w: (Number(i.tmdb_rating) || 6.5) + (i.status === 'En progreso' ? 2 : 0) + ((Math.sin((idx + 1) * (seed + 3)) + 1) * 0.9),
  }));
  return scored.sort((a, b) => b.w - a.w).slice(0, n).map((x) => x.i);
}

// ---------- Cinta VHS ----------
function Tape({ film, onClick, big = false, sticker, accent }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'group relative block w-full aspect-[2/3] rounded-md overflow-hidden bg-zinc-900 text-left',
        'shadow-[0_6px_18px_-6px_rgba(0,0,0,0.6)] ring-1 ring-black/50 transition-transform duration-200 hover:-translate-y-1 hover:rotate-[-1deg]',
      )}
    >
      {film.poster_url
        ? <img src={film.poster_url} alt={film.title} loading="lazy" decoding="async" className="absolute inset-0 w-full h-full object-cover" />
        : <div className="absolute inset-0 flex items-center justify-center"><Film className="w-8 h-8 text-zinc-600" /></div>}
      {/* lomo de la caja */}
      <div className="absolute inset-y-0 left-0 w-2.5 bg-gradient-to-r from-black/80 to-black/20" />
      <div className="absolute top-2 left-0 h-1 w-full" style={{ background: accent || '#f43f5e', opacity: 0.85 }} />
      {sticker && (
        <div
          className={cn('absolute top-3 right-2 rotate-6 rounded-full bg-yellow-300 text-zinc-900 font-bold shadow-md flex items-center justify-center leading-none',
            big ? 'w-14 h-14 text-sm' : 'w-11 h-11 text-[11px]')}
          style={SIGN_FONT}
          title="Tu nota estimada"
        >
          {sticker}
        </div>
      )}
      <div className="absolute inset-x-0 bottom-0 p-2 pt-8 bg-gradient-to-t from-black/90 via-black/60 to-transparent">
        <p className={cn('font-semibold text-white leading-tight line-clamp-2', big ? 'text-base' : 'text-[12px]')}>{film.title}</p>
        {film.year && <p className="text-[10px] text-white/60 mt-0.5">{film.year}</p>}
      </div>
    </button>
  );
}

export default function WatchPicker() {
  useSignFont();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [aisleId, setAisleId] = useState(null);
  const [answers, setAnswers] = useState(DEFAULT_ANSWERS);
  const [reshuffle, setReshuffle] = useState(0);
  const [shelf, setShelf] = useState([]);
  const [loadingShelf, setLoadingShelf] = useState(false);
  const [open, setOpen] = useState(null); // { kind: 'tmdb'|'pending', film }
  const [details, setDetails] = useState(null);
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(() => new Set());

  const { data: items = [], isLoading } = useQuery({
    queryKey: ['media-items-all'],
    queryFn: () => base44.entities.MediaItem.list('-created_date', 5000),
  });

  const taste = useMemo(() => buildTaste(items), [items]);
  // La estantería no se recarga cada vez que cambia la biblioteca (p. ej. al alquilar una cinta).
  const tasteRef = useRef(taste);
  tasteRef.current = taste;
  const tasteReady = items.length > 0;
  const aisles = useMemo(() => scoreAisles(items, taste), [items, taste]);
  const aisle = aisles.find((a) => a.id === aisleId) || null;
  const hasTmdb = !!getTmdbKey();

  // Carga la estantería del pasillo (TMDB) cuando cambia el pasillo o las respuestas.
  useEffect(() => {
    if (!aisle || !hasTmdb) { setShelf([]); return; }
    let alive = true;
    setLoadingShelf(true);
    fetchShelf(aisle, answers, tasteRef.current, { reshuffle })
      .then((list) => { if (alive) setShelf(list); })
      .catch(() => { if (alive) { setShelf([]); toast.error('No se pudo cargar la estantería de TMDB'); } })
      .finally(() => { if (alive) setLoadingShelf(false); });
    return () => { alive = false; };
     
  }, [aisleId, answers, reshuffle, hasTmdb, tasteReady]);

  // Detalles (director, duración) al abrir una cinta de TMDB.
  useEffect(() => {
    setDetails(null);
    if (open?.kind !== 'tmdb') return;
    let alive = true;
    fetchDetails(open.film.tmdb_id).then((d) => { if (alive) setDetails(d); });
    return () => { alive = false; };
  }, [open]);

  const pendingPicks = useMemo(
    () => (aisle ? pickPending(aisle.pending, 4, reshuffle, answers) : []),
    [aisle, reshuffle, answers],
  );

  const featured = shelf[0];
  const more = shelf.slice(1, 9);

  const chooseAisle = (id) => {
    setAisleId(id); setAnswers(DEFAULT_ANSWERS); setReshuffle(0);
    try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch { /* noop */ }
  };

  const rent = async (film) => {
    const d = details && details.tmdb_id === film.tmdb_id ? details : null;
    setAdding(true);
    try {
      await base44.entities.MediaItem.create({
        title: film.title, year: film.year || null,
        director: d?.director || '', country: d?.country || '',
        genre1: (d?.genres || film.genres)?.[0] || '', genre2: (d?.genres || film.genres)?.[1] || '',
        category: 'Película', status: 'Pendiente',
        synopsis: d?.synopsis || film.synopsis || '', poster_url: d?.poster_url || film.poster_big || film.poster_url || '',
        tmdb_id: film.tmdb_id, tmdb_rating: film.tmdb_rating ?? null,
      });
      setAdded((prev) => new Set(prev).add(film.tmdb_id));
      queryClient.invalidateQueries({ predicate: (q) => typeof q.queryKey?.[0] === 'string' && q.queryKey[0].startsWith('media-items') });
      toast.success(`«${film.title}» alquilada: está en tus Pendientes`);
    } catch (e) {
      toast.error(e?.message || 'No se pudo añadir a Pendientes');
    }
    setAdding(false);
  };

  // ---------------- Render ----------------
  return (
    <div className="p-4 md:p-6 lg:p-8 max-w-[1000px] mx-auto space-y-6">
      {/* Rótulo */}
      <div className="relative overflow-hidden rounded-2xl bg-zinc-950 border border-zinc-800 px-5 py-6 md:px-8 md:py-7">
        <div className="absolute inset-0 opacity-[0.07]" style={{ backgroundImage: 'repeating-linear-gradient(0deg, #fff 0 1px, transparent 1px 4px)' }} />
        <div className="relative flex flex-col md:flex-row md:items-end md:justify-between gap-3">
          <div>
            <p className="text-[11px] tracking-[0.3em] text-zinc-400 uppercase">¿Qué veo hoy?</p>
            <h1 className="text-3xl md:text-5xl leading-none mt-1" style={{ ...SIGN_FONT, ...neon('#f472b6') }}>VIDEOCLUB</h1>
            <p className="text-sm text-zinc-300 mt-2 max-w-md">
              El dependiente se sabe tus gustos de memoria: {taste.watched.length} pelis vistas, media {taste.globalAvg.toFixed(1)}.
            </p>
          </div>
          <div className="text-[11px] text-zinc-400 md:text-right">
            <span className="inline-flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" /> ABIERTO</span>
            <p className="mt-1">{items.filter((i) => i.status === 'Pendiente').length} cintas en tu estantería</p>
          </div>
        </div>
      </div>

      {isLoading && (
        <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
      )}

      {/* ---------- Pasillos ---------- */}
      {!isLoading && !aisle && (
        <>
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-full bg-muted flex items-center justify-center text-lg flex-shrink-0">🧔</div>
            <div className="bg-card border border-border rounded-2xl rounded-tl-sm px-4 py-3 text-sm text-foreground/90">
              ¡Buenas! ¿Qué te apetece hoy? Te he marcado los pasillos que <b>sé que te van a gustar</b>, según cómo puntúas.
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {aisles.map((a, idx) => (
              <button
                key={a.id}
                onClick={() => chooseAisle(a.id)}
                className="relative text-left rounded-xl border border-zinc-800 bg-zinc-950 p-4 hover:border-zinc-600 transition-colors overflow-hidden"
              >
                {idx < 3 && (
                  <span className="absolute top-3 right-3 rotate-3 text-[9px] font-bold uppercase tracking-wider bg-yellow-300 text-zinc-900 rounded px-1.5 py-0.5" style={SIGN_FONT}>
                    Te va a gustar
                  </span>
                )}
                <p className="text-lg leading-none" style={{ ...SIGN_FONT, ...neon(a.color) }}>{a.emoji} {a.sign}</p>
                <p className="text-sm font-semibold text-zinc-100 mt-2">{a.name}</p>
                <p className="text-xs text-zinc-400 mt-0.5 line-clamp-2">{a.pitch}</p>
                <div className="mt-3 flex items-center gap-2">
                  <div className="flex-1 h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                    <div className="h-full rounded-full" style={{ width: `${a.affinity}%`, background: a.color }} />
                  </div>
                  <span className="text-[11px] font-semibold text-zinc-200 tabular-nums">{a.affinity}%</span>
                </div>
                <p className="text-[11px] text-zinc-500 mt-1.5">
                  {a.n > 0 ? <>Tu media {a.avg.toFixed(1)} en {a.n} pelis</> : 'Aún no has visto nada de aquí'}
                  {a.pending.length > 0 && <> · {a.pending.length} pendientes</>}
                </p>
              </button>
            ))}
          </div>
        </>
      )}

      {/* ---------- Pasillo elegido ---------- */}
      {!isLoading && aisle && (
        <div className="space-y-6">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <button onClick={() => setAisleId(null)} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
              <ArrowLeft className="w-4 h-4" /> Otros pasillos
            </button>
            <p className="text-lg" style={{ ...SIGN_FONT, ...neon(aisle.color) }}>{aisle.emoji} {aisle.sign}</p>
          </div>

          {/* El dependiente pregunta */}
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-full bg-muted flex items-center justify-center text-lg flex-shrink-0">🧔</div>
            <div className="bg-card border border-border rounded-2xl rounded-tl-sm px-4 py-3 text-sm text-foreground/90 space-y-3 flex-1">
              <p>
                {aisle.affinity >= 60 ? 'Buen pasillo para ti. ' : aisle.affinity >= 45 ? 'Aquí tienes cosas que te gustan, pero eres exigente. ' : 'Este pasillo no es tu fuerte, así que filtro mucho. '}
                {aisle.loved.length > 0 && <>Aquí le pusiste un 8,5+ a {aisle.loved.map((i) => `«${i.title}»`).join(', ')}. </>}
                Dime un par de cosas:
              </p>
              <div className="space-y-2">
                {QUESTIONS.map((q) => (
                  <div key={q.id} className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs text-muted-foreground w-full sm:w-44">{q.q}</span>
                    {q.options.map((o) => (
                      <button
                        key={o.id}
                        onClick={() => { setAnswers((a) => ({ ...a, [q.id]: o.id })); setReshuffle(0); }}
                        className={cn('text-xs rounded-full px-3 py-1 border transition-colors',
                          answers[q.id] === o.id ? 'bg-foreground text-background border-foreground' : 'border-border text-foreground/80 hover:border-foreground/40')}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {!hasTmdb && (
            <p className="text-sm text-muted-foreground">Sin clave de TMDB solo puedo enseñarte tu propia estantería de Pendientes.</p>
          )}

          {/* Recomendación del dependiente */}
          {hasTmdb && (
            <AnimatePresence mode="wait">
              {loadingShelf ? (
                <motion.div key="l" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-col items-center py-14 gap-3">
                  <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
                  <p className="text-sm text-muted-foreground">El dependiente rebusca en el almacén…</p>
                </motion.div>
              ) : featured ? (
                <motion.div key={`f-${featured.tmdb_id}`} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-6">
                  <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-4 md:p-5 flex flex-col sm:flex-row gap-5">
                    <div className="w-40 sm:w-44 mx-auto sm:mx-0 flex-shrink-0">
                      <Tape big film={featured} sticker={`~${featured.est.toFixed(1)}`} accent={aisle.color} onClick={() => setOpen({ kind: 'tmdb', film: featured })} />
                    </div>
                    <div className="flex-1 min-w-0 flex flex-col">
                      <p className="text-[11px] uppercase tracking-[0.25em] text-yellow-300" style={SIGN_FONT}>La recomendación del dependiente</p>
                      <h2 className="text-2xl font-bold text-white mt-1 leading-tight">{featured.title}</h2>
                      <p className="text-sm text-zinc-400">{[featured.year, featured.genres.slice(0, 2).join(' · ')].filter(Boolean).join(' · ')}</p>
                      {featured.synopsis && <p className="text-sm text-zinc-300 mt-3 line-clamp-4 leading-relaxed">{featured.synopsis}</p>}
                      <div className="flex flex-wrap gap-1.5 mt-3">
                        {featured.reasons.map((r) => <span key={r} className="text-[11px] rounded-md bg-zinc-800 text-zinc-200 px-2 py-0.5">{r}</span>)}
                      </div>
                      <div className="flex flex-wrap gap-2 mt-auto pt-4">
                        <Button size="sm" onClick={() => rent(featured)} disabled={adding || added.has(featured.tmdb_id)}>
                          {added.has(featured.tmdb_id) ? <><Check className="w-3.5 h-3.5 mr-1.5" /> En Pendientes</> : <><Plus className="w-3.5 h-3.5 mr-1.5" /> Alquilar (a Pendientes)</>}
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => navigate(`/critic?q=${encodeURIComponent(featured.title)}`)}>
                          <PenLine className="w-3.5 h-3.5 mr-1.5" /> ¿Qué diría Anton Ego?
                        </Button>
                        <Button size="sm" variant="ghost" className="text-zinc-300 hover:text-white hover:bg-zinc-800" onClick={() => setReshuffle((r) => r + 1)}>
                          <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Otra estantería
                        </Button>
                      </div>
                    </div>
                  </div>

                  {more.length > 0 && (
                    <div>
                      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Más cintas de este pasillo · <span className="normal-case font-normal">la pegatina es tu nota estimada</span></p>
                      <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-8 gap-3">
                        {more.map((f) => (
                          <Tape key={f.tmdb_id} film={f} sticker={f.est.toFixed(1)} accent={aisle.color} onClick={() => setOpen({ kind: 'tmdb', film: f })} />
                        ))}
                      </div>
                    </div>
                  )}
                </motion.div>
              ) : (
                <motion.p key="e" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-sm text-muted-foreground text-center py-8">
                  No me queda nada nuevo con esas condiciones. Prueba otra respuesta o «Me da igual».
                </motion.p>
              )}
            </AnimatePresence>
          )}

          {/* De tu estantería */}
          {pendingPicks.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
                O de tu propia estantería · {aisle.pending.length} pendientes en este pasillo
              </p>
              <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-8 gap-3">
                {pendingPicks.map((i) => (
                  <Tape key={i.id} film={i} sticker={i.status === 'En progreso' ? '▶' : null} accent="#a3a3a3" onClick={() => setOpen({ kind: 'pending', film: i })} />
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ---------- Ficha de la cinta ---------- */}
      <Dialog open={!!open} onOpenChange={(v) => !v && setOpen(null)}>
        <DialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-lg p-0 overflow-hidden">
          {open && (() => {
            const f = open.film;
            const isPend = open.kind === 'pending';
            const d = !isPend ? details : null;
            return (
              <div>
                <div className="flex gap-4 p-5">
                  <div className="w-28 flex-shrink-0">
                    <Tape film={f} sticker={!isPend ? `~${f.est.toFixed(1)}` : null} accent={aisle?.color} onClick={() => {}} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <DialogTitle className="text-lg font-bold leading-tight">{f.title}</DialogTitle>
                    <p className="text-sm text-muted-foreground mt-0.5">
                      {[isPend ? f.director : d?.director, f.year].filter(Boolean).join(' · ')}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-xs text-muted-foreground">
                      {d?.runtime && <span className="inline-flex items-center gap-1"><Clock className="w-3 h-3" /> {d.runtime} min</span>}
                      {f.tmdb_rating ? <span className="inline-flex items-center gap-1"><Star className="w-3 h-3" /> TMDB {Number(f.tmdb_rating).toFixed(1)}</span> : null}
                      {isPend && <span>{f.status}</span>}
                    </div>
                    {!isPend && f.reasons?.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-2">
                        {f.reasons.map((r) => <span key={r} className="text-[10px] rounded bg-muted px-1.5 py-0.5">{r}</span>)}
                      </div>
                    )}
                  </div>
                </div>
                {(f.synopsis || d?.synopsis) && (
                  <p className="px-5 pb-4 text-sm text-foreground/80 leading-relaxed max-h-48 overflow-y-auto">{d?.synopsis || f.synopsis}</p>
                )}
                <div className="flex flex-wrap gap-2 px-5 py-4 border-t border-border bg-muted/30">
                  {isPend ? (
                    <Button size="sm" onClick={() => navigate(`/add?edit=${f.id}&seen=1`)}>
                      <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" /> Ya la vi
                    </Button>
                  ) : (
                    <Button size="sm" onClick={() => rent(f)} disabled={adding || added.has(f.tmdb_id)}>
                      {added.has(f.tmdb_id) ? <><Check className="w-3.5 h-3.5 mr-1.5" /> En Pendientes</>
                        : adding ? <><Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> Alquilando…</>
                          : <><Plus className="w-3.5 h-3.5 mr-1.5" /> Alquilar (a Pendientes)</>}
                    </Button>
                  )}
                  <Button size="sm" variant="outline" onClick={() => navigate(`/critic?q=${encodeURIComponent(f.title)}`)}>
                    <PenLine className="w-3.5 h-3.5 mr-1.5" /> Anton Ego
                  </Button>
                </div>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>
    </div>
  );
}
