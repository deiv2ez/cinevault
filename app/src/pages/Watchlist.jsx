import React, { useState, useMemo } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, Clapperboard, Sparkles, Film, Loader2 } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import MediaCard from '@/components/library/MediaCard';
import MediaDetailSheet from '@/components/library/MediaDetailSheet';

const WATCHED = ['Visto', 'Visto muchas veces', 'Favorito'];
const normTitle = (s) => (s || '').toString().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

// Pendientes que ya aparecen como vistas en la biblioteca (por TMDB id o por título + año ±1).
function findAlreadySeen(pending, watched) {
  const byId = new Map();
  const byTitle = new Map();
  watched.forEach(w => {
    if (w.tmdb_id) byId.set(String(w.tmdb_id), w);
    [w.title, w.title_alt].filter(Boolean).forEach(t => {
      const k = normTitle(t);
      if (k) (byTitle.get(k) || byTitle.set(k, []).get(k)).push(w);
    });
  });
  const out = [];
  pending.forEach(p => {
    let match = p.tmdb_id ? byId.get(String(p.tmdb_id)) : null;
    if (!match) {
      const cands = [p.title, p.title_alt].filter(Boolean).flatMap(t => byTitle.get(normTitle(t)) || []);
      match = cands.find(w => !p.year || !w.year || Math.abs(Number(w.year) - Number(p.year)) <= 1);
    }
    if (match) out.push({ pending: p, watched: match });
  });
  return out;
}

// Pendientes repetidas (mismo tmdb_id, o mismo título+año): se conserva la más completa.
function findDuplicates(pending, excludeIds) {
  const groups = new Map();
  pending.forEach(p => {
    if (excludeIds.has(p.id)) return;
    const k = p.tmdb_id ? 't' + p.tmdb_id : 'n' + normTitle(p.title) + '|' + (p.year || '');
    (groups.get(k) || groups.set(k, []).get(k)).push(p);
  });
  const score = x => Object.values(x).filter(v => v != null && v !== '').length;
  const out = [];
  groups.forEach(arr => {
    if (arr.length < 2) return;
    const sorted = [...arr].sort((a, b) =>
      (b.status === 'En progreso') - (a.status === 'En progreso') ||
      score(b) - score(a) ||
      String(a.created_date || '').localeCompare(String(b.created_date || '')));
    sorted.slice(1).forEach(p => out.push({ pending: p, keep: sorted[0] }));
  });
  return out;
}

// Página "Pendientes": todo lo que aún no has terminado (Pendiente / En progreso)
// más un acceso a las que dejaste a medias (Abandono), que si no quedarían inalcanzables.
const LOAD_STATUSES = ['Pendiente', 'En progreso', 'Abandono'];

const VIEWS = [
  { key: 'active', label: 'Por ver', statuses: ['Pendiente', 'En progreso'] },
  { key: 'abandoned', label: 'Abandonadas', statuses: ['Abandono'] },
];

