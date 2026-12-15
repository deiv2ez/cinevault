import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PenLine, Loader2, Star, Film, Search, Sparkles, Users, RefreshCw, Clock, Plus, X, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import { getTmdbKey, fetchDetails, posterFrom } from '@/lib/tmdb';
import { buildProfile, buildMisses, antonPrompt, norm } from '@/lib/antonEgo';

async function tmdbSearchList(query, key) {
  try {
    const res = await fetch(`https://api.themoviedb.org/3/search/movie?api_key=${key}&query=${encodeURIComponent(query)}&language=es-ES&include_adult=false`);
    const data = await res.json();
    return (data.results || []).slice(0, 6).map(r => ({
      tmdb_id: String(r.id),
      title: r.title || r.original_title || '',
      year: r.release_date ? parseInt(r.release_date.slice(0, 4)) : null,
      poster_url: r.poster_path ? posterFrom(r.poster_path, 'w92') : '',
    }));
  } catch { return []; }
}

// ---- Historial de búsquedas (por dispositivo, en localStorage) ----
const HIST_KEY = 'anton_ego_history';
const HIST_MAX = 30;
const histKeyOf = (m) => (m.tmdb_id ? 't' + m.tmdb_id : 'n' + norm(m.title));
function loadHistory() {
  try { const a = JSON.parse(localStorage.getItem(HIST_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; }
}
function saveHistory(list) {
  try { localStorage.setItem(HIST_KEY, JSON.stringify(list.slice(0, HIST_MAX))); } catch { /* noop */ }
}

export default function AntonEgo() {
  const queryClient = useQueryClient();
  const [query, setQuery] = useState('');
  const [history, setHistory] = useState(() => loadHistory());
  const [addingPend, setAddingPend] = useState(false);
  const [addedPend, setAddedPend] = useState(false);
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [loading, setLoading] = useState(false);
  const [film, setFilm] = useState(null);
  const [result, setResult] = useState(null);
  const [libMatch, setLibMatch] = useState(null);
  const debounceRef = useRef(null);
  const reqRef = useRef(0);
  const [failed, setFailed] = useState(null);

  const { data: items = [] } = useQuery({
    queryKey: ['media-items-all'],
    queryFn: () => base44.entities.MediaItem.list('-created_date', 5000),
  });

  // "Cerebro" compartido con el ADN (src/lib/antonEgo.js): misma vara de medir.
  const profile = useMemo(() => buildProfile(items), [items]);
  const misses = useMemo(() => buildMisses(items), [items]);

  // Guarda/actualiza el historial: si la peli ya estaba, se sustituye por la última.
  const pushHistory = (meta, res) => {
    const entry = {
      key: histKeyOf(meta), title: meta.title, year: meta.year || null,
      director: meta.director || '', genres: meta.genres || [], synopsis: meta.synopsis || '',
      poster_url: meta.poster_url || '', tmdb_id: meta.tmdb_id || '',
      nota: res.nota != null ? res.nota : null, critica: res.critica || '', date: Date.now(),
    };
    setHistory(prev => {
      const next = [entry, ...prev.filter(h => h.key !== entry.key)].slice(0, HIST_MAX);
      saveHistory(next);
      return next;
    });
  };
  const removeHistory = (key) => setHistory(prev => { const n = prev.filter(h => h.key !== key); saveHistory(n); return n; });
  const clearHistory = () => { saveHistory([]); setHistory([]); };

  // Reabre una crítica guardada SIN volver a llamar a la IA (ahorra cuota).
  const openHistory = (h) => {
    reqRef.current++; setFailed(null);
    setResults([]); setQuery(h.title); setLoading(false); setAddedPend(false);
    setFilm({ title: h.title, year: h.year, director: h.director, genres: h.genres || [], synopsis: h.synopsis, poster_url: h.poster_url, tmdb_id: h.tmdb_id });
    const match = items.find(i => norm(i.title) === norm(h.title) && i.rating != null);
    setLibMatch(match || null);
    setResult({ nota: h.nota, critica: h.critica });
    try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch { /* noop */ }
  };

  // Añade la película actual a Pendientes (evita duplicados por tmdb_id o título).
  const addToWatchlist = async () => {
    if (!film) return;
    const exists = items.find(i =>
      (film.tmdb_id && String(i.tmdb_id) === String(film.tmdb_id)) || norm(i.title) === norm(film.title));
    if (exists) {
      setAddedPend(true);
      toast.info(exists.status === 'Pendiente' ? 'Ya la tenías en Pendientes' : 'Esta película ya está en tu biblioteca');
      return;
    }
    setAddingPend(true);
    try {
      await base44.entities.MediaItem.create({
        title: film.title, year: film.year || null, director: film.director || '',
        genre1: film.genres?.[0] || '', genre2: film.genres?.[1] || '',
        synopsis: film.synopsis || '', poster_url: film.poster_url || '',
        tmdb_id: film.tmdb_id || '', status: 'Pendiente',
      });
      queryClient.invalidateQueries({ predicate: (q) => typeof q.queryKey?.[0] === 'string' && q.queryKey[0].startsWith('media-items') });
      setAddedPend(true);
      toast.success('Añadida a Pendientes');
    } catch (e) { toast.error(e?.message || 'No se pudo añadir a Pendientes'); }
    setAddingPend(false);
  };

  const runCritique = async (meta) => {
    const reqId = ++reqRef.current; // descarta respuestas de búsquedas anteriores
    setLoading(true); setResult(null); setFilm(meta); setAddedPend(false); setFailed(null);
    const match = items.find(i => norm(i.title) === norm(meta.title) && i.rating != null);
    setLibMatch(match || null);

    try {
      const data = await base44.integrations.Core.InvokeLLM({
        prompt: antonPrompt(profile, misses, meta),
        response_json_schema: { type: 'object', properties: { nota: { type: 'number' }, critica: { type: 'string' } }, required: ['nota', 'critica'] },
      });
      if (reqId !== reqRef.current) return;
      if (data && (data.critica || data.nota != null)) {
        const res = { nota: data.nota, critica: data.critica || '' };
        setResult(res);
        pushHistory(meta, res);
      } else {
        setFailed('La IA no devolvió una crítica.');
      }
    } catch (err) {
      if (reqId !== reqRef.current) return;
      setFailed(err?.message || 'No se pudo generar la crítica.');
    }
    if (reqId === reqRef.current) setLoading(false);
  };

  const handleInput = (e) => {
    const val = e.target.value;
    setQuery(val);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (!val.trim() || val.length < 2) { setResults([]); return; }
    const key = getTmdbKey();
    if (!key) return; // sin clave TMDB: se usa Enter para generar por título
    debounceRef.current = setTimeout(async () => {
      setSearching(true);
      setResults(await tmdbSearchList(val, key));
      setSearching(false);
    }, 300);
  };

  // Llega desde la búsqueda global (/critic?q=...): rellena y despliega los resultados.
  const [searchParams] = useSearchParams();
  const qParam = searchParams.get('q') || '';
  useEffect(() => {
    if (qParam) handleInput({ target: { value: qParam } });
     
  }, [qParam]);

  const handleSelect = async (r) => {
    setResults([]);
    setQuery(r.title);
    const key = getTmdbKey();
    let meta = { title: r.title, year: r.year, director: '', genres: [], synopsis: '', poster_url: r.poster_url ? r.poster_url.replace('/w92', '/w500') : '', tmdb_id: r.tmdb_id || '' };
    setLoading(true); setFilm(meta); setResult(null); setFailed(null);
    try {
      const det = await fetchDetails(r.tmdb_id, key);
      if (det) { meta = { ...meta, director: det.director || '', genres: det.genres || [], synopsis: det.synopsis || meta.synopsis, poster_url: det.poster_url || meta.poster_url, tmdb_id: det.tmdb_id || meta.tmdb_id }; }
    } catch { /* sigue con lo básico */ }
    await runCritique(meta);
  };

  const handleEnter = () => {
    if (!query.trim() || loading) return;
    setResults([]);
    runCritique({ title: query.trim(), year: null, director: '', genres: [], synopsis: '', poster_url: '' });
  };

  return (
    <div className="p-4 md:p-6 lg:p-8 max-w-[900px] mx-auto space-y-6">
      <div>
        <div className="flex items-center gap-3 mb-2">
          <div className="w-10 h-10 rounded-xl bg-violet-500/10 flex items-center justify-center flex-shrink-0">
            <PenLine className="w-5 h-5 text-violet-500" />
          </div>
          <div>
            <h1 className="text-xl md:text-2xl font-bold text-foreground tracking-tight">Anton Ego</h1>
            <p className="text-sm text-muted-foreground">Tu alter-ego crítico, calibrado con tus gustos reales</p>
          </div>
        </div>
      </div>

      {/* Buscador TMDB con desplegable */}
      <div className="bg-card border border-border rounded-2xl p-4 md:p-5 space-y-2">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground z-10" />
          <Input
            placeholder="Busca una película... ej. Interstellar, Dune"
            value={query}
            onChange={handleInput}
            onKeyDown={e => e.key === 'Enter' && handleEnter()}
            className="pl-9 pr-9 h-11"
          />
          {searching && <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 animate-spin text-muted-foreground" />}

          {results.length > 0 && (
            <div className="absolute z-50 left-0 right-0 top-full mt-1 bg-card border border-border rounded-xl shadow-lg overflow-hidden">
              {results.map((r, i) => (
                <button key={r.tmdb_id || i} onClick={() => handleSelect(r)}
                  className="flex items-center gap-3 p-2.5 hover:bg-muted/60 transition-colors text-left w-full border-b border-border last:border-0">
                  {r.poster_url ? <img src={r.poster_url} alt="" className="w-8 h-12 rounded object-cover flex-shrink-0" />
                    : <div className="w-8 h-12 rounded bg-muted flex items-center justify-center flex-shrink-0"><Film className="w-4 h-4 text-muted-foreground/40" /></div>}
                  <p className="text-sm font-semibold truncate">
                    {r.title}{r.year ? <span className="font-normal text-muted-foreground ml-1">({r.year})</span> : ''}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          Elige la película del desplegable y Anton Ego predice tu nota y crítica. Criterio calibrado internamente con {misses.length} casos de tus valoraciones reales.
        </p>
      </div>

      {/* Historial de búsquedas (dedupe: solo la última vez de cada película) */}
      {history.length > 0 && (
        <div className="bg-card border border-border rounded-2xl p-4 md:p-5">
          <div className="flex items-center justify-between mb-3">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" /> Historial de búsquedas
            </p>
            <button onClick={clearHistory} className="text-[11px] text-muted-foreground hover:text-foreground transition-colors">Borrar todo</button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {history.map(h => (
              <div key={h.key} className="group flex items-center gap-2.5 p-2 rounded-lg hover:bg-muted/50 transition-colors">
                <button onClick={() => openHistory(h)} className="flex items-center gap-2.5 flex-1 min-w-0 text-left">
                  {h.poster_url
                    ? <img src={h.poster_url} alt="" className="w-8 h-12 rounded object-cover flex-shrink-0" />
                    : <div className="w-8 h-12 rounded bg-muted flex items-center justify-center flex-shrink-0"><Film className="w-4 h-4 text-muted-foreground/40" /></div>}
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">{h.title}{h.year ? <span className="text-muted-foreground font-normal ml-1">({h.year})</span> : ''}</p>
                    <p className="text-[11px] text-muted-foreground">Nota predicha {h.nota != null ? Number(h.nota).toFixed(1) : '—'}</p>
                  </div>
                </button>
                <button onClick={() => removeHistory(h.key)} title="Quitar del historial" className="opacity-60 sm:opacity-0 sm:group-hover:opacity-100 text-muted-foreground hover:text-destructive p-1 flex-shrink-0 transition-opacity">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {loading && (
        <div className="flex flex-col items-center py-16 gap-4">
          <div className="w-16 h-16 rounded-2xl bg-violet-500/10 flex items-center justify-center">
            <Sparkles className="w-8 h-8 text-violet-500/50 animate-pulse" />
          </div>
          <p className="text-sm text-muted-foreground">Anton Ego está afilando la pluma...</p>
          <p className="text-xs text-muted-foreground/70">Si la IA gratuita está saturada, reintenta sola unas cuantas veces.</p>
        </div>
      )}

      {!loading && failed && film && (
        <div className="bg-card border border-border rounded-2xl p-6 flex flex-col items-center text-center gap-3">
          <p className="text-sm font-medium text-foreground">Anton Ego no ha podido terminar la crítica de «{film.title}».</p>
          <p className="text-xs text-muted-foreground max-w-md">{failed}</p>
          <Button size="sm" onClick={() => runCritique(film)}>
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Reintentar
          </Button>
        </div>
      )}

      {!loading && result && film && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
          <div className="flex gap-4 md:gap-5 bg-card border border-border rounded-2xl p-4 md:p-5">
            <div className="w-20 h-[120px] md:w-24 md:h-36 rounded-lg bg-muted overflow-hidden flex-shrink-0">
              {film.poster_url ? <img src={film.poster_url} alt={film.title} className="w-full h-full object-cover" />
                : <div className="w-full h-full flex items-center justify-center"><Film className="w-8 h-8 text-muted-foreground/30" /></div>}
            </div>
            <div className="flex-1 min-w-0 flex flex-col">
              <h2 className="text-lg md:text-xl font-bold text-foreground leading-tight">{film.title}</h2>
              <p className="text-sm text-muted-foreground mt-0.5">{[film.director, film.year].filter(Boolean).join(' · ') || '—'}</p>
              {film.genres?.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {film.genres.slice(0, 4).map(g => <Badge key={g} variant="secondary" className="text-[11px]">{g}</Badge>)}
                </div>
              )}
              <div className="mt-auto pt-3 flex items-center gap-4 flex-wrap">
                <div className="flex items-center gap-2">
                  <div className="w-12 h-12 rounded-xl bg-violet-500/10 flex items-center justify-center">
                    <span className="text-lg font-bold text-violet-500 leading-none">{result.nota != null ? Number(result.nota).toFixed(1) : '—'}</span>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-violet-500 uppercase tracking-wide">Mi Nota</p>
                    <p className="text-[11px] text-muted-foreground">por Anton Ego</p>
                  </div>
                </div>
                {libMatch && (
                  <div className="flex items-center gap-1.5 text-sm border-l border-border pl-4">
                    <Star className="w-4 h-4 text-primary fill-primary" />
                    <span className="font-bold text-foreground">{Number(libMatch.rating).toFixed(1)}</span>
                    <span className="text-xs text-muted-foreground">tu nota real</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="bg-card border border-border rounded-2xl p-5 md:p-6 space-y-3">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
              <PenLine className="w-3.5 h-3.5" /> Mi Crítica
            </p>
            <div className="text-[15px] text-foreground/90 leading-relaxed space-y-3 whitespace-pre-wrap">{result.critica}</div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {!libMatch && (
              <Button size="sm" onClick={addToWatchlist} disabled={addingPend || addedPend}>
                {addedPend
                  ? <><Check className="w-3.5 h-3.5 mr-1.5" /> En Pendientes</>
                  : addingPend
                    ? <><Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> Añadiendo…</>
                    : <><Plus className="w-3.5 h-3.5 mr-1.5" /> Añadir a Pendientes</>}
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={() => runCritique(film)} disabled={loading}>
              <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Regenerar
            </Button>
          </div>
        </motion.div>
      )}

      {!loading && !result && !failed && (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <div className="w-20 h-20 rounded-2xl bg-violet-500/5 border border-violet-500/20 flex items-center justify-center mb-6">
            <Users className="w-10 h-10 text-violet-500/40" />
          </div>
          <h3 className="text-lg font-semibold text-foreground mb-2">Consulta a tu alter-ego</h3>
          <p className="text-sm text-muted-foreground max-w-sm">
            Busca cualquier película y Anton Ego predecirá tu nota y crítica. Ideal para decidir si verla antes de ir al cine.
          </p>
        </div>
      )}
    </div>
  );
}
