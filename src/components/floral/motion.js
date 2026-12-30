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

export const duration = { cascade: 780, breeze: 340 };
const between = (lo, hi) => lo + Math.random() * (hi - lo);
const wave = (x) => 0.059 * Math.sin(x * 5.7 + 0.25);
export function particles(w, h, full) {
  const size = Math.min(174, Math.max(87, Math.sqrt(w * h) * 0.138));
  const columns = Math.min(18, Math.ceil(w / (size * 0.7)));
  const list = [];
  function add(x, y, id, scale) {
    list.push({
      id,
      x,
      y,
      size: size * scale,
      speed: between(0.85, 1.15),
      tilt: between(0, 6.28),
      turn: between(-1, 1) * (id < 4 ? 1.05 : 3.3),
      drift: between(-0.58, 0.58),
      depth: between(0.62, 1),
    });
  }
  const pick = () => [4, 5, 5, 6, 4, 7, 8, 5][Math.floor(Math.random() * 8)];
  if (full) {
    // Offset rows along a loose arc rather than covering the screen with a uniform grid.
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col <= columns; col++) {
        const x = (col + (row % 2) * 0.49 + between(-0.19, 0.19)) / columns;
        add(
          x,
          wave(x) + ((row - 1) * size * 0.49) / h + between(-0.048, 0.048),
          Math.floor(Math.random() * 4),
          between(0.74, 1.18),
        );
      }
    }
    for (let i = 0; i < columns * 5; i++) {
      const x = Math.random(),
        id = pick();
      add(x, wave(x) + between(-0.49, 0.49), id, between(0.12, id === 8 ? 0.26 : 0.57));
    }
  } else {
    for (let i = 0; i < 11; i++) add(i / 11, between(0.11, 0.91), pick(), between(0.17, 0.32));
  }
  return list.sort((a, b) => a.size - b.size);
}

const clamp = (v) => Math.min(1, Math.max(0, v));
const smooth = (x) => x * x * (3 - 2 * x);
export function render(ctx, sprites, items, w, h, t, full, rtl, padding) {
  const lead = padding ? 0.5 : -0.5 + 2 * t;
  const fade = smooth(clamp(t * 6)) * smooth(clamp((1 - t) * 5));
  ctx.clearRect(0, -padding, w, h + 2 * padding);
  if (full) {
    // A diffused wash fills the gaps between the front and back petals.
    const y = lead * h;
    const haze = ctx.createLinearGradient(0, y - h * 0.28, 0, y + h * 0.28);
    haze.addColorStop(0, 'rgba(255,245,222,0)');
    haze.addColorStop(0.5, 'rgba(255,235,207,.82)');
    haze.addColorStop(1, 'rgba(255,240,225,0)');
    ctx.globalAlpha = fade;
    ctx.fillStyle = haze;
    ctx.fillRect(0, y - h * 0.28, w, h * 0.56);
  }
  for (const p of items) {
    const flower = p.id < 4;
    const v = lead + p.y + (t - 0.5) * (p.speed - 1);
    const x = full
      ? p.x * w + p.drift * p.size * Math.sin(t * 4 + p.tilt)
      : (p.x + (t - 0.5) * 0.77 * (rtl ? -1 : 1)) * w;
    const y = full ? v * h : p.y * h + Math.sin(p.tilt + t * 3.6) * h * 0.064;
    const s = p.size * (0.89 + 0.2 * t);
    if (y < -padding - s || y > h + padding + s || x < -s || x > w + s) continue;
    ctx.save();
    ctx.globalAlpha = fade * (full ? 0.98 : 0.72);
    ctx.translate(x, y);
    ctx.rotate(p.tilt + p.turn * t);
    const foreshorten = flower
      ? 0.84 + 0.13 * Math.sin(p.tilt + t * 3)
      : 0.28 + 0.72 * Math.abs(Math.cos(p.tilt + t * 4.4));
    ctx.scale(p.depth, foreshorten);
    ctx.drawImage(sprites[p.id], -s / 2, -s / 2, s, s);
    ctx.restore();
  }
}

export function reveal(old, kind) {
  if (!old) return;
  if (!old.animate) {
    old.remove();
    return;
  }
  const ms = duration[kind];
  const play = (node, frames, time = ms) => node.animate(frames, { duration: time, fill: 'both' });
  if (kind === 'cascade') {
    // Move a clipping window down while counter-translating its contents.
    // The previous page stays put and the cut travels behind the blooms.
    const still = document.createElement('div');
    still.append(old.firstChild);
    old.append(still);
    const travel = (sign) =>
      [0, 0, sign * 100, sign * 100].map((v, i) => ({
        offset: [0, 0.25, 0.75, 1][i],
        transform: `translate3d(0,${v}%,0)`,
      }));
    play(still, travel(-1));
    play(old, travel(1));
    play(old, [
      { opacity: 1, offset: 0.56 },
      { opacity: 0, offset: 0.76 },
    ]);
  } else play(old, [{ opacity: 1 }, { opacity: 0 }], ms * 0.65);
}
