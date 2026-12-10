// The filing cabinet is cleaned by hand from the Blender model's views.
//   k ink, B top, b top's near edge, S carcase, F drawer front, f its lit top, g gap,
//   i inside of the drawer, E drawer rim, Q rail lit, q rail, P pull lit, p pull
import { drawingOf } from './pile.js';
const PALETTE = { k: '#19152b', B: '#473f53', b: '#5a5068', S: '#352e3e', F: '#50657c', f: '#6984a1', g: '#262440', i: '#211d33', E: '#80b3b7', Q: '#9da6ad', q: '#797f85', P: '#dbd8b4', p: '#a9a78b' };
// `front` and `side` are the body's width in px facing down/up and facing left/right; `outD` is how far in px the top
// drawer comes out toward you, and `depthD` how long its box looks from the rim to the front;
// `outS` and `depthS` are the same two facing left or right.
export const CABINET_LOOK = { front: 24, side: 24, outD: 32, depthD: 10, outS: 21, depthS: 17 };

const D = [
    '.kkkkkkkkkkkk.',
    'kBBBBBBBBBBBBk',
    'kBBBBBBBBBBBBk',
    'kBBBBBBBBBBBBk',
    'kBBBBBBBBBBBBk',
    'kBBBBBBBBBBBBk',
    'kBBBBBBBBBBBBk',
    'kbbbbbbbbbbbbk',
    'kSSSSSSSSSSSSk',
    'kSffffffffffSk',
    'kSFFFFFFFFFFSk',
    'kSFFFFppFFFFSk',
    'kSFFFPPPPFFFSk',
    'kSFFFFFFFFFFSk',
    'kSFFFFFFFFFFSk',
    'kSFFFFFFFFFFSk',
    'kSggggggggggSk',
    'kSffffffffffSk',
    'kSFFFFFFFFFFSk',
    'kSFFFFppFFFFSk',
    'kSFFFPPPPFFFSk',
    'kSFFFFFFFFFFSk',
    'kSFFFFFFFFFFSk',
    'kSFFFFFFFFFFSk',
    'kSSSSSSSSSSSSk',
    '.kggggggggggk.',
    '..kkkkkkkkkk..',
];
const U = [
    '.kkkkkkkkkkkk.',
    'kBBBBBBBBBBBBk',
    'kBBBBBBBBBBBBk',
    'kBBBBBBBBBBBBk',
    'kBBBBBBBBBBBBk',
    'kBBBBBBBBBBBBk',
    'kBBBBBBBBBBBBk',
    'kbbbbbbbbbbbbk',
    'kBSSSSSSSSSSSk',
    'kBSSSSSSSSSSSk',
    'kBSSSSSSSSSSSk',
    'kBSSSSSSSSSSSk',
    'kBSSSSSSSSSSSk',
    'kBSSSSSSSSSSSk',
    'kBSSSSSSSSSSSk',
    'kBSSSSSSSSSSSk',
    'kBSSSSSSSSSSSk',
    'kBSSSSSSSSSSSk',
    'kBSSSSSSSSSSSk',
    'kBSSSSSSSSSSSk',
    'kBSSSSSSSSSSSk',
    'kBSSSSSSSSSSSk',
    'kBSSSSSSSSSSSk',
    'kBSSSSSSSSSSSk',
    'kSSSSSSSSSSSSk',
    '.kggggggggggk.',
    '..kkkkkkkkkk..',
];
const R = [
    '.kkkkkkkkkkkkkkkk...',
    'kBBBBBBBBBBBBBBBBk..',
    'kBBBBBBBBBBBBBBBBk..',
    'kBBBBBBBBBBBBBBBBk..',
    'kBBBBBBBBBBBBBBBBk..',
    'kBBBBBBBBBBBBBBBBk..',
    'kbbbbbbbbbbbbbbbbk..',
    'kSSSSSSSSSSSSSSSSfk.',
    'kSSSSSSSSSSSSSSSSFk.',
    'kSSSSSSSSSSSSSSSSFPk',
    'kSSSSSSSSSSSSSSSSFpk',
    'kSSSSSSSSSSSSSSSSFk.',
    'kSSSSSSSSSSSSSSSSFk.',
    'kSSSSSSSSSSSSSSSSFk.',
    'kSSSSSSSSSSSSSSSSgk.',
    'kSSSSSSSSSSSSSSSSfk.',
    'kSSSSSSSSSSSSSSSSFk.',
    'kSSSSSSSSSSSSSSSSFPk',
    'kSSSSSSSSSSSSSSSSFpk',
    'kSSSSSSSSSSSSSSSSFk.',
    'kSSSSSSSSSSSSSSSSFk.',
    'kSSSSSSSSSSSSSSSSFk.',
    'kSSSSSSSSSSSSSSSSFk.',
    '.kggggggggggggggkk..',
    '..kkkkkkkkkkkkkk....',
];
const RO = [
    '.kkkkkkkkkkkkkkkk.........................',
    'kBBBBBBBBBBBBBBBBk........................',
    'kBBBBBBBBBBBBBBBBk........................',
    'kBBBBBBBBBBBBBBBBk........................',
    'kBBBBBBBBBBBBBBBBk.......kkkkkkkkkkkkkkk..',
    'kBBBBBBBBBBBBBBBBk......kEEEEEEEEEEEEEEfk.',
    'kbbbbbbbbbbbbbbbbk.kkkkkkEiiiiiiiiiiiiEFk.',
    'kSSSSSSSSSSSSSSSSgkqqqqqqEiiiiiiiiiiiiEFk.',
    'kSSSSSSSSSSSSSSSSgkkkkkkkEiiiiiiiiiiiiEFPk',
    'kSSSSSSSSSSSSSSSSgk.....kEEEEEEEEEEEEEEFpk',
    'kSSSSSSSSSSSSSSSSgkkkkkkkSSSSSSSSSSSSSSFk.',
    'kSSSSSSSSSSSSSSSSgkQQQQQQQQQSSSSSSSSSSSFk.',
    'kSSSSSSSSSSSSSSSSgkkkkkkkSSSSSSSSSSSSSSFk.',
    'kSSSSSSSSSSSSSSSSgk.....kSSSSSSSSSSSSSSFk.',
    'kSSSSSSSSSSSSSSSSgk......kkkkkkkkkkkkkkk..',
    'kSSSSSSSSSSSSSSSSfk.......................',
    'kSSSSSSSSSSSSSSSSFk.......................',
    'kSSSSSSSSSSSSSSSSFPk......................',
    'kSSSSSSSSSSSSSSSSFpk......................',
    'kSSSSSSSSSSSSSSSSFk.......................',
    'kSSSSSSSSSSSSSSSSFk.......................',
    'kSSSSSSSSSSSSSSSSFk.......................',
    'kSSSSSSSSSSSSSSSSFk.......................',
    '.kggggggggggggggkk........................',
    '..kkkkkkkkkkkkkk..........................',
];
const UO = [
  '.kkkkkkkkkkkkkkkkkkkkkk.',
  'kffffffffffffffffffffffk',
  'kFFFFFFFFFFFFFFFFFFFFFFk',
  'kFFFFFFFFFFFFFFFFFFFFFFk',
  'kFEiiiiiiiiiiiiiiiiiiEFk',
  'kQEiiiiiiiiiiiiiiiiiiEqk',
  'kQEiiiiiiiiiiiiiiiiiiEqk',
  'kQEiiiiiiiiiiiiiiiiiiEqk',
  'kQEiiiiiiiiiiiiiiiiiiEqk',
  'kQEiiiiiiiiiiiiiiiiiiEqk',
  'kQEiiiiiiiiiiiiiiiiiiEqk',
  'kQEiiiiiiiiiiiiiiiiiiEqk',
  'kQEggggggggggggggggggEqk',
  'kQEEEEEEEEEEEEEEEEEEEEqk',
  'kQEEEEEEEEEEEEEEEEEEEEqk',
  'kQkkkkkkkkkkkkkkkkkkkkqk',
  'kQk..................kqk',
  'kQk..................kqk',
  'kQk..................kqk',
  'kQSSSSSSSSSSSSSSSSSSSkqk',
  'kBBBBBBBBBBBBBBBBBBBBBBk',
  'kBBBBBBBBBBBBBBBBBBBBBBk',
  'kBBBBBBBBBBBBBBBBBBBBBBk',
  'kBBBBBBBBBBBBBBBBBBBBBBk',
  'kBBBBBBBBBBBBBBBBBBBBBBk',
  'kBBBBBBBBBBBBBBBBBBBBBBk',
  'kbbbbbbbbbbbbbbbbbbbbbbk',
  'kBSSSSSSSSSSSSSSSSSSSSSk',
  'kBSSSSSSSSSSSSSSSSSSSSSk',
  'kBSSSSSSSSSSSSSSSSSSSSSk',
  'kBSSSSSSSSSSSSSSSSSSSSSk',
  'kBSSSSSSSSSSSSSSSSSSSSSk',
  'kBSSSSSSSSSSSSSSSSSSSSSk',
  'kBSSSSSSSSSSSSSSSSSSSSSk',
  'kBSSSSSSSSSSSSSSSSSSSSSk',
  'kBSSSSSSSSSSSSSSSSSSSSSk',
  'kBSSSSSSSSSSSSSSSSSSSSSk',
  'kBSSSSSSSSSSSSSSSSSSSSSk',
  'kBSSSSSSSSSSSSSSSSSSSSSk',
  'kBSSSSSSSSSSSSSSSSSSSSSk',
  'kBSSSSSSSSSSSSSSSSSSSSSk',
  'kBSSSSSSSSSSSSSSSSSSSSSk',
  'kBSSSSSSSSSSSSSSSSSSSSSk',
  'kSSSSSSSSSSSSSSSSSSSSSSk',
  '.kggggggggggggggggggggk.',
  '..kkkkkkkkkkkkkkkkkkkk..',
];

