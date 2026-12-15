// ============================================================
// Videoclub ("¿Qué veo hoy?"): pasillos de mood calibrados con TU biblioteca
// y recomendaciones nuevas de TMDB (géneros + keywords de tono).
// ============================================================
import { canonGenre } from '@/lib/genres';
import { getTmdbKey, posterFrom, genreMap } from '@/lib/tmdb';

const BASE = 'https://api.themoviedb.org/3';
export const WATCHED = ['Visto', 'Visto muchas veces', 'Favorito'];
const strip = (s) => (s || '').toString().trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

// Sinónimos de "aspectos a destacar" (los mismos que usa el mapa de correlación).
const HL_MAP = {
  fotografia: 'Fotografía', cinematografia: 'Fotografía',
  actuacion: 'Actuación', actuaciones: 'Actuación', interpretacion: 'Actuación', interpretaciones: 'Actuación', reparto: 'Actuación',
  guion: 'Guion', personajes: 'Personajes', 'desarrollo de personajes': 'Personajes',
  'efectos visuales': 'Efectos', 'efectos especiales': 'Efectos',
  'banda sonora': 'Banda sonora', bso: 'Banda sonora', musica: 'Banda sonora',
  'girito final': 'Giro final', 'giro final': 'Giro final',
};
const canonHl = (h) => { const k = strip(h); return k ? (HL_MAP[k] || h.trim()) : null; };

