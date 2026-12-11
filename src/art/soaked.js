// The cardboard and the sponge are marked by what they met.
// Marks are mixed into the colour under them, so each pixel stays solid.
import { mulberry32 } from '../rng.js';
import { CARDBOARD_ROWS, CARDBOARD_PALETTE } from './cardboard.js';
import { SPONGE_LOOK, SPONGE_PALETTE, spongeRows, spongeAt } from './sponge.js';
import { cellKey, mixHex, soakMarks } from './spread.js';
import { clamp } from './timing.js';
import { C } from './flight.js';
import { LOOKS, slickCell, reachOf, cutRound } from './slick.js';
import { PUDDLE } from './water.js';

/** How many 60 Hz frames each soak takes: the sheet's from the start of its move, the sponge's from
 *  when it lands. */
export const SOAK = { cardboard: 45, sponge: 30 };
/** How far a soak of `len` frames has gone `f` frames from its start, 0 to 1. */
export const soakAt = (len, f) => clamp(f / len, 0, 1);

const MARKS = { soak: 1, edge: '#000000', edgeAmt: 0, count: 0, rmin: 1, rmax: 2, blot: '#000000', blotAmt: 0, ring: 0, specks: 0, speck: '#ffffff' };
export const SOAKED_LOOK = {
  cardboard: {
    water: { ...MARKS, seed: 1, tint: '#6a4430', tintAmt: 0.55, edge: '#5a3a28', edgeAmt: 0.6, count: 4, rmin: 2, rmax: 4, blot: '#5a3a28', blotAmt: 0.85,
      ooze: 0, oozeSize: 2, oozeColour: '#1d1a22', oozeLit: '#3a3644' },
    tar: { ...MARKS, seed: 1, tint: '#2a2228', tintAmt: 0.25, soak: 2, edge: '#1d1a22', edgeAmt: 0.6, count: 3, rmin: 1.5, rmax: 3, blot: '#1d1a22', blotAmt: 0.8,
      specks: 2, speck: '#b9c6d6', ooze: 5, oozeSize: 2, oozeColour: '#1d1a22', oozeLit: '#3a3644' },
    grease: { ...MARKS, seed: 1, tint: '#4a3f2e', tintAmt: 0.2, edge: '#4a3f2e', edgeAmt: 0.35, count: 5, rmin: 1.5, rmax: 3.5, blot: '#4a3f2e', blotAmt: 0.5, ring: 0.3,
      specks: 3, speck: '#f6efc9', ooze: 0, oozeSize: 2, oozeColour: '#2e2619', oozeLit: '#6a5a40' },
  },
  sponge: {
    water: { ...MARKS, seed: 1, tint: '#8a6a1e', tintAmt: 0.35, specks: 2, speck: '#ffffff',
      low: '#6f5a2e', lowH: 5, lowAmt: 0.4, lowJag: 1, coat: 0, coatJag: 1.5, coatColour: '#1d1a22', coatLit: '#3a3644' },
    grease: { ...MARKS, seed: 1, tint: '#4a3f2e', tintAmt: 0.45, count: 4, rmin: 1, rmax: 2.5, blot: '#2e2619', blotAmt: 0.5, specks: 4, speck: '#f6efc9',
      low: '#2e2619', lowH: 4, lowAmt: 0.4, lowJag: 1, coat: 0, coatJag: 1.5, coatColour: '#1d1a22', coatLit: '#3a3644' },
    tar: { ...MARKS, seed: 1, tint: '#1d1a22', tintAmt: 0, soak: 0, edgeAmt: 0.45, count: 4, rmin: 1, rmax: 2, blot: '#1d1a22', blotAmt: 0.7,
      low: '#1d1a22', lowH: 4, lowAmt: 0.4, lowJag: 1, coat: 6, coatJag: 1.5, coatColour: '#1d1a22', coatLit: '#3a3644' },
  },
};

/** Returns `rows` marked to look `L`, as { w, h, px: [x, y, colour] }. `ooze` and `coat` say which of the
 *  outside marks this thing takes. `k` is how far the soaking has gone, 0 to 1; the marks keep their
 *  places at every `k`. */
