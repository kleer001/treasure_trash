// Treasure Trash — the rules. Pure, deterministic, no DOM, no I/O. The game, the solver
// and the verifier all import this module.

import { handleAt, anchorOf, rasterOrder,
         CART_LANE, BODY_LANE, LOOSE_LANE } from './lanes.js';

// Occupant codes. `stateKey` encodes each as one printable character, so the list can grow.
export const NONE = 0, BAG = 1, CAN_FULL = 2, CAN_EMPTY = 3, TRASH = 4,
             // 6 and 35 to 38 are retired.
             BIN = 5, WHEELIE = 7, WHEELIE_EMPTY = 8, JUG = 9, FURNITURE = 10,
             BIN_EMPTY = 11, JUG_EMPTY = 12, SPONGE = 13, CARDBOARD = 14, PANE = 15,
             TIRE_H = 16, TIRE_V = 17, BICYCLE = 18, RUG = 19, CHAIR = 20, BROOM = 21,
             // OPEN and CLOSED are separate codes rather than one code with a flag, so
             // `isMultiCell` can test one code.
             CABC_U = 22, CABC_D = 23, CABC_L = 24, CABC_R = 25,
             CABO_U = 26, CABO_D = 27, CABO_L = 28, CABO_R = 29,
             // Codes are handed out, never renumbered: several predicates read them as ranges, so a
             // code that moves is a board that means something else.
             MAG_U = 31, MAG_D = 32, MAG_L = 33, MAG_R = 34,
             // The magnet with its poles the other way round.
             MAGN_U = 39, MAGN_D = 40, MAGN_L = 41, MAGN_R = 42;

// The one code a cell does not fully describe: two adjacent FURNITURE cells may be one couch
// or two, and only `pid` says which. `stateKey` encodes the partition as well as the codes.
export const isMultiCell = o =>
  o === FURNITURE || o === BICYCLE || o === RUG || (o >= CABO_U && o <= CABO_R);

// A cabinet's facing is baked into its code, so nothing stores it.
export const cabinetFace = o =>
  ({ [CABC_U]: 'u', [CABC_D]: 'd', [CABC_L]: 'l', [CABC_R]: 'r',
     [CABO_U]: 'u', [CABO_D]: 'd', [CABO_L]: 'l', [CABO_R]: 'r' })[o];
export const isCabinetClosed = o => o >= CABC_U && o <= CABC_R;
export const isCabinetOpen = o => o >= CABO_U && o <= CABO_R;

export const MAGNET_REACH = 3;
const MAGNET_FACES = { [MAG_U]: 'u', [MAG_D]: 'd', [MAG_L]: 'l', [MAG_R]: 'r',
  [MAGN_U]: 'u', [MAGN_D]: 'd', [MAGN_L]: 'l', [MAGN_R]: 'r' };
export const magnetFace = o => MAGNET_FACES[o];
export const isMagnet = o => (o >= MAG_U && o <= MAG_R) || (o >= MAGN_U && o <= MAGN_R);
/** The pole of a magnet's left tip, seen from its bend. */
export const magnetLeft = o => (o >= MAGN_U ? 'N' : 'S');

// The renderer takes this whole object rather than a hand-listed subset. A code added here needs
// no second list.
export const OCCUPANTS = {
  NONE, BAG, CAN_FULL, CAN_EMPTY, TRASH, BIN, WHEELIE, WHEELIE_EMPTY, JUG, FURNITURE,
  BIN_EMPTY, JUG_EMPTY, SPONGE, CARDBOARD, PANE, TIRE_H, TIRE_V, BICYCLE, RUG, CHAIR, BROOM,
  CABC_U, CABC_D, CABC_L, CABC_R, CABO_U, CABO_D, CABO_L, CABO_R,
  MAG_U, MAG_D, MAG_L, MAG_R, MAGN_U, MAGN_D, MAGN_L, MAGN_R,
  // The cabinet is the one kind whose drawing needs more than its code, so the questions the
  // renderer has to ask travel with the codes rather than being re-derived over there.
  cabinetFace, isCabinetOpen, magnetFace, magnetLeft,
};

const CAB_OPENS = { [CABC_U]: CABO_U, [CABC_D]: CABO_D, [CABC_L]: CABO_L, [CABC_R]: CABO_R };
const CAB_SHUTS = { [CABO_U]: CABC_U, [CABO_D]: CABC_D, [CABO_L]: CABC_L, [CABO_R]: CABC_R };

// A cabinet's pair needs no field of its own and no lookup: its piece id already says which cells
// are one thing, as it does for a couch.
const cabinetEnds = (s, pid) => {
  const own = pieceCells(s, pid);
  const f = DIRS[cabinetFace(cell(s, ...own[0]).o)];
  const body = own.find(([x, y]) => own.some(([bx, by]) => bx === x + f[0] && by === y + f[1]));
  if (!body) throw new Error(`cabinet ${pid} is not two cells along its facing`);
  return { own, body, draw: [body[0] + f[0], body[1] + f[1]], f };
};

/** An id that no piece on this board uses in field `key`, `'pid'` or `'cart'`. A count is not safe:
 *  a piece minted with an id that another piece holds is welded to it. */
export const freeId = (s, key) => {
  let top = -1;
  for (const row of s.cells) for (const c of row) if (c[key] !== undefined && c[key] > top) top = c[key];
  return top + 1;
};

/**
 * What each piece does as it travels and when a thing that travels stops against it.
 *   rolls   the way it rolls: 'any', 'x', 'y', or along the 'long' or 'short' side of its footprint
 *   struck  what a blow does to it: 'shatters' or 'opens'
 * A skateboard is not an occupant, so its entry is `SKATEBOARD`.
 */
export const MOTION = {
  [WHEELIE]: { rolls: 'any' }, [WHEELIE_EMPTY]: { rolls: 'any' }, [CHAIR]: { rolls: 'any' },
  [TIRE_H]: { rolls: 'x' }, [TIRE_V]: { rolls: 'y' },
  [BICYCLE]: { rolls: 'long' }, [RUG]: { rolls: 'short' },
  [PANE]: { struck: 'shatters' },
  [CABC_U]: { struck: 'opens' }, [CABC_D]: { struck: 'opens' },
  [CABC_L]: { struck: 'opens' }, [CABC_R]: { struck: 'opens' },
};
export const SKATEBOARD = { rolls: 'long' };

// The 'long' and 'short' axes are read off the cells a piece already occupies. That costs no field
// of its own and no lane in `stateKey`.
const rollsWay = (way, cells, dx) => {
  if (way === 'any') return true;
  if (way === 'x' || way === 'y') return way === (dx !== 0 ? 'x' : 'y');
  if (way === undefined) return false;
  const pushedLong = longAxis(cells) === (dx !== 0 ? 'x' : 'y');
  return way === 'long' ? pushedLong : !pushedLong;
};

export const rollsHere = (s, x, y, dx) => {
  const c = cell(s, x, y);
  if (isCart(c)) return rollsWay(SKATEBOARD.rolls, cartCells(s, c.cart), dx);
  if (isMultiCell(c.o)) return rollsWay(MOTION[c.o]?.rolls, pieceCells(s, c.pid), dx);
  return rollsAlong(c, dx);
};

function longAxis(cells) {
  let minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
  for (const [x, y] of cells) {
    if (x < minx) minx = x; if (x > maxx) maxx = x;
    if (y < miny) miny = y; if (y > maxy) maxy = y;
  }
  return maxx - minx >= maxy - miny ? 'x' : 'y';
}

/** Boards are tiny, so this scans the whole one rather than keeping an index. */
export function pieceCells(s, pid) {
  const out = [];
  for (let y = 0; y < s.rows; y++) for (let x = 0; x < s.cols; x++)
    if (s.cells[y][x].pid === pid) out.push([x, y]);
  return out;
}

// A cart cell holds its CARGO's occupant code in `o`, so membership needs a field of its own;
// and like `pid`, two adjacent cart cells may be one cart or two.
export const isCart = c => c.cart !== undefined;

export function cartCells(s, cid) {
  const out = [];
  for (let y = 0; y < s.rows; y++) for (let x = 0; x < s.cols; x++)
    if (s.cells[y][x].cart === cid) out.push([x, y]);
  return out;
}

// `!isCart` is load-bearing: a cart cell reports its cargo's code, so without it a cart
// carrying a wheelie bin reads as a roller.
export const isRoller = c => !isCart(c) && !isMultiCell(c.o) && MOTION[c.o]?.rolls !== undefined;

// Asked per shove rather than per kind, because the answer decides which branch is taken.
const rollsAlong = (c, dx) => isRoller(c) && rollsWay(MOTION[c.o].rolls, null, dx);

// One shove table for the single-cell pushables. Read the entries, not a paraphrase.
export const SLIDES = {
  [CAN_FULL]:  { slides: CAN_EMPTY, drops: BAG },
  [BIN]:       { slides: BIN_EMPTY, drops: TRASH },
  [JUG]:       { slides: JUG_EMPTY,  pours: true },
  [JUG_EMPTY]: { slides: JUG_EMPTY },
  [CAN_EMPTY]: { slides: CAN_EMPTY },
  [BIN_EMPTY]: { slides: BIN_EMPTY },
  [TIRE_H]:    { slides: TIRE_H },
  [TIRE_V]:    { slides: TIRE_V },
  [MAG_U]:     { slides: MAG_U },
  [MAG_D]:     { slides: MAG_D },
  [MAG_L]:     { slides: MAG_L },
  [MAG_R]:     { slides: MAG_R },
  [MAGN_U]:    { slides: MAGN_U },
  [MAGN_D]:    { slides: MAGN_D },
  [MAGN_L]:    { slides: MAGN_L },
  [MAGN_R]:    { slides: MAGN_R },
  [CABC_U]:    { slides: CABC_U },
  [CABC_D]:    { slides: CABC_D },
  [CABC_L]:    { slides: CABC_L },
  [CABC_R]:    { slides: CABC_R },
  [SPONGE]:    { slides: SPONGE,    soaks: true },
  [CARDBOARD]: { slides: CARDBOARD, covers: true },
};

// Direction letters are the solution format's alphabet — see FORMATS.md.
export const DIRS = { l: [-1, 0], u: [0, -1], r: [1, 0], d: [0, 1] };
export const DIR_ORDER = ['u', 'd', 'l', 'r'];   // canonical order: solver tie-breaks on this

// The three action classes. A solution records `kind`; `applyAction` checks it on replay.
export const MOVE = 'move', PUSH = 'push', TEAR = 'tear';

export const cloneState = s => ({
  cols: s.cols, rows: s.rows, rac: s.rac && { ...s.rac },
  cells: s.cells.map(row => row.map(c => ({ ...c }))),
});

export const inGrid = (s, x, y) => x >= 0 && y >= 0 && x < s.cols && y < s.rows;
export const cell = (s, x, y) => s.cells[y][x];

// Terrain is a lane of its own, not an occupant code, because terrain and an occupant share a
// cell.
//
// Only the terrain a move can CHANGE reaches `stateKey`. A static lane cannot differ between two
// states of the same room, so encoding it would buy nothing.
export const DRY = 0, WATER = 1, BRIDGE = 2, GREASE = 3, TAR = 4, GLASS = 5, COVERED = 6,
             GLASS_WATER = 7, GLASS_BRIDGE = 8;

// The terrain count, which is also the radix that `stateKey` packs terrain against.
export const TERRAINS = 9;

// `water` and `bridge` keep their own flags, because the level format, the renderer and the
// pipeline tools read them by name.
const terrainFrom = (water, bridge, ter) =>
  (water ? (ter === GLASS ? GLASS_WATER : WATER) : bridge ? (ter === GLASS ? GLASS_BRIDGE : BRIDGE) : ter ?? DRY);
export const terrainOf = c => terrainFrom(c.water, c.bridge, c.ter);

export const isTar = c => c.ter === TAR;

export const isGrease = c => c.ter === GREASE;

export const isGlass = c => c.ter === GLASS;

export const isGrate = c => c.grate === true;

const mayEnter = (s, x, y, dx, dy) => {
  if (!inGrid(s, x, y)) return false;
  const w = cell(s, x, y).oneway;
  return w === undefined || (DIRS[w][0] === dx && DIRS[w][1] === dy);
};

// --- the magnet ------------------------------------------------------------------------------

const METAL = new Set([CAN_FULL, CAN_EMPTY, BIN, BIN_EMPTY, WHEELIE, WHEELIE_EMPTY,
                       TIRE_H, TIRE_V, BICYCLE, CHAIR,
                       CABC_U, CABC_D, CABC_L, CABC_R, CABO_U, CABO_D, CABO_L, CABO_R,
                       MAG_U, MAG_D, MAG_L, MAG_R, MAGN_U, MAGN_D, MAGN_L, MAGN_R]);
const isMetal = c => METAL.has(c.o);

/** Whether the cell holds a load that a pull takes off its cart, rather than cart and all. */
const ridesBoard = c => c.o !== NONE && isCart(c);

/** The first cell within reach of (x, y) along `u`, short of any wall, that `hit` takes; or null. */
const alongField = (s, x, y, [ux, uy], hit) => {
  for (let k = 1; k <= MAGNET_REACH; k++) {
    const p = [x + ux * k, y + uy * k];
    if (!inGrid(s, ...p) || cell(s, ...p).wall) return null;
    if (hit(cell(s, ...p), p)) return p;
  }
  return null;
};

