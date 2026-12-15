import React, { useEffect, useMemo, useState } from 'react';
import { Command } from 'cmdk';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { base44 } from '@/api/base44Client';
import MediaDetailSheet from '@/components/library/MediaDetailSheet';
import {
  Search, Film, Star, Bookmark, PenLine, PlusCircle, CornerDownLeft,
  LayoutDashboard, Library, Trophy, Settings, Sparkles, Radar, Shuffle, Clock,
  Layers, FlaskConical, Award, Flame, Dna, Users, Clapperboard, Compass,
} from 'lucide-react';

// Abre la búsqueda desde cualquier sitio: window.dispatchEvent(new Event(OPEN_SEARCH_EVENT))
export const OPEN_SEARCH_EVENT = 'cv:open-search';
export const openGlobalSearch = () => window.dispatchEvent(new Event(OPEN_SEARCH_EVENT));

const PAGES = [
  { path: '/', label: 'Dashboard', icon: LayoutDashboard },
  { path: '/library', label: 'Mi Biblioteca', icon: Library },
  { path: '/watchlist', label: 'Pendientes', icon: Clapperboard },
  { path: '/add', label: 'Añadir Nueva', icon: PlusCircle },
  { path: '/rankings', label: 'Rankings', icon: Trophy },
  { path: '/picker', label: '¿Qué veo hoy? · Videoclub', icon: Shuffle },
  { path: '/critic', label: 'Anton Ego', icon: PenLine },
  { path: '/oracle', label: 'El Oráculo IA', icon: Sparkles },
  { path: '/radar', label: 'Filmoradar', icon: Radar },
  { path: '/explore', label: 'Explorar', icon: Compass },
  { path: '/timeline', label: 'Mi Timeline', icon: Clock },
  { path: '/collections', label: 'Colecciones', icon: Layers },
  { path: '/lab', label: 'El Laboratorio', icon: FlaskConical },
  { path: '/hall-of-fame', label: 'Hall of Fame', icon: Award },
  { path: '/hot-takes', label: 'Tus hot takes', icon: Flame },
  { path: '/dna', label: 'ADN Cinematográfico', icon: Dna },
  { path: '/social', label: 'Connect', icon: Users },
  { path: '/settings', label: 'Ajustes', icon: Settings },
];

const strip = (s) => (s || '').toString().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const WATCHED = ['Visto', 'Visto muchas veces', 'Favorito'];
const MAX_PER_GROUP = 8;

// Puntuación sencilla: empieza por > palabra que empieza por > contiene.
function scoreItem(item, q) {
  const fields = [item.title, item.title_alt, item.director];
  let best = 0;
  fields.forEach((f, idx) => {
    const t = strip(f);
    if (!t) return;
    const w = idx === 2 ? 0.6 : 1; // el director pesa algo menos que el título
    if (t.startsWith(q)) best = Math.max(best, 3 * w);
    else if (t.includes(' ' + q)) best = Math.max(best, 2 * w);
    else if (t.includes(q)) best = Math.max(best, 1 * w);
  });
  return best;
}

