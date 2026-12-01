// Texturas 100 % procedurales (canvas 2D). No se descarga ninguna imagen.
import * as THREE from '../vendor/three.module.js';
import { rng, fbm, vnoise, sstep, lerp } from './util.js';

function mk(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h || w;
  return c;
}

// Rellena un canvas píxel a píxel. fn(u, v, out) escribe RGBA en 0..1.
function pixels(c, fn) {
  const ctx = c.getContext('2d');
  const W = c.width, H = c.height;
  const img = ctx.createImageData(W, H);
  const d = img.data, o = [0, 0, 0, 1];
  let i = 0;
  for (let y = 0; y < H; y++) {
    const v = y / H;
    for (let x = 0; x < W; x++) {
      o[3] = 1;
      fn(x / W, v, o);
      d[i++] = o[0] * 255; d[i++] = o[1] * 255; d[i++] = o[2] * 255; d[i++] = o[3] * 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return ctx;
}

function toTex(c, { srgb = true, repeat = true, aniso = 4 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  return t;
}

// Mapa de normales a partir de la luminancia de un canvas (relieve barato).
function normalFrom(c, strength = 2) {
  const W = c.width, H = c.height;
  const src = c.getContext('2d').getImageData(0, 0, W, H).data;
  const hgt = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) hgt[i] = (src[i * 4] * 0.3 + src[i * 4 + 1] * 0.59 + src[i * 4 + 2] * 0.11) / 255;
  const out = mk(W, H), octx = out.getContext('2d');
  const img = octx.createImageData(W, H), d = img.data;
  let k = 0;
  for (let y = 0; y < H; y++) {
    const yu = ((y - 1 + H) % H) * W, yd = ((y + 1) % H) * W, yc = y * W;
    for (let x = 0; x < W; x++) {
      const l = hgt[yc + ((x - 1 + W) % W)], r = hgt[yc + ((x + 1) % W)];
      const dx = (l - r) * strength, dy = (hgt[yd + x] - hgt[yu + x]) * strength;
      const len = Math.sqrt(dx * dx + dy * dy + 1);
      d[k++] = (dx / len * 0.5 + 0.5) * 255;
      d[k++] = (dy / len * 0.5 + 0.5) * 255;
      d[k++] = (1 / len * 0.5 + 0.5) * 255;
      d[k++] = 255;
    }
  }
  octx.putImageData(img, 0, 0);
  return toTex(out, { srgb: false });
}

// Dibuja algo repetido en los bordes para que la textura sea continua al repetirse.
function wrapDraw(ctx, S, x, y, margin, draw) {
  for (let ox = -1; ox <= 1; ox++) {
    for (let oy = -1; oy <= 1; oy++) {
      const px = x + ox * S, py = y + oy * S;
      if (px < -margin || px > S + margin || py < -margin || py > S + margin) continue;
      draw(px, py);
    }
  }
}

// ── Símbolos (glifos) ────────────────────────────────────────────────────────
// Cada glifo se dibuja en un cuadro 0..1.
const GLYPHS = {
  spiral(c) {
    c.beginPath();
    for (let i = 0; i <= 140; i++) {
      const a = (i / 140) * Math.PI * 5.2, r = 0.03 + 0.35 * (i / 140);
      const x = 0.5 + Math.cos(a) * r, y = 0.5 + Math.sin(a) * r;
      i ? c.lineTo(x, y) : c.moveTo(x, y);
    }
    c.stroke();
  },
  eye(c) {
    c.beginPath(); c.moveTo(0.5, 0.1); c.lineTo(0.9, 0.84); c.lineTo(0.1, 0.84); c.closePath(); c.stroke();
    c.beginPath(); c.arc(0.5, 0.6, 0.13, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.arc(0.5, 0.6, 0.035, 0, Math.PI * 2); c.fill();
  },
  branch(c) {
    c.beginPath(); c.moveTo(0.5, 0.08); c.lineTo(0.5, 0.92); c.stroke();
    [[0.4, 0.2], [0.58, 0.26], [0.76, 0.32]].forEach(([y, w]) => {
      c.beginPath(); c.moveTo(0.5 - w, y - 0.2); c.lineTo(0.5, y); c.lineTo(0.5 + w, y - 0.2); c.stroke();
    });
  },
  moon(c) {
    c.beginPath();
    c.arc(0.48, 0.5, 0.36, Math.PI * 0.32, Math.PI * 1.68);
    c.arc(0.66, 0.5, 0.3, Math.PI * 1.4, Math.PI * 0.6, true);
    c.closePath(); c.stroke();
  },
  leaf(c) {
    c.beginPath(); c.moveTo(0.5, 0.92);
    c.quadraticCurveTo(0.02, 0.55, 0.5, 0.08);
    c.quadraticCurveTo(0.98, 0.55, 0.5, 0.92); c.stroke();
    c.beginPath(); c.moveTo(0.5, 0.92); c.lineTo(0.5, 0.24); c.stroke();
    [0.42, 0.58, 0.72].forEach((y) => {
      c.beginPath(); c.moveTo(0.34, y - 0.12); c.lineTo(0.5, y); c.lineTo(0.66, y - 0.12); c.stroke();
    });
  },
  flame(c) {
    c.beginPath(); c.moveTo(0.5, 0.07);
    c.bezierCurveTo(0.62, 0.3, 0.86, 0.45, 0.79, 0.68);
    c.bezierCurveTo(0.72, 0.93, 0.28, 0.93, 0.21, 0.68);
    c.bezierCurveTo(0.14, 0.45, 0.42, 0.36, 0.5, 0.07); c.stroke();
    c.beginPath(); c.moveTo(0.5, 0.5);
    c.bezierCurveTo(0.6, 0.62, 0.62, 0.78, 0.5, 0.8);
    c.bezierCurveTo(0.38, 0.78, 0.4, 0.62, 0.5, 0.5); c.stroke();
  },
  star(c) {
    c.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 - Math.PI / 2;
      const r = i % 2 ? 0.15 : i % 4 ? 0.28 : 0.42;
      const x = 0.5 + Math.cos(a) * r, y = 0.5 + Math.sin(a) * r;
      i ? c.lineTo(x, y) : c.moveTo(x, y);
    }
    c.closePath(); c.stroke();
  },
};

function drawGlyph(ctx, name, x, y, size, color, glow = 0.08, width = 0.05) {
  ctx.save();
  ctx.translate(x, y); ctx.scale(size, size);
  ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = color; ctx.fillStyle = color;
  if (glow > 0) { ctx.shadowColor = color; ctx.shadowBlur = size * glow; GLYPHS[name](ctx); }
  ctx.shadowBlur = 0;
  GLYPHS[name](ctx);
  ctx.restore();
}

export function glyphCanvas(name, size = 256, color = '#ffffff') {
  const c = mk(size);
  drawGlyph(c.getContext('2d'), name, size * 0.08, size * 0.08, size * 0.84, color);
  return c;
}

// ── Superficies ──────────────────────────────────────────────────────────────
function groundCanvas() {
  const S = 512, c = mk(S);
  const ctx = pixels(c, (u, v, o) => {
    const n = fbm(u * 6, v * 6, 6, 6, 5, 11);
    const m = fbm(u * 3, v * 3, 3, 3, 4, 29);
    const g = fbm(u * 48, v * 48, 48, 48, 2, 5);
    const moss = sstep(0.46, 0.62, m);
    const k = 0.5 + 1.0 * n * (0.65 + 0.7 * g);
    o[0] = lerp(0.3, 0.14, moss) * k; o[1] = lerp(0.235, 0.26, moss) * k; o[2] = lerp(0.17, 0.11, moss) * k;
  });
  const r = rng(77);
  const leaves = ['#6b4a22', '#7c5626', '#4f4a20', '#8b5c28', '#3a4620', '#5a3c1c', '#2e3a1b'];
  for (let i = 0; i < 520; i++) {
    const x = r() * S, y = r() * S, a = r() * Math.PI, w = 5 + r() * 8, h = w * (0.35 + r() * 0.25);
    const col = leaves[Math.floor(r() * leaves.length)], al = 0.55 + r() * 0.4;
    wrapDraw(ctx, S, x, y, 16, (px, py) => {
      ctx.save(); ctx.translate(px, py); ctx.rotate(a); ctx.globalAlpha = al;
      ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(0, 0, w, h, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(-w, 0); ctx.lineTo(w, 0); ctx.stroke();
      ctx.restore();
    });
  }
  for (let i = 0; i < 70; i++) { // ramitas
    const x = r() * S, y = r() * S, a = r() * Math.PI * 2, l = 10 + r() * 26;
    wrapDraw(ctx, S, x, y, 40, (px, py) => {
      ctx.strokeStyle = 'rgba(30,22,14,0.8)'; ctx.lineWidth = 1 + r() * 1.5;
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); ctx.stroke();
    });
  }
  return c;
}

function barkCanvas() {
  const c = mk(256, 512);
  pixels(c, (u, v, o) => {
    let rd = 1 - Math.abs(2 * fbm(u * 10, v * 5, 10, 5, 4, 3) - 1);
    rd = rd * rd;
    const fine = fbm(u * 40, v * 16, 40, 16, 3, 9);
    const moss = sstep(0.55, 0.72, fbm(u * 3, v * 4, 3, 4, 3, 41));
    const k = 0.35 + 0.85 * rd * (0.6 + 0.8 * fine);
    o[0] = lerp(0.42, 0.2, moss) * k; o[1] = lerp(0.33, 0.33, moss) * k; o[2] = lerp(0.25, 0.14, moss) * k;
  });
  return c;
}

function rockCanvas() {
  const c = mk(256);
  const ctx = pixels(c, (u, v, o) => {
    const n = fbm(u * 5, v * 5, 5, 5, 5, 61);
    const g = fbm(u * 40, v * 40, 40, 40, 2, 7);
    const moss = sstep(0.56, 0.7, fbm(u * 3, v * 3, 3, 3, 3, 91));
    const k = 0.45 + 0.9 * n * (0.7 + 0.6 * g);
    o[0] = lerp(0.42, 0.2, moss) * k; o[1] = lerp(0.43, 0.34, moss) * k; o[2] = lerp(0.42, 0.16, moss) * k;
  });
  const r = rng(5);
  ctx.strokeStyle = 'rgba(8,8,8,0.6)';
  for (let i = 0; i < 7; i++) { // grietas
    let x = r() * 256, y = r() * 256;
    ctx.lineWidth = 0.8 + r(); ctx.beginPath(); ctx.moveTo(x, y);
    for (let j = 0; j < 7; j++) { x += (r() - 0.5) * 40; y += (r() - 0.5) * 40; ctx.lineTo(x, y); }
    ctx.stroke();
  }
  return c;
}

// Sillares / losas: filas de bloques irregulares con juntas y musgo.
function bricksCanvas(rows, minW, maxW, seed, tint) {
  const S = 512, c = mk(S);
  const ctx = pixels(c, (u, v, o) => {
    const n = fbm(u * 8, v * 8, 8, 8, 5, seed);
    const g = fbm(u * 64, v * 64, 64, 64, 2, seed + 3);
    const k = 0.5 + 0.8 * n * (0.7 + 0.6 * g);
    o[0] = tint[0] * k; o[1] = tint[1] * k; o[2] = tint[2] * k;
  });
  const r = rng(seed);
  const rh = S / rows;
  for (let j = 0; j < rows; j++) {
    const ws = []; let sum = 0;
    while (sum < S) { const w = minW + r() * (maxW - minW); ws.push(w); sum += w; }
    const sc = S / sum, off = r() * 120, y = j * rh;
    let x = -off;
    for (const w0 of ws) {
      const w = w0 * sc, sh = r();
      for (const ox of [0, S]) {
        ctx.fillStyle = sh > 0.5 ? `rgba(255,255,255,${(sh - 0.5) * 0.16})` : `rgba(0,0,0,${(0.5 - sh) * 0.5})`;
        ctx.fillRect(x + ox, y, w, rh);
        ctx.strokeStyle = 'rgba(6,8,6,0.9)'; ctx.lineWidth = 5;
        ctx.strokeRect(x + ox, y, w, rh);
        ctx.strokeStyle = 'rgba(255,255,255,0.06)'; ctx.lineWidth = 1.5;
        ctx.strokeRect(x + ox + 4.5, y + 4.5, w - 9, rh - 9);
      }
      x += w;
    }
  }
  for (let i = 0; i < 46; i++) { // musgo en las juntas
    const x = r() * S, y = Math.round(r() * rows) * rh + (r() - 0.5) * 14, rad = 10 + r() * 26;
    wrapDraw(ctx, S, x, y, rad, (px, py) => {
      const gr = ctx.createRadialGradient(px, py, 0, px, py, rad);
      gr.addColorStop(0, 'rgba(46,78,38,0.55)'); gr.addColorStop(1, 'rgba(46,78,38,0)');
      ctx.fillStyle = gr; ctx.fillRect(px - rad, py - rad, rad * 2, rad * 2);
    });
  }
  return c;
}

function woodCanvas() {
  const W = 256, H = 512, c = mk(W, H);
  const pw = 64, r = rng(8), tints = [0, 1, 2, 3].map(() => 0.8 + r() * 0.4);
  pixels(c, (u, v, o) => {
    const x = u * W, p = Math.floor(x / pw), fx = (x % pw) / pw;
    const grain = vnoise(u * 60 + p * 7.3, v * 5, 60, 5, 13) * 0.6 + vnoise(u * 120, v * 9, 120, 9, 2) * 0.4;
    const knot = sstep(0.8, 0.95, fbm(u * 4, v * 6, 4, 6, 3, 50 + p));
    const edge = sstep(0, 0.07, fx) * sstep(1, 0.93, fx);
    const k = (0.45 + 0.75 * grain) * tints[p] * (0.25 + 0.75 * edge) * (1 - 0.5 * knot);
    o[0] = 0.5 * k; o[1] = 0.335 * k; o[2] = 0.2 * k;
  });
  return c;
}

// ── Follaje (con transparencia) ──────────────────────────────────────────────
function leafCardCanvas() {
  const S = 256, c = mk(S), ctx = c.getContext('2d'), r = rng(21);
  for (let i = 0; i < 150; i++) {
    const a = r() * Math.PI * 2, d = Math.pow(r(), 0.65) * 112;
    const x = S / 2 + Math.cos(a) * d, y = S / 2 + Math.sin(a) * d;
    const t = i / 150, l = 13 + r() * 13;
    const g = 46 + t * 54 + r() * 20;
    ctx.save(); ctx.translate(x, y); ctx.rotate(r() * Math.PI * 2);
    ctx.fillStyle = `rgb(${Math.round(g * 0.42)},${Math.round(g)},${Math.round(g * 0.4)})`;
    ctx.beginPath(); ctx.moveTo(-l, 0); ctx.quadraticCurveTo(0, -l * 0.55, l, 0); ctx.quadraticCurveTo(0, l * 0.55, -l, 0); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-l, 0); ctx.lineTo(l, 0); ctx.stroke();
    ctx.restore();
  }
  return c;
}

function fernCanvas() {
  const S = 256, c = mk(S), ctx = c.getContext('2d'), r = rng(31);
  const frond = (ang, len, shade) => {
    ctx.save(); ctx.translate(S / 2, S - 4); ctx.rotate(ang);
    const bend = (r() - 0.5) * 0.5;
    for (let i = 0; i <= 26; i++) {
      const t = i / 26, y = -t * len, x = Math.sin(t * 2.2) * bend * len * 0.3;
      const w = Math.sin(Math.PI * Math.pow(t, 0.7)) * len * 0.2 + 2;
      const g = shade * (0.75 + 0.5 * t);
      ctx.strokeStyle = `rgb(${Math.round(g * 0.5)},${Math.round(g)},${Math.round(g * 0.42)})`;
      ctx.lineWidth = 3.4;
      ctx.beginPath(); ctx.moveTo(x - w, y - w * 0.45); ctx.lineTo(x, y); ctx.lineTo(x + w, y - w * 0.45); ctx.stroke();
    }
    ctx.strokeStyle = `rgb(30,${Math.round(shade * 0.7)},28)`; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.sin(2.2) * bend * len * 0.3, -len); ctx.stroke();
    ctx.restore();
  };
  [-1.05, -0.62, -0.25, 0.12, 0.5, 0.95].forEach((a, i) => frond(a + (r() - 0.5) * 0.15, 150 + r() * 80, 84 + i * 9));
  return c;
}