/** For a thing that looks along `u`: whether a cell holds a magnet that faces it and holds nothing. */
const facing = ([ux, uy]) => c => isMagnet(c.o) && c.grip === undefined
  && DIRS[magnetFace(c.o)][0] === -ux && DIRS[magnetFace(c.o)][1] === -uy;

/**
 * The pole in one quarter of a magnet's cell, or null where it is bare metal. `qx,qy` are the signs
 * that name the quarter.
 */
const poleIn = (o, qx, qy) => {
  const f = DIRS[magnetFace(o)];
  if (qx * f[0] + qy * f[1] < 0) return null;
  const left = magnetLeft(o);
  return qx * f[1] - qy * f[0] > 0 ? left : left === 'S' ? 'N' : 'S';
};

/** Whether magnet `o` pushes `other`, which it faces. Each tip meets the quarter ahead of it. */
const repels = (o, other) => {
  if (!isMagnet(other)) return false;
  const [fx, fy] = DIRS[magnetFace(o)];
  return [1, -1].some(k => {
    const tx = k * fy, ty = k * fx;
    return poleIn(o, fx + tx, fy + ty) === poleIn(other, tx - fx, ty - fy);
  });
};

/**
 * Whether a magnet's field stops what travels onto the cells `at` by (dx, dy). `os[i]` is the
 * occupant code that arrives on `at[i]`, and `skip` holds the cells the traveller set off from,
 * as "x,y".
 */
function fieldTakes(s, at, os, dx, dy, skip) {
  const ray = (x, y, u, hit) =>
    alongField(s, x, y, u, (c, [px, py]) => !skip.has(`${px},${py}`) && hit(c)) !== null;
  return at.some(([x, y], i) => {
    const o = os[i];
    if (isMagnet(o)) {
      const f = DIRS[magnetFace(o)];
      if ((dx !== f[0] || dy !== f[1]) && ray(x, y, f, c => isMetal(c) && !repels(o, c.o))) return true;
    }
    return METAL.has(o)
      && Object.values(DIRS).some(u => (dx !== u[0] || dy !== u[1]) && ray(x, y, u, c => facing(u)(c) && !repels(c.o, o)));
  });
}
const cellKeys = cells => new Set(cells.map(([x, y]) => `${x},${y}`));

/**
 * What stops a thing that travels onto the cells `at` by (dx, dy): 'tar', 'field', 'grate' or
 * null. `os` and `skip` are as for `fieldTakes`; without `os` no field is asked. `feet` are those of
 * `at` that touch the floor.
 */
const stopOn = (s, at, dx, dy, os, skip, feet = at) => {
  if (feet.some(q => isTar(cell(s, ...q)))) return 'tar';
  if (os && fieldTakes(s, at, os, dx, dy, skip)) return 'field';
  return feet.some(q => isGrate(cell(s, ...q))) ? 'grate' : null;
};
const shifted = (cells, k, dx, dy) => cells.map(([x, y]) => [x + k * dx, y + k * dy]);

/** Those of a body's cells `own` that touch the floor. */
const feetOf = (s, own) => {
  const c = cell(s, ...own[0]);
  return isCabinetOpen(c.o) ? [cabinetEnds(s, c.pid).body] : own;
};

/** `stopOn` for the body that stands on `own`, `k` cells along (dx, dy). */
const stopBody = (s, own, k, dx, dy, os) =>
  stopOn(s, shifted(own, k, dx, dy), dx, dy, os, cellKeys(own), shifted(feetOf(s, own), k, dx, dy));
const halts = stop => stop === 'tar' || stop === 'field';

/**
 * How far the thing on `own` goes along (dx, dy), up to `cap` cells, once it has gone `k`, and what
 * stops it there. `os` and `rolls` are for a thing that is not on `own` while it is asked about.
 */
function travel(s, own, dx, dy, k, { cap = Infinity, os = own.map(q => cell(s, ...q).o), rolls } = {}) {
  const c = cell(s, ...own[0]), feet = feetOf(s, own);
  rolls ??= rollsWay(isCart(c) ? SKATEBOARD.rolls : MOTION[c.o]?.rolls, own, dx);
  let stop = k ? stopBody(s, own, k, dx, dy, os) : null;
  while (!stop && k < cap && (k === 0 || rolls || shifted(feet, k, dx, dy).every(p => isGrease(cell(s, ...p))))
         && !blockedCells(s, own, (k + 1) * dx, (k + 1) * dy, dx, dy, false).length) {
    k++;
    stop = stopBody(s, own, k, dx, dy, os);
  }
  return { k, stop };
}

// --- holds ---------------------------------------------------------------------------------
// A hold is an EDGE, and it is written on the HOLDER: `grip` is the offset along the
// holder's own axis to whatever it has hold of. Nothing is written on the held thing, which is
// what lets several holders have hold of one object without competing for a field on it — and
// what makes the direction of a hold readable, so a held magnet can tell its holder from its load.

// CUT is written into the grip lane, not beside it, so every copy of a hold carries the cut with
// it. `explain` clears it from the boards it returns.
const CUT = 0;
const holds = c => c.grip !== undefined && c.grip !== CUT;

export const gripTarget = (s, x, y) => {
  const c = cell(s, x, y), f = DIRS[magnetFace(c.o)];
  if (!holds(c) || !f) return null;
  const p = [x + f[0] * c.grip, y + f[1] * c.grip];
  return inGrid(s, ...p) ? p : null;
};

const holdersOf = (s, x, y) => {
  const body = new Set(bodyCells(s, [x, y]).map(([bx, by]) => `${bx},${by}`));
  const out = [];
  for (let yy = 0; yy < s.rows; yy++) for (let xx = 0; xx < s.cols; xx++) {
    const t = gripTarget(s, xx, yy);
    if (t && body.has(`${t[0]},${t[1]}`)) out.push([xx, yy]);
  }
  return out;
};

/**
 * `complexCells` is derived rather than stored, the way `bodyCells`, `pieceCells` and `cartCells`
 * are, so a hold shared by two holders needs no field to say so.
 */
const complexCells = (s, at) => {
  const seen = new Set(), out = [];
  const walk = (x, y) => {
    for (const [bx, by] of bodyCells(s, [x, y])) {
      const k = `${bx},${by}`;
      if (seen.has(k)) continue;
      seen.add(k); out.push([bx, by]);
      const t = gripTarget(s, bx, by);
      if (t) walk(...t);
      for (const [hx, hy] of holdersOf(s, bx, by)) walk(hx, hy);
    }
  };
  walk(at[0], at[1]);
  return out;
};

export const inAHold = (s, x, y) =>
  holds(cell(s, x, y)) || holdersOf(s, x, y).length > 0;

const isClearFloor = (s, x, y) =>
  inGrid(s, x, y) && !cell(s, x, y).wall && !cell(s, x, y).water && !isGlass(cell(s, x, y))
  && cell(s, x, y).o === NONE && !isCart(cell(s, x, y));

export const canStand = isClearFloor;

/** The one place water is laid down. */
export function pour(c) {
  if (isGrate(c)) return;
  if (c.ter === GREASE || c.ter === TAR) c.ter = undefined;
  delete c.glassIn;
  c.water = true;
}

/** The one place water and grease are taken OFF a cell. */
export function soak(c) {
  if (c.water) c.water = false;
  else if (c.ter === GREASE) c.ter = undefined;
}

/** The one place a hazard is covered over. */
const coversOver = c => c.water || c.ter === TAR || c.ter === GLASS;
export function cover(c) {
  if (!coversOver(c)) return false;
  c.water = false; c.bridge = false; c.ter = COVERED;
  return true;
}

/** The one place trash is laid down. */
export function layTrash(c) {
  if (isGrate(c)) return;
  if (c.water) { c.water = false; c.bridge = true; }
  else c.o = TRASH;
}

export const isOccupiable = (s, x, y) =>
  inGrid(s, x, y) && !cell(s, x, y).wall && !cell(s, x, y).exit
  && cell(s, x, y).o === NONE && !isCart(cell(s, x, y));

/** Whether the raccoon stands on (x, y). A board being built may have no raccoon yet. */
export const racAt = (s, x, y) => s.rac?.x === x && s.rac?.y === y;

/** `isOccupiable` cannot see the raccoon, who is not an occupant. */
export const isVacant = (s, [x, y]) => isOccupiable(s, x, y) && !racAt(s, x, y);

const travelsInto = (s, x, y, dx, dy) =>
  isOccupiable(s, x, y) && mayEnter(s, x, y, dx, dy);

const stuckInTar = (s, tx, ty) => {
  const c = cell(s, tx, ty);
  if (c.o === SPONGE && isGlass(c)) return true;
  return feetOf(s, bodyCells(s, [tx, ty])).some(([x, y]) => isTar(cell(s, x, y)));
};

const canRest = (s, x, y) => isOccupiable(s, x, y) || cartAt(s, [x, y]) !== null;

const cartAt = (s, [x, y]) => (inGrid(s, x, y) && isCart(cell(s, x, y)) ? cell(s, x, y).cart : null);

function intoCart(s, cid, entry, dx, dy) {
  const file = [];
  for (let p = entry; cartAt(s, p) === cid; p = [p[0] + dx, p[1] + dy]) {
    file.push(p);
    if (cell(s, ...p).o === NONE) break;
  }
  const last = file[file.length - 1];
  const beyond = [last[0] + dx, last[1] + dy];
  const out = cell(s, ...last).o;
  if (out !== NONE && !isOccupiable(s, ...beyond)) return { blame: [beyond], flush: [beyond] };
  if (!tipFits(s, out, beyond, dx, dy))
    return { blame: [tipsInto(out, beyond, dx, dy)], flush: [] };
  return { file, beyond, out, dx, dy };
}

/** Takes `o` off a cart at `from` and lands it on `to`. Returns what the landing cell took it with, or null. */
function unload(next, from, to, o, becomes, step) {
  const m = moves({ o, from, to, parent: null, becomes });
  step.moved.push(m);
  const taken = tookIt(step, cell(next, ...to), m);
  drop(next, to, o);
  return taken;
}

function applyIntoCart(s, next, cid, { file, beyond, out, dx, dy }, o, step) {
  for (let j = file.length - 1; j > 0; j--) {
    const was = cell(s, ...file[j - 1]).o;
    vacate(cell(next, ...file[j]));
    cell(next, ...file[j]).o = was;
    if (was !== NONE) step.moved.push(moves({ o: was, from: file[j - 1], to: file[j], parent: cid }));
  }
  vacate(cell(next, ...file[0]));
  cell(next, ...file[0]).o = o;
  if (out !== NONE && !unload(next, file[file.length - 1], beyond, out, landsAs(out), step))
    tipOut(next, out, beyond, dx, dy, step);
}

const canPour = (s, x, y) =>
  isOccupiable(s, x, y) && !cell(s, x, y).water && !cell(s, x, y).bridge;

export function fan(bx, by, dx, dy) {
  const px = -dy, py = dx;
  return [
    [bx + px, by + py], [bx - px, by - py],
    [bx + dx, by + dy], [bx + dx + px, by + dy + py], [bx + dx - px, by + dy - py],
  ];
}

// A lane that can refuse gets its own reason rather than the generic one, so the UI can name
// what is in the way instead of just saying "blocked". The checks run most-specific first.
const reasonFor = (s, blockers, fallback) => {
  const is = pred => blockers.some(([x, y]) => inGrid(s, x, y) && pred(cell(s, x, y)));
  if (is(c => c.exit)) return 'exit';
  if (is(c => c.water && c.o === NONE)) return 'water';
  if (is(isGlass)) return 'glass';
  if (is(isTar)) return 'tar';
  if (is(c => c.oneway !== undefined)) return 'oneway';
  return fallback;
};

/** The one place a thing is put down. Returns what the cell took it with, or null. */
export const drop = (s, at, o, site = 'set down') => {
  const c = cell(s, ...at);
  const taken = takenBy(c, o, site);
  if (o === TRASH) layTrash(c);
  else if (!taken) c.o = o;
  return taken;
};

// --- the motion account -------------------------------------------------------------------
// A board says what is where, not what moved where, so a traced action carries a step. The
// schema is stage.js's contract; the branches that fill it are the spec for what goes in it.
//
//   moved    { handle, cells, o, ref, dx, dy, becomes, parent?, effect?, blow? }
//   spawned  { handle, cells, o, ref, lane, from, effect?, parent? }
//   gone     { handle, cells, o, ref, effect? }
//   impact   boolean
//
// One lane per FACT: a thing moved, a thing arrived, a thing left. No lane is split by kind of
// thing. A couch leaving and a can leaving are the same fact, so both go in `gone`.
//
// Every entry names `handle` — WHICH thing on the board it is about, in the vocabulary of
// `handles.js` — and `cells`, the SPAN that thing covers on the board that holds it.
//
// `o` and `ref` say what the board holding it has there, in that board's own words: an occupant
// code, a piece or cart id, `null` for whichever a thing has not got. A movement's `becomes` is
// the occupant code that it comes to rest as.
//
// `dx, dy` is the translation, and the far end of a move is the span shifted by it. Nothing
// stamps where a thing arrives, so the two ends of a move are two statements rather than one
// restated.
//
// A removal names where the stage is HOLDING the thing, which is where it set off from and not
// where it got to. Something that travels and is then taken says both: the movement entry
// carries it, and a removal takes it off at the end of the trip — which is what stops the stage
// deflating it on the cell it started from. An arrival the board never receives says both in the
// same way, and is the one removal that names a cell the step's own board has nothing on.
//
// An `effect` never says that a thing left. It says HOW it leaves, and it appears only where the
// animation differs.