function marked(rows, palette, L, { ooze = false, coat = false, k = 1 }) {
  const h = rows.length, w = rows[0].length, rand = mulberry32(L.seed);
  const body = (x, y) => x >= 0 && y >= 0 && x < w && y < h && !'.k'.includes(rows[y][x]);
  const { pick, dots: blots, nearEdge } = soakMarks(rand, w, h, body, L);
  const specks = new Set(Array.from({ length: Math.round(L.specks) }, () => cellKey(...pick())));
  const rise = (n, jag) => Array.from({ length: w }, () => (n > 0 ? n + Math.round((rand() - 0.5) * 2 * jag) : 0));
  const low = coat ? rise(L.lowH, L.lowJag) : [], tar = coat ? rise(L.coat, L.coatJag) : [];
  const out = new Map();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const ch = rows[y][x];
    if (ch === '.') continue;
    if (ch === 'k') { out.set(cellKey(x, y), [x, y, palette.k]); continue; }
    let c = mixHex(palette[ch], L.tint, k * L.tintAmt);
    if (nearEdge(x, y)) c = mixHex(c, L.edge, k * L.edgeAmt);
    const up = h - 1 - y;
    if (coat && up < low[x]) c = mixHex(c, L.low, k * L.lowAmt);
    for (const [bx, by, r] of blots) {
      const d = Math.hypot(x + 0.5 - bx, y + 0.5 - by);
      if (d <= r) c = mixHex(c, L.blot, k * Math.min(1, L.blotAmt + (d > r - 1 ? L.ring : 0)));
    }
    if (specks.has(cellKey(x, y))) c = mixHex(c, L.speck, k);
    out.set(cellKey(x, y), [x, y, c]);
  }
  if (coat) for (let x = 0; x < w; x++) for (let up = 0, top = Math.round(k * tar[x]); up < top; up++) {
    const y = h - 1 - up;
    if (out.has(cellKey(x, y))) out.set(cellKey(x, y), [x, y, up === top - 1 ? L.coatLit : L.coatColour]);
  }
  if (ooze && k > 0) for (let n = 0; n < Math.round(L.ooze); n++) {
    const edge = [...out.values()].filter(([x, y]) => rows[y][x] === 'k');
    const [cx, cy] = edge[Math.floor(rand() * edge.length)], r = k * L.oozeSize * (0.6 + rand() * 0.8);
    const blob = [];
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++)
      if (x >= 0 && y >= 0 && x < w && y < h && Math.hypot(x - cx, y - cy) <= r) blob.push([x, y]);
    const inBlob = new Set(blob.map(([x, y]) => cellKey(x, y)));
    for (const [x, y] of blob) out.set(cellKey(x, y), [x, y, inBlob.has(cellKey(x, y - 1)) ? L.oozeColour : L.oozeLit]);
  }
  return { w, h, px: [...out.values()] };
}

/** Returns the sheet, one cell from its top-left corner, marked for `kind`: water, tar or grease. `k` is
 *  how far it has soaked, 0 to 1. */
export const soakedCardboard = (kind, look = SOAKED_LOOK.cardboard[kind], k = 1) => marked(CARDBOARD_ROWS, CARDBOARD_PALETTE, look, { ooze: true, k });
/** Returns the sponge at `size`, its bottom row on the ground, marked for `kind`. `k` is how far it has
 *  soaked, 0 to 1. */
export const soakedSponge = (kind, look = SOAKED_LOOK.sponge[kind], size = SPONGE_LOOK, k = 1) =>
  ({ ...marked(spongeRows(size), SPONGE_PALETTE, look, { coat: true, k }), dx: size.dx, dy: size.dy });

const DRAINS = { water: PUDDLE, grease: LOOKS.grease };
/** Returns the board px of the `kind` slick on cell (cx, cy) with `k` of it gone into the sponge that
 *  stands there, 0 to 1. `has(x, y)` says whether a cell holds the same slick. */
export function drained(kind, cx, cy, has, k) {
  const all = slickCell(cx, cy, has, DRAINS[kind]).map(([x, y, c]) => [cx * C + x, cy * C + y, c]);
  const [ox, oy] = spongeAt(SPONGE_LOOK);
  const at = [cx * C + ox + SPONGE_LOOK.w / 2, cy * C + oy + SPONGE_LOOK.h / 2];
  // What is left at the end lies under the sponge, so the water seen round it drains for the whole soak.
  const hid = Math.min(SPONGE_LOOK.w, SPONGE_LOOK.h) / 2;
  return cutRound(all, at, hid + (reachOf(all, at) - hid) * (1 - k), DRAINS[kind].edge,
    (x, y) => Math.floor(x / C) === cx && Math.floor(y / C) === cy);
}