export default function GlobalSearch() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [detail, setDetail] = useState(null);
  const navigate = useNavigate();

  // Atajos: Ctrl/⌘+K en cualquier momento, y "/" cuando no se está escribiendo.
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((o) => !o);
        return;
      }
      if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const el = document.activeElement;
        const typing = el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
        if (!typing) { e.preventDefault(); setOpen(true); }
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener('keydown', onKey);
    window.addEventListener(OPEN_SEARCH_EVENT, onOpen);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener(OPEN_SEARCH_EVENT, onOpen); };
  }, []);

  useEffect(() => { if (!open) setQuery(''); }, [open]);

  // Misma caché que el resto de páginas: si ya se cargó la biblioteca, es instantáneo.
  const { data: items = [], isLoading } = useQuery({
    queryKey: ['media-items-all'],
    queryFn: () => base44.entities.MediaItem.list('-created_date', 5000),
    enabled: open,
    staleTime: 60_000,
  });

  const q = strip(query);

  const { library, pending } = useMemo(() => {
    if (q.length < 2) return { library: [], pending: [] };
    const scored = items
      .map((i) => ({ i, s: scoreItem(i, q) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s || (Number(b.i.rating) || 0) - (Number(a.i.rating) || 0));
    const isPend = (i) => i.status === 'Pendiente' || i.status === 'En progreso';
    return {
      library: scored.filter((x) => !isPend(x.i)).slice(0, MAX_PER_GROUP).map((x) => x.i),
      pending: scored.filter((x) => isPend(x.i)).slice(0, MAX_PER_GROUP).map((x) => x.i),
    };
  }, [items, q]);

  const pages = useMemo(() => (q ? PAGES.filter((p) => strip(p.label).includes(q)) : PAGES.slice(0, 7)), [q]);

  const go = (path) => { setOpen(false); navigate(path); };
  const openItem = (item) => { setOpen(false); setDetail(item); };

  const ItemRow = ({ item }) => (
    <Command.Item
      value={`item-${item.id}`}
      onSelect={() => openItem(item)}
      className="flex items-center gap-3 px-3 py-2 rounded-lg cursor-pointer data-[selected=true]:bg-muted"
    >
      {item.poster_url
        ? <img src={item.poster_url} alt="" loading="lazy" className="w-7 h-10 rounded object-cover flex-shrink-0" />
        : <div className="w-7 h-10 rounded bg-muted flex items-center justify-center flex-shrink-0"><Film className="w-3.5 h-3.5 text-muted-foreground/50" /></div>}
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-foreground truncate">
          {item.title}{item.year ? <span className="text-muted-foreground font-normal ml-1">({item.year})</span> : null}
        </p>
        <p className="text-[11px] text-muted-foreground truncate">{[item.director, item.status].filter(Boolean).join(' · ')}</p>
      </div>
      {WATCHED.includes(item.status) && item.rating != null && (
        <span className="flex items-center gap-1 text-xs font-semibold text-foreground flex-shrink-0">
          <Star className="w-3 h-3 text-primary fill-primary" />{Number(item.rating).toFixed(1)}
        </span>
      )}
    </Command.Item>
  );

  const groupHeading = 'px-3 pt-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground';

  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="p-0 gap-0 overflow-hidden max-w-[calc(100vw-2rem)] sm:max-w-xl top-[12%] translate-y-0 [&>button]:hidden">
          <DialogTitle className="sr-only">Buscar en CineVault</DialogTitle>
          <Command shouldFilter={false} loop className="flex flex-col">
            <div className="flex items-center gap-2 px-3 border-b border-border">
              <Search className="w-4 h-4 text-muted-foreground flex-shrink-0" />
              <Command.Input
                autoFocus
                value={query}
                onValueChange={setQuery}
                placeholder="Busca una película, un director o una sección…"
                className="flex-1 h-12 bg-transparent text-[15px] outline-none placeholder:text-muted-foreground"
              />
              <kbd className="hidden sm:inline text-[10px] text-muted-foreground border border-border rounded px-1.5 py-0.5">Esc</kbd>
            </div>
            <Command.List className="max-h-[60vh] overflow-y-auto p-1.5">
              {q.length >= 2 && !isLoading && library.length === 0 && pending.length === 0 && pages.length === 0 && (
                <p className="text-sm text-muted-foreground text-center py-6">Nada en tu biblioteca con «{query.trim()}».</p>
              )}
              {isLoading && q.length >= 2 && (
                <p className="text-xs text-muted-foreground text-center py-4">Cargando tu biblioteca…</p>
              )}

              {library.length > 0 && (
                <Command.Group>
                  <div className={groupHeading}>Tu biblioteca</div>
                  {library.map((item) => <ItemRow key={item.id} item={item} />)}
                </Command.Group>
              )}
              {pending.length > 0 && (
                <Command.Group>
                  <div className={groupHeading}>Pendientes</div>
                  {pending.map((item) => <ItemRow key={item.id} item={item} />)}
                </Command.Group>
              )}

              {q.length >= 2 && (
                <Command.Group>
                  <div className={groupHeading}>Acciones</div>
                  <Command.Item value="act-critic" onSelect={() => go(`/critic?q=${encodeURIComponent(query.trim())}`)}
                    className="flex items-center gap-3 px-3 py-2 rounded-lg cursor-pointer data-[selected=true]:bg-muted">
                    <PenLine className="w-4 h-4 text-violet-500" />
                    <span className="text-sm">Preguntar a Anton Ego por «{query.trim()}»</span>
                  </Command.Item>
                  <Command.Item value="act-add" onSelect={() => go(`/add?q=${encodeURIComponent(query.trim())}`)}
                    className="flex items-center gap-3 px-3 py-2 rounded-lg cursor-pointer data-[selected=true]:bg-muted">
                    <PlusCircle className="w-4 h-4 text-primary" />
                    <span className="text-sm">Añadir «{query.trim()}» a la biblioteca</span>
                  </Command.Item>
                </Command.Group>
              )}

              {pages.length > 0 && (
                <Command.Group>
                  <div className={groupHeading}>{q ? 'Secciones' : 'Ir a'}</div>
                  {pages.map((p) => (
                    <Command.Item key={p.path} value={`page-${p.path}`} onSelect={() => go(p.path)}
                      className="flex items-center gap-3 px-3 py-2 rounded-lg cursor-pointer data-[selected=true]:bg-muted">
                      <p.icon className="w-4 h-4 text-muted-foreground" />
                      <span className="text-sm">{p.label}</span>
                    </Command.Item>
                  ))}
                </Command.Group>
              )}
            </Command.List>
            <div className="hidden sm:flex items-center gap-3 px-3 py-2 border-t border-border text-[10px] text-muted-foreground">
              <span className="flex items-center gap-1"><CornerDownLeft className="w-3 h-3" /> abrir</span>
              <span>↑↓ moverse</span>
              <span className="ml-auto flex items-center gap-1"><Bookmark className="w-3 h-3" /> Ctrl/⌘ K en cualquier página</span>
            </div>
          </Command>
        </DialogContent>
      </Dialog>

      <MediaDetailSheet item={detail} open={!!detail} onClose={() => setDetail(null)} />
    </>
  );
}
