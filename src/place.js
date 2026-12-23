// The level editor's hands on a board: pick a thing up, set it down, turn it, paint the ground and
// change the board's size. Board in, board out, with no screen. A call leaves the board that it was
// given as it was, and answers with a new board, or null when the change does not fit.
import {
  NONE, GLASS, GREASE, TAR, TIRE_H, TIRE_V, DIRS, DRY,
  MAG_U, MAG_D, MAG_L, MAG_R, MAGN_U, MAGN_D, MAGN_L, MAGN_R,
  CABC_U, CABC_D, CABC_L, CABC_R, CABO_U, CABO_D, CABO_L, CABO_R,
  cloneState, inGrid, cell, isCart, isMultiCell, isOccupiable, isVacant, canStand, racAt, pieceCells,
  cartCells, freeId, letGo, lift, put, vacate, dropOutOf, bodyLands, mkStep, arrives, leaves, terrainOf,
  layGlass, liftGlass, pour, layLiquid, hasLiquid, takeLiquid, settleAtRest,
} from './rules.js';
import { BODY_LANE, rasterOrder } from './lanes.js';

/** Each round of codes, in the order a quarter turn clockwise takes them. */
const ROUNDS = [[MAG_U, MAG_R, MAG_D, MAG_L], [MAGN_U, MAGN_R, MAGN_D, MAGN_L],
  [CABC_U, CABC_R, CABC_D, CABC_L], [CABO_U, CABO_R, CABO_D, CABO_L], [TIRE_H, TIRE_V]];
const QUARTER = new Map(ROUNDS.flatMap(r => r.map((o, i) => [o, r[(i + 1) % r.length]])));
const cw = ([dx, dy]) => [-dy, dx];
const DIR_AT = Object.fromEntries(Object.entries(DIRS).map(([d, v]) => [String(v), d]));
const cwDir = d => DIR_AT[String(cw(DIRS[d]))];

const floor = () => ({ wall: false, exit: false, water: false, o: NONE });

/** A board of floor, `cols` × `rows`, with no raccoon and no exit. */
export const emptyBoard = (cols, rows) =>
  ({ cols, rows, rac: null, cells: Array.from({ length: rows }, () => Array.from({ length: cols }, floor)) });

const offsetsFrom = (cells, [x, y]) => cells.map(([cx, cy]) => [cx - x, cy - y]);
const cellsAt = (offsets, [x, y]) => offsets.map(([dx, dy]) => [x + dx, y + dy]);

/**
 * A thing as a press takes it off one cell, the cell pressed. `cells` are offsets from that cell.
 *   { kind: 'raccoon' } | { kind: 'exit' } | { kind: 'glass' } | { kind: 'oneway', dir }
 *   { kind: 'loose', o } | { kind: 'body', o, cells } | { kind: 'cart', cells, loads }
 * A cart's `loads[i]` is the occupant code on `cells[i]`.
 */

/**
 * Takes the top thing off cell `at`. `cart` takes the skateboard of the cell, with its load.
 * Answers `{ board, thing }`, or null when there is nothing to take.
 */
export function pickUp(s, at, { cart = false } = {}) {
  if (!inGrid(s, ...at)) return null;
  const board = cloneState(s), c = cell(board, ...at);
  const took = thing => ({ board, thing });
  const lifted = own => { letGo(board, own); return lift(board, own); };
  if (cart || (isCart(c) && c.o === NONE)) {
    if (!isCart(c)) return null;
    const own = cartCells(board, c.cart);
    return took({ kind: 'cart', cells: offsetsFrom(own, at), loads: lifted(own).map(w => w.o) });
  }
  if (racAt(board, ...at)) { board.rac = null; return took({ kind: 'raccoon' }); }
  if (isMultiCell(c.o)) {
    const own = pieceCells(board, c.pid);
    return took({ kind: 'body', o: lifted(own)[0].o, cells: offsetsFrom(own, at) });
  }
  if (c.o !== NONE) {
    const o = c.o;
    letGo(board, [at]);
    vacate(c);
    return took({ kind: 'loose', o });
  }
  if (c.oneway !== undefined) { const dir = c.oneway; c.oneway = undefined; return took({ kind: 'oneway', dir }); }
  if (c.ter === GLASS) { liftGlass(c); return took({ kind: 'glass' }); }
  if (c.exit) { c.exit = false; return took({ kind: 'exit' }); }
  return null;
}