const widen = (rows, at, n) => rows.map(r => (n < 0 ? r.slice(0, at) + r.slice(at - n) : r.slice(0, at) + r[at].repeat(n) + r.slice(at)));
// A front or back view grows on both sides of the pulls, so they stay in the middle.
const wider = (rows, n) => widen(widen(rows, 10, Math.floor(n / 2)), 3, Math.ceil(n / 2));
const mirror = v => ({ ...v, mid: v.rows[0].length - 1 - v.mid, rows: v.rows.map(r => [...r].reverse().join('')) });

const FRONT = ['kffffffffffffk', 'kFFFFFFFFFFFFk', 'kFFFFFppFFFFFk', 'kFFFFPPPPFFFFk', 'kFFFFFFFFFFFFk', 'kFFFFFFFFFFFFk', 'kFFFFFFFFFFFFk'];
const ARMS = 'kQk........kqk';
const lay = (rows, y, r) => { rows[y] = [...r].map((c, x) => (c === '.' ? (rows[y] ?? '.'.repeat(r.length))[x] : c)).join(''); };

function frontOpen(out, depth) {
  const rows = D.map((r, y) => (y >= 9 && y <= 15 ? 'kSggggggggggSk' : r));
  const box = ['kQEEEEEEEEEEQk', ...Array(depth - 2).fill('kQEiiiiiiiiEQk'), 'kqEiiiiiiiiEqk'];
  const back = 9 + out - depth;
  if (back < 12) throw new Error(`frontOpen: a drawer out ${out} px is too short for a box ${depth} px deep`);
  for (let y = 12; y < back; y++) lay(rows, y, ARMS);
  [...box, ...FRONT, '.kkkkkkkkkkkk.'].forEach((r, k) => lay(rows, back + k, r));
  return rows;
}
function sideOpen(out, depth, ns) {
  const box = widen(RO, 32, depth - 16);
  return widen(widen(box, 20, Math.max(-4, out - 22 - (depth - 16))), 8, ns);
}