/**
 * Builds one movement entry. A loose thing gives the cell it sets off from; a body gives its whole
 * span and its own lane. `becomes` is for a thing that lands as something else.
 */
export const moves = ({ from, cells, lane = LOOSE_LANE, to, dx, dy, o = null, ref = null, becomes = o, ...rest }) => ({
  handle: handleAt(anchorOf(cells ?? [from]), lane),
  cells: cells ?? [from], o, ref,
  dx: dx ?? to[0] - from[0], dy: dy ?? to[1] - from[1],
  becomes, ...rest,
});

export const arrives = ({ cells, lane = LOOSE_LANE, o = null, ref = null, from = null, ...rest }) => ({
  handle: handleAt(anchorOf(cells), lane), cells, o, ref, lane, from, ...rest,
});

export const restsOn = m => { const a = anchorOf(m.cells); return [a[0] + m.dx, a[1] + m.dy]; };
export const spanRestsOn = m => m.cells.map(([x, y]) => [x + m.dx, y + m.dy]);

export const leaves = ({ cells, lane = LOOSE_LANE, o = null, ref = null, ...rest }) => ({
  handle: handleAt(anchorOf(cells), lane), cells, o, ref, ...rest,
});

export const mkStep = (over = {}) => ({ moved: [], spawned: [], gone: [], pushes: [], impact: false, ...over });
const tells = step => step.moved.length + step.spawned.length + step.gone.length > 0;

const fillsWater = o => (o === TRASH ? { effect: 'fills' } : null);

/**
 * What landing on each lane costs the thing that arrives. Null when the lane holds what lands on
 * it; otherwise the tail of the `gone` entry that says it did not survive, which is what stops
 * the stage holding a sprite for cargo the board never received.
 *
 * Every lane answers for itself, including the ones that take nothing. Two lanes giving the same
 * answer is not a reason for either to borrow it from the other: a lane that says nothing here
 * is a lane whose behaviour is decided somewhere else, and there is no way to tell that from a
 * fallthrough. Adding a lane without answering is a throw rather than a silent inheritance.
 */
export const LANDS_ON = {
  [DRY]:     () => null,
  [BRIDGE]:  () => null,
  [GREASE]:  () => null,
  [TAR]:     () => null,
  [GLASS]:   () => null,
  [COVERED]: () => null,
  [WATER]:   fillsWater,
  [GLASS_WATER]:  fillsWater,
  [GLASS_BRIDGE]: () => null,
};

/**
 * `landingWatcher` is called with every landing question the engine asks, when one is set.
 * Offline tooling sets it to find out which questions never get ASKED. No board comparison can
 * report that: a combination nothing stages looks exactly like a combination that works.
 */
let landingWatcher = null;
export const watchLandings = fn => { landingWatcher = fn; };

/**
 * Every place a landing is decided, by name. Two things read this rather than discovering it:
 * `takenBy` refuses a name that is not here, so a site cannot arrive unannounced; and the
 * landing ledger asks about all of them rather than only the ones a corpus happened to reach,
 * which is how a site nothing stages stops being invisible to the tool built to find it.
 */
export const LANDING_SITES = [
  'cabinet shut', 'emptied where it landed', 'rolled', 'rolled body',
  'pulled', 'set down', 'shed behind a bin', 'shoved by a drawer', 'slid', 'swept', 'tipped',
  'tipped out', 'torn open', 'train', 'travelled',
];
const KNOWN_SITE = new Set(LANDING_SITES);

const takenBy = (c, o, site) => {
  if (!KNOWN_SITE.has(site)) throw new Error(`landing at an unnamed site: ${site}`);
  const grate = isGrate(c);
  const lane = LANDS_ON[terrainOf(c)];
  if (!grate && !lane) throw new Error(`no landing rule for terrain ${terrainOf(c)}`);
  const taken = grate ? { effect: 'falls' } : lane(o);
  landingWatcher?.(site, grate ? 'grate' : terrainOf(c), o, taken);
  return taken;
};

/** A thing that travels and is then taken keeps both facts: `m` says it travelled, and this says
 *  it did not survive. It is named where the stage is HOLDING it, which is where it set off. */
// The same participant as the entry that carried it, so it answers to the same handle.
const goneAs = (m, taken) => ({ handle: m.handle, cells: m.cells, o: m.o, ref: m.ref, ...taken });

const tookIt = (step, c, m) => {
  const taken = takenBy(c, m.o, 'travelled');
  if (taken) step.gone.push(goneAs(m, taken));
  return taken;
};

/** Puts down `o`, which came out of the thing at `from`, and says so in `step`. */
export function dropOutOf(s, from, at, o, site, step) {
  const taken = drop(s, at, o, site);
  if (!step) return;
  step.spawned.push(arrives({ o, cells: [at], from }));
  if (taken) step.gone.push(leaves({ o, cells: [at], ...taken }));
}

// --- tipping -------------------------------------------------------------------------------
// Every landing goes through `tipFits` and `tipOut`, so no caller can disagree with
// another about what a container owes on landing.

const sheds = o => {
  const t = SLIDES[o];
  return t && (t.drops !== undefined || t.pours === true) ? t : null;
};

const tipCell = ([x, y], dx, dy) => [x + dx, y + dy];

/** `at` is where the container lands, (dx,dy) the direction it was travelling. */
const tipFits = (s, o, at, dx, dy) => {
  const t = sheds(o);
  if (!t) return true;
  const to = tipCell(at, dx, dy);
  return isVacant(s, to) && (!t.pours || canPour(s, ...to));
};

/** Whether load `o` can leave a cart that goes along (dx, dy) for the cell `behind` it. */
const canFallOff = (s, o, behind, dx, dy) => isVacant(s, behind) && tipFits(s, o, behind, -dx, -dy);

const tipsInto = (o, at, dx, dy) => (sheds(o) ? tipCell(at, dx, dy) : null);

/** The one place a container sheds. `at` already holds it; this is the bill for landing. */
function tipOut(s, o, at, dx, dy, step) {
  const t = sheds(o);
  if (!t) return;
  const c = tipCell(at, dx, dy);
  const target = cell(s, ...c);
  if (t.pours) {
    if (step)
      step.spawned.push(arrives({ o: NONE, cells: [c], from: at, effect: 'pours' }));
    pour(target);
  } else dropOutOf(s, at, c, t.drops, 'tipped out', step);
  // What a container turns into on landing lands too, and the lane it landed on gets the same
  // say over that as it had over the container.
  if (t.slides !== o && !takenBy(cell(s, ...at), t.slides, 'emptied where it landed'))
    cell(s, ...at).o = t.slides;
}

const landsAs = o => (sheds(o) ? SLIDES[o].slides : o);

const cartCanEnter = (s, x, y, dx, dy) => {
  if (!inGrid(s, x, y)) return false;
  const c = cell(s, x, y);
  return c.o !== PANE && !c.wall && !c.exit && !isHalfOfABody(s, x, y) && mayEnter(s, x, y, dx, dy);
};

/** `at` is the cells that things rolled to, and (dx, dy) the way that they rolled. */
function dropBags(next, at, dx, dy, step) {
  for (const p of at) {
    const behind = [p[0] - dx, p[1] - dy];
    if (cell(next, ...p).o !== WHEELIE || !isOccupiable(next, ...behind)) continue;
    cell(next, ...p).o = WHEELIE_EMPTY;
    step.moved.push(moves({ o: WHEELIE, from: p, to: p, becomes: WHEELIE_EMPTY }));
    dropOutOf(next, p, behind, BAG, 'shed behind a bin', step);
  }
}

/**
 * Rolls the piece on `own` along (dx, dy) until something stops it or it has gone `cap` cells, and
 * adds what moved to `out`. Returns how far it went, and whether it stopped dead there.
 */
function rollPiece(next, own, dx, dy, cap, out, wait = 0) {
  const late = wait > 0 && { wait };
  const c = cell(next, ...own[0]), cid = c.cart;
  const { k: j, stop } = travel(next, own, dx, dy, 0, { cap });
  if (j === 0) return { j, halted: false };
  letGo(next, own);
  if (cid !== undefined) {
    moveBody(next, own, j * dx, j * dy);
    out.bodies.push(moves({ cells: own, lane: CART_LANE, ref: cid, dx: j * dx, dy: j * dy, ...late }));
    return { j, halted: halts(stop) };
  }
  const multi = isMultiCell(c.o), pid = c.pid, code = c.o;
  const { was, landed, takes, swallowed } = rollBy(next, own, j * dx, j * dy, 'rolled');
  out.rolled.push(...landed);
  if (multi) {
    out.bodies.push(moves({ cells: own, lane: BODY_LANE, o: code, ref: pid, dx: j * dx, dy: j * dy, ...late }));
    if (takes[0] && swallowed)
      out.gone.push(leaves({ cells: own, lane: BODY_LANE, o: code, ref: pid, ...takes[0] }));
  } else own.forEach(([x, y], i) => {
    out.moved.push(moves({ o: was[i].o, from: [x, y], to: landed[i], ...late }));
    if (takes[i]) out.gone.push(leaves({ o: was[i].o, cells: [[x, y]], ...takes[i] }));
  });
  return { j, halted: swallowed || halts(stop) };
}

/** What a cascade of blows moved, as `rollPiece` writes it; the carts it struck, which move after
 *  all else; and the cells of the things it has already moved. */
const mkHits = () => ({ moved: [], bodies: [], gone: [], rolled: [], kicks: [], went: new Set() });

/**
 * A blow along (dx, dy) on the thing at `at`, written to `step` and `out`. `wait` is how many cells
 * the things before it in the cascade rolled, in turn, before the blow reached it; an entry that
 * waits says so. Each thing that strikes next is added to `strikers` as `{ own, wait }`.
 */
function hitThing(next, at, dx, dy, step, out, wait, strikers) {
  if (!inGrid(next, ...at)) return;
  if (!rollsHere(next, ...at, dx) || out.went.has(`${at[0]},${at[1]}`)) {
    strikeBack(next, at, dx, dy, step);
    return;
  }
  if (isCart(cell(next, ...at))) { hitCart(next, at, dx, dy, out, wait); return; }
  const group = rollingGroup(next, at, dx, dy);
  const { went, fronts, held } = rollGroup(next, group, dx, dy, out, wait);
  breakPanes(next, held, dx, dy, step);
  group.forEach((own, i) => went.get(i) && shifted(own, went.get(i), dx, dy).forEach(([x, y]) => out.went.add(`${x},${y}`)));
  for (const f of fronts) if (f.j) strikers.push({ own: f.cells, wait: wait + f.j });
}

/**
 * The thing on `own` has stopped, travelling along (dx, dy), and strikes each thing ahead of it once.
 * Every blow goes strictly forward, so a cascade cannot fail to end.
 */
function hitAhead(next, own, dx, dy, step, out, wait = 0) {
  const strikers = [{ own, wait }];
  while (strikers.length) {
    const first = strikers.reduce((b, k, i) => (k.wait < strikers[b].wait ? i : b), 0);
    const [{ own: from, wait: late }] = strikers.splice(first, 1);
    const seen = cellKeys(from);
    for (const [x, y] of from) {
      const q = [x + dx, y + dy];
      if (seen.has(`${q[0]},${q[1]}`)) continue;
      if (inGrid(next, ...q)) bodyCells(next, q).forEach(([bx, by]) => seen.add(`${bx},${by}`));
      hitThing(next, q, dx, dy, step, out, late, strikers);
    }
  }
}

/** A blow on the cart at `at`. */
function hitCart(next, at, dx, dy, out, wait = 0) {
  const late = wait > 0 && { wait };
  const c = cell(next, ...at), cid = c.cart;
  if (out.kicks.some(k => k.cid === cid)) return;
  if (shoveCart(next, cid, at, dx, dy, { struck: true }).ok) { out.kicks.push({ cid, entry: [...at] }); return; }
  const back = [at[0] - dx, at[1] - dy];
  const it = inGrid(next, ...back) ? cell(next, ...back) : null;
  if (c.o === NONE && it && it.o !== NONE && !isMultiCell(it.o) && !isCart(it)) {
    c.o = it.o;
    it.o = NONE;
    const from = arrivesAt({ moved: out.moved.slice(-1) }, back) ? out.moved.pop().cells[0] : back;
    out.moved.push(moves({ o: c.o, from, to: [...at], parent: cid, ...late }));
  } else {
    out.bodies.push(moves({ cells: cartCells(next, cid), lane: CART_LANE, ref: cid, dx: 0, dy: 0,
                            effect: 'rattles', blow: [dx, dy], ...late }));
  }
}

/** `r` with each cart in `kicks` that a hit struck shoved on after it, in steps of its own. */
function kickOn(r, kicks, dx, dy, trace) {
  for (const { cid, entry } of kicks) {
    const c = shoveCart(r.next, cid, entry, dx, dy, { trace, struck: true });
    if (!c.ok) throw new Error(`a struck cart at ${entry} would not move a second time`);
    r = trace ? { ...r, next: c.next, frames: [...r.frames, ...c.frames.slice(1)], steps: [...r.steps, ...c.steps] }
      : { ...r, next: c.next };
  }
  return r;
}