function grassCanvas() {
  const S = 128, c = mk(S), ctx = c.getContext('2d'), r = rng(44);
  for (let i = 0; i < 26; i++) {
    const x = 20 + r() * 88, h = 50 + r() * 70, lean = (r() - 0.5) * 60, g = 62 + r() * 60;
    ctx.strokeStyle = `rgb(${Math.round(g * 0.5)},${Math.round(g)},${Math.round(g * 0.38)})`;
    ctx.lineWidth = 2 + r() * 2.5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, S); ctx.quadraticCurveTo(x + lean * 0.2, S - h * 0.6, x + lean, S - h); ctx.stroke();
  }
  return c;
}

// ── Partículas y luz ─────────────────────────────────────────────────────────
function puffCanvas() {
  const S = 128, c = mk(S), ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,0.62)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.2)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
  return c;
}

function fogCanvas() {
  const c = mk(256);
  pixels(c, (u, v, o) => {
    const n = fbm(u * 4, v * 4, 4, 4, 5, 123);
    o[0] = o[1] = o[2] = 1; o[3] = sstep(0.36, 0.78, n);
  });
  return c;
}

function rayCanvas() {
  const c = mk(64, 256);
  pixels(c, (u, v, o) => {
    const bell = Math.pow(Math.sin(Math.PI * u), 2.2);
    const streak = 0.55 + 0.45 * vnoise(u * 9, 0, 9, 1, 4);
    o[0] = o[1] = o[2] = 1; o[3] = bell * streak * sstep(0, 0.2, v) * sstep(1, 0.45, v);
  });
  return c;
}