// ---- Pasillos del videoclub (moods) ----
// tmdbGenres: ids de género TMDB · keywords: etiquetas de TONO en TMDB (inglés)
// libGenres / highlights: cómo se reconoce ese mood en TU biblioteca.
export const AISLES = [
  {
    id: 'mente', name: 'Ciencia ficción con cerebro', sign: 'SCI-FI', emoji: '🧠', color: '#38bdf8',
    pitch: 'Ideas grandes, giros y mundos que dan que pensar.',
    tmdbGenres: [878, 9648], keywords: ['mind-bending', 'thought provoking', 'plot twist', 'nonlinear timeline', 'time travel', 'dystopia', 'artificial intelligence (a.i.)'],
    libGenres: ['Ciencia Ficción', 'Misterio'], highlights: ['Guion', 'Giro final', 'Mensaje'],
  },
  {
    id: 'tension', name: 'Thriller a fuego lento', sign: 'THRILLER', emoji: '🕵️', color: '#f43f5e',
    pitch: 'Tensión que sube poco a poco, atmósfera y nervios.',
    tmdbGenres: [53, 80], keywords: ['slow burn', 'suspenseful', 'psychological thriller', 'neo-noir', 'investigation', 'serial killer', 'tense'],
    libGenres: ['Thriller', 'Crimen'], highlights: ['Atmósfera', 'Ritmo', 'Villano'],
  },
  {
    id: 'crimen', name: 'Golpes, timos y detectives', sign: 'CRIMEN', emoji: '💼', color: '#a3e635',
    pitch: 'Atracos, policías, mafias y misterios por resolver.',
    tmdbGenres: [80, 9648], keywords: ['heist', 'whodunit', 'detective', 'con artist', 'gangster', 'organized crime'],
    libGenres: ['Crimen', 'Misterio'], highlights: ['Guion', 'Giro final', 'Diálogos'],
  },
  {
    id: 'epica', name: 'Épica y espectáculo', sign: 'ACCIÓN', emoji: '⚔️', color: '#f97316',
    pitch: 'Acción con oficio, aventuras enormes y batallas.',
    tmdbGenres: [28, 12, 10752], keywords: ['epic', 'survival', 'battle', 'military', 'sword and sandal', 'one man army'],
    libGenres: ['Acción', 'Aventura', 'Bélico'], highlights: ['Efectos', 'Banda sonora', 'Escenografía'],
  },
  {
    id: 'emocion', name: 'Para que se te encoja el corazón', sign: 'DRAMA', emoji: '🥹', color: '#e879f9',
    pitch: 'Dramas que pegan fuerte, personajes que se quedan.',
    tmdbGenres: [18, 10749], keywords: ['tearjerker', 'grief', 'coming of age', 'loss of loved one', 'friendship', 'father son relationship'],
    libGenres: ['Drama', 'Romance'], highlights: ['Emocional', 'Actuación', 'Personajes'],
  },
  {
    id: 'risa', name: 'Comedia con colmillo', sign: 'COMEDIA', emoji: '😏', color: '#facc15',
    pitch: 'Humor negro, sátira y diálogos afilados.',
    tmdbGenres: [35], keywords: ['dark comedy', 'satire', 'black humor', 'absurd', 'parody', 'buddy comedy'],
    libGenres: ['Comedia'], highlights: ['Humor', 'Diálogos'],
  },
  {
    id: 'real', name: 'Basada en hechos reales', sign: 'HISTORIA', emoji: '📜', color: '#fbbf24',
    pitch: 'Historias que pasaron de verdad (o casi).',
    tmdbGenres: [36, 18], keywords: ['based on true story', 'biography', 'historical drama', 'based on real person'],
    libGenres: ['Historia', 'Biografía', 'Documental'], highlights: ['Actuación', 'Mensaje'],
  },
  {
    id: 'autor', name: 'Cine de autor', sign: 'AUTOR', emoji: '🎨', color: '#c084fc',
    pitch: 'Fotografía, dirección y atmósfera por encima de todo.',
    tmdbGenres: [18], keywords: ['surreal', 'surrealism', 'independent film', 'visually striking', 'existential', 'arthouse'],
    libGenres: [], highlights: ['Fotografía', 'Dirección', 'Montaje', 'Atmósfera'],
    pendGenres: ['Drama', 'Misterio'], pendMinTmdb: 7.4, // tus pendientes no tienen aspectos: uso género + nota pública
  },
  {
    id: 'clasico', name: 'Clásicos de culto', sign: 'CLÁSICOS', emoji: '📼', color: '#fb7185',
    pitch: 'Lo que había que ver antes de los 2000.',
    tmdbGenres: [], keywords: [], maxYear: 1995, minVotes: 1500,
    libGenres: [], highlights: ['Diálogos', 'Dirección'],
  },
  {
    id: 'animacion', name: 'Animación para adultos', sign: 'ANIMACIÓN', emoji: '✏️', color: '#2dd4bf',
    pitch: 'Dibujos que no son (solo) para niños.',
    tmdbGenres: [16], keywords: ['anime', 'adult animation', 'stop motion', 'hand drawn animation'],
    libGenres: ['Animación'], highlights: ['Fotografía', 'Banda sonora'],
  },
  {
    id: 'miedo', name: 'Terror con cabeza', sign: 'TERROR', emoji: '🕯️', color: '#94a3b8',
    pitch: 'Miedo con guion y atmósfera, nada de sustos gratuitos.',
    tmdbGenres: [27], keywords: ['psychological horror', 'folk horror', 'atmospheric', 'paranoia', 'cosmic horror'],
    libGenres: ['Terror'], highlights: ['Atmósfera', 'Villano'],
  },
];

// ---- Preguntas del dependiente (afinan el tono) ----
export const QUESTIONS = [
  {
    id: 'time', q: '¿Cuánto tiempo tienes?',
    options: [
      { id: 'short', label: 'Poco (< 1h45)' },
      { id: 'any', label: 'Lo normal' },
      { id: 'long', label: 'Toda la noche (2h20+)' },
    ],
  },
  {
    id: 'era', q: '¿De qué época?',
    options: [
      { id: 'new', label: 'Reciente (2010+)' },
      { id: 'any', label: 'Me da igual' },
      { id: 'old', label: 'Clásica (antes de 2000)' },
    ],
  },
  {
    id: 'vibe', q: '¿Qué te pide el cuerpo?',
    options: [
      { id: 'safe', label: 'Ir a lo seguro' },
      { id: 'any', label: 'Sorpréndeme un poco' },
      { id: 'hidden', label: 'Una joya escondida' },
    ],
  },
];