const stepIn = (s, next, x, y) => { next.rac = isClearFloor(next, x, y) ? { x, y } : { ...s.rac }; };

/**
 * The result of a shove whose `first` step left board `next`, with the raccoon still to place.
 * `mid` is a copy of `next` as that step left it, for the trace. With `from`, the cells a thing
 * stopped on, the blows it strikes write a second step, and `after(strike, passed)` adds to it. Bags that then drop are a third,
 * and a cart that the hand-off struck moves in steps of its own after all.
 */
function handOn({ s, dx, dy, tx, ty, opts }, first, next, mid, from, after = () => {}) {
  const strike = mkStep(), dump = mkStep();
  const passed = mkHits();
  if (from) hitAhead(next, from, dx, dy, strike, passed);
  after(strike, passed);
  const beforeDump = opts.trace ? cloneState(next) : null;
  dropBags(next, passed.rolled, dx, dy, dump);
  stepIn(s, next, tx, ty);
  let r = { ok: true, kind: PUSH, next };
  if (opts.trace) {
    const second = mkStep({ spawned: strike.spawned, gone: [...strike.gone, ...passed.gone],
                            moved: [...passed.bodies, ...strike.moved, ...passed.moved] });
    const two = tells(second) && tells(first);
    const frames = two ? [cloneState(s), mid, next] : [cloneState(s), next];
    const steps = two ? [{ ...first, impact: true }, second] : [tells(first) ? first : second];
    if (tells(dump)) { frames.splice(-1, 0, beforeDump); steps.push(dump); }
    for (let i = 1; i < frames.length; i++) frames[i].rac = { ...next.rac };
    r = { ...r, frames, steps };
  }
  return kickOn(r, passed.kicks, dx, dy, opts.trace);
}

/** Which pieces of `group` touch which ahead along (dx, dy): `aheadOf(i)` are those piece `i` touches,
 *  `fronts` those that touch none, and `at` the piece on each cell. */
function linesUp(group, dx, dy) {
  const at = new Map(group.flatMap((own, i) => own.map(([x, y]) => [`${x},${y}`, i])));
  const aheadOf = i => [...new Set(group[i].map(([x, y]) => at.get(`${x + dx},${y + dy}`))
    .filter(k => k !== undefined && k !== i))];
  return { at, aheadOf, fronts: group.map((_, i) => i).filter(i => !aheadOf(i).length) };
}

/**
 * Rolls `group` on `next` along (dx, dy); `lines` is its `linesUp`. Returns how far each piece rolled,
 * by index; each front that rolls, as its cells now, how far it rolled and whether it halted; the cells
 * of the carts at the front; and `held`, the cells outside the group that block it.
 */
function rollGroup(next, group, dx, dy, out, wait = 0, lines = linesUp(group, dx, dy)) {
  const { at, aheadOf } = lines;
  const reach = own => { const [x, y] = leadOf(own, dx, dy); return x * dx + y * dy; };
  const order = group.map((_, i) => i).sort((a, b) => reach(group[b]) - reach(group[a]));
  const went = new Map(), fronts = [], carts = [];
  const rolls = group.filter(own => !isCart(cell(next, ...own[0])));
  const held = rolls.flatMap(own => blockedCells(next, own, dx, dy, dx, dy, false)).filter(([x, y]) => !at.has(`${x},${y}`));
  if (held.length || rolls.some(own => stuckInTar(next, ...own[0]))) {
    group.forEach((_, i) => went.set(i, 0));
    return { went, fronts, carts, held };
  }
  for (const i of order) {
    const own = group[i], ahead = aheadOf(i);
    if (!ahead.length && isCart(cell(next, ...own[0]))) { carts.push(own[0]); went.set(i, 0); continue; }
    const r = rollPiece(next, own, dx, dy, ahead.length ? Math.min(...ahead.map(k => went.get(k))) : Infinity, out, wait);
    went.set(i, r.j);
    if (!ahead.length) fronts.push({ cells: shifted(own, r.j, dx, dy), j: r.j, halted: r.halted });
  }
  return { went, fronts, carts, held };
}

/** The cell of `own` furthest along (dx, dy). */
const leadOf = (own, dx, dy) => own.reduce((a, b) => (a[0] * dx + a[1] * dy >= b[0] * dx + b[1] * dy ? a : b));

/**
 * The pieces that roll along (dx, dy) and touch end to end from the one at `at`, each as the cells
 * it covers, the one at `at` first. A skateboard is not followed onto a one-cell roller.
 */
function rollingGroup(s, at, dx, dy) {
  const pieces = [], seen = new Set();
  const add = p => { const own = bodyCells(s, p); own.forEach(([x, y]) => seen.add(`${x},${y}`)); pieces.push(own); };
  if (!rollsHere(s, ...at, dx)) return pieces;
  add(at);
  for (let i = 0; i < pieces.length; i++) {
    const cart = isCart(cell(s, ...pieces[i][0]));
    for (const [x, y] of pieces[i]) {
      const q = [x + dx, y + dy];
      if (seen.has(`${q[0]},${q[1]}`) || !inGrid(s, ...q) || !rollsHere(s, ...q, dx)) continue;
      if (cart && !isHalfOfABody(s, ...q)) continue;
      add(q);
    }
  }
  return pieces;
}

// A multi-cell thing moves with all its cells: one cell alone would leave halves that the board
// cannot write down.
const bodyCells = (s, [x, y]) => {
  const c = cell(s, x, y);
  if (isMultiCell(c.o)) return pieceCells(s, c.pid);
  if (isCart(c)) return cartCells(s, c.cart);
  return [[x, y]];
};

/** The cells that a pull on the thing at `at` moves. */
const pulledCells = (s, at) => (ridesBoard(cell(s, ...at)) ? [at] : bodyCells(s, at));

const isHalfOfABody = (s, x, y) => {
  const c = cell(s, x, y);
  return isMultiCell(c.o) || isCart(c);
};

/**
 * The cells that `own` would cover after a shift by (tx, ty) and that the body cannot enter, each
 * entered in the direction (dx, dy). A cell `own` already covers is not blocked. `raccoon` says
 * whether his cell counts: `isOccupiable` cannot see him, so only a caller that asks checks him.
 */
const blockedCells = (s, own, tx, ty, dx, dy, raccoon) => {
  const set = new Set(own.map(([x, y]) => `${x},${y}`));
  return own.map(([x, y]) => [x + tx, y + ty]).filter(([x, y]) => !set.has(`${x},${y}`)
    && ((raccoon && racAt(s, x, y)) || !travelsInto(s, x, y, dx, dy)));
};

/**
 * A cart and a multi-cell piece are each one thing in a lane of their own, so each is one entry
 * over its whole span.
 */
const nameMove = (step, was, cells, dx, dy) => {
  if (!step) return;
  const c = was[0];
  if (c.cart !== undefined)
    step.moved.push(moves({ cells, lane: CART_LANE, ref: c.cart, dx, dy }));
  else if (isMultiCell(c.o))
    step.moved.push(moves({ cells, lane: BODY_LANE, o: c.o, ref: c.pid, dx, dy }));
  else cells.forEach(([x, y], i) => step.moved.push(moves({ o: was[i].o, from: [x, y], dx, dy })));
};

/** A hold is written on the cell, so it goes with the thing that leaves. */
export const vacate = c => { c.o = NONE; c.grip = undefined; };

/**
 * Empties the cells `own` and returns what each held, for `put`. `= undefined`, not `delete`:
 * deleting a property drops the cell into dictionary mode and every clone and key of every state
 * descended from this one pays for it.
 */
export function lift(next, own) {
  const was = own.map(([x, y]) => {
    const c = cell(next, x, y);
    return { o: c.o, pid: c.pid, cart: c.cart, grip: c.grip };
  });
  for (const [x, y] of own) {
    const c = cell(next, x, y);
    vacate(c); c.pid = undefined; c.cart = undefined;
  }
  return was;
}

const writeCell = (c, w) => {
  c.o = w.o; c.pid = w.pid; c.cart = w.cart; c.grip = w.grip;
};

/**
 * Writes what `lift` took from the cells `own` onto the cells (dx, dy) on from them. A cell whose
 * `swallowed` entry is truthy writes nothing: its thing was taken where it landed.
 */
export function put(next, own, was, dx, dy, swallowed = null) {
  own.forEach(([x, y], i) => {
    if (!swallowed?.[i]) writeCell(cell(next, x + dx, y + dy), was[i]);
  });
}

/**
 * Carries the cells `own` by (dx, dy) and leaves the old cells empty. Every cell is cleared before
 * any is written, so a body, or a run, never overwrites its own tail. Returns what each cell held,
 * for the step to name.
 */
function moveBody(next, own, dx, dy) {
  const was = lift(next, own);
  put(next, own, was, dx, dy);
  return was;
}

/**
 * `moveBody` for a roll, which asks each cell it lands on before it writes any. Returns what each
 * cell held, where each landed, what `takenBy` answered for each, and whether every one took it.
 */
function rollBy(next, own, dx, dy, site) {
  const was = lift(next, own);
  const landed = own.map(([x, y]) => [x + dx, y + dy]);
  const { takes, swallowed } = bodyLands(next, landed, was.map(w => w.o), site);
  if (!swallowed) put(next, own, was, dx, dy);
  return { was, landed, takes, swallowed };
}

/**
 * What the cells `landed` answer to a body landing on them, `os[i]` on `landed[i]`, at landing site
 * `site`: what each took it with or null, and whether they take all of it.
 */
export function bodyLands(s, landed, os, site) {
  const takes = landed.map(([x, y], i) => takenBy(cell(s, x, y), os[i], site));
  return { takes, swallowed: takes.every(Boolean) };
}

/** Ends every hold that `own` is part of: its own, and each that a holder outside it has on it. */
export const letGo = (next, own) => {
  for (const [x, y] of [...own, ...holdersOf(next, ...own[0])])
    if (holds(cell(next, x, y))) cell(next, x, y).grip = undefined;
};

const onDeck = (s, p, cid) => cartAt(s, p) === cid && cell(s, ...p).o === NONE;

/** `slideBody` for a load on a board. */
function slideLoad(next, at, dx, dy, step) {
  const c = cell(next, ...at), { o, cart, grip } = c;
  const to = [at[0] + dx, at[1] + dy];
  vacate(c);
  if (onDeck(next, to, cart)) {
    cell(next, ...to).o = o;
    step.moved.push(moves({ o, from: at, to, parent: cart }));
  } else if (unload(next, at, to, o, o, step)) return;
  cell(next, ...to).grip = grip;
}

/** Its caller has already established that the body fits. */
function slideBody(next, at, dx, dy, step) {
  if (ridesBoard(cell(next, ...at))) { slideLoad(next, at, dx, dy, step); return; }
  const own = bodyCells(next, at);
  const { was, takes, swallowed } = rollBy(next, own, dx, dy, 'pulled');
  nameMove(step, was, own, dx, dy);
  if (swallowed) step.gone.push(goneAs(step.moved.at(-1), takes[0]));
}

/**
 * With `pushed`, the thing at `at` is a magnet that a like pole drives, not one that is drawn.
 * `smash` is the step that a pane broken on the way is written to, or null.
 */
const drawIn = (next, at, dx, dy, max, pushed = false, smash = null) => {
  const own = pulledCells(next, at), c = cell(next, ...at);
  const deck = ridesBoard(c) ? c.cart : null;
  const os = pushed ? [c.o] : undefined;
  let k = 0, aboard = deck !== null;
  const to = j => [at[0] + dx * j, at[1] + dy * j];
  while (k < max || (pushed && !aboard && isGrease(cell(next, ...to(k))))) {
    const [tx, ty] = [dx * (k + 1), dy * (k + 1)];
    aboard = deck !== null && onDeck(next, to(k + 1), deck);
    if (!aboard) {
      const blame = blockedCells(next, own, tx, ty, dx, dy, true);
      if (blame.length && !(smash && panesAlone(next, blame))) break;
      for (const p of blame) shatter(next, p, p, dx, dy, smash);
    }
    k++;
    if (!aboard && stopBody(next, own, k, dx, dy, os)) break;
    if (pushed && isPushedAt(next, to(k), c.o, [dx, dy])) break;
  }
  return k;
};

const standsInTar = (s, p) => !ridesBoard(cell(s, ...p)) && stuckInTar(s, ...p);

/** The nearest metal that cell `p` sees along `u`, when that is a magnet with nothing in hold that
 *  faces back; or null. */
const facedBy = (s, p, u) => {
  const q = alongField(s, ...p, u, isMetal);
  return q && facing(u)(cell(s, ...q)) ? q : null;
};

/** Whether a magnet that `p` sees along `u` pushes magnet `o` there. */
const isPushedAt = (s, p, o, u) => {
  const q = facedBy(s, p, u);
  return !!q && repels(cell(s, ...q).o, o) && !standsInTar(s, q);
};

/**
 * The magnet that a load on a board goes to: of those whose nearest metal it is, the first in
 * raster order. No hold is written on such a load, because a hold would tie the board to the magnet.
 */
const pullerOf = (s, at) => rasterOrder(Object.values(DIRS).flatMap(u => {
  const q = facedBy(s, at, u);
  return q && !repels(cell(s, ...q).o, cell(s, ...at).o) ? [q] : [];
}))[0];