/** Every view for a look: { closed, open }, each by the facing of the drawers. */
export function cabinetViews(look) {
  // `mid` is the body's centre column, a half when its width is even.
  const nf = look.front - 14, ns = look.side - 18, mid = (look.front - 1) / 2;
  const side = rows => ({ mid: 8.5 + ns / 2, foot: rows.length - 1, rows });
  const closed = { d: { mid, foot: D.length - 2, rows: wider(D, nf) }, u: { mid, foot: U.length - 1, rows: wider(U, nf) },
    r: side(widen(R, 8, ns)) };
  const open = { d: { mid, foot: D.length - 2, rows: wider(frontOpen(look.outD, look.depthD), nf) },
    u: { mid: (UO[0].length - 1) / 2, foot: UO.length - 1, rows: UO },
    r: side(sideOpen(look.outS, look.depthS, ns)) };
  closed.l = mirror(closed.r); open.l = mirror(open.r);
  return { closed, open };
}

// `ax` is the column of the body's centre.
const sprite = ({ mid, foot, rows }) => ({ ax: Math.ceil(mid), foot, ...drawingOf(rows, PALETTE) });
/** The indices of the px of open sprite `o` that closed sprite `c` does not cover when their feet and centres meet. */
const outside = (o, c) => {
  const body = new Set(c.px.map(([x, y]) => `${x - c.ax},${y - c.foot}`));
  return new Set(o.px.flatMap(([x, y], i) => (body.has(`${x - o.ax},${y - o.foot}`) ? [] : [i])));
};
/** The sprites for a look, closed and open, by the facing of the drawers: { ax, foot, w, h, px: [x, y, colour] }.
 *  `foot` is the row the carcase stands on. An open sprite also has `raised`: `at`, the indices in `px` of the
 *  drawer, which stands clear of the floor, and `lift`, how many px over the floor its underside is. */
