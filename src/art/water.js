// The water cell is drawn seen from above.
import { mulberry32 } from '../rng.js';
import { hash, noise, BAYER, N4 } from './spread.js';
import { chooser } from './pile.js';
import { slickShape, slickCell } from './slick.js';
import { clamp } from './timing.js';

const EDGE = '#2b2d55', DEEP = '#244287', MID = '#3169b0', LIGHT = '#7dafb3', SHINE = '#f1eccb';
/** The water's colours: its rim, its shaded edge, its body, its ripples and its brightest glint. */
export const WATER = { EDGE, DEEP, MID, LIGHT, SHINE };
/** A colour setting is a key of `WATER` or a `#rrggbb`. */
export const waterColour = v => WATER[v] ?? v;
const SLUDGE = '#67819e';                     // the packed crossing between its scraps

/** The puddle's look is a slick in the water's colours. */
export const PUDDLE = { seed: 31, lobes: 5, size: 7, lump: 0.25, fill: 1.1, shine: 0.9, sheen: 0.08, band: 4,
  body: MID, edge: EDGE, glint: DEEP, hues: [LIGHT] };

/** Whether cell-local pixel (x, y) of cell (cx, cy) is in its water, and whether it is the rim
 *  where the water meets dry ground. `wet(x, y)` says whether a neighbouring cell is water too. */
export function outline(cx, cy, C, wet) {
  const on = slickShape(cx, cy, wet, PUDDLE), inside = (x, y) => on(cx * C + x, cy * C + y);
  const rim = (x, y) => !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1);
  return { inside, rim };
}

/** The pixels of the puddle in cell (cx, cy), in px from the board's top-left. */
export function puddle(cx, cy, C, wet) {
  return slickCell(cx, cy, wet, PUDDLE).map(([x, y, col]) => [cx * C + x, cy * C + y, col]);
}

const SOAKED = [[0.06, '#262440'], [0.15, '#453d51'], [0.3, '#67819e'], [0.55, LIGHT], [Infinity, '#d6d3b0']];
const SOAKS = new Map();
export function soaked(hex) {
  if (!SOAKS.has(hex)) {
    const lin = [1, 3, 5].map(i => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
    const lum = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
    SOAKS.set(hex, SOAKED.find(([top]) => lum < top)[1]);
  }
  return SOAKS.get(hex);
}

/** Returns the pixels of the crossing that trash has packed water cell (cx, cy) into, in px from the board's top-left,
 *  as [x, y, colour, height]. `height` is the own height of the scrap there, 0 to 1, or undefined. */
function crossing(T, cx, cy, C, wet, bits) {
  const { inside, rim } = outline(cx, cy, C, wet), rnd = mulberry32(hash(cx, cy, 21)), choose = chooser(T, rnd);
  const at = new Map(), rndHeight = mulberry32(hash(cx, cy, 22));
  for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) if (inside(x, y)) at.set(`${x},${y}`, [rim(x, y) ? EDGE : SLUDGE]);
  const side = Math.ceil(Math.sqrt(bits)), step = C / side;
  for (let i = 0; i < bits; i++) {
    const p = choose(rnd() < 0.75 ? 'bit' : 'mid'), s = T.sprite(p.name, p.alt, p.turn), height = rndHeight();
    const x0 = Math.round((i % side + rnd()) * step - s.w / 2), y0 = Math.round((Math.floor(i / side) + rnd()) * step - s.h / 2);
    for (const [px, py, col] of s.px) {
      const k = `${x0 + px},${y0 + py}`;
      if (at.has(k) && !rim(x0 + px, y0 + py)) at.set(k, [soaked(col), height]);
    }
  }
  return [...at].map(([k, seen]) => { const [x, y] = k.split(',').map(Number); return [cx * C + x, cy * C + y, ...seen]; });
}

/** A threshold in [0, 1) at board pixel (x, y): ordered 'dither', soft 'noise' blobs `look.scale`
 *  px across, or 'speckle'. */
const threshold = (look, x, y) => look.pattern === 'dither' ? (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16
  : look.pattern === 'speckle' ? hash(x, y, 41) / 4294967296 : noise(43, x, y, look.scale);

/** How the trash packed into water meets the open water beside it, and `bits`, the scraps packed into each cell. */
export const CROSSING_LOOK = { inside: 3, outside: 4, outlast: 2, curve: 9, pattern: 'speckle', scale: 3, bits: 24 };

/** Returns every pixel of water or crossing cell (cx, cy), as `{ x, y, water, packed, height, owner }` in px from the board's top-left. `water` is its colour as open water. `packed` is its colour where a crossing reaches it, or null, and `height` is as `crossing` gives it. `owner` is the crossing cell that reaches it, or null. `kind(x, y)` is 'water', 'crossing' or dry. */
export function canalCell(T, cx, cy, C, kind, look) {
  const wet = (x, y) => kind(x, y) === 'water' || kind(x, y) === 'crossing';
  const seams = [];
  for (let sy = cy - 1; sy <= cy + 1; sy++) for (let sx = cx - 1; sx <= cx + 1; sx++) if (kind(sx, sy) === 'crossing')
    for (const [dx, dy] of N4) if (kind(sx + dx, sy + dy) === 'water') {
      const x = (sx + (dx > 0)) * C, y = (sy + (dy > 0)) * C;
      seams.push({ cell: [sx, sy], x0: dx ? x : sx * C, x1: dx ? x : (sx + 1) * C, y0: dy ? y : sy * C, y1: dy ? y : (sy + 1) * C });
    }
  const width = look.inside + look.outside;
  /** How surely a pixel `d` px inside a crossing (outside it when negative) is packed. */
  const reach = d => (width ? clamp((d + look.outside) / width, 0, 1) : d > 0 ? 1 : 0) ** (look.curve / 10);
  const own = kind(cx, cy) === 'crossing', open = puddle(cx, cy, C, wet);
  if (!own && !seams.length) return open.map(([x, y, water]) => ({ x, y, water, packed: null, owner: null }));
  const { rim } = outline(cx, cy, C, wet);
  const mat = new Map(crossing(T, cx, cy, C, wet, look.bits).map(([x, y, ...seen]) => [`${x},${y}`, seen]));
  return open.map(([x, y, water]) => {
    let near = Infinity, owner = own ? [cx, cy] : null;
    for (const s of seams) {
      const d = Math.hypot(Math.max(s.x0 - x - 0.5, 0, x + 0.5 - s.x1), Math.max(s.y0 - y - 0.5, 0, y + 0.5 - s.y1));
      if (d < near) { near = d; if (!own) owner = s.cell; }
    }
    const [m, height] = mat.get(`${x},${y}`), d = (own ? near : -near) + (m === SLUDGE ? 0 : look.outlast);
    const packed = rim(x - cx * C, y - cy * C) || !owner ? (own ? m : null) : reach(d) > threshold(look, x, y) ? m : null;
    return { x, y, water, packed, height, owner };
  });
}

/** Returns the pixels `canalCell` gives for each cell of an N×N board, keyed 'x,y'. */
export function canal(T, N, C, kind, look) {
  const px = new Map();
  for (let cy = 0; cy < N; cy++) for (let cx = 0; cx < N; cx++)
    if (kind(cx, cy) === 'water' || kind(cx, cy) === 'crossing')
      for (const p of canalCell(T, cx, cy, C, kind, look)) px.set(`${p.x},${p.y}`, p);
  return px;
}
