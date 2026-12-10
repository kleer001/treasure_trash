// A slick is grease or tar on the floor.
// Each cell draws only its own pixels. The field is in floor pixels, so the pieces meet without a seam.
import { mulberry32 } from '../rng.js';
import { C } from './flight.js';
import { hash3, N4 } from './spread.js';

export const LOOKS = {
  grease: { seed: 94902, lobes: 5, size: 5.5, lump: 0.6, fill: 1.6, shine: 0.55, sheen: 0.32, band: 4.5,
    body: '#4a3f2e', edge: '#2e2619', glint: '#f6efc9', hues: ['#6a4e63', '#4f6a4c', '#4c5a7a'] },
  tar: { seed: 12207, lobes: 4, size: 5.5, lump: 0.25, fill: 1.6, shine: 0.55, sheen: 0.18, band: 5,
    body: '#1d1a22', edge: '#0d0b10', glint: '#b9c6d6', hues: ['#2f2638', '#22302c', '#232b3c'] },
};

// The noise is value noise, so the outline wobbles in lumps rather than in single pixels.
const noise = (x, y, seed) => {
  const ix = Math.floor(x / 4), iy = Math.floor(y / 4), fx = x / 4 - ix, fy = y / 4 - iy;
  const n = (a, b) => hash3(ix + a, iy + b, seed) / 4294967296;
  const top = n(0, 0) + (n(1, 0) - n(0, 0)) * fx, bot = n(0, 1) + (n(1, 1) - n(0, 1)) * fx;
  return top + (bot - top) * fy;
};

/** The lobes of cell (cx, cy): [x, y, r] in floor pixels. */
function lobes(cx, cy, has, look) {
  const rnd = mulberry32(hash3(cx, cy, look.seed));
  const out = [], m = Math.min(look.size, C / 2 - 1);
  for (let k = 0; k < look.lobes; k++)
    out.push([cx * C + m + rnd() * (C - 2 * m), cy * C + m + rnd() * (C - 2 * m), look.size * (0.6 + rnd() * 0.6)]);
  if (has(cx + 1, cy)) out.push([(cx + 1) * C, cy * C + C / 2 + (rnd() - 0.5) * 6, look.size]);
  if (has(cx, cy + 1)) out.push([cx * C + C / 2 + (rnd() - 0.5) * 6, (cy + 1) * C, look.size]);
  return out;
}

/** Returns whether floor pixel (x, y) is in the slick of cell (cx, cy). The test covers pixels in that cell and the cells around it.
 *  `has(x, y)` says whether a cell holds the same slick. */
export function slickShape(cx, cy, has, look) {
  const near = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++)
    if (has(cx + dx, cy + dy)) near.push(...lobes(cx + dx, cy + dy, has, look));
  const field = (x, y) => {
    if (!has(Math.floor(x / C), Math.floor(y / C))) return 0;
    let f = 0;
    for (const [lx, ly, r] of near) f += (r * r) / ((x + 0.5 - lx) ** 2 + (y + 0.5 - ly) ** 2 + 1);
    return f * (1 + look.lump * (noise(x, y, look.seed) - 0.5) * 2);
  };
  const memo = new Map();
  return (x, y) => {
    const k = x * 100003 + y;
    if (!memo.has(k)) memo.set(k, field(x, y) >= look.fill);
    return memo.get(k);
  };
}

/** Returns the pixels of the slick in cell (cx, cy), as [x, y, colour] within the cell. `has(x, y)` says
 *  whether a cell holds the same slick. `[ox, oy]` moves the sheen's pattern, in floor pixels. */
export function slickCell(cx, cy, has, look, [ox, oy] = [0, 0]) {
  const on = slickShape(cx, cy, has, look), x0 = cx * C, y0 = cy * C;
  const px = [];
  for (let y = y0; y < y0 + C; y++) for (let x = x0; x < x0 + C; x++) {
    if (!on(x, y)) continue;
    let c = look.body;
    if (!on(x - 1, y) || !on(x + 1, y) || !on(x, y - 1) || !on(x, y + 1)) c = look.edge;
    else if ((!on(x - 2, y) || !on(x, y - 2)) && noise(x * 2, y * 2, look.seed + 7) < look.shine) c = look.glint;
    else {
      const s = Math.sin(((x - ox) * 0.8 + (y - oy) * 0.45) / look.band + noise(x - ox, y - oy, look.seed + 3) * 4);
      if (Math.abs(s) < look.sheen) c = look.hues[Math.floor((x + y) / 3) % look.hues.length];
    }
    px.push([x - x0, y - y0, c]);
  }
  return px;
}

/** How far the furthest of the board px `px` lies from the board point `at`, in px. */
export const reachOf = (px, at) => Math.max(...px.map(([x, y]) => Math.hypot(x + 0.5 - at[0], y + 0.5 - at[1])));

/** Returns the board px of `px` within `r` px of the board point `at`. One whose neighbour in the same
 *  cell (`mine(x, y)`) was cut away is drawn `edge`. */
export function cutRound(px, at, r, edge, mine) {
  const near = px.filter(([x, y]) => Math.hypot(x + 0.5 - at[0], y + 0.5 - at[1]) <= r);
  const inside = new Set(near.map(([x, y]) => `${x},${y}`));
  return near.map(([x, y, c]) => [x, y, N4.some(([a, b]) => mine(x + a, y + b) && !inside.has(`${x + a},${y + b}`)) ? edge : c]);
}