export function cabinetSprites(look) {
  const v = cabinetViews(look);
  const out = Object.fromEntries(['closed', 'open'].map(k => [k, Object.fromEntries([...'udlr'].map(f => [f, sprite(v[k][f])]))]));
  const at = Object.fromEntries([...'udlr'].map(f => [f, outside(out.open[f], out.closed[f])]));
  const low = (s, keep) => Math.max(...s.px.filter((_, i) => keep(i)).map(p => p[1]));
  // The side view shows the drawer at its true height over the floor.
  const lift = low(out.open.r, i => !at.r.has(i)) - low(out.open.r, i => at.r.has(i));
  for (const f of 'udlr') out.open[f].raised = { at: at[f], lift };
  return out;
}
const SPRITES = cabinetSprites(CABINET_LOOK);
export const CABINET = SPRITES.closed;
export const CABINET_OPEN = SPRITES.open;

/** The way the drawer comes out in the picture, by its facing. */
const OUT = { d: [0, 1], u: [0, -1], r: [1, 0], l: [-1, 0] };
/** The first row of the slot the top drawer slides into, toward you. */
const SLOT = 9;
const along = (s, [vx, vy]) => idx => (s.px[idx][0] - s.ax) * vx + (s.px[idx][1] - s.foot) * vy;
/** How far in px the drawer moves between shut and fully out, by facing. Toward you it is the look's `outD`, the
 *  move that puts the front back on its slot; the other ways it is how far the drawer stands past the shut cabinet. */
const TRAVEL = Object.fromEntries([...'udlr'].map(f => {
  if (f === 'd') return [f, CABINET_LOOK.outD];
  const o = CABINET_OPEN[f], c = CABINET[f];
  const far = (s, idx) => Math.max(...idx.map(along(s, OUT[f])));
  return [f, far(o, [...o.raised.at]) - far(c, c.px.map((_, i) => i))];
}));

/** The cabinet facing `face` with its drawer `out` of its way out: 0 is shut, 1 fully out, and past 1 or under 0
 *  it is the drawer over-running a stop. The sprite is built as `CABINET_OPEN`'s is. Toward you the drawer stands in
 *  front of the cabinet and draws over it below the slot; every other way the cabinet hides what is still inside. */
export function drawerSprite(face, out) {
  const back = Math.round((1 - out) * TRAVEL[face]);
  if (back === 0) return CABINET_OPEN[face];
  if (back === TRAVEL[face]) return CABINET[face];
  const o = CABINET_OPEN[face], [vx, vy] = OUT[face], body = [], drawer = [];
  o.px.forEach((p, i) => (o.raised.at.has(i) ? drawer : body).push(p));
  const moved = drawer.map(([x, y, c]) => [x - vx * back, y - vy * back, c]).filter(([, y]) => face !== 'd' || y >= SLOT);
  const px = face === 'd' ? [...body, ...moved] : [...moved, ...body];
  const first = face === 'd' ? body.length : 0;
  return { ...o, px, raised: { at: new Set(moved.map((_, i) => first + i)), lift: o.raised.lift } };
}

/** How a stretch between two keys moves, named on the key it arrives at: `line` at one speed, `in` speeding up into
 *  the key (a hard stop there), `out` slowing into it, `smooth` slowing out of the last key and into this one. */
export const EASES = { line: u => u, in: u => u * u, out: u => 1 - (1 - u) ** 2, smooth: u => u * u * (3 - 2 * u) };

/** The drawer's keys, `[frame, value, ease]`, in 60 Hz frames from the blow: the raccoon's slam, or the moment a
 *  rolled thing comes to rest against the cabinet. `out` is how far out the drawer is, 0 shut and 1 fully out;
 *  `jolt` is how many px the cabinet is knocked along the shove. */
export const DRAWER = {
  open: { out: [[0, 0], [4, 1, 'line'], [6, 0.92, 'out'], [9, 1, 'smooth']],
    jolt: [[0, 0], [1, 1, 'line'], [3, 0, 'out'], [4, 0, 'line'], [5, 1, 'line'], [7, 0, 'out']] },
  shut: { out: [[0, 1], [2, 1, 'line'], [4, 0, 'in']], jolt: [[0, 0], [4, 0, 'line'], [5, 1, 'line'], [7, 0, 'out']] },
};

/** The value of `keys` at frame `f`: the first key's value before it, the last key's after it. */
export function keyAt(keys, f) {
  if (f <= keys[0][0]) return keys[0][1];
  const i = keys.findIndex(k => k[0] >= f);
  if (i < 0) return keys.at(-1)[1];
  const [f0, v0] = keys[i - 1], [f1, v1, ease] = keys[i];
  return v0 + (v1 - v0) * EASES[ease]((f - f0) / (f1 - f0));
}

/** The last frame of the drawer's move named `way` (`open` or `shut`) in `keys`. */
export const drawerEnd = (keys, way) => Math.max(keys[way].out.at(-1)[0], keys[way].jolt.at(-1)[0]);