const anchored = (s, at, holder) => ridesBoard(cell(s, ...at))
  ? holds(cell(s, ...at)) || (pullerOf(s, at) ?? holder).some((v, i) => v !== holder[i])
  : bodyCells(s, at).some(([x, y]) => holds(cell(s, x, y)))
  || holdersOf(s, ...at).some(([x, y]) => x !== holder[0] || y !== holder[1]);

/** The cells that stop the thing at `at` from going one cell along (dx, dy). */
const aheadOf = (s, at, dx, dy) => blockedCells(s, pulledCells(s, at), dx, dy, dx, dy, true);

/**
 * Slides the thing at `at` up to `max` cells along (dx, dy), and returns how many it went. `panes`
 * is 'push' to break panes as a push does when the thing cannot start, 'smash' to break them where
 * they stand on the way, or falsy.
 */
function haul(next, at, dx, dy, max, step, panes, pushed) {
  const went = drawIn(next, at, dx, dy, max, pushed, panes === 'smash' ? step : null);
  if (went) slideBody(next, at, dx * went, dy * went, step);
  else if (panes === 'push' && max) breakPanes(next, aheadOf(next, at, dx, dy), dx, dy, step);
  return went;
}

/** Whether a thing that `step` moves comes to rest on cell (x, y). */
export const arrivesAt = (step, [x, y]) => step.moved.some(m => spanRestsOn(m).some(p => p[0] === x && p[1] === y));

/**
 * `m` is the magnet that pushes and `at` the one it pushes. `mayWalk` is as for `closeGap`. A push
 * that moves one of them goes into `step.pushes`, as the cells that the two stood on before the step.
 */
function openGap(next, m, at, gap, step, mayWalk) {
  const f = DIRS[magnetFace(cell(next, ...m).o)], max = MAGNET_REACH + 1 - gap;
  if (standsInTar(next, m) || arrivesAt(step, at)) return;
  const free = (p, u) => !isPushedAt(next, p, cell(next, ...p).o, u);
  const back = [-f[0], -f[1]], pair = [cameFrom([step], m), at];
  const backsOff = () => {
    const went = mayWalk && !holdersOf(next, ...m).length && free(m, back)
      && haul(next, m, ...back, max, step, 'push', true) > 0;
    if (went) step.pushes.push(pair);
    return went;
  };
  if (anchored(next, at, m) || standsInTar(next, at) || !free(at, f)) { backsOff(); return; }
  // One sent right out of reach to where another magnet sends it back would come here again.
  const goes = drawIn(next, at, ...f, max, true), lands = [at[0] + f[0] * goes, at[1] + f[1] * goes];
  if (gap + goes > MAGNET_REACH && isPushedAt(next, lands, cell(next, ...at).o, f) && backsOff()) return;
  if (goes) {
    slideBody(next, at, f[0] * goes, f[1] * goes, step);
    step.pushes.push(pair);
  } else if (!mayWalk || !breakPanes(next, aheadOf(next, at, ...f), ...f, step)) backsOff();
}

/**
 * Close the gap from the magnet at `m` to the metal at `at` by up to `max`. Returns where the
 * magnet stands after, and by how much the gap closed.
 *
 * `mayWalk` is false for a magnet that has already moved this step. A step names each thing
 * once, so its walk waits for `settleMagnets`.
 */
function closeGap(next, m, at, max, step, mayWalk) {
  const f = DIRS[magnetFace(cell(next, ...m).o)];
  if (!max || standsInTar(next, m) || arrivesAt(step, at)) return [m, 0];
  if (!anchored(next, at, m) && !standsInTar(next, at)) {
    const back = [-f[0], -f[1]], glassOnly = panesAlone(next, aheadOf(next, at, ...back));
    const went = haul(next, at, ...back, max, step, mayWalk && 'push');
    if (went || glassOnly) return [m, went];
  }
  if (!mayWalk || holdersOf(next, ...m).length) return [m, 0];
  const went = haul(next, m, ...f, max, step, 'smash');
  return [[m[0] + f[0] * went, m[1] + f[1] * went], went];
}

/**
 * `dx,dy` is how far a shove carried the magnet at `m`, which has moved while what it holds has
 * not, so its hold is stale by exactly the shove. A shove is only ever along the facing or across it.
 */
function carryHold(next, m, dx, dy, step) {
  const c = cell(next, ...m), k = c.grip, f = DIRS[magnetFace(c.o)];
  const along = dx * f[0] + dy * f[1], ux = Math.sign(dx), uy = Math.sign(dy);
  const lag = [m[0] - dx + f[0] * k, m[1] - dy + f[1] * k];
  const went = along > 0 ? 0 : drawIn(next, lag, ux, uy, Math.abs(dx + dy));
  if (went) slideBody(next, lag, ux * went, uy * went, step);
  if (along) c.grip = k - along - went;
  else if (went < Math.abs(dx + dy)) c.grip = undefined;
}

/**
 * `mayWalk` is as for `closeGap`. `settleMagnets` asks this of every magnet.
 *
 * Returns whether it changed anything — a link taken or dropped is board state the account never
 * mentions, so nothing downstream can see it by looking at the step.
 */
function magnetResolve(next, mx, my, step, mayWalk = true) {
  if (cell(next, mx, my).grip === CUT) return false;
  let wrote = false;
  const f = DIRS[magnetFace(cell(next, mx, my).o)];

  // `grip` says which cell, so this asks after ONE edge and never works out which end of a group it
  // stands on.
  if (holds(cell(next, mx, my))) {
    const at = gripTarget(next, mx, my);
    const g = cell(next, mx, my).grip;
    if (g === undefined || !at || g < 1 || g > MAGNET_REACH || !isMetal(cell(next, ...at))
        || ridesBoard(cell(next, ...at)) || repels(cell(next, mx, my).o, cell(next, ...at).o)) {
      if (holds(cell(next, mx, my))) wrote = true;
      cell(next, mx, my).grip = undefined;
    } else {
      const [to, drew] = closeGap(next, [mx, my], at, Math.min(2, g - 1), step, mayWalk);
      if (drew) {
        [mx, my] = to;
        if (!isMagnet(cell(next, mx, my).o)) return true;
        cell(next, mx, my).grip = g - drew;
        wrote = true;
      }
    }
  }

  if (holds(cell(next, mx, my))) return wrote;
  const p = alongField(next, mx, my, f, isMetal);
  if (!p) return wrote;
  const k = Math.abs(p[0] - mx) + Math.abs(p[1] - my);
  if (repels(cell(next, mx, my).o, cell(next, ...p).o)) {
    openGap(next, [mx, my], p, k, step, mayWalk);
    return wrote;
  }
  const [to, drew] = closeGap(next, [mx, my], p, k - 1, step, mayWalk);
  if (!isMagnet(cell(next, ...to).o)) return true;
  const gap = k - drew;
  if (ridesBoard(cell(next, to[0] + f[0] * gap, to[1] + f[1] * gap))) return wrote || drew > 0;
  cell(next, ...to).grip = gap;
  return true;
}

/**
 * `toState` calls `settleAtRest` once for every board it builds, so no caller has to remember it.
 * The steps are thrown away: nothing has happened yet, and the stage is built from the board this
 * leaves rather than played into. Answers null for a board whose magnets never settle.
 */
export function settleAtRest(s) {
  return settleMagnets(s, false).bounces ? null : s;
}

/**
 * What each magnet on the board acts on, as `{ at, on, pushes }`: its cell, the cell of the metal, and
 * whether it pushes that or pulls it.
 */
export function magnetActs(s) {
  const out = [];
  for (let y = 0; y < s.rows; y++) for (let x = 0; x < s.cols; x++) {
    const c = cell(s, x, y);
    if (!isMagnet(c.o)) continue;
    if (holds(c)) { out.push({ at: [x, y], on: gripTarget(s, x, y), pushes: false }); continue; }
    const on = !standsInTar(s, [x, y]) && alongField(s, x, y, DIRS[magnetFace(c.o)], isMetal);
    if (!on) continue;
    const pushes = repels(c.o, cell(s, ...on).o);
    if (pushes || ridesBoard(cell(s, ...on))) out.push({ at: [x, y], on, pushes });
  }
  return out;
}

/**
 * `settleMagnets` returns `passes`, one `{ step, frame }` per pass that changed anything. `frame`
 * is set only when `trace` asks. A pass is a step because a step names each thing once, and across
 * passes a thing can move twice.
 *
 * When a board comes round again, `bounces` lists the cells that the things that moved since then
 * stand on.
 */
function settleMagnets(next, trace) {
  const passes = [], seen = new Map();
  for (;;) {
    // Found before any is asked, so a magnet that walks on down the raster is not asked twice.
    const magnets = [];
    for (let y = 0; y < next.rows; y++) for (let x = 0; x < next.cols; x++)
      if (isMagnet(cell(next, x, y).o)) magnets.push([x, y]);
    const step = mkStep();
    let changed = false;
    for (const [x, y] of magnets)
      if (isMagnet(cell(next, x, y).o)) changed = magnetResolve(next, x, y, step) || changed;
    if (!changed && !tells(step)) return { passes };
    passes.push({ step, frame: trace ? cloneState(next) : null });
    // Most boards settle in one pass, and a key costs more than a pass.
    if (passes.length < 2) continue;
    const key = stateKey(next);
    if (seen.has(key)) return { passes, bounces: bouncing(passes, seen.get(key)) };
    seen.set(key, passes.length);
  }
}

/** Where each thing that moved from pass `since` on stands after the last pass. */
function bouncing(passes, since) {
  let at = [];
  for (const { step } of passes.slice(since)) {
    at = at.filter(p => !step.moved.some(m => m.cells.some(([x, y]) => x === p[0] && y === p[1])));
    at.push(...step.moved.flatMap(spanRestsOn));
  }
  return at;
}

/** Where the thing that stands on `p` after `steps` stood before them. */
const cameFrom = (steps, p) => steps.reduceRight((q, step) => {
  for (const m of step.moved) {
    const i = spanRestsOn(m).findIndex(([x, y]) => x === q[0] && y === q[1]);
    if (i >= 0) return m.cells[i];
  }
  return q;
}, p);

/**
 * The board is re-asked rather than the shove being written a second time, so every branch that
 * handles a shove already handles this.
 */
function towOrBreak(s, at, dir, dx, dy, done, opts) {
  const towed = towMove(s, at, dx, dy, done);
  if (towed.ok) return towed;
  const freed = cloneState(s);
  let cut = false;
  const cutAt = ([x, y]) => {
    if (!gripTarget(s, x, y)) return;
    cell(freed, x, y).grip = CUT;
    cut = true;
  };
  for (const [x, y] of towed.blame)
    for (const b of bodyCells(s, [x - dx, y - dy])) { cutAt(b); holdersOf(s, ...b).forEach(cutAt); }
  if (!cut) return towed;
  const r = decide(freed, dir, opts);
  return r.ok ? { ...r, cut: true } : r;
}

function towMove(s, at, dx, dy, done) {
  const own = complexCells(s, at);
  const blame = blockedCells(s, own, dx, dy, dx, dy, false);
  if (blame.length) return stoppedBy(s, blame, dx, dy, done);
  const next = cloneState(s);
  moveBody(next, own, dx, dy);
  next.rac = { x: s.rac.x + dx, y: s.rac.y + dy };
  const bodies = [], moved = [], named = new Set();
  const body = (lane, ref, o, cells) => {
    const e = moves({ cells, lane, o, ref, dx, dy });
    if (named.has(e.handle)) return;
    named.add(e.handle);
    bodies.push(e);
  };
  for (const [x, y] of own) {
    const c = cell(s, x, y);
    if (c.cart !== undefined) body(CART_LANE, c.cart, null, cartCells(s, c.cart));
    else if (c.pid !== undefined) body(BODY_LANE, c.pid, c.o, pieceCells(s, c.pid));
    else moved.push(moves({ o: c.o, from: [x, y], dx, dy }));
  }
  return done(next, PUSH, mkStep({ moved: [...bodies, ...moved] }));
}

/**
 * The blow that opens a cabinet, written once and reached two ways: the raccoon's own shove, and
 * anything that comes to rest against its back. `next` is a board the caller has already cloned
 * and `step` a step it owns, because the impact path is a loop over several cells of one beat.
 * `clears` is set by the raccoon's own shove and not by an impact. Returns the cell to blame when
 * the blow changed nothing, and null when `step` says what it did.
 */
function openInPlace(next, at, step, clears) {
  const o = cell(next, ...at).o;
  const f = DIRS[cabinetFace(o)];
  const draw = [at[0] + f[0], at[1] + f[1]];
  if (!travelsInto(next, ...draw, f[0], f[1])) {
    if (!clears) return draw;
    const past = [draw[0] + f[0], draw[1] + f[1]];
    const inWay = inGrid(next, ...draw) ? cell(next, ...draw) : null;
    if (isPaneAt(next, draw)) breakPane(next, draw, f[0], f[1], step);
    else {
      if (!inWay || inWay.o === NONE || isHalfOfABody(next, ...draw)) return draw;
      if (isPaneAt(next, past)) {
        breakPane(next, past, f[0], f[1], step);
        return null;
      }
      if (!travelsInto(next, ...past, f[0], f[1])) return draw;
      const shoved = inWay.o;
      vacate(cell(next, ...draw));
      const taken = drop(next, past, shoved, 'shoved by a drawer');
      step.moved.push(moves({ o: shoved, from: draw, to: past }));
      if (taken) step.gone.push(leaves({ o: shoved, cells: [draw], ...taken }));
    }
  }
  const open = CAB_OPENS[o], pid = freeId(next, 'pid');
  for (const p of [at, draw]) { const c = cell(next, ...p); c.o = open; c.pid = pid; }
  step.gone.push(leaves({ o, cells: [at] }));
  step.spawned.push(arrives({ lane: BODY_LANE, ref: pid, o: open,
                              cells: rasterOrder([at, draw]) }));
  return null;
}