function flameCanvas() {
  const c = mk(64, 128), ctx = c.getContext('2d');
  ctx.translate(32, 84); ctx.scale(1, 2.1);
  const g = ctx.createRadialGradient(0, 4, 0, 0, 0, 26);
  g.addColorStop(0, 'rgba(255,250,225,1)'); g.addColorStop(0.22, 'rgba(255,214,120,0.95)');
  g.addColorStop(0.55, 'rgba(255,128,40,0.42)'); g.addColorStop(1, 'rgba(255,80,10,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 27, 0, Math.PI * 2); ctx.fill();
  return c;
}

function boltCanvas() {
  const c = mk(128, 512), ctx = c.getContext('2d'), r = rng(404);
  ctx.strokeStyle = '#dfe9ff'; ctx.shadowColor = '#9fc0ff'; ctx.shadowBlur = 14; ctx.lineCap = 'round';
  const bolt = (x, y, len, w) => {
    ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x, y);
    for (let i = 0; i < len; i++) {
      x += (r() - 0.5) * 30; y += 14 + r() * 22; ctx.lineTo(x, y);
      if (w > 1.5 && r() < 0.16) { ctx.stroke(); bolt(x, y, 5, w * 0.5); ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x, y); }
    }
    ctx.stroke();
  };
  bolt(64, 4, 20, 3.2);
  return c;
}