/**
 * Sets `thing` down with its pressed cell on `at`, as if swept into place: it goes down whole, and
 * the ground takes what it takes. A raccoon or an exit takes the place of the one the board has.
 * Answers `{ board, step }`, where `step` says what arrived and what the ground took, as a step of
 * `explain` says it; or null when the thing does not fit.
 */
export function setDown(s, thing, at) {
  if (!inGrid(s, ...at)) return null;
  const board = cloneState(s), step = mkStep(), c = cell(board, ...at);
  const done = () => ({ board, step });
  switch (thing.kind) {
    case 'raccoon':
      if (!canStand(board, ...at)) return null;
      board.rac = { x: at[0], y: at[1] };
      return done();
    case 'exit':
      if (!isOccupiable(board, ...at) || terrainOf(c) !== DRY || c.grate || c.oneway !== undefined) return null;
      for (const row of board.cells) for (const d of row) d.exit = false;
      c.exit = true;
      return done();
    case 'glass':
      if (c.wall || c.exit || c.grate || c.ter === GLASS || racAt(board, ...at)) return null;
      layGlass(c);
      return done();
    case 'oneway':
      if (c.wall || c.exit || c.oneway !== undefined) return null;
      c.oneway = thing.dir;
      return done();
    case 'loose':
      if (isCart(c) && c.o === NONE) { c.o = thing.o; return done(); }
      if (!isVacant(board, at)) return null;
      dropOutOf(board, null, at, thing.o, 'set down', step);
      return done();
    case 'body': {
      const own = cellsAt(thing.cells, at);
      if (!own.every(p => isVacant(board, p))) return null;
      const pid = freeId(board, 'pid'), cells = rasterOrder(own);
      const { takes, swallowed } = bodyLands(board, own, own.map(() => thing.o), 'set down');
      step.spawned.push(arrives({ lane: BODY_LANE, ref: pid, o: thing.o, cells }));
      if (swallowed) step.gone.push(leaves({ lane: BODY_LANE, ref: pid, o: thing.o, cells, ...takes[0] }));
      else put(board, own, own.map(() => ({ o: thing.o, pid })), 0, 0);
      return done();
    }
    case 'cart': {
      const own = cellsAt(thing.cells, at);
      if (!own.every(p => isVacant(board, p))) return null;
      const cart = freeId(board, 'cart');
      put(board, own, thing.loads.map(o => ({ o, cart })), 0, 0);
      return done();
    }
  }
  throw new Error(`setDown: no such kind of thing: ${thing.kind}`);
}

/** `thing` a quarter turn clockwise about its pressed cell, or null when turning it changes nothing. */
function turned(thing) {
  const o = QUARTER.get(thing.o);
  switch (thing.kind) {
    case 'oneway': return { ...thing, dir: cwDir(thing.dir) };
    case 'loose': return o === undefined ? null : { ...thing, o };
    case 'body': return { ...thing, o: o ?? thing.o, cells: thing.cells.map(cw) };
    case 'cart': return { ...thing, cells: thing.cells.map(cw), loads: thing.loads.map(l => QUARTER.get(l) ?? l) };
    default: return null;
  }
}

/**
 * Turns the top thing of cell `at` a quarter clockwise about that cell. Answers as `setDown` does,
 * with `before`, the board without the thing, `was`, the thing, and `now`, the thing turned.
 */
export function turn(s, at) {
  const up = pickUp(s, at), now = up && turned(up.thing), down = now && setDown(up.board, now, at);
  return down ? { ...down, before: up.board, was: up.thing, now } : null;
}