function shutCabinet(s, own, at, shut, [px, py], dx, dy, done) {
  const next = cloneState(s);
  const pid = cell(s, ...own[0]).pid, was = cell(s, ...own[0]).o;
  for (const [x, y] of own) { const c = cell(next, x, y); c.o = NONE; c.pid = undefined; }
  // Through `drop`, not straight into the cell: folding back to one cell over a grate is a cabinet
  // standing on nothing.
  const taken = drop(next, at, shut, 'cabinet shut');
  next.rac = { x: s.rac.x + dx, y: s.rac.y + dy };
  return done(next, PUSH, mkStep({
    moved: [moves({ cells: own, lane: BODY_LANE, o: was, ref: pid, dx: px, dy: py })],
    spawned: [arrives({ o: shut, cells: [at], from: own[0] })],
    gone: [leaves({ cells: own, lane: BODY_LANE, o: was, ref: pid }),
           ...(taken ? [leaves({ o: shut, cells: [at], ...taken })] : [])],
  }));
}

function openCabinet(s, at, done) {
  const next = cloneState(s);
  const step = mkStep();
  const blame = openInPlace(next, at, step, true);
  if (blame) return { ok: false, reason: reasonFor(s, [blame], 'canRoom'), blame: [blame] };
  return done(next, PUSH, step);
}

function strikeBack(next, at, dx, dy, step) {
  if (!inGrid(next, ...at)) return;
  const o = cell(next, ...at).o, struck = MOTION[o]?.struck;
  if (struck === 'shatters') { breakPane(next, at, dx, dy, step); return; }
  if (struck !== 'opens') return;
  const f = DIRS[cabinetFace(o)];
  if (dx !== f[0] || dy !== f[1]) return;
  openInPlace(next, at, step, false);
}

/**
 * The cart's cells are grouped into FILES running along the shove; a file is a lead cell plus the
 * cells behind it, and `loads[i][j]` is that file's cargo, lead-first.
 *
 * `entry` is the cart cell the shove meets first. `trace` collects a frame per transition; off by
 * default, since the clones cost.
 *
 * `tail` is a run of touching things flush BEHIND the cart, closest first, which the same shove
 * is driving. `struck` is true when a thing that rolled into the cart shoves it, not the raccoon.
 */
function shoveCart(s, cid, entry, dx, dy, { trace = false, tail = [], struck = false } = {}) {
  const oneCell = !rollsWay(SKATEBOARD.rolls, cartCells(s, cid), dx);
  const at = (p, k) => [p[0] + k * dx, p[1] + k * dy];
  const isOwn = (x, y) => inGrid(s, x, y) && cell(s, x, y).cart === cid;
  const files = cartCells(s, cid).filter(([x, y]) => !isOwn(x + dx, y + dy))
    .map(lead => {
      const f = [];
      for (let p = lead; isOwn(...p); p = at(p, -1)) f.push(p);
      return f;                                                  // [lead, ..., trail]
    });
  const aheadAt = k => files.map(f => at(f[0], k + 1));

  const first = aheadAt(0);
  const blame = first.filter(([x, y]) => !cartCanEnter(s, x, y, dx, dy));
  const tarred = n => files.some(f => isTar(cell(s, ...at(f[0], n))));
  if (blame.length && !tarred(0)) {
    const knocked = cloneState(s);
    const step = mkStep();
    for (const at of blame) strikeBack(knocked, at, dx, dy, step);
    if (step.spawned.length)
      return { ok: true, kind: PUSH, next: knocked,
               ...(trace && (f => ({ frames: f, steps: [step] }))([cloneState(s), knocked])) };
  }
  if (!blame.length) files.forEach((f, i) => {
    const back = f[f.length - 1], out = cell(s, ...back).o;
    if (out === NONE || cell(s, ...first[i]).o === NONE) return;
    if (!tipFits(s, out, back, -dx, -dy)) blame.push(tipsInto(out, back, -dx, -dy));
  });
  if (blame.length) {
    const next = cloneState(s);
    const step = mkStep();
    for (const f of files) {
      const tail = f[f.length - 1];
      const out = cell(next, ...tail).o;
      const behind = at(tail, -1);
      if (out === NONE || !canFallOff(next, out, behind, dx, dy)) continue;
      vacate(cell(next, ...tail));
      unload(next, tail, behind, out, landsAs(out), step);
      tipOut(next, out, behind, -dx, -dy, step);
    }
    if (step.moved.length)
      return { ok: true, kind: PUSH, next,
               ...(trace && (f => ({ frames: f, steps: [step] }))([cloneState(s), next])) };
    return { ok: false, reason: reasonFor(s, blame, 'canRoom'), blame };
  }

  const next = cloneState(s);
  const frames = trace ? [cloneState(s)] : null;
  const steps = trace ? [] : null;
  const loads = files.map(f => f.map(p => cell(s, ...p).o));
  const repaint = (k, from) => files.forEach((f, i) => f.forEach((p, j) => {
    const was = cell(next, ...at(p, from)), now = cell(next, ...at(p, k));
    was.o = NONE; was.cart = undefined;
    now.o = loads[i][j]; now.cart = cid;
  }));

  let n = 0, lastRoll = -1, stoppedAt = null, shed = false, stop = null;
  // `held[i]` is the front slot of file i whose load a field holds, with every slot behind it.
  const held = files.map(() => undefined);
  const catchLoads = under => files.forEach((f, i) => {
    for (let j = 0; j < (held[i] ?? f.length); j++) {
      const o = loads[i][j];
      if (o !== NONE && fieldTakes(next, [at(f[j], n)], [o], dx, dy, under)) { held[i] = j; return; }
    }
  });
  catchLoads(cellKeys(cartCells(next, cid)));

  // `run` is what still drives the cart, and `rested` what rolled behind it and then stopped.
  let run = tail, hasRolled = false;
  const rested = [], setOff = cellKeys(tail);
  const rest = cells => { if (hasRolled) rested.push(...cells); };
  const follow = step => {
    if (!run.length) return;
    const own = cellKeys(run);
    if (run.some(p => !own.has(`${p[0] + dx},${p[1] + dy}`) && !travelsInto(next, ...at(p, 1), dx, dy))) {
      rest(run); run = []; return;
    }
    const was = moveBody(next, run, dx, dy);
    const one = (a, b) => (a.pid ?? a.cart) !== undefined && a.pid === b.pid && a.cart === b.cart;
    for (let j = 0; j < run.length;) {
      let e = j + 1;
      while (e < run.length && one(was[j], was[e])) e++;
      nameMove(step, was.slice(j, e), run.slice(j, e), dx, dy);
      j = e;
    }
    run = run.map(p => at(p, 1));
    hasRolled = true;
    let i = run.findIndex((p, j) => stopOn(next, [p], dx, dy, [was[j].o], setOff));
    if (i < 0) return;
    while (i > 0 && one(was[i - 1], was[i])) i--;
    const alone = !one(was[i], was[i + 1] ?? {});
    const taken = alone && takenBy(cell(next, ...run[i]), was[i].o, 'train');
    if (taken) {
      vacate(cell(next, ...run[i]));
      if (step) step.gone.push(goneAs(step.moved.find(m => sameCell(restsOn(m), run[i])), taken));
    }
    rest(run.slice(i));
    run = run.slice(0, i);
  };
  for (;;) {
    const ahead = aheadAt(n);
    const canShed = i => tipFits(next, loads[i].at(-1), at(files[i].at(-1), n), -dx, -dy);
    const stuck = files.some(f => isTar(cell(next, ...at(f[0], n))));
    const clear = ahead.every(([x, y]) => cartCanEnter(next, x, y, dx, dy)) && !stuck;
    const incoming = ahead.map(p => (clear ? cell(next, ...p).o : NONE));
    const room = i => (incoming[i] === NONE ? -1 : loads[i].indexOf(NONE));
    const rolling = clear && files.every((f, i) =>
      (incoming[i] === NONE && held[i] === undefined) || room(i) >= 0 || canShed(i));
    const taken = rolling ? incoming : ahead.map(() => NONE);
    const end = rolling ? n + 1 : n;              // where the cart stands once this step is over
    const step = trace ? mkStep(rolling
      ? { moved: [moves({ cells: cartCells(s, cid).map(p => at(p, n)), lane: CART_LANE,
                          ref: cid, dx, dy })] }
      : {}) : null;
    const spill = [];

    files.forEach((f, i) => {
      if (rolling && taken[i] === NONE && held[i] === undefined) return;
      const load = loads[i], depth = load.length, free = rolling ? room(i) : -1;
      const top = free >= 0 ? free : depth - 1, out = free >= 0 ? NONE : load[depth - 1];
      const behind = at(f[depth - 1], end - 1);
      if (!rolling && out !== NONE
          && !canFallOff(next, out, behind, dx, dy)) return;

      const from = rolling && taken[i] === NONE ? held[i] : 0;
      for (let j = top; j > from; j--) {
        const o = load[j] = load[j - 1];
        if (step && o !== NONE) step.moved.push(moves({ o, from: at(f[j - 1], n), to: at(f[j], end), parent: cid }));
      }
      load[from] = taken[i];
      if (held[i] !== undefined && held[i] < top) held[i] = held[i] + 1 < depth ? held[i] + 1 : undefined;
      if (step && taken[i] !== NONE)
        step.moved.push(moves({ o: taken[i], from: ahead[i], to: at(f[0], end), parent: cid }));
      if (out !== NONE) {
        if (step) {
          const m = moves({ o: out, from: at(f[depth - 1], n), to: behind, parent: null, becomes: landsAs(out) });
          step.moved.push(m);
          tookIt(step, cell(next, ...behind), m);
        }
        spill.push([behind, out]);
      }
    });

    const stood = files.flatMap(f => [at(f[0], end), ...f.map(p => at(p, n))])
      .map(p => cell(next, ...p)).map(c => [c, c.o]);
    repaint(end, n);
    n = end;
    shed ||= spill.length > 0;
    for (const [p, o] of spill) {
      drop(next, p, o);
      tipOut(next, o, p, -dx, -dy, step);
    }
    for (const [c, o] of stood) if (c.o !== o) c.grip = undefined;
    if (rolling) follow(step);
    if (!rolling) { stoppedAt = stuck ? null : ahead; stop = step; break; }
    if (trace) { frames.push(cloneState(next)); steps.push(step); lastRoll = steps.length - 1; }
    catchLoads(cellKeys(cartCells(next, cid)));
    const slick = files.flat().every(p => isGrease(cell(next, ...at(p, n))));
    if (oneCell && !slick) break;
  }
  if (trace && lastRoll >= 0) steps[lastRoll].impact = true;

  // What the cart sheds as it stops goes in the beat of its blow.
  const blow = stop ?? mkStep(), passed = mkHits();
  if (n > 0 && stoppedAt) hitAhead(next, cartCells(next, cid), dx, dy, blow, passed);
  else for (const at of stoppedAt ?? []) strikeBack(next, at, dx, dy, blow);
  if (n === 0 && !shed && !blow.spawned.length)
    return stoppedAt ? { ok: false, reason: reasonFor(s, stoppedAt, 'canRoom'), blame: stoppedAt }
      : { ok: false, reason: 'tar', blame: files.map(f => f[0]) };
  blow.moved.push(...passed.bodies, ...passed.moved);
  blow.gone.push(...passed.gone);
  rested.push(...passed.rolled);
  const kicks = passed.kicks;
  if (trace && tells(blow)) {
    frames.push(cloneState(next)); steps.push(blow);
  }

  const dump = mkStep();
  rest(run);
  dropBags(next, rested, dx, dy, dump);
  if (trace && tells(dump)) { frames.push(cloneState(next)); steps.push(dump); }

  if (!struck) stepIn(s, next, ...(tail.length ? [s.rac.x + dx, s.rac.y + dy] : entry));
  if (trace) for (let k = 1; k < frames.length; k++) frames[k].rac = { ...next.rac };

  return kickOn(trace ? { ok: true, kind: PUSH, next, frames, steps } : { ok: true, kind: PUSH, next }, kicks, dx, dy, trace);
}

/**
 * Explain what direction `dir` does from the current state — without applying it.
 * Returns { ok:true, kind, next } or { ok:false, reason, blame:[[x,y]...] }.
 * `blame` is the cell list the UI paints red.
 *
 * `opts.trace` adds `frames` and `steps`. Opt-in: it costs a clone per step, and the solver walks
 * the whole state graph wanting nothing but the last board.
 */