// ── Piezas con dibujo: mural, piedra grabada, letrero, tapa del tronco ───────
function muralCanvas(order) {
  const W = 1024, H = 384, c = mk(W, H), ctx = c.getContext('2d');
  ctx.strokeStyle = 'rgba(214,170,96,0.5)'; ctx.lineWidth = 3; ctx.strokeRect(26, 26, W - 52, H - 52);
  const gold = '#f1c877', nums = ['I', 'II', 'III', 'IV'];
  order.forEach((g, i) => {
    const cx = 152 + i * 240;
    drawGlyph(ctx, g, cx - 84, 62, 168, gold, 0.12, 0.055);
    ctx.fillStyle = gold; ctx.font = '600 44px Georgia, serif'; ctx.textAlign = 'center';
    ctx.shadowColor = gold; ctx.shadowBlur = 10;
    ctx.fillText(nums[i], cx, 322);
    ctx.shadowBlur = 0;
    if (i < 3) { // flecha hacia el siguiente
      ctx.strokeStyle = 'rgba(241,200,119,0.75)'; ctx.lineWidth = 4; ctx.lineCap = 'round';
      const ax = cx + 120;
      ctx.beginPath(); ctx.moveTo(ax - 20, 146); ctx.lineTo(ax + 20, 146); ctx.moveTo(ax + 8, 134); ctx.lineTo(ax + 20, 146); ctx.lineTo(ax + 8, 158); ctx.stroke();
    }
  });
  return c;
}