// ---- Perfil de gusto a partir de la biblioteca ----
export function buildTaste(items) {
  const watched = items.filter((i) => WATCHED.includes(i.status) && i.rating != null);
  const ratings = watched.map((i) => Number(i.rating));
  const globalAvg = ratings.length ? ratings.reduce((a, b) => a + b, 0) / ratings.length : 7;
  const byGenre = {};
  watched.forEach((i) => {
    [...new Set([i.genre1, i.genre2].filter(Boolean).map(canonGenre))].forEach((g) => {
      (byGenre[g] = byGenre[g] || []).push(Number(i.rating));
    });
  });
  // Media "encogida" hacia tu media global (pocos datos → poca confianza).
  const K = 5;
  const genreScore = {};
  Object.entries(byGenre).forEach(([g, arr]) => {
    const n = arr.length; const avg = arr.reduce((a, b) => a + b, 0) / n;
    genreScore[g] = { n, avg, shrunk: (avg * n + globalAvg * K) / (n + K) };
  });
  const owned = new Set(items.map((i) => String(i.tmdb_id || '')).filter(Boolean));
  const ownedTitles = new Set(items.map((i) => strip(i.title)).filter(Boolean));
  return { watched, globalAvg, genreScore, owned, ownedTitles };
}

function matchesAisle(item, aisle) {
  const gs = [item.genre1, item.genre2].filter(Boolean).map(canonGenre);
  const hs = [item.highlight1, item.highlight2, item.highlight3].map(canonHl).filter(Boolean);
  const byGenre = aisle.libGenres.length > 0 && gs.some((g) => aisle.libGenres.includes(g));
  const byYear = aisle.maxYear && item.year && Number(item.year) <= aisle.maxYear;
  const byHl = aisle.libGenres.length === 0 && !aisle.maxYear && hs.some((h) => aisle.highlights.includes(h));
  return { hit: byGenre || byYear || byHl, hl: hs.some((h) => aisle.highlights.includes(h)) };
}

// Afinidad de cada pasillo con tu gusto (0-100) y por qué.
// Mezcla: tu media en ese pasillo (vs. tu media global), cuántas te ENCANTAN (8+)
// en comparación con lo normal en ti, y un poco de peso por cantidad vista.
export function scoreAisles(items, taste) {
  const K = 5;
  const stats = (list) => {
    const n = list.length;
    return {
      avg: n ? list.reduce((s, i) => s + Number(i.rating), 0) / n : 7,
      love: n ? list.filter((i) => Number(i.rating) >= 8).length / n : 0.3,
    };
  };
  const base = stats(taste.watched);
  // Las obras con "aspectos destacados" anotados están sesgadas (anotas más las que te gustan):
  // los pasillos que se reconocen por aspectos se comparan contra ESE grupo, no contra todo.
  const withHl = taste.watched.filter((i) => [i.highlight1, i.highlight2, i.highlight3].some((h) => (h || '').trim()));
  const baseHl = withHl.length >= 15 ? stats(withHl) : base;
  return AISLES.map((aisle) => {
    const ref = aisle.libGenres.length === 0 && !aisle.maxYear ? baseHl : base;
    const hits = taste.watched.map((i) => ({ i, m: matchesAisle(i, aisle) })).filter((x) => x.m.hit);
    const n = hits.length;
    const avg = n ? hits.reduce((s, x) => s + Number(x.i.rating), 0) / n : ref.avg;
    const shrunk = (avg * n + ref.avg * K) / (n + K);
    const loves = hits.filter((x) => Number(x.i.rating) >= 8).length;
    const loveRate = (loves + ref.love * K) / (n + K);
    const globalLove = ref.love;
    const byGenre = aisle.libGenres.length > 0 || aisle.maxYear;
    const hlFrac = n && byGenre ? hits.filter((x) => x.m.hl).length / n : 0;
    const loved = hits.filter((x) => Number(x.i.rating) >= 8.5).sort((a, b) => b.i.rating - a.i.rating).map((x) => x.i);
    const raw = 50 + (shrunk - ref.avg) * 35 + (loveRate - globalLove) * 45 + Math.min(n, 40) / 40 * 8 + hlFrac * 6;
    const affinity = Math.round(Math.max(8, Math.min(97, raw)));
    const isPend = (i) => i.status === 'Pendiente' || i.status === 'En progreso';
    const pending = items.filter((i) => isPend(i) && (matchesAisle(i, aisle).hit
      || (aisle.pendGenres && [i.genre1, i.genre2].map(canonGenre).some((g) => aisle.pendGenres.includes(g)) && Number(i.tmdb_rating) >= (aisle.pendMinTmdb || 0))));
    return { ...aisle, affinity, n, avg, loveRate, loved: loved.slice(0, 3), pending };
  }).sort((a, b) => b.affinity - a.affinity);
}