export function explain(s, dir, opts = {}) {
  const r = tearOnGlass(s, dir, decide(s, dir, opts), opts);
  if (!r.ok) return r;
  let found = false;
  for (let y = 0; y < r.next.rows && !found; y++)
    for (let x = 0; x < r.next.cols && !found; x++) found = isMagnet(cell(r.next, x, y).o);
  let out = r;
  if (found) {
    // A walk SHARES the board it came from, and a traced action has already handed out its last
    // frame — either way the sweep writes to a copy or it writes to a board somebody else holds.
    const next = opts.trace || r.next.cells === s.cells ? cloneState(r.next) : r.next;
    const { passes, bounces } = settleMagnets(next, opts.trace);
    if (bounces) {
      const steps = [...(r.steps ?? []), ...passes.map(p => p.step)];
      return { ok: false, reason: 'magnets', blame: bounces.map(p => cameFrom(steps, p)) };
    }
    if (passes.length && opts.trace) {
      // A pass that records nothing would be a beat in which nothing moves, so its board takes
      // the place of the one before it.
      const frames = [...r.frames], steps = [...r.steps];
      for (const { frame, step } of passes) {
        if (tells(step)) {
          frames.push(frame); steps.push(step);
        } else frames[frames.length - 1] = frame;
      }
      out = { ...r, next, frames, steps };
    } else if (passes.length) out = { ...r, next };
  }
  if (r.cut) for (const b of [out.next, ...(out.frames ?? [])])
    for (const row of b.cells) for (const c of row) if (c.grip === CUT) c.grip = undefined;
  return out;
}

function decide(s, dir, opts) {
  const d = DIRS[dir];
  if (!d) throw new Error(`unknown direction: ${dir}`);
  const [dx, dy] = d;
  const x = s.rac.x, y = s.rac.y, tx = x + dx, ty = y + dy;

  if (!inGrid(s, tx, ty)) return { ok: false, reason: 'edge', blame: [] };
  const target = cell(s, tx, ty);
  if (target.wall) return { ok: false, reason: 'wall', blame: [[tx, ty]] };

  if (target.water && !isRoller(target)) return { ok: false, reason: 'water', blame: [[tx, ty]] };

  // These gates come ahead of every branch, so no branch can forget one.
  if (isGlass(target)) return { ok: false, reason: 'glass', blame: [[tx, ty]] };
  if (!mayEnter(s, tx, ty, dx, dy)) return { ok: false, reason: 'oneway', blame: [[tx, ty]] };
  if (target.o !== NONE || isCart(target)) {
    if (stuckInTar(s, tx, ty)) return { ok: false, reason: 'tar', blame: [[tx, ty]] };
  }

  // One board pair, one step. Anything with more to report builds its own.
  const done = (next, kind, step) => opts.trace
    ? (f => ({ ok: true, kind, next, frames: f, steps: [step] }))([cloneState(s), next])
    : { ok: true, kind, next };

  const ctx = { s, dir, dx, dy, tx, ty, target, o: target.o, opts, done };
  const r = pushTrain(ctx) ?? pushCart(ctx) ?? pushStop(ctx) ?? pushBag(ctx) ?? pushPane(ctx) ?? pushHeld(ctx)
    ?? pushOpenCabinet(ctx) ?? pushBody(ctx) ?? pushClosedCabinet(ctx)
    ?? pushBroom(ctx) ?? pushSlide(ctx);
  if (r) return r;
  throw new Error(`unknown occupant ${target.o} at ${tx},${ty}`);
}

// One function per thing a shove can push. Each answers with the result of the shove, or with
// null when the target is not the thing it pushes. decide asks them in the order below, and
// the first to answer decides. Two of them can match one target, so the order matters.
// A cart cell carries its cargo in `o`, so cart-ness is read before the occupant is.
function pushCart(ctx) {
  const { s, dir, dx, dy, tx, ty, target, opts, done } = ctx;
  if (!isCart(target)) return null;
  if (inAHold(s, tx, ty)) return towOrBreak(s, [tx, ty], dir, dx, dy, done, opts);
  return shoveCart(s, target.cart, [tx, ty], dx, dy, { trace: opts.trace === true });
}

// The next board shares `cells` with the board it came from. That is sound only because each
// path that writes to a board clones it first. A copy here would allocate a board for every
// free direction of every state the solver expands.
function pushStop({ s, tx, ty, o, done }) {
  if (o === NONE) return done({ cols: s.cols, rows: s.rows, cells: s.cells, rac: { x: tx, y: ty } },
    MOVE, mkStep());
  if (o === TRASH) return { ok: false, reason: 'trash', blame: [[tx, ty]] };
  return null;
}

function pushBag({ s, dx, dy, tx, ty, o, done }) {
  if (o !== BAG) return null;
  const blockers = fan(tx, ty, dx, dy).filter(([x, y]) => !isOccupiable(s, x, y));
  if (blockers.length) return { ok: false, reason: reasonFor(s, blockers, 'fan'), blame: blockers };
  const next = cloneState(s);
  const step = tearBag(next, [tx, ty], fan(tx, ty, dx, dy));
  next.rac = { x: tx, y: ty };
  return done(next, TEAR, step);
}

function tearBag(next, at, cells) {
  const step = mkStep({ gone: [leaves({ o: BAG, cells: [at] })] });
  cell(next, ...at).o = NONE;
  for (const p of cells) {
    const c = cell(next, ...p);
    const taken = takenBy(c, TRASH, 'torn open');
    step.spawned.push(arrives({ o: TRASH, cells: [p], from: at }));
    if (taken) step.gone.push(leaves({ o: TRASH, cells: [p], ...taken }));
    layTrash(c);
  }
  return step;
}

const liesOnGlass = c => c.o === BAG && isGlass(c) && !isCart(c);

const sameCell = ([ax, ay], [bx, by]) => ax === bx && ay === by;

/** The cell of the can, bin or skateboard that let go of the bag now at `at`, or null when none did. */
function letGoAt(steps, at, dx, dy) {
  for (const step of [...steps].reverse()) {
    const out = step.spawned.find(e => e.o === BAG && sameCell(e.cells[0], at));
    if (out) return out.from;
    const off = step.moved.find(m => m.o === BAG && m.parent === null && sameCell(restsOn(m), at));
    // A skateboard that rolled on as it let go stands one cell past the bag.
    if (off) return sameCell(off.cells[0], at) ? [at[0] + dx, at[1] + dy] : off.cells[0];
  }
  return null;
}

/** The cells around a bag at `at` whose things would be under its trash, but for what stands on `letGo`. */
function thingsInFan(s, at, dx, dy, letGo) {
  const cart = letGo && cell(s, ...letGo).cart;
  return fan(...at, dx, dy).filter(p => inGrid(s, ...p) && (cell(s, ...p).o !== NONE || isCart(cell(s, ...p)))
    && !(letGo && (sameCell(p, letGo) || (cart !== undefined && cell(s, ...p).cart === cart))));
}

// Each tear is a step of its own, because two of them can lay trash on one cell and a step names a
// cell once. `r.swept` names the cells that a swept line came to: there a bag can take the place of
// a bag that left, and the two boards read alike.
function tearOnGlass(s, dir, r, opts) {
  if (!r.ok || r.kind !== PUSH) return r;
  const { trace } = opts, [dx, dy] = DIRS[dir];
  const landed = [];
  for (let y = 0; y < s.rows; y++) for (let x = 0; x < s.cols; x++) {
    if (liesOnGlass(cell(r.next, x, y)) && (!liesOnGlass(cell(s, x, y)) || r.swept?.has(`${x},${y}`)))
      landed.push([x, y]);
  }
  if (!landed.length) return r;
  const { steps } = trace ? r : decide(s, dir, { ...opts, trace: true });
  const hit = landed.flatMap(at => thingsInFan(r.next, at, dx, dy, letGoAt(steps, at, dx, dy)));
  // The HUD names what stands on a blamed cell before the push.
  if (hit.length) return { ok: false, reason: 'fan', blame: hit.map(p => cameFrom(steps, p)) };
  for (const at of landed) {
    const next = trace ? cloneState(r.next) : r.next;
    const step = tearBag(next, at, [at, ...fan(...at, dx, dy).filter(p => isVacant(next, p))]);
    r = { ...r, next, ...(trace && { frames: [...r.frames, next], steps: [...r.steps, step] }) };
  }
  return r;
}

/** The one place broken glass is laid. */
export function layGlass(c) {
  if (isGrate(c)) return;
  if (isTar(c) || isGrease(c)) c.glassIn = c.ter;
  c.ter = GLASS;
}

/** Takes broken glass off cell `c`, and leaves what was under it. */
export function liftGlass(c) {
  c.ter = c.glassIn;
  c.glassIn = undefined;
}

/** The one place grease or tar, `ter`, is laid. On glass it goes under the glass. */
export function layLiquid(c, ter) {
  c.water = false; c.bridge = false; c.grate = false;
  if (isGlass(c)) c.glassIn = ter;
  else c.ter = ter;
}

/** Whether cell `c` has grease or tar, `ter`, on it or under its glass. */
export const hasLiquid = (c, ter) => c.ter === ter || c.glassIn === ter;

/** Takes grease or tar, `ter`, off cell `c`. */
export function takeLiquid(c, ter) {
  if (c.glassIn === ter) c.glassIn = undefined;
  else c.ter = undefined;
}

const isPaneAt = (s, p) => inGrid(s, ...p) && cell(s, ...p).o === PANE;

/** Turns the pane at `at`, shoved along (dx, dy), into glass on the cell `lands`. */
function shatter(next, at, lands, dx, dy, step) {
  cell(next, ...at).o = NONE;
  layGlass(cell(next, ...lands));
  step.gone.push(leaves({ o: PANE, cells: [at] }));
  step.spawned.push(arrives({ o: NONE, cells: [lands], from: at, blow: [dx, dy] }));
}

/** Breaks the pane at `at`, shoved along (dx, dy), on `next`, and writes it to `step`. */
function breakPane(next, at, dx, dy, step) {
  const ahead = [at[0] + dx, at[1] + dy];
  shatter(next, at, travelsInto(next, ...ahead, dx, dy) ? ahead : at, dx, dy, step);
}

/** Whether `cells` hold panes and nothing else. */
const panesAlone = (s, cells) => cells.length > 0 && cells.every(p => isPaneAt(s, p));

/** Breaks the panes on `cells`, shoved along (dx, dy), when they are panes alone. Returns whether they broke. */
function breakPanes(next, cells, dx, dy, step) {
  if (!panesAlone(next, cells)) return false;
  for (const p of cells) breakPane(next, p, dx, dy, step);
  return true;
}

/**
 * The answer to a push that cannot go on because of the cells `blame`. `flush` is those of them that
 * the pushed things touch.
 */
function stoppedBy(s, blame, dx, dy, done, flush = blame) {
  if (!panesAlone(s, flush)) return { ok: false, reason: reasonFor(s, blame, 'canRoom'), blame };
  const next = cloneState(s), step = mkStep();
  breakPanes(next, flush, dx, dy, step);
  return done(next, PUSH, step);
}

function pushPane(ctx) {
  const { s, dx, dy, tx, ty, o, opts } = ctx;
  if (o !== PANE) return null;
  const slick = ([x, y]) => travelsInto(s, x, y, dx, dy) && isGrease(cell(s, x, y));
  const own = [[tx, ty]];
  let k = 0;
  while (slick([tx + (k + 1) * dx, ty + (k + 1) * dy])) k++;
  const next = cloneState(s), first = mkStep();
  const crack = step => breakPane(next, [tx + k * dx, ty + k * dy], dx, dy, step);
  if (!k) { crack(first); return handOn(ctx, first, next, null, null); }
  nameMove(first, moveBody(next, own, k * dx, k * dy), own, k * dx, k * dy);
  return handOn(ctx, first, next, opts.trace ? cloneState(next) : null, null, crack);
}

function pushHeld({ s, dir, dx, dy, tx, ty, o, opts, done }) {
  if (!inAHold(s, tx, ty) || isMagnet(o)) return null;
  return towOrBreak(s, [tx, ty], dir, dx, dy, done, opts);
}

function pushOpenCabinet({ s, dx, dy, tx, ty, target, o, done }) {
  if (!isCabinetOpen(o)) return null;
  const { own, body, draw, f } = cabinetEnds(s, target.pid);
  const onDrawer = tx === draw[0] && ty === draw[1];
  if (onDrawer && dx === -f[0] && dy === -f[1])
    return shutCabinet(s, own, body, CAB_SHUTS[o], [0, 0], dx, dy, done);
  const ahead = [draw[0] + dx, draw[1] + dy];
  if (dx === f[0] && dy === f[1] && !travelsInto(s, ...ahead, dx, dy) && !isPaneAt(s, ahead))
    return shutCabinet(s, own, draw, CAB_SHUTS[o], [dx, dy], dx, dy, done);
  return null;
}

function pushBody(ctx) {
  const { s, dx, dy, target, o, opts, done } = ctx;
  if (!isMultiCell(o)) return null;
  const own = pieceCells(s, target.pid);
  const clearAt = k => blockedCells(s, own, k * dx, k * dy, dx, dy, false);
  const blame = clearAt(1);
  if (blame.length) return stoppedBy(s, blame, dx, dy, done);

  const { k, stop } = travel(s, own, dx, dy, 1);
  const next = cloneState(s);
  const { takes: bodyTakes, swallowed } = rollBy(next, own, k * dx, k * dy, 'rolled body');
  const halted = swallowed || halts(stop);
  const first = mkStep({ moved: [moves({ cells: own, lane: BODY_LANE, o, ref: target.pid, dx: k * dx, dy: k * dy })],
    gone: swallowed ? [leaves({ cells: own, lane: BODY_LANE, o, ref: target.pid, ...bodyTakes[0] })] : [] });
  return handOn(ctx, first, next, opts.trace ? cloneState(next) : null, k > 1 && !halted && shifted(own, k, dx, dy));
}

