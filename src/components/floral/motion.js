const sections = new Set(['/', '/services', '/store', '/projects', '/about', '/account']);
const path = (value) => value.replace(/\/+$/, '') || '/';
const publicPage = (p) =>
  sections.has(p) || /^\/store\/[^/]+$/.test(p) || p === '/certification' || p === '/request-quote';
export function motionBetween(from, to) {
  const a = path(from),
    b = path(to);
  if (a === b || !publicPage(a) || !publicPage(b)) return null;
  return sections.has(a) && sections.has(b) ? 'cascade' : 'breeze';
}

export const duration = { cascade: 1060, breeze: 340 };
export const between = (lo, hi) => lo + Math.random() * (hi - lo);

// The opaque core is taller than the viewport. Its two ragged edges and
// loose petals travel outside that interval, even in landscape orientation.
export function dimensions(w, h) {
  const pitch = Math.min(h * 0.18, Math.max(42, Math.sqrt(w * h) / 9.4));
  const core = Math.ceil(h * 1.36);
  const rim = Math.ceil(Math.max(h * 0.27, pitch * 1.85));
  const height = core + 2 * rim;
  const scale = Math.min(1.55, Math.sqrt(2600000 / (w * height)));
  return { pitch, core, rim, height, scale };
}

// Ease through the middle without ever stopping or reversing.
export const travel = (t) => t + 0.042 * Math.sin(t * 2 * Math.PI);

export function particles(w, h) {
  const size = Math.min(174, Math.max(87, Math.sqrt(w * h) * 0.138));
  return Array.from({ length: 11 }, (_, i) => ({
    id: [4, 5, 5, 6, 4, 7, 8, 5][Math.floor(Math.random() * 8)],
    x: i / 11,
    y: between(0.11, 0.91),
    size: size * between(0.17, 0.32),
    tilt: between(0, 6.28),
    turn: between(-3.3, 3.3),
    depth: between(0.62, 1),
  })).sort((a, b) => a.size - b.size);
}
const smooth = (x) => x * x * (3 - 2 * x);
export function render(ctx, sprites, items, w, h, t, rtl) {
  ctx.clearRect(0, 0, w, h);
  const fade = smooth(Math.min(1, t * 6)) * smooth(Math.min(1, (1 - t) * 5));
  for (const p of items) {
    const x = (p.x + (t - 0.5) * 0.77 * (rtl ? -1 : 1)) * w;
    const y = p.y * h + Math.sin(p.tilt + t * 3.6) * h * 0.064;
    const s = p.size * (0.89 + 0.2 * t);
    if (x < -s || x > w + s) continue;
    ctx.save();
    ctx.globalAlpha = fade * 0.72;
    ctx.translate(x, y);
    ctx.rotate(p.tilt + p.turn * t);
    ctx.scale(p.depth, 0.28 + 0.72 * Math.abs(Math.cos(p.tilt + t * 4.4)));
    ctx.drawImage(sprites[p.id], -s / 2, -s / 2, s, s);
    ctx.restore();
  }
}

export function reveal(old) {
  if (!old) return;
  if (!old.animate) return old.remove();
  old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: duration.breeze * 0.65, fill: 'both' });
}