function tabletCanvas(glyphs) {
  const S = 512, c = mk(S), ctx = c.getContext('2d');
  const col = '#9ff5df';
  ctx.fillStyle = col; ctx.textAlign = 'center'; ctx.shadowColor = col; ctx.shadowBlur = 12;
  ctx.font = '600 42px Georgia, serif';
  ctx.fillText('TRES MARCAS', S / 2, 86);
  ctx.fillText('GUARDA EL BOSQUE', S / 2, 138);
  ctx.shadowBlur = 0;
  glyphs.forEach((g, i) => drawGlyph(ctx, g, 52 + i * 144, 186, 120, col, 0.12, 0.06));
  ctx.font = 'italic 30px Georgia, serif'; ctx.shadowBlur = 8;
  ctx.fillText('Sigue a las que danzan', S / 2, 388);
  ctx.fillText('y despierta al guardián', S / 2, 430);
  return c;
}

function signCanvas(text) {
  const W = 512, H = 128, c = mk(W, H), ctx = c.getContext('2d');
  const wood = woodCanvas();
  ctx.save(); ctx.translate(0, H); ctx.rotate(-Math.PI / 2); ctx.drawImage(wood, 0, 0, H, W); ctx.restore();
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.lineWidth = 8; ctx.strokeRect(4, 4, W - 8, H - 8);
  ctx.font = '700 40px Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(0,0,0,0.8)'; ctx.fillText(text, W / 2 + 2, H / 2 + 4);
  ctx.fillStyle = '#e6bf78'; ctx.shadowColor = '#e6bf78'; ctx.shadowBlur = 8; ctx.fillText(text, W / 2, H / 2 + 1);
  return c;
}