export default function Watchlist() {
  const [selectedItem, setSelectedItem] = useState(null);
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState('created_date');
  const [view, setView] = useState('active');

  const { data: items = [], isLoading } = useQuery({
    queryKey: ['media-items-watchlist'],
    queryFn: async () => {
      const results = await Promise.all(
        LOAD_STATUSES.map(status =>
          base44.entities.MediaItem.filter({ status }, '-created_date', 5000)
        )
      );
      return results.flat();
    },
  });

  // Biblioteca completa (comparte caché con el Dashboard) para detectar pendientes ya vistas.
  const queryClient = useQueryClient();
  const { data: allItems = [] } = useQuery({
    queryKey: ['media-items-all'],
    queryFn: () => base44.entities.MediaItem.list('-created_date', 5000),
  });
  const alreadySeen = useMemo(() => {
    const pend = items.filter(i => i.status === 'Pendiente' || i.status === 'En progreso');
    const seen = findAlreadySeen(pend, allItems.filter(i => WATCHED.includes(i.status)));
    const dups = findDuplicates(pend, new Set(seen.map(m => m.pending.id)));
    return [...seen, ...dups];
  }, [items, allItems]);
  const [purgeOpen, setPurgeOpen] = useState(false);
  const [purgeSel, setPurgeSel] = useState({});
  const [purging, setPurging] = useState(false);

  const openPurge = () => {
    setPurgeSel(Object.fromEntries(alreadySeen.map(m => [m.pending.id, true])));
    setPurgeOpen(true);
  };
  const doPurge = async () => {
    const ids = Object.keys(purgeSel).filter(id => purgeSel[id]);
    if (!ids.length) return;
    setPurging(true);
    try {
      for (const id of ids) await base44.entities.MediaItem.delete(id);
      queryClient.invalidateQueries({ predicate: (q) => typeof q.queryKey?.[0] === 'string' && q.queryKey[0].startsWith('media-items') });
      toast.success(`${ids.length} ${ids.length === 1 ? 'pendiente eliminada' : 'pendientes eliminadas'}`);
      setPurgeOpen(false);
    } catch (e) {
      toast.error('No se pudieron eliminar: ' + (e?.message || 'error'));
    } finally { setPurging(false); }
  };

  const counts = useMemo(() => ({
    active: items.filter(i => i.status === 'Pendiente' || i.status === 'En progreso').length,
    abandoned: items.filter(i => i.status === 'Abandono').length,
  }), [items]);

  const filtered = useMemo(() => {
    const allowed = VIEWS.find(v => v.key === view)?.statuses || [];
    let result = items.filter(item => {
      if (!allowed.includes(item.status)) return false;
      if (!search) return true;
      const s = search.toLowerCase();
      return (item.title || '').toLowerCase().includes(s) ||
        (item.director || '').toLowerCase().includes(s) ||
        (item.title_alt || '').toLowerCase().includes(s) ||
        (item.genre1 || '').toLowerCase().includes(s) ||
        (item.genre2 || '').toLowerCase().includes(s) ||
        (item.synopsis || '').toLowerCase().includes(s);
    });

    result = [...result].sort((a, b) => {
      if (sortKey === 'title') return (a.title || '').localeCompare(b.title || '');
      if (sortKey === 'year') return (b.year || 0) - (a.year || 0);
      if (sortKey === 'rating') return (Number(b.tmdb_rating) || 0) - (Number(a.tmdb_rating) || 0);
      return String(b.created_date || '').localeCompare(String(a.created_date || ''));
    });

    return result;
  }, [items, search, sortKey, view]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-screen">
        <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="p-4 md:p-6 lg:p-8 max-w-[1600px] mx-auto min-w-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center flex-shrink-0">
            <Clapperboard className="w-5 h-5 text-primary" />
          </div>
          <div>
            <h1 className="text-xl md:text-2xl font-bold text-foreground tracking-tight">Pendientes</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              {filtered.length} {filtered.length === 1 ? 'obra' : 'obras'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Buscar..."
              className="h-9 w-52 pl-9 pr-3 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>
          <Select value={sortKey} onValueChange={setSortKey}>
            <SelectTrigger className="h-9 w-44 text-sm">
              <SelectValue placeholder="Ordenar por..." />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="created_date">Añadidas (recientes)</SelectItem>
              <SelectItem value="title">Título (A–Z)</SelectItem>
              <SelectItem value="year">Año de lanzamiento</SelectItem>
              <SelectItem value="rating">Nota pública (TMDB)</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Aviso automático: pendientes que ya has visto */}
      {alreadySeen.length > 0 && (
        <div className="mb-4 flex flex-col sm:flex-row sm:items-center gap-3 justify-between rounded-xl border border-primary/30 bg-primary/5 px-4 py-3">
          <p className="text-sm text-foreground flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-primary flex-shrink-0" />
            Tienes <strong>{alreadySeen.length}</strong> {alreadySeen.length === 1 ? 'pendiente que sobra' : 'pendientes que sobran'} (ya vistas o repetidas).
          </p>
          <Button size="sm" onClick={openPurge}>Revisar y limpiar</Button>
        </div>
      )}

      {/* Segmented view */}
      <div className="flex gap-1.5 mb-6 flex-wrap items-center">
        {VIEWS.map(v => (
          <button
            key={v.key}
            onClick={() => setView(v.key)}
            className={cn(
              'text-sm px-3.5 py-1.5 rounded-lg border transition-all',
              view === v.key
                ? 'bg-primary text-primary-foreground border-primary'
                : 'bg-card text-muted-foreground border-border hover:border-primary/40'
            )}
          >
            {v.label} <span className="opacity-70">· {counts[v.key]}</span>
          </button>
        ))}
        <button
          onClick={() => alreadySeen.length ? openPurge() : toast.success('Todo en orden: ni repetidas ni ya vistas')}
          className="ml-auto text-sm px-3 py-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors flex items-center gap-1.5"
        >
          <Sparkles className="w-3.5 h-3.5" /> Limpiar pendientes
        </button>
      </div>

      {/* Grid */}
      <div className="grid gap-3 md:gap-4 grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
        {filtered.map(item => (
          <MediaCard key={item.id} item={item} onClick={setSelectedItem} />
        ))}
      </div>

      {filtered.length === 0 && (
        <div className="text-center py-20">
          <p className="text-muted-foreground">
            {view === 'abandoned'
              ? (counts.abandoned === 0 ? 'No tienes obras abandonadas.' : 'No se encontraron abandonadas con esa búsqueda.')
              : (counts.active === 0 ? 'No tienes obras pendientes por ahora.' : 'No se encontraron pendientes con esa búsqueda.')}
          </p>
        </div>
      )}

      <MediaDetailSheet item={selectedItem} open={!!selectedItem} onClose={() => setSelectedItem(null)} />

      {/* Revisión de pendientes ya vistas */}
      <Dialog open={purgeOpen} onOpenChange={setPurgeOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Limpiar pendientes</DialogTitle>
            <DialogDescription>
              Pendientes que ya has visto o que están repetidas (de las repetidas se conserva la copia más completa). Desmarca las que quieras mantener.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[50vh] overflow-y-auto -mx-2 px-2 space-y-1.5">
            {alreadySeen.map(({ pending: p, watched: w, keep }) => (
              <label key={p.id} className="flex items-center gap-3 p-2 rounded-lg hover:bg-muted/50 cursor-pointer">
                <input
                  type="checkbox"
                  className="w-4 h-4 accent-[hsl(var(--primary))] flex-shrink-0"
                  checked={!!purgeSel[p.id]}
                  onChange={e => setPurgeSel(s => ({ ...s, [p.id]: e.target.checked }))}
                />
                {p.poster_url
                  ? <img src={p.poster_url} alt="" className="w-8 h-12 rounded object-cover flex-shrink-0" />
                  : <div className="w-8 h-12 rounded bg-muted flex items-center justify-center flex-shrink-0"><Film className="w-4 h-4 text-muted-foreground/40" /></div>}
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground truncate">{p.title}{p.year ? <span className="text-muted-foreground font-normal"> ({p.year})</span> : ''}</p>
                  <p className="text-xs text-muted-foreground truncate">
                    {w
                      ? <>Ya vista: {w.title} · {w.status}{w.rating != null ? ` · ★ ${Number(w.rating).toFixed(1)}` : ''}</>
                      : <>Repetida · se conserva la otra copia{keep?.status === 'En progreso' ? ' (en progreso)' : ''}</>}
                  </p>
                </div>
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" onClick={() => setPurgeOpen(false)}>Cancelar</Button>
            <Button size="sm" onClick={doPurge} disabled={purging || !Object.values(purgeSel).some(Boolean)}>
              {purging && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
              Quitar {Object.values(purgeSel).filter(Boolean).length} de Pendientes
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
