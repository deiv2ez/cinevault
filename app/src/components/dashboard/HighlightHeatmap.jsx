import React, { useMemo, useState } from 'react';
import { canonGenre } from '@/lib/genres';

const WATCHED = ['Visto', 'Visto muchas veces', 'Favorito'];
const strip = (s) => (s || '').toString().trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

// Unifica sinónimos de "aspectos a destacar" (el formulario y el import usan variantes).
const HL_MAP = {
  'fotografia': 'Fotografía', 'cinematografia': 'Fotografía',
  'actuacion': 'Actuación', 'actuaciones': 'Actuación', 'interpretacion': 'Actuación', 'interpretaciones': 'Actuación', 'reparto': 'Actuación',
  'guion': 'Guion',
  'personajes': 'Personajes', 'desarrollo de personajes': 'Personajes',
  'efectos visuales': 'Efectos', 'efectos especiales': 'Efectos',
  'banda sonora': 'Banda sonora', 'bso': 'Banda sonora', 'musica': 'Banda sonora',
  'girito final': 'Giro final', 'giro final': 'Giro final',
};
const canonHighlight = (h) => { const k = strip(h); return k ? (HL_MAP[k] || h.trim()) : null; };

const MAX_ROWS = 8;
const MAX_COLS = 8;

export default function HighlightHeatmap({ items }) {
  const [mode, setMode] = useState('all'); // 'all' | 'top'
  const [selected, setSelected] = useState(null); // { h, g }

  const { rows, cols, matrix, films, maxVal, total } = useMemo(() => {
    const pool = items.filter(i =>
      WATCHED.includes(i.status) &&
      (mode === 'all' || (i.rating != null && Number(i.rating) >= 8))
    );
    // Solo obras con al menos un aspecto destacado y un género.
    const entries = pool.map(i => ({
      item: i,
      hs: [...new Set([i.highlight1, i.highlight2, i.highlight3].map(canonHighlight).filter(Boolean))],
      gs: [...new Set([i.genre1, i.genre2].filter(Boolean).map(canonGenre))],
    })).filter(e => e.hs.length && e.gs.length);

    const hCount = {}; const gCount = {};
    entries.forEach(e => {
      e.hs.forEach(h => { hCount[h] = (hCount[h] || 0) + 1; });
      e.gs.forEach(g => { gCount[g] = (gCount[g] || 0) + 1; });
    });
    const rows = Object.entries(hCount).sort((a, b) => b[1] - a[1]).slice(0, MAX_ROWS).map(([h]) => h);
    const cols = Object.entries(gCount).sort((a, b) => b[1] - a[1]).slice(0, MAX_COLS).map(([g]) => g);

    const matrix = {}; const films = {};
    rows.forEach(h => { matrix[h] = {}; cols.forEach(g => { matrix[h][g] = 0; }); });
    entries.forEach(e => {
      e.hs.forEach(h => {
        if (!matrix[h]) return;
        e.gs.forEach(g => {
          if (matrix[h][g] === undefined) return;
          matrix[h][g]++;
          (films[`${h}|${g}`] = films[`${h}|${g}`] || []).push(e.item);
        });
      });
    });
    const maxVal = Math.max(1, ...rows.flatMap(h => cols.map(g => matrix[h][g])));
    return { rows, cols, matrix, films, maxVal, total: entries.length };
  }, [items, mode]);

  const getColor = (val) => {
    if (val === 0) return 'hsl(var(--muted))';
    const intensity = val / maxVal;
    return `hsl(145 22% 45% / ${0.18 + intensity * 0.82})`;
  };

  const selFilms = selected ? (films[`${selected.h}|${selected.g}`] || []).slice().sort((a, b) => (b.rating || 0) - (a.rating || 0)) : [];

  return (
    <div className="bg-card border border-border rounded-xl p-5">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Mapa de Correlación</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Qué destacas según el género · {total} obras {mode === 'top' ? 'con nota ≥ 8' : 'vistas'} con aspectos anotados
          </p>
        </div>
        <div className="flex bg-muted rounded-lg p-0.5 flex-shrink-0">
          {[['all', 'Todas'], ['top', '≥ 8']].map(([k, l]) => (
            <button
              key={k}
              onClick={() => { setMode(k); setSelected(null); }}
              className={`text-[11px] px-2.5 py-1 rounded-md transition-colors ${mode === k ? 'bg-card shadow-sm text-foreground font-medium' : 'text-muted-foreground'}`}
            >
              {l}
            </button>
          ))}
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground py-8 text-center">
          Aún no hay suficientes obras con aspectos destacados para dibujar el mapa.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-separate" style={{ borderSpacing: '3px' }}>
            <thead>
              <tr>
                <th className="w-24" />
                {cols.map(g => (
                  <th key={g} className="align-bottom">
                    <span
                      className="text-[9px] font-medium text-muted-foreground uppercase tracking-wide block text-left leading-none mx-auto"
                      style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)', height: '64px' }}
                    >
                      {g}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(h => (
                <tr key={h}>
                  <td className="pr-1.5">
                    <span className="text-[10px] text-muted-foreground font-medium whitespace-nowrap">{h}</span>
                  </td>
                  {cols.map(g => {
                    const val = matrix[h][g];
                    const isSel = selected && selected.h === h && selected.g === g;
                    return (
                      <td key={g}>
                        <button
                          type="button"
                          disabled={val === 0}
                          onClick={() => setSelected(isSel ? null : { h, g })}
                          className={`w-full min-w-[28px] aspect-square rounded-md flex items-center justify-center transition-all ${val ? 'hover:scale-110 cursor-pointer' : 'cursor-default'} ${isSel ? 'ring-2 ring-primary' : ''}`}
                          style={{ background: getColor(val) }}
                          title={val ? `${h} + ${g}: ${val} ${val === 1 ? 'obra' : 'obras'}` : ''}
                        >
                          {val > 0 && <span className="text-[10px] font-bold text-foreground/80">{val}</span>}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selected ? (
        <div className="mt-4 pt-3 border-t border-border">
          <p className="text-xs font-semibold text-foreground mb-2">
            {selected.h} · {selected.g} <span className="text-muted-foreground font-normal">({selFilms.length})</span>
          </p>
          <div className="flex flex-wrap gap-1.5">
            {selFilms.map(f => (
              <span key={f.id} className="text-[11px] bg-muted rounded-md px-2 py-0.5 text-foreground/80">
                {f.title}{f.rating != null ? <span className="text-muted-foreground"> · {Number(f.rating).toFixed(1)}</span> : ''}
              </span>
            ))}
          </div>
        </div>
      ) : rows.length > 0 && (
        <div className="flex items-center gap-3 mt-4">
          <span className="text-[10px] text-muted-foreground">Menos</span>
          <div className="flex gap-0.5">
            {[0.18, 0.4, 0.6, 0.8, 1].map(v => (
              <div key={v} className="w-5 h-3 rounded-sm" style={{ background: `hsl(145 22% 45% / ${v})` }} />
            ))}
          </div>
          <span className="text-[10px] text-muted-foreground">Más · toca una celda para ver las películas</span>
        </div>
      )}
    </div>
  );
}
