// This file draws broken glass on the floor, seen from above.
// Pixels here are floor pixels. Each cell draws only the pixels inside its own bounds.
import { mulberry32 } from '../rng.js';
import { C } from './flight.js';
import { hash3, mixHex } from './spread.js';

/** `through` is how much of the ground under it each part of a shard takes on, 0 to 1. */
export const GLASS_LOOK = { seed: 97637, area: 452, big: 7, bigMin: 8, bigMax: 15.5, smallMax: 4, width: 0.5, spread: 7.5, visible: 276,
  glint: 0.35, edge: '#7dafb3', fill: '#97908f', glare: '#f1eccb', dark: '#5f7f88',
  through: { fill: 0.5, edge: 0.3, dark: 1, glare: 0 } };
/** The look of glass in a cell that trash has filled. `mix` goes from 0, all the trash under the glass, to 1, all of it on top. */
export const FILLED_GLASS_LOOK = { ...GLASS_LOOK, mix: 0.4 };

/** The shards of cell (cx, cy), each a list of its pixels in floor pixels, back to front. */
function pile(cx, cy, look) {
  const rnd = mulberry32(hash3(cx, cy, look.seed));
  const gauss = () => (rnd() + rnd() + rnd() - 1.5) * 1.4;
  const out = [], x0 = cx * C, y0 = cy * C, seen = new Set();
  let left = look.area;
  for (let k = 0; (left > 0 || seen.size < look.visible) && k < 5000; k++) {
    const big = k < look.big;
    const L = big ? look.bigMin + rnd() * (look.bigMax - look.bigMin) : 1 + rnd() * (look.smallMax - 1);
    const r = look.spread * (big ? 1.4 : 1);
    const mx = cx * C + C / 2 + gauss() * r, my = cy * C + C / 2 + gauss() * r;
    const a = rnd() * Math.PI, dx = Math.cos(a), dy = Math.sin(a), w = Math.max(0.6, L * look.width);
    const corners = [[mx + dx * L / 2, my + dy * L / 2],
      [mx - dx * L / 2 - dy * w * (0.4 + rnd() * 0.6), my - dy * L / 2 + dx * w * (0.4 + rnd() * 0.6)],
      [mx - dx * L / 2 + dy * w * rnd() * 0.8, my - dy * L / 2 - dx * w * rnd() * 0.8]];
    const xs = corners.map(p => p[0]), ys = corners.map(p => p[1]), px = [];
    for (let y = Math.floor(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)); y++)
      for (let x = Math.floor(Math.min(...xs)); x <= Math.ceil(Math.max(...xs)); x++)
        if (inside(corners, x + 0.5, y + 0.5)) px.push([x, y]);
    if (!px.length) px.push([Math.round(mx), Math.round(my)]);
    out.push(px);
    left -= px.length;
    for (const [x, y] of px) if (x >= x0 && x < x0 + C && y >= y0 && y < y0 + C) seen.add(x * 100003 + y);
  }
  return out;
}
const inside = (poly, x, y) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};

/** The shards of the pile cell (cx, cy) drops, back to front, each a list of [x, y, colour, part, height] in floor
 *  pixels, `part` a colour key of `look` and `height` the shard's own, 0 to 1. `has(x, y)` says whether a cell is glass. */
export function glassShards(cx, cy, has, look) {
  const rnd = mulberry32(hash3(cx, cy, look.seed + 1)), rndHeight = mulberry32(hash3(cx, cy, look.seed + 2));
  return pile(cx, cy, look).map(shard => {
    const own = new Set(shard.map(([x, y]) => x * 100003 + y));
    const at = (x, y) => own.has(x * 100003 + y);
    const lit = rnd() < look.glint, height = rndHeight(), out = [];
    for (const [x, y] of shard) {
      if (!has(Math.floor(x / C), Math.floor(y / C))) continue;
      let part = 'fill';
      if (!at(x - 1, y) || !at(x, y - 1)) part = lit ? 'glare' : 'edge';
      else if (!at(x + 1, y) || !at(x, y + 1)) part = 'dark';
      if (shard.length <= 2) part = lit ? 'glare' : 'edge';
      out.push([x, y, look[part], part, height]);
    }
    return out;
  });
}

/** The pixels of `px` that no later one covers. */
const topmost = px => [...new Map(px.map(p => [p[0] * 100003 + p[1], p])).values()];

/** Those of the shard pixels `px` from `glassShards`, back to front, that show over the ground, in the colours they show.
 *  `below(x, y)` is the ground at each, as [colour, the height of the scrap of trash there or undefined]. */
export const seenOver = (px, below, look) => topmost(px).flatMap(([x, y, c, part, height]) => {
  const [under, scrap] = below(x, y);
  return scrap !== undefined && scrap + look.mix > height + 1 - look.mix ? []
    : [[x, y, mixHex(c, under, look.through[part]), part, height]];
});

/** The pixels of the glass in cell (cx, cy), as `glassShards` gives them but within the cell. `below`, when given,
 *  is the ground as `seenOver` reads it. */
export function glassCell(cx, cy, has, look, below = null) {
  const x0 = cx * C, y0 = cy * C, shards = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++)
    if (has(cx + dx, cy + dy))
      shards.push(...glassShards(cx + dx, cy + dy, has, look).flat());
  const px = [];
  for (const [x, y, ...rest] of below ? seenOver(shards, below, look) : topmost(shards))
    if (x >= x0 && x < x0 + C && y >= y0 && y < y0 + C) px.push([x - x0, y - y0, ...rest]);
  return px;
}
