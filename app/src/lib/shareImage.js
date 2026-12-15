// ============================================================
// Genera la imagen para compartir dibujando directamente en un <canvas>
// (mucho más rápido que html2canvas) y la exporta como JPG.
// Reproduce la estética de la tarjeta: fondo oscuro con el póster desenfocado,
// póster, título, director, nota, aspectos destacados, frase y pie "CineVault".
// ============================================================

const W = 540;          // ancho lógico (como la tarjeta en pantalla)
const SCALE = 2;        // exporta a 1080 px de ancho
const PAD = 32;
const POSTER_W = 112;
const POSTER_H = 168;
const FONT = 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

function loadImage(src) {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrap(ctx, text, maxW) {
  const words = (text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = w; }
    else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

// Dibuja la imagen "cubriendo" un rectángulo (como object-fit: cover).
function drawCover(ctx, img, x, y, w, h) {
  const r = Math.max(w / img.width, h / img.height);
  const sw = w / r, sh = h / r;
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
}

export async function renderShareImage(item) {
  try { await document.fonts?.ready; } catch { /* noop */ }
  const poster = await loadImage(item.poster_url);

  const measure = document.createElement('canvas').getContext('2d');
  const textX = PAD + (poster ? POSTER_W + 24 : 0);
  const textW = W - textX - PAD;

  // ---- Medidas del bloque de texto ----
  measure.font = `800 22px ${FONT}`;
  const titleLines = wrap(measure, item.title || '', textW).slice(0, 4);
  const highlights = [item.highlight1, item.highlight2, item.highlight3].filter(Boolean);
  const showRating = item.rating != null && item.status !== 'Pendiente';

  let textH = 17 + titleLines.length * 27 + (item.director ? 20 : 0);
  if (showRating) textH += 16 + 46;
  // chips (pueden ocupar varias filas)
  measure.font = `400 11px ${FONT}`;
  let chipRows = 0;
  if (highlights.length) {
    chipRows = 1; let cx = 0;
    highlights.forEach(h => {
      const cw = measure.measureText(h).width + 22;
      if (cx + cw > textW && cx > 0) { chipRows++; cx = 0; }
      cx += cw + 6;
    });
    textH += 16 + chipRows * 26;
  }
  const topH = Math.max(280, PAD * 2 + Math.max(poster ? POSTER_H : 0, textH));

  measure.font = `italic 400 13px ${FONT}`;
  const quoteLines = item.favorite_quote ? wrap(measure, `"${item.favorite_quote}"`, W - PAD * 2) : [];
  const quoteH = quoteLines.length ? 40 + quoteLines.length * 21 : 0;
  const footH = 36;
  const H = topH + quoteH + footH;

  // ---- Lienzo ----
  const canvas = document.createElement('canvas');
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  const ctx = canvas.getContext('2d');
  ctx.scale(SCALE, SCALE);
  ctx.textBaseline = 'top';

  ctx.fillStyle = '#0a0a0a';
  ctx.fillRect(0, 0, W, H);

  // Fondo: póster desenfocado (reducir y ampliar = desenfoque barato y compatible con Safari)
  if (poster) {
    const tiny = document.createElement('canvas');
    tiny.width = 16; tiny.height = 24;
    const tctx = tiny.getContext('2d');
    drawCover(tctx, poster, 0, 0, 16, 24);
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const bw = W * 1.1, bh = H * 1.1;
    ctx.drawImage(tiny, (W - bw) / 2, (H - bh) / 2, bw, bh);
    ctx.restore();
  }
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, 'rgba(0,0,0,0.85)');
  grad.addColorStop(1, 'rgba(0,0,0,0.60)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Póster
  if (poster) {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    roundRect(ctx, PAD, PAD, POSTER_W, POSTER_H, 12);
    ctx.fillStyle = '#111';
    ctx.fill();
    ctx.restore();
    ctx.save();
    roundRect(ctx, PAD, PAD, POSTER_W, POSTER_H, 12);
    ctx.clip();
    drawCover(ctx, poster, PAD, PAD, POSTER_W, POSTER_H);
    ctx.restore();
  }

  // Texto
  let y = PAD + 4;
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.font = `500 11px ${FONT}`;
  const meta = [item.category, item.year].filter(Boolean).join(' · ').toUpperCase();
  if (ctx.letterSpacing !== undefined) ctx.letterSpacing = '2px';
  ctx.fillText(meta, textX, y);
  if (ctx.letterSpacing !== undefined) ctx.letterSpacing = '0px';
  y += 17;

  ctx.fillStyle = '#ffffff';
  ctx.font = `800 22px ${FONT}`;
  titleLines.forEach(l => { ctx.fillText(l, textX, y); y += 27; });

  if (item.director) {
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = `400 13px ${FONT}`;
    ctx.fillText(item.director, textX, y + 1);
    y += 20;
  }

  if (showRating) {
    y += 16;
    ctx.font = `800 24px ${FONT}`;
    const num = Number(item.rating).toFixed(1);
    const numW = ctx.measureText(num).width;
    ctx.font = `400 13px ${FONT}`;
    const outW = ctx.measureText('/10').width;
    const pillW = 16 + 18 + 6 + numW + 6 + outW + 16;
    roundRect(ctx, textX, y, pillW, 46, 12);
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.15)';
    ctx.lineWidth = 1;
    ctx.stroke();
    let px = textX + 16;
    ctx.fillStyle = '#F59E0B';
    ctx.font = `400 18px ${FONT}`;
    ctx.fillText('★', px, y + 13);
    px += 24;
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 24px ${FONT}`;
    ctx.fillText(num, px, y + 10);
    px += numW + 6;
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.font = `400 13px ${FONT}`;
    ctx.fillText('/10', px, y + 18);
    y += 46;
  }

  if (highlights.length) {
    y += 16;
    ctx.font = `400 11px ${FONT}`;
    let cx = textX;
    highlights.forEach(h => {
      const cw = ctx.measureText(h).width + 22;
      if (cx + cw > textX + textW && cx > textX) { cx = textX; y += 26; }
      roundRect(ctx, cx, y, cw, 20, 10);
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.15)';
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.fillText(h, cx + 11, y + 4);
      cx += cw + 6;
    });
  }

  // Frase favorita
  let by = topH;
  if (quoteLines.length) {
    ctx.fillStyle = 'rgba(255,255,255,0.03)';
    ctx.fillRect(0, by, W, quoteH);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(0, by, W, 1);
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = `italic 400 13px ${FONT}`;
    let qy = by + 20;
    quoteLines.forEach(l => { ctx.fillText(l, PAD, qy); qy += 21; });
    by += quoteH;
  }

  // Pie
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  ctx.fillRect(0, by, W, 1);
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.font = `500 10px ${FONT}`;
  if (ctx.letterSpacing !== undefined) ctx.letterSpacing = '2px';
  ctx.fillText('CINEVAULT', PAD, by + 13);
  if (ctx.letterSpacing !== undefined) ctx.letterSpacing = '0px';
  if (item.status) {
    const sw = ctx.measureText(item.status).width;
    ctx.fillText(item.status, W - PAD - sw, by + 13);
  }

  return new Promise((resolve) => {
    try {
      canvas.toBlob(b => resolve(b), 'image/jpeg', 0.92);
    } catch {
      // Si el póster no permite CORS el lienzo queda "manchado": reintenta sin póster.
      resolve(null);
    }
  });
}

export function fileNameFor(item) {
  return `${(item.title || 'cinevault').replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_|_$/g, '')}_cinevault.jpg`;
}