function ringsCanvas() {
  const S = 256, c = mk(S), ctx = c.getContext('2d');
  ctx.fillStyle = '#4a3523'; ctx.fillRect(0, 0, S, S);
  const r = rng(12);
  for (let i = 0; i < 26; i++) {
    ctx.strokeStyle = `rgba(${20 + r() * 30},${12 + r() * 20},8,${0.35 + r() * 0.4})`;
    ctx.lineWidth = 1 + r() * 2.5;
    ctx.beginPath(); ctx.ellipse(S / 2 + (r() - 0.5) * 5, S / 2 + (r() - 0.5) * 5, 5 + i * 4.8, 5 + i * 4.6, 0, 0, Math.PI * 2); ctx.stroke();
  }
  return c;
}

// ── Punto de entrada ─────────────────────────────────────────────────────────
export function buildTextures(CONFIG, step) {
  const T = {};
  const stages = [
    () => { const c = groundCanvas(); T.ground = toTex(c, { aniso: 8 }); T.groundN = normalFrom(c, 3); },
    () => { const c = barkCanvas(); T.bark = toTex(c); T.barkN = normalFrom(c, 5); },
    () => { const c = bricksCanvas(8, 86, 170, 201, [0.4, 0.41, 0.39]); T.wall = toTex(c); T.wallN = normalFrom(c, 4); },
    () => { const c = bricksCanvas(4, 110, 200, 305, [0.38, 0.35, 0.31]); T.floor = toTex(c, { aniso: 8 }); T.floorN = normalFrom(c, 3.5); },
    () => { const c = rockCanvas(); T.rock = toTex(c); T.rockN = normalFrom(c, 4); },
    () => { const c = woodCanvas(); T.wood = toTex(c); T.woodN = normalFrom(c, 3); },
    () => {
      T.leaf = toTex(leafCardCanvas(), { repeat: false });
      T.fern = toTex(fernCanvas(), { repeat: false });
      T.grass = toTex(grassCanvas(), { repeat: false });
      T.puff = toTex(puffCanvas(), { repeat: false });
      T.fog = toTex(fogCanvas(), { aniso: 1 });
      T.ray = toTex(rayCanvas(), { repeat: false });
      T.flame = toTex(flameCanvas(), { repeat: false });
      T.bolt = toTex(boltCanvas(), { repeat: false });
      T.rings = toTex(ringsCanvas(), { repeat: false });
    },
    () => {
      T.glyph = {}; T.glyphCanvas = {};
      for (const g of Object.keys(GLYPHS)) {
        T.glyphCanvas[g] = glyphCanvas(g);
        T.glyph[g] = toTex(T.glyphCanvas[g], { repeat: false });
      }
      T.mural = toTex(muralCanvas(CONFIG.puzzles.sequence.order.map(
        (id) => CONFIG.puzzles.sequence.pedestals.find((p) => p.id === id).glyph)), { repeat: false, aniso: 8 });
      T.tablet = toTex(tabletCanvas(CONFIG.puzzles.runes.symbols.map((s) => s.glyph)), { repeat: false, aniso: 8 });
      T.sign = toTex(signCanvas(CONFIG.meta.title), { repeat: false, aniso: 8 });
    },
  ];
  return { T, stages };
}