function pushTrain(ctx) {
  const { s, dx, dy, tx, ty, opts, done } = ctx;
  const group = rollingGroup(s, [tx, ty], dx, dy);
  if (!group.length || (group.length === 1 && isCart(cell(s, tx, ty)))) return null;
  if (group.some(own => own.some(p => inAHold(s, ...p)))) return null;
  const stuck = group.find(own => stuckInTar(s, ...own[0]));
  if (stuck) return { ok: false, reason: 'tar', blame: stuck };
  const lines = linesUp(group, dx, dy), { fronts } = lines;
  const front = group[fronts[0]];
  const tail = () => group.filter((_, i) => i !== fronts[0]).flat()
    .sort((a, b) => (b[0] - a[0]) * dx + (b[1] - a[1]) * dy);
  if (fronts.length === 1 && isCart(cell(s, ...front[0])))
    return shoveCart(s, cell(s, ...front[0]).cart, leadOf(front, -dx, -dy), dx, dy, { trace: opts.trace, tail: tail() });

  const next = cloneState(s), rolled = mkHits();
  const { went, fronts: ends, carts, held } = rollGroup(next, group, dx, dy, rolled, 0, lines);
  const from = ends.filter(f => !f.halted).flatMap(f => f.cells);
  if (![...went.values()].some(Boolean) && !carts.length) {
    const ahead = [...new Set(front.map(([x, y]) => cartAt(s, [x + dx, y + dy])))];
    const line = group.every(own => own.length === 1 && !isCart(cell(s, ...own[0])));
    if (line && fronts.length === 1 && ahead.length === 1 && ahead[0] !== null) {
      const entry = leadOf(front, dx, dy);
      const r = shoveCart(s, ahead[0], [entry[0] + dx, entry[1] + dy], dx, dy,
                          { trace: opts.trace, tail: [...front, ...tail()].sort((a, b) => (b[0] - a[0]) * dx + (b[1] - a[1]) * dy) });
      if (r.ok) return r;
    }
    return stoppedBy(s, held, dx, dy, done);
  }
  const first = opts.trace && mkStep({ moved: [...rolled.bodies, ...rolled.moved], gone: rolled.gone, impact: true });
  return handOn(ctx, first, next, opts.trace ? cloneState(next) : null, from.length > 0 && from, (strike, passed) => {
    for (const p of carts) hitCart(next, p, dx, dy, passed);
    dropBags(next, rolled.rolled, dx, dy, strike);
  });
}

function pushClosedCabinet({ s, dx, dy, tx, ty, o, done }) {
  if (!isCabinetClosed(o)) return null;
  const f = DIRS[cabinetFace(o)];
  if (dx === f[0] && dy === f[1]) return openCabinet(s, [tx, ty], done);
  return null;
}

function pushBroom(ctx) {
  const { s, dx, dy, tx, ty, o, opts, done } = ctx;
  if (o !== BROOM) return null;
  const line = [];
  for (let p = [tx, ty]; inGrid(s, ...p) && cell(s, ...p).o !== NONE
       && !isHalfOfABody(s, ...p) && !isCabinetClosed(cell(s, ...p).o); p = [p[0] + dx, p[1] + dy])
    line.push(p);
  const head = line[line.length - 1];
  const beyond = [head[0] + dx, head[1] + dy];
  if (line.some(([x, y]) => stuckInTar(s, x, y)))
    return { ok: false, reason: 'tar', blame: line.filter(([x, y]) => isTar(cell(s, x, y))) };
  if (!travelsInto(s, ...beyond, dx, dy)) {
    const knocked = cloneState(s);
    const step = mkStep();
    strikeBack(knocked, beyond, dx, dy, step);
    if (!step.spawned.length)
      return { ok: false, reason: reasonFor(s, [beyond], 'canRoom'), blame: [beyond] };
    return done(knocked, PUSH, step);
  }

  const bare = cloneState(s);
  lift(bare, line);
  let cap = Infinity;
  const off = [...line].reverse()
    .map(p => (cap = travel(bare, [p], dx, dy, 1, { cap, os: [cell(s, ...p).o], rolls: false }).k)).reverse();
  const landings = line.map(([x, y], i) => [x + off[i] * dx, y + off[i] * dy]);

  const next = cloneState(s);
  const step = mkStep({ moved: [], gone: [] });
  let headMoved = null;
  const was = lift(next, line);
  for (let i = line.length - 1; i >= 0; i--) {
    const [x, y] = line[i];
    const from = [x, y], to = landings[i];
    const what = was[i].o;
    const cost = takenBy(cell(next, ...to), what, 'swept');
    if (cost) {
      drop(next, to, what, 'swept');
      step.moved.push(moves({ o: what, from, to }));
      step.gone.push(leaves({ o: what, cells: [from], ...cost }));
      continue;
    }
    // Everything the cell was carrying travels with it, not just the occupant code. A link
    // left behind belongs to whatever is standing there now, which is a different board.
    writeCell(cell(next, ...to), was[i]);
    const m = moves({ o: what, from, to });
    step.moved.push(m);
    if (x === head[0] && y === head[1]) headMoved = m;
  }
  const headTo = landings.at(-1);
  const headWas = cell(s, ...head).o;
  if (sheds(headWas) && cell(next, ...headTo).o === headWas
      && tipFits(next, headWas, headTo, dx, dy)) {
    tipOut(next, headWas, headTo, dx, dy, step);
    // The head's sprite is already drawn, so its landing kind goes on its movement entry.
    // Without it the sprite keeps its old kind.
    if (headMoved) headMoved.becomes = landsAs(headWas);
  }
  const broken = landings.filter((to, i) => off[i] > 1 && isPaneAt(next, to));
  const r = handOn(ctx, step, next, broken.length && opts.trace ? cloneState(next) : null, null,
                   strike => broken.forEach(to => shatter(next, to, to, dx, dy, strike)));
  return { ...r, swept: cellKeys(landings) };
}

// One shape of shove for everything in SLIDES, so the clearance test lives in one place.
function pushSlide(ctx) {
  const { s, dx, dy, tx, ty, o, opts, done } = ctx;
  if (!SLIDES[o]) return null;
  const { slides, drops, pours } = SLIDES[o];
  const c1 = [tx + dx, ty + dy];
  const into = cartAt(s, c1);
  const blame = [];
  if (!canRest(s, c1[0], c1[1]) || !mayEnter(s, c1[0], c1[1], dx, dy)) blame.push(c1);

  let at = c1, halted = false;
  if (into === null && !blame.length && !SLIDES[o].soaks) {
    const { k, stop } = travel(s, [[tx, ty]], dx, dy, 1);
    if (k > 1) at = [tx + k * dx, ty + k * dy];
    halted = halts(stop);
  }
  const carried = at !== c1;
  const cost = into === null && !blame.length ? takenBy(cell(s, ...at), o, 'slid') : null;
  const swallowed = cost !== null;
  const c2 = [at[0] + dx, at[1] + dy];
  const tips = into === null && !swallowed && (drops !== undefined || pours === true);

  if (tips && !tipFits(s, o, at, dx, dy)) blame.push(c2);
  let shove = null;
  if (into !== null && !blame.length) {
    shove = intoCart(s, into, c1, dx, dy);
    if (shove.blame) blame.push(...shove.blame);
  }
  if (blame.length) return stoppedBy(s, blame, dx, dy, done, shove ? shove.flush : [c1]);
  const lands = tips ? slides : o;
  const next = cloneState(s);
  // The load leaves the piece, so it flies from the piece's own cell rather than appearing.
  const step = mkStep({
    moved: [moves({ o, from: [tx, ty], to: at, becomes: lands,
                    ...(into !== null && { parent: into }) })],
    ...(swallowed && { gone: [leaves({ o, cells: [[tx, ty]], ...cost })] }),
  });
  if (tips && pours) {
    step.spawned.push(arrives({ o: NONE, cells: [c2], from: [tx, ty], effect: 'pours' }));
    pour(cell(next, c2[0], c2[1]));
  } else if (tips) dropOutOf(next, [tx, ty], c2, drops, 'tipped', step);
  if (shove) applyIntoCart(s, next, into, shove, lands, step);
  else if (SLIDES[o].soaks) { soak(cell(next, ...at)); drop(next, at, lands); }
  else if (SLIDES[o].covers && cover(cell(next, ...at)))
    step.gone.push(leaves({ o, cells: [[tx, ty]], effect: 'covers' }));
  else drop(next, at, lands);

  const grip = cell(next, tx, ty).grip;
  vacate(cell(next, tx, ty));
  const rest = shove ? shove.file[0] : at;
  const keeps = () => isMagnet(o) && cell(next, ...rest).o === o;
  if (keeps()) {
    cell(next, ...rest).grip = grip;
    if (holds(cell(next, ...rest))) carryHold(next, rest, rest[0] - tx, rest[1] - ty, step);
  }
  const hands = carried && !swallowed && !shove && !halted;
  return handOn(ctx, step, next, hands && opts.trace ? cloneState(next) : null, hands && [at], strike => {
    if (keeps()) magnetResolve(next, ...rest, hands ? strike : step, false);
  });
}

export function step(s, dir) {
  const r = explain(s, dir);
  return r.ok ? r.next : null;
}

/** Throws unless the board produces exactly the declared `kind`, which is what makes a solution
 *  file self-checking rather than a hint. */
export function applyAction(s, { dir, kind }) {
  const r = explain(s, dir);
  if (!r.ok) throw new Error(`illegal ${kind} ${dir}: blocked by ${r.reason}`);
  if (r.kind !== kind) throw new Error(`declared ${kind} ${dir} but the board gives ${r.kind}`);
  return r.next;
}

export const BAGS_IN = { [BAG]: 1, [CAN_FULL]: 1, [WHEELIE]: 1, [BIN]: 1 };
export function bagsLeft(s) {
  let k = 0;
  for (const row of s.cells) for (const c of row) k += BAGS_IN[c.o] ?? 0;
  return k;
}

const cartTrash = c => isCart(c) && c.o === TRASH;
export function trashHeld(s) {
  let k = 0;
  for (const row of s.cells) for (const c of row)
    if (cartTrash(c)) k++;
  return k;
}
export const holdsGarbage = c => BAGS_IN[c.o] !== undefined || cartTrash(c);
export const garbageLeft = s => bagsLeft(s) + trashHeld(s);

const atExit = s => cell(s, s.rac.x, s.rac.y).exit;
export const exitLit = s => garbageLeft(s) === 0;
export const isWon = s => exitLit(s) && atExit(s);

const SEP = '#';                        // below 65, which is the floor every lane is packed off

/** Canonical state key. Dropping a lane from it is a SILENT bug: a can riding in a cart would read
 *  exactly like a can on the floor.
 *
 * Piece ids are labelled by first appearance in raster order, so the key does not depend on which
 * ids are in play. The codes do not say which cells form one piece.
 *
 * Packed one character per cell and offset off 'A' rather than joined as decimals, which turn
 * ambiguous at two digits — `1,0,10` and `10,1,0` both render as "1010".
 *
 * `SEP` is outside the alphabet every section uses, so no section can emit it. A separator inside
 * that alphabet is only safe while every section has a fixed length.
 *
 * The board half of this key is not cached against the cells array, on purpose. A cache is correct
 * only while nothing writes to a board after it is keyed. A write in the wrong place would hand the
 * solver a stale key, with no failure to show for it.
 */

// One pass with lazy label maps: this runs once per state generated.
//
// Each cell's fields are walked once with for-in rather than read one by one. A cell carries
// only the fields it uses, so a board holds cells of many shapes, and reading a field a cell
// does not have is the slow path.
export const stateKey = s => {
  let kinds = '', pids = '', carts = '', links = '';
  let pidLabels = null, cartLabels = null;
  for (let y = 0; y < s.rows; y++) {
    if (y) kinds += '/';
    const row = s.cells[y];
    for (let x = 0; x < s.cols; x++) {
      const c = row[x];
      let o, water, bridge, ter, cart, pid, grip;
      for (const k in c) {
        switch (k) {
          case 'o': o = c[k]; break;
          case 'water': water = c[k]; break;
          case 'bridge': bridge = c[k]; break;
          case 'ter': ter = c[k]; break;
          case 'cart': cart = c[k]; break;
          case 'pid': pid = c[k]; break;
          case 'grip': grip = c[k]; break;
        }
      }
      kinds += String.fromCharCode(65 + (o * TERRAINS + terrainFrom(water, bridge, ter)) * 2 + (cart !== undefined ? 1 : 0));
      if (pid !== undefined) {
        pidLabels ??= new Map();
        if (!pidLabels.has(pid)) pidLabels.set(pid, pidLabels.size);
        pids += String.fromCharCode(65 + pidLabels.get(pid));
      }
      if (cart !== undefined) {
        cartLabels ??= new Map();
        if (!cartLabels.has(cart)) cartLabels.set(cart, cartLabels.size);
        carts += String.fromCharCode(65 + cartLabels.get(cart));
      }
      // What is hooked to what is board state: the same pieces in the same cells, one pair
      // linked and one pair not, are two different boards.
      if (grip !== undefined && grip !== CUT) links += String.fromCharCode(65 + grip);
    }
  }
  return `${kinds}${SEP}${pids}${SEP}${carts}${SEP}${links}${SEP}${s.rac?.x},${s.rac?.y}`;
};