/** The grounds a stroke lays, by name: whether a cell has it, and how it is laid and taken off. */
const GROUNDS = {
  wall: {
    on: c => c.wall,
    lay: c => Object.assign(c, floor(),
      { wall: true, bridge: false, ter: undefined, glassIn: undefined, grate: false, oneway: undefined }),
    off: c => { c.wall = false; },
  },
  water: {
    on: c => c.water || c.bridge,
    lay: c => {
      c.wall = false; c.grate = false; c.bridge = false;
      if (c.ter !== GLASS) c.ter = undefined;
      pour(c);
    },
    off: c => { c.water = false; c.bridge = false; },
  },
  grease: { on: c => hasLiquid(c, GREASE), lay: c => { c.wall = false; layLiquid(c, GREASE); }, off: c => takeLiquid(c, GREASE) },
  tar: { on: c => hasLiquid(c, TAR), lay: c => { c.wall = false; layLiquid(c, TAR); }, off: c => takeLiquid(c, TAR) },
  grate: {
    on: c => c.grate === true,
    lay: c => { c.wall = false; c.water = false; c.bridge = false; c.ter = undefined; c.glassIn = undefined; c.grate = true; },
    off: c => { c.grate = false; },
  },
};
// Bare floor: every ground taken off. It has no `off`, so a stroke of it never wipes.
const BARE = {
  on: c => Object.values(GROUNDS).every(g => !g.on(c)),
  lay: c => { for (const g of Object.values(GROUNDS)) if (g.on(c)) g.off(c); },
};
const { wall, ...laid } = GROUNDS;
const PAINTS = { wall, floor: BARE, ...laid, erase: BARE };
export const PAINT_NAMES = Object.keys(PAINTS);

export const hasPaint = (s, at, name) => PAINTS[name].on(cell(s, ...at));
/** Whether a stroke of paint `name` that starts on cell `at` takes that paint off. */
export const wipesAt = (s, at, name) => !!PAINTS[name].off && hasPaint(s, at, name);

/** Lays the paint `name` on cell `at`, where no thing stands. */
export function paint(s, at, name) {
  if (!inGrid(s, ...at)) return null;
  if (hasPaint(s, at, name) || !(cell(s, ...at).wall || isVacant(s, at))) return null;
  const board = cloneState(s);
  PAINTS[name].lay(cell(board, ...at));
  return board;
}

/** Takes the paint `name` off cell `at`. */
export function wipe(s, at, name) {
  if (!inGrid(s, ...at) || !hasPaint(s, at, name)) return null;
  const board = cloneState(s);
  PAINTS[name].off(cell(board, ...at));
  return board;
}

/**
 * Adds a line of floor to side `side` ('top', 'bottom', 'left' or 'right') when `by` is 1, and takes
 * the line on that side away when `by` is -1, with every thing that stands on it.
 */
export function resize(s, side, by) {
  const across = side === 'left' || side === 'right';
  const cols = s.cols + (across ? by : 0), rows = s.rows + (across ? 0 : by);
  if (cols < 1 || rows < 1) return null;
  let board = s;
  if (by < 0) {
    const x = side === 'right' ? s.cols - 1 : 0, y = side === 'bottom' ? s.rows - 1 : 0;
    const line = across ? Array.from({ length: s.rows }, (_, i) => [x, i]) : Array.from({ length: s.cols }, (_, i) => [i, y]);
    for (const p of line) for (let up; (up = pickUp(board, p));) board = up.board;
  }
  const ox = side === 'left' ? by : 0, oy = side === 'top' ? by : 0;
  return {
    cols, rows, rac: board.rac && { x: board.rac.x + ox, y: board.rac.y + oy },
    cells: Array.from({ length: rows }, (_, y) => Array.from({ length: cols }, (_, x) =>
      (inGrid(board, x - ox, y - oy) ? { ...cell(board, x - ox, y - oy) } : floor()))),
  };
}

/** The board once its magnets have pulled; null when they never settle. */
export const settled = s => settleAtRest(cloneState(s));
