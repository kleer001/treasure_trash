// The trash that lies on a board, and the part of it that lies soaked in the water it filled.
import { mulberry32 } from '../rng.js';
import { drawTrash, ORDER, settle } from './pile.js';
import { BAYER, hash, spreadPiles } from './spread.js';
import { soaked, WATER } from './water.js';

/** Returns the pieces of the piles on `cells`, as `{ cx, cy, i, p, wet, height }`: `p` is piece `i` of cell (cx, cy)'s
 *  pile, `wet` whether it lies in a filled cell, and `height` its own, 0 to 1. `kind(x, y)` is 'filled', 'trash', 'floor'
 *  or anything else. `S` holds the Trash Spread page's settings. */
export function layTrash(T, S, { C, W, H, cells, kind }) {
  const piles = spreadPiles(T, 'edges', S.edges, { C, W, H, cells, isTrash: (x, y) => ['trash', 'filled'].includes(kind(x, y)), seed: S.seed, hues: S.hues });
  for (const [k, pile] of piles) {
    const [cx, cy] = k.split(',').map(Number), floor = kind(cx, cy) === 'trash';
    piles.set(k, settle(T, pile, (x, y) => {
      const at = kind(Math.floor((cx * C + x) / C), Math.floor((cy * C + y) / C));
      return floor ? !['trash', 'floor'].includes(at) : at !== 'filled';
    }));
  }
  return cells.flatMap(([x, y]) => (piles.get(`${x},${y}`)?.pieces ?? []).map((p, i) =>
    ({ cx: x, cy: y, i, p, wet: kind(x, y) === 'filled', height: mulberry32(hash(x, y, i, 23))() })));
}

/** Returns the pixels of the pieces `list` that lie in the filled `cells`, each `soak(q)` of the way soaked, as
 *  [x, y, colour, height] in px from the board's top-left. A shadow has the height of the highest piece that casts it. */
export function wetPixels(T, STYLE, { C, wrap, cells }, list, soak = () => 1) {
  const drawn = new Map();
  drawTrash({ fillStyle: null, fillRect(x, y) { drawn.set(`${x},${y}`, [x, y, this.fillStyle]); } }, T, STYLE, { C, wrap, cells }, list);
  const order = wrap === 'cell' ? cells.flatMap(([x, y]) => list.filter(q => q.cx === x && q.cy === y))
    : [...list].sort((a, b) => ORDER[a.p.layer] - ORDER[b.p.layer]);
  const owner = new Map();
  for (const q of order) { const s = T.sprite(q.p.name, q.p.alt, q.p.turn); for (const [x, y] of s.px) owner.set(`${q.cx * C + q.p.x + x},${q.cy * C + q.p.y + y}`, q); }
  const casts = (x, y) => Math.max(...[-1, 0, 1].flatMap(b => [-1, 0, 1].map(a => owner.get(`${x + a},${y + b}`)?.height ?? 0)));
  return [...drawn.values()].map(([x, y, col]) => {
    const q = owner.get(`${x},${y}`);
    if (!q) return [x, y, WATER.EDGE, casts(x, y)];
    const u = soak(q);
    return [x, y, u >= 1 || u * 16 > BAYER[(y & 3) * 4 + (x & 3)] + 0.5 ? soaked(col) : col, q.height];
  });
}
