import flowers from './flowers.webp';
import { between, dimensions, travel } from './motion';

// Crop bounds in a 520-unit square. Each specimen has a slightly different silhouette.
const bounds = [
  [1, 11, 128, 121],
  [130, 10, 129, 124],
  [260, 14, 129, 118],
  [389, 10, 130, 123],
  [0, 137, 130, 125],
  [131, 136, 128, 126],
  [260, 136, 130, 126],
  [391, 135, 128, 128],
  [18, 263, 101, 127],
  [139, 268, 113, 122],
  [269, 264, 117, 126],
  [391, 268, 125, 123],
  [3, 395, 123, 116],
  [130, 393, 129, 116],
  [261, 393, 129, 120],
  [401, 394, 111, 124],
];
const pick = (values) => values[Math.floor(Math.random() * values.length)];
const blooms = [0, 1, 2, 6, 5, 0, 1, 3, 5, 6, 4, 2, 7];
const greens = [8, 8, 9, 10];
const loose = [8, 9, 10, 12, 12, 13, 13, 14, 15];

function canvas(w, h) {
  const node = document.createElement('canvas');
  node.width = Math.ceil(w);
  node.height = Math.ceil(h);
  return node;
}
function cutout(photo, [x, y, w, h]) {
  const ratio = photo.naturalWidth / 520;
  const side = Math.ceil(Math.max(w, h) * ratio * 1.17);
  const tile = canvas(side, side);
  const ctx = tile.getContext('2d');
  ctx.shadowColor = 'rgba(42,21,9,.48)';
  ctx.shadowBlur = side * 0.045;
  ctx.shadowOffsetY = side * 0.035;
  ctx.drawImage(
    photo,
    x * ratio,
    y * ratio,
    w * ratio,
    h * ratio,
    (side - w * ratio) / 2,
    (side - h * ratio) / 2,
    w * ratio,
    h * ratio,
  );
  return tile;
}

let sprites, cached, loading;
export function warmCurtain() {
  if (sprites || loading) return;
  const photo = new Image();
  loading = true;
  photo.decoding = 'async';
  photo.onload = () => {
    try {
      sprites = bounds.map((box) => cutout(photo, box));
      prepareCurtain();
    } catch {
      cached = null;
    } finally {
      loading = false;
    }
  };
  photo.onerror = () => {
    loading = false;
  };
  photo.src = flowers;
}

// Paint hundreds of interlocking flowers once per viewport, not once per frame.
function weave(w, { pitch, core, rim, height, scale }) {
  const band = canvas(w * scale, height * scale);
  band.className = 'flower-band';
  const ctx = band.getContext('2d');
  ctx.scale(band.width / w, band.height / height);
  const draw = (id, x, y, d) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(between(0, Math.PI * 2));
    ctx.scale(1, between(0.84, 1));
    ctx.drawImage(sprites[id], -d / 2, -d / 2, d, d);
    ctx.restore();
  };
  // Opaque underplanting prevents subpixel seams between transparent cutouts.
  ctx.fillStyle = '#243721';
  ctx.fillRect(0, rim, w, core);
  const rows = Math.ceil(core / pitch);
  const columns = Math.ceil(w / pitch);
  const heads = [];
  const accents = [];
  for (let row = 0; row <= rows; row++) {
    for (let col = -1; col <= columns; col++) {
      const x = ((col + (row % 2) * 0.5 + between(-0.21, 0.21)) * w) / columns;
      const y =
        rim +
        (row * core) / rows +
        pitch * (between(-0.24, 0.24) + 0.23 * Math.sin((x / pitch) * 1.56 + row * 0.6));
      draw(pick(greens), x, y, 2.02 * pitch);
      heads.push({ x, y, depth: Math.random() });
    }
  }
  // Stagger depth independently of row order so there are no visible horizontal seams.
  for (const { x, y, depth } of heads.sort((a, b) => a.depth - b.depth)) {
    if (Math.random() < 0.55) draw(pick(greens), x + pitch * 0.59, y - pitch * 0.22, pitch * between(1, 1.62));
    const d = pitch * between(1.54, 2.18) * (1 - 0.24 * depth);
    // Keep the burgundy roses as individual accents among the pale heads.
    let id = pick(blooms);
    if (id === 3) {
      if (accents.some((a) => Math.hypot(x - a.x, y - a.y) < pitch * 2.45)) id = pick([0, 1, 5, 6]);
      else accents.push({ x, y });
    }
    draw(id, x, y, d);
    if (Math.random() < 0.22)
      draw(pick([11, 11, 7, 15]), x + pitch * 0.47, y + pitch * 0.45, pitch * between(0.49, 0.99));
  }
  band.style.height = height + 'px';
  return band;
}

export function prepareCurtain() {
  const w = innerWidth,
    h = innerHeight;
  if (!sprites || !w || !h) return null;
  if (cached?.w === w && cached.h === h) return cached;
  const dims = dimensions(w, h);
  cached = { w, h, ...dims, band: weave(w, dims) };
  return cached;
}

export function mountCurtain({ w, h, pitch, band, height, rim }) {
  const layer = document.createElement('div');
  layer.className = 'floral-transition';
  layer.dataset.motion = 'cascade';
  layer.setAttribute('aria-hidden', 'true');
  layer.setAttribute('inert', '');
  layer.append(band);
  // Separate foreground blooms and loose leaves continue ahead of and behind the dense core.
  const count = Math.min(64, Math.ceil(w / pitch) * 4 + 12);
  const front = Array.from({ length: count }, (_, i) => {
    const flower = i % 3 === 0 || i % 5 === 1;
    const id = flower ? pick([0, 1, 2, 5, 6, 7, 11]) : pick(loose);
    const size = pitch * (flower ? between(0.85, 1.78) : between(0.29, id < 11 ? 1.23 : 0.67));
    const tile = canvas(size * 1.35, size * 1.35);
    tile.getContext('2d').drawImage(sprites[id], 0, 0, tile.width, tile.height);
    tile.style.width = tile.style.height = size + 'px';
    layer.append(tile);
    const side = i % 2;
    const edge = between(size * 0.72, Math.max(size * 0.72, rim * 0.97));
    const y = i % 5 < 2 ? between(rim, height - rim) : side ? edge : height - edge;
    return {
      tile,
      size,
      x: between(0, w),
      y,
      tilt: between(0, 6.28),
      spin: between(-1, 1) * (flower ? 1.05 : 3.1),
      drift: between(-0.62, 0.62) * pitch,
      speed: between(0.93, 1.15),
      flower,
    };
  });
  const paint = (t) => {
    const progress = travel(t);
    const top = (h + height) * progress - height;
    band.style.transform = 'translate3d(0,' + top + 'px,0)';
    for (const p of front) {
      const angle = p.tilt + p.spin * t;
      const x = p.x + p.drift * Math.sin(t * 4 + p.tilt) - p.size / 2;
      const speedOffset = (p.speed - 1) * h * Math.sin((t - 0.5) * Math.PI * 2);
      const y = top + p.y + speedOffset - p.size / 2;
      const depth = p.flower ? 1 : 0.45 + 0.55 * Math.abs(Math.cos(angle));
      p.tile.style.transform =
        'translate3d(' + x + 'px,' + y + 'px,0) rotate(' + angle + 'rad) scaleY(' + depth + ')';
    }
  };
  paint(0);
  document.body.append(layer);
  return { paint, layer };
}