// ---- TMDB: keywords de tono (nombre → id), cacheadas en el navegador ----
const KW_CACHE = 'cv_tmdb_kw_v2';
function loadKwCache() { try { return JSON.parse(localStorage.getItem(KW_CACHE) || '{}'); } catch { return {}; } }
function saveKwCache(c) { try { localStorage.setItem(KW_CACHE, JSON.stringify(c)); } catch { /* noop */ } }

export async function resolveKeywords(names, key = getTmdbKey()) {
  if (!key || !names?.length) return [];
  const cache = loadKwCache();
  const missing = names.filter((n) => !(n in cache));
  if (missing.length) {
    await Promise.all(missing.map(async (name) => {
      try {
        const r = await fetch(`${BASE}/search/keyword?api_key=${key}&query=${encodeURIComponent(name)}`).then((x) => x.json());
        const exact = (r.results || []).find((k) => strip(k.name) === strip(name));
        cache[name] = exact ? exact.id : null;
      } catch { /* se reintentará otro día */ }
    }));
    saveKwCache(cache);
  }
  return names.map((n) => cache[n]).filter(Boolean);
}

// ---- Recomendaciones nuevas (fuera de tu biblioteca) ----
export async function fetchShelf(aisle, answers, taste, { reshuffle = 0 } = {}) {
  const key = getTmdbKey();
  if (!key) return [];
  const gmap = await genreMap(key);
  const kwIds = await resolveKeywords(aisle.keywords, key);

  const params = new URLSearchParams({
    api_key: key, language: 'es-ES', include_adult: 'false', 'vote_count.gte': String(aisle.minVotes || 250),
  });
  if (aisle.tmdbGenres.length) params.set('with_genres', aisle.tmdbGenres.join('|'));
  // Animación solo en su pasillo (y allí sin lo familiar/infantil); nunca telefilmes.
  params.set('without_genres', aisle.id === 'animacion' ? '10751,10770' : '16,10770');
  if (aisle.maxYear) params.set('primary_release_date.lte', `${aisle.maxYear}-12-31`);
  if (answers.era === 'new') params.set('primary_release_date.gte', '2010-01-01');
  if (answers.era === 'old') params.set('primary_release_date.lte', `${Math.min(aisle.maxYear || 1999, 1999)}-12-31`);
  if (answers.time === 'short') params.set('with_runtime.lte', '105');
  params.set('with_runtime.gte', answers.time === 'long' ? '140' : '70'); // fuera cortometrajes
  if (answers.vibe === 'hidden') { params.set('vote_count.lte', '4000'); params.set('vote_count.gte', '150'); }

  const mk = (extra) => {
    const p = new URLSearchParams(params);
    Object.entries(extra).forEach(([k, v]) => p.set(k, v));
    return `${BASE}/discover/movie?${p.toString()}`;
  };
  const page = (n) => String(1 + ((n + reshuffle) % 3));
  const urls = [];
  if (kwIds.length) {
    urls.push({ tone: true, url: mk({ with_keywords: kwIds.join('|'), sort_by: 'vote_average.desc', page: page(0) }) });
    urls.push({ tone: true, url: mk({ with_keywords: kwIds.join('|'), sort_by: 'popularity.desc', page: page(1) }) });
  }
  urls.push({ tone: false, url: mk({ sort_by: answers.vibe === 'safe' ? 'vote_average.desc' : 'popularity.desc', page: page(2) }) });

  const lists = await Promise.all(urls.map(async (u) => {
    try { const r = await fetch(u.url).then((x) => x.json()); return (r.results || []).map((m) => ({ m, tone: u.tone })); }
    catch { return []; }
  }));

  const seen = new Set();
  const out = [];
  lists.flat().forEach(({ m, tone }) => {
    const id = String(m.id);
    if (seen.has(id)) { if (tone) { const o = out.find((x) => x.tmdb_id === id); if (o) o.tone = true; } return; }
    seen.add(id);
    if (taste.owned.has(id) || taste.ownedTitles.has(strip(m.title)) || taste.ownedTitles.has(strip(m.original_title))) return;
    if (!m.poster_path || (m.vote_average || 0) < 6.3) return;
    const genres = (m.genre_ids || []).map((g) => gmap[g]).filter(Boolean);
    out.push({
      tmdb_id: id,
      title: m.title || m.original_title,
      original_title: m.original_title,
      year: m.release_date ? parseInt(m.release_date.slice(0, 4)) : null,
      synopsis: m.overview || '',
      poster_url: posterFrom(m.poster_path, 'w342'),
      poster_big: posterFrom(m.poster_path, 'w500'),
      tmdb_rating: Math.round((m.vote_average || 0) * 10) / 10,
      votes: m.vote_count || 0,
      genres,
      tone: !!tone,
    });
  });

  // Nota estimada para TI: nota pública ajustada por cómo puntúas esos géneros.
  return out.map((f) => {
    const cg = [...new Set(f.genres.map(canonGenre))];
    const deltas = cg.map((g) => taste.genreScore[g]).filter(Boolean).map((s) => s.shrunk - taste.globalAvg);
    const genreDelta = deltas.length ? deltas.reduce((a, b) => a + b, 0) / deltas.length : 0;
    // Tu nota media vs. la de TMDB: anclamos la estimación a tu escala.
    const est = 0.55 * f.tmdb_rating + 0.45 * taste.globalAvg + genreDelta * 0.9 + (f.tone ? 0.15 : 0);
    const best = cg.map((g) => ({ g, s: taste.genreScore[g] })).filter((x) => x.s && x.s.n >= 3).sort((a, b) => b.s.shrunk - a.s.shrunk)[0];
    const reasons = [];
    if (best) reasons.push(`Tu media en ${best.g}: ${best.s.avg.toFixed(1)} (${best.s.n} pelis)`);
    if (f.tone) reasons.push(`Tono «${aisle.name.toLowerCase()}»`);
    if (f.votes < 2500 && f.tmdb_rating >= 7.3) reasons.push('Joya poco vista');
    if (f.tmdb_rating >= 8) reasons.push(`Nota pública ${f.tmdb_rating.toFixed(1)}`);
    const jitter = (Math.sin(Number(f.tmdb_id) * (reshuffle + 1)) + 1) * 0.12; // variedad al pedir "otra estantería"
    return { ...f, est: Math.max(1, Math.min(9.9, est)), rank: est + jitter, reasons };
  }).sort((a, b) => b.rank - a.rank);
}
