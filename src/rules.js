// Treasure Trash — the rules. Pure, deterministic, no DOM, no I/O. The game, the solver
// and the verifier all import this module.

import { handleAt, anchorOf, depthLane, rasterOrder,
         CART_LANE, BODY_LANE } from './lanes.js';

// Occupant codes. `stateKey` encodes each as one printable character, so the list can grow.
export const NONE = 0, BAG = 1, CAN_FULL = 2, CAN_EMPTY = 3, TRASH = 4,
             // 6 is retired.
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
             // A barrow being CARRIED needs its own codes. One cell holds one cart, so a barrow
             // riding in something cannot also be one.
             BAR_U = 35, BAR_D = 36, BAR_L = 37, BAR_R = 38,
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
/** The codes for a barrow riding as cargo. Each code also gives the way the barrow faces. */
export const isCarriedBarrow = o => o >= BAR_U && o <= BAR_R;
const carriedAs = k => BAR_U + (k - BARROW_U);
export const carriedKind = o => BARROW_U + (o - BAR_U);
export const carriedFace = o => (isCarriedBarrow(o) ? barrowFace(carriedKind(o)) : undefined);

// --- what a cell is carrying ---------------------------------------------------------------
// A cell holds a CHAIN, not one occupant, because a carried barrow can hold another barrow.
// `o` is the outermost thing and `hold` is what rides inside it, outermost first.
//
// A bare occupant is a chain of one, so code that moves one still reads and writes `o`.

/** Everything riding in this cell, outermost first; empty when the cell holds nothing. */
export const chainOf = c => (c.o === NONE ? [] : c.hold !== undefined ? [c.o, ...c.hold] : [c.o]);

/** `hold` is cleared with `= undefined` rather than `delete`: deleting a property drops the cell
 *  into dictionary mode. */
export const setChain = (c, ch) => {
  c.o = ch.length ? ch[0] : NONE;
  if (ch.length > 1) c.hold = ch.slice(1);
  else if (c.hold !== undefined) c.hold = undefined;
};

/** Every occupant code on the board, as one flat list, at every depth of every chain. */
export const deepCells = s => {
  const out = [];
  for (const row of s.cells) for (const c of row) out.push(...chainOf(c));
  return out;
};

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
  MAG_U, MAG_D, MAG_L, MAG_R, MAGN_U, MAGN_D, MAGN_L, MAGN_R, BAR_U, BAR_D, BAR_L, BAR_R, carriedFace,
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

/** An id no piece on this board is using. A count is not safe: a piece minted with an id that
 *  another piece holds is welded to it. */
const freePid = s => {
  let top = -1;
  for (const row of s.cells) for (const c of row) if (c.pid !== undefined && c.pid > top) top = c.pid;
  return top + 1;
};

// The axis is read off the cells a piece already occupies. That costs no field of its own and no
// lane in `stateKey`.
const ROLL_AXIS = new Map([[BICYCLE, 'long'], [RUG, 'short']]);

const rollsBody = (o, cells, dx) => {
  const axis = ROLL_AXIS.get(o);
  if (axis === undefined) return false;
  const pushedLong = longAxis(cells) === (dx !== 0 ? 'x' : 'y');
  return axis === 'long' ? pushedLong : !pushedLong;
};

export const rollsHere = (s, x, y, dx, dy) => {
  const c = cell(s, x, y);
  if (isCart(c)) return isBarrow(cartKindOf(c))
    ? !isHeavyCart(s, c.cart) && barrowRollsAlong(cartKindOf(c), dx)
    : skateRollsAlong(s, c.cart, dx);
  if (isMultiCell(c.o)) return rollsBody(c.o, pieceCells(s, c.pid), dx);
  return rollsAlong(c, dx, dy);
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
export const isRoller = c =>
  !isCart(c) && (c.o === WHEELIE || c.o === WHEELIE_EMPTY || c.o === TIRE_H || c.o === TIRE_V
                 || c.o === CHAIR);

// Asked per shove rather than per kind, because the answer decides which branch is taken.
const rollsAlong = (c, dx, dy) =>
  isRoller(c) && (c.o === TIRE_H ? dx !== 0 : c.o === TIRE_V ? dy !== 0 : true);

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
  cols: s.cols, rows: s.rows, rac: { ...s.rac },
  // `hold` is the one field that is not a scalar, so it is the one a spread would SHARE. A
  // shared array is a write on one board arriving on another, which no test would see as
  // anything but a wrong answer several moves later.
  cells: s.cells.map(row => row.map(c => (c.hold ? { ...c, hold: [...c.hold] } : { ...c }))),
});

export const inGrid = (s, x, y) => x >= 0 && y >= 0 && x < s.cols && y < s.rows;
export const cell = (s, x, y) => s.cells[y][x];

// Terrain is a lane of its own, not an occupant code, because terrain and an occupant share a
// cell.
//
// Only the terrain a move can CHANGE reaches `stateKey`. A static lane cannot differ between two
// states of the same room, so encoding it would buy nothing.
export const DRY = 0, WATER = 1, BRIDGE = 2, GREASE = 3, TAR = 4, GLASS = 5, COVERED = 6;

// The terrain count, which is also the radix that `stateKey` packs terrain against.
export const TERRAINS = 7;

// `water` and `bridge` keep their own flags, because the level format, the renderer and the
// pipeline tools read them by name. Every other lane rides in `ter`. One resolver, so no caller
// has to know which of the two a lane lives in.
const terrainFrom = (water, bridge, ter) => (water ? WATER : bridge ? BRIDGE : ter ?? DRY);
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

// Carts are not interchangeable once they have kinds, and `stateKey` labels them by first
// appearance — so the kind travels in the key beside the label, or two different boards key
// alike.
export const SKATE = 0, BARROW_U = 1, BARROW_D = 2, BARROW_L = 3, BARROW_R = 4;
export const CART_KINDS = 5;
export const cartKindOf = c => c.ck ?? SKATE;

export const isBarrow = k => k >= BARROW_U && k <= BARROW_R;
export const barrowFace = k =>
  ({ [BARROW_U]: 'u', [BARROW_D]: 'd', [BARROW_L]: 'l', [BARROW_R]: 'r' })[k];
export const barrowScoops = (k, dx, dy) => {
  const f = DIRS[barrowFace(k)];
  return f !== undefined && dx === f[0] && dy === f[1];
};

// --- the magnet ------------------------------------------------------------------------------

const METAL = new Set([CAN_FULL, CAN_EMPTY, BIN, BIN_EMPTY, WHEELIE, WHEELIE_EMPTY,
                       TIRE_H, TIRE_V, BICYCLE, CHAIR,
                       CABC_U, CABC_D, CABC_L, CABC_R, CABO_U, CABO_D, CABO_L, CABO_R,
                       MAG_U, MAG_D, MAG_L, MAG_R, MAGN_U, MAGN_D, MAGN_L, MAGN_R]);
const isMetalCode = o => METAL.has(o) || isCarriedBarrow(o);
const isMetal = c => isMetalCode(c.o) || (isCart(c) && isBarrow(cartKindOf(c)));

/** What a field meets in a cell: a magnet's poles come before the barrow that carries it. */
const metalOf = c => (isCart(c) && isBarrow(cartKindOf(c)) && !isMagnet(c.o) ? carriedAs(cartKindOf(c)) : c.o);

/** Whether the cell holds a load that a pull takes off its cart, rather than cart and all. */
const ridesBoard = c => c.o !== NONE && isCart(c) && !isBarrow(cartKindOf(c));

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
    return isMetalCode(o)
      && Object.values(DIRS).some(u => (dx !== u[0] || dy !== u[1]) && ray(x, y, u, c => facing(u)(c) && !repels(c.o, o)));
  });
}
const cellKeys = cells => new Set(cells.map(([x, y]) => `${x},${y}`));

/**
 * What stops a thing that travels onto the cells `at` by (dx, dy): 'tar', 'field', 'grate' or
 * null. `os` and `skip` are as for `fieldTakes`; without `os` no field is asked.
 */
const stopOn = (s, at, dx, dy, os, skip) => {
  if (at.some(q => isTar(cell(s, ...q)))) return 'tar';
  if (os && fieldTakes(s, at, os, dx, dy, skip)) return 'field';
  return at.some(q => isGrate(cell(s, ...q))) ? 'grate' : null;
};
const halts = stop => stop === 'tar' || stop === 'field';

/**
 * How far each of a column of things travels, front first, when the field stops each one at
 * `firstCatch(i, j)` (true at the first of its offsets 1..k that a field takes) and none passes
 * the one ahead of it.
 */
function stopsOf(n, k, firstCatch) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const cap = i ? out[i - 1] : k;
    let j = 1;
    while (j < cap && !firstCatch(i, j)) j++;
    out.push(Math.min(j, cap));
  }
  return out;
}

/** The field's catch for `stopsOf`, for a line of single things, `front` first, that set off from
 *  the cells `left`. */
const fieldCatch = (s, front, left, dx, dy) => (i, j) =>
  fieldTakes(s, [[front[i][0] + j * dx, front[i][1] + j * dy]], [cell(s, ...front[i]).o], dx, dy, left);

// --- holds ---------------------------------------------------------------------------------
// A hold is an EDGE, and it is written on the HOLDER: `grip` is the signed offset along the
// holder's own axis to whatever it has hold of. Nothing is written on the held thing, which is
// what lets several holders have hold of one object without competing for a field on it — and
// what makes the direction of a hold readable, so a held magnet can tell its holder from its
// load. Both the barrow's tow and the magnet's chain ride in this one lane.

// CUT is written into the grip lane, not beside it, so every copy of a hold carries the cut with
// it. `explain` clears it from the boards it returns.
const CUT = 0;
const holds = c => c.grip !== undefined && c.grip !== CUT;

const gripAxis = (s, x, y) => {
  const c = cell(s, x, y);
  if (isMagnet(c.o)) return DIRS[magnetFace(c.o)];
  if (isCart(c) && isBarrow(cartKindOf(c))) return DIRS[barrowFace(cartKindOf(c))];
  return undefined;
};

export const gripTarget = (s, x, y) => {
  const c = cell(s, x, y);
  if (!holds(c)) return null;
  const f = gripAxis(s, x, y);
  if (!f) return null;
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
const barrowRollsAlong = (k, dx) => {
  const f = DIRS[barrowFace(k)];
  return f !== undefined && (dx !== 0) === (f[0] !== 0);
};

/**
 * A skateboard's axis comes off its footprint, the way a rug's and a bicycle's do, so there is no
 * second field to keep in step.
 */
const skateRollsAlong = (s, cid, dx) =>
  longAxis(cartCells(s, cid)) === (dx !== 0 ? 'x' : 'y');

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
  c.water = false; c.ter = COVERED;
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

const travelsInto = (s, x, y, dx, dy) =>
  isOccupiable(s, x, y) && mayEnter(s, x, y, dx, dy);

const stuckInTar = (s, tx, ty) => {
  const c = cell(s, tx, ty);
  if (isTar(c)) return true;
  if (c.o === SPONGE && isGlass(c)) return true;
  return bodyCells(s, [tx, ty]).some(([x, y]) => isTar(cell(s, x, y)));
};

const canRest = (s, x, y) => isOccupiable(s, x, y) || cartAt(s, [x, y]) !== null;

const cartAt = (s, [x, y]) => (inGrid(s, x, y) && isCart(cell(s, x, y)) ? cell(s, x, y).cart : null);

function intoCart(s, cid, entry, dx, dy) {
  const file = [];
  for (let p = entry; cartAt(s, p) === cid; p = [p[0] + dx, p[1] + dy]) file.push(p);
  const last = file[file.length - 1];
  const beyond = [last[0] + dx, last[1] + dy];
  const out = chainOf(cell(s, ...last));
  if (out.length && !isOccupiable(s, ...beyond)) return { blame: [beyond], flush: [beyond] };
  if (out.length && !tipFits(s, out[0], beyond, dx, dy))
    return { blame: [tipsInto(out[0], beyond, dx, dy)], flush: [] };
  return { file, beyond, out, dx, dy };
}

/**
 * Takes the chain `ch` off a cart at `from` and lands it on `to`. Returns what the landing cell
 * took it with, or null.
 */
function unload(next, from, to, ch, becomes, step) {
  const m = moves({ o: ch[0], from, to, parent: null, becomes });
  if (step) step.moved.push(m);
  const taken = tookIt(step, cell(next, ...to), m);
  land(next, to, ch, step, m);
  return taken;
}

function applyIntoCart(s, next, cid, { file, beyond, out, dx, dy }, o, step) {
  for (let j = file.length - 1; j > 0; j--) {
    const was = chainOf(cell(s, ...file[j - 1]));
    setChain(cell(next, ...file[j]), was);
    if (step) was.forEach((o, k) =>
      step.moved.push(moves({ o, from: file[j - 1], to: file[j], parent: cid, at: k })));
  }
  setChain(cell(next, ...file[0]), [o]);
  if (out.length && !unload(next, file[file.length - 1], beyond, out, landsAs(out[0]), step))
    tipOut(next, out[0], beyond, dx, dy, step);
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

const freeCart = s => {
  let top = -1;
  for (const row of s.cells) for (const c of row) if (c.cart !== undefined && c.cart > top) top = c.cart;
  return top + 1;
};

/**
 * The one place cargo is put down.
 *
 * And the one place a carried barrow stops being cargo. It rode as an occupant because a cell
 * holds one cart and it was in somebody else's. It stops here, rather than at each place cargo
 * leaves a cart, so no one of those places can forget and leave a barrow lying about as a code
 * nothing can shove.
 *
 * `ch` is a chain, and what comes back is what the STEP has to say about it: the id of the cart
 * the head became, when it became one.
 */
const drop = (s, at, ch, site = 'set down') => {
  const c = cell(s, ...at);
  // The lane is asked here and its answer comes back with the write, so a landing cannot be
  // half done.
  const taken = ch.map(o => takenBy(c, o, site));
  const head = ch[0];
  if (head === TRASH) { layTrash(c); return { taken }; }
  if (taken[0]) return { taken };
  if (isCarriedBarrow(head)) {
    c.cart = freeCart(s); c.ck = carriedKind(head);
    setChain(c, ch.slice(1));
    return { cart: c.cart, taken };
  }
  setChain(c, ch);
  return { taken };
};

/**
 * Lands a chain with `drop`, and writes the step entries that go with it. `m` is the `moved` entry
 * for the head, if the caller made one; everything the head was carrying travels with it and needs
 * one of its own.
 *
 * Every place a loaded chain comes to rest goes through here, so no one of them can put one
 * down and leave the load drawn where the cart used to be.
 */
const land = (s, at, ch, step, m = null) => {
  // The lane is asked before the drop, because the drop is what can change it.
  const { cart, taken } = drop(s, at, ch);
  // A cart's identity cannot ride in an occupant code, so `becomes` names all three fields.
  if (cart !== undefined && m) m.becomes = { lane: CART_LANE, o: null, ref: cart };
  if (!step) return;
  for (let i = 1; i < ch.length; i++) {
    const from = m ? anchorOf(m.cells) : at;
    step.moved.push(moves({ o: ch[i], from, to: at, at: i, rests: i - 1, parent: cart ?? null }));
    if (taken[i]) step.gone.push(leaves({ o: ch[i], cells: [from], at: i, ...taken[i] }));
  }
};

// --- the motion account -------------------------------------------------------------------
// A board says what is where, not what moved where, so a traced action carries a step. The
// schema is stage.js's contract; the branches that fill it are the spec for what goes in it.
//
//   moved    { handle, cells, o, ref, dx, dy, becomes: { lane, o, ref }, parent?, effect?, blow? }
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
// code, a piece or cart id, `null` for whichever a thing has not got. A movement's `becomes` gives
// the same fields for where it comes to rest: `lane` is how deep in that cell, or the cart or body
// lane of a thing that rests as one.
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

const FLOOR = depthLane(0);

/**
 * Builds one movement entry. An occupant gives the cell it sets off from and how deep it stands
 * there; a body gives its whole span and its own lane. What it comes to rest as defaults to what it
 * set off as — `restsIn`, `rests`, `becomes` and `becomesRef` are for the ones that land as
 * something else.
 */
export const moves = ({ from, cells, lane, at = 0, to, dx, dy, o = null, ref = null,
                        restsIn, rests = at, becomes = o, becomesRef = ref, ...rest }) => ({
  handle: handleAt(anchorOf(cells ?? [from]), lane ?? depthLane(at)),
  cells: cells ?? [from], o, ref,
  dx: dx ?? to[0] - from[0], dy: dy ?? to[1] - from[1],
  becomes: { lane: restsIn ?? lane ?? depthLane(rests), o: becomes, ref: becomesRef },
  ...rest,
});

export const arrives = ({ cells, lane = FLOOR, o = null, ref = null, from = null, ...rest }) => ({
  handle: handleAt(anchorOf(cells), lane), cells, o, ref, lane, from, ...rest,
});

export const restsOn = m => { const a = anchorOf(m.cells); return [a[0] + m.dx, a[1] + m.dy]; };
export const spanRestsOn = m => m.cells.map(([x, y]) => [x + m.dx, y + m.dy]);

export const leaves = ({ cells, lane, at = 0, o = null, ref = null, ...rest }) => ({
  handle: handleAt(anchorOf(cells), lane ?? depthLane(at)), cells, o, ref, ...rest,
});

const mkStep = (over = {}) => ({ moved: [], spawned: [], gone: [], pushes: [], impact: false, ...over });
const tells = step => step.moved.length + step.spawned.length + step.gone.length > 0;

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
  [WATER]:   o => (o === TRASH ? { effect: 'fills' } : null),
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
  'burst by sweep', 'cabinet shut', 'emptied where it landed', 'rolled', 'rolled body',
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
  if (step && taken) step.gone.push(goneAs(m, taken));
  return taken;
};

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
  const [x, y] = tipCell(at, dx, dy);
  // The raccoon is not an occupant, so `isOccupiable` cannot see it. This line checks it by hand.
  if (s.rac.x === x && s.rac.y === y) return false;
  return (t.pours ? canPour : isOccupiable)(s, x, y);
};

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
  } else {
    const { taken } = drop(s, c, [t.drops], 'tipped out');
    if (step) {
      step.spawned.push(arrives({ o: t.drops, cells: [c], from: at }));
      if (taken[0]) step.gone.push(leaves({ o: t.drops, cells: [c], ...taken[0] }));
    }
  }
  // What a container turns into on landing lands too, and the lane it landed on gets the same
  // say over that as it had over the container.
  if (t.slides !== o && !takenBy(cell(s, ...at), t.slides, 'emptied where it landed'))
    cell(s, ...at).o = t.slides;
}

const landsAs = o => (sheds(o) ? SLIDES[o].slides : o);

/**
 * A barrow in a hold is already spoken for, and a hold that outlived the thing holding it would be a
 * link pointing at nothing.
 */
const isScoopable = (s, x, y) => {
  const c = cell(s, x, y);
  return isCart(c) && isBarrow(cartKindOf(c)) && !inAHold(s, x, y)
    && cartCells(s, c.cart).length === 1;
};

const vacateCart = c => { setChain(c, []); c.cart = undefined; c.ck = undefined; };
const occupyCart = (c, cid, kind, ch) => { c.cart = cid; c.ck = kind; setChain(c, ch); };

const isHeavyCart = (s, cid) =>
  cartCells(s, cid).some(([x, y]) => chainOf(cell(s, x, y)).length > 0);

const cargoAt = (s, x, y) => {
  const c = cell(s, x, y);
  return isScoopable(s, x, y) ? [carriedAs(cartKindOf(c)), ...chainOf(c)] : chainOf(c);
};

const cartCanEnter = (s, x, y, dx, dy, swallows = true) => {
  if (!inGrid(s, x, y)) return false;
  const c = cell(s, x, y);
  if (isCart(c)) return swallows && isScoopable(s, x, y) && mayEnter(s, x, y, dx, dy);
  if (c.o === PANE || (!swallows && c.o !== NONE)) return false;
  return !c.wall && !c.exit && !isHalfOfABody(s, x, y) && mayEnter(s, x, y, dx, dy);
};

/**
 * Every hand-off goes strictly forward, so a cascade is a straight run on a finite board and cannot
 * fail to end.
 */
function handOff(next, from, dx, dy, step) {
  const moved = [], bodies = [], gone = [];
  let p = from, halted = false, kick = null;
  for (; inGrid(next, ...p) && rollsHere(next, ...p, dx, dy);) {
    const c = cell(next, ...p);
    if (isCart(c)) {
      const cid = c.cart, kind = cartKindOf(c);
      halted = true;
      if (shoveCart(next, cid, p, dx, dy, { struck: true }).ok) { kick = { cid, entry: [...p] }; break; }
      const back = [p[0] - dx, p[1] - dy];
      const it = inGrid(next, ...back) ? cell(next, ...back) : null;
      if (it && it.o !== NONE && !isMultiCell(it.o) && !isCart(it)
          && (!isBarrow(kind) || barrowScoops(kind, -dx, -dy))) {
        const took = chainOf(it);
        setChain(it, []);
        setChain(c, took);
        moved.push(moves({ o: took[0], from: back, to: [...p], parent: cid }));
      } else {
        bodies.push(moves({ cells: cartCells(next, cid), lane: CART_LANE, ref: cid, dx: 0, dy: 0,
                            effect: 'rattles', blow: [dx, dy] }));
      }
      break;
    }
    const multi = isMultiCell(c.o), pid = c.pid, code = c.o;
    const own = multi ? pieceCells(next, c.pid) : [[...p]];
    const blockedAt = j => blockedCells(next, own, j * dx, j * dy, dx, dy, false).length > 0;
    const left = cellKeys(own), os = own.map(q => cell(next, ...q).o);
    let j = 0, stop = null;
    while (!blockedAt(j + 1)) {
      j++;
      stop = stopOn(next, own.map(([x, y]) => [x + j * dx, y + j * dy]), dx, dy, os, left);
      if (stop) break;
    }
    if (j === 0) {
      const hit = blockedCells(next, own, dx, dy, dx, dy, false);
      const onto = hit.length && inGrid(next, ...hit[0]) ? cellKeys(bodyCells(next, hit[0])) : null;
      if (!onto || hit.some(([x, y]) => !onto.has(`${x},${y}`))) break;
      p = hit[0];
      continue;
    }
    letGo(next, own);
    const { was, landed, takes, swallowed } = rollBy(next, own, j * dx, j * dy, 'rolled');
    halted = swallowed || halts(stop);
    if (multi) {
      bodies.push(moves({ cells: own, lane: BODY_LANE, o: code, ref: pid,
                          dx: j * dx, dy: j * dy }));
      if (takes[0] && swallowed)
        gone.push(leaves({ cells: own, lane: BODY_LANE, o: code, ref: pid, ...takes[0] }));
    } else own.forEach(([x, y], i) => {
      moved.push(moves({ o: was[i].o, from: [x, y], to: landed[i] }));
      if (takes[i]) gone.push(leaves({ o: was[i].o, cells: [[x, y]], ...takes[i] }));
    });
    if (halted) break;
    const lead = own.reduce((a, b) => (a[0] * dx + a[1] * dy >= b[0] * dx + b[1] * dy ? a : b));
    p = [lead[0] + (j + 1) * dx, lead[1] + (j + 1) * dy];
  }
  if (!halted) strikeBack(next, p, dx, dy, step);
  return { moved, bodies, gone, kick };
}

const stepIn = (s, next, x, y) => { next.rac = isClearFloor(next, x, y) ? { x, y } : { ...s.rac }; };

/**
 * The result of a shove whose `first` step left board `next`, with the raccoon still to place.
 * `mid` is a copy of `next` as that step left it, for the trace. With `from`, the hand-off from
 * that cell writes a second step, and `after(strike)` adds to it. A cart that the hand-off struck
 * moves in steps of its own after both.
 */
function handOn({ s, dx, dy, tx, ty, opts }, first, next, mid, from, after = () => {}) {
  const strike = mkStep();
  const passed = from ? handOff(next, from, dx, dy, strike) : { moved: [], bodies: [], gone: [], kick: null };
  after(strike);
  stepIn(s, next, tx, ty);
  let r = { ok: true, kind: PUSH, next };
  if (opts.trace) {
    const second = mkStep({ spawned: strike.spawned, gone: [...strike.gone, ...passed.gone],
                            moved: [...passed.bodies, ...strike.moved, ...passed.moved] });
    const two = tells(second);
    const frames = two ? [cloneState(s), mid, next] : [cloneState(s), next];
    for (let i = 1; i < frames.length; i++) frames[i].rac = { ...next.rac };
    r = { ...r, frames, steps: two ? [{ ...first, impact: true }, second] : [first] };
  }
  if (!passed.kick) return r;
  const { cid, entry } = passed.kick;
  const c = shoveCart(next, cid, entry, dx, dy, { trace: opts.trace, struck: true });
  if (!c.ok) throw new Error(`a struck cart at ${entry} would not move a second time`);
  return opts.trace
    ? { ...r, next: c.next, frames: [...r.frames, ...c.frames.slice(1)], steps: [...r.steps, ...c.steps] }
    : { ...r, next: c.next };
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
    && ((raccoon && s.rac.x === x && s.rac.y === y) || !travelsInto(s, x, y, dx, dy)));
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

/**
 * Empties the cells `own` and returns what each held, for `put`. `= undefined`, not `delete`:
 * deleting a property drops the cell into dictionary mode and every clone and key of every state
 * descended from this one pays for it.
 */
function lift(next, own) {
  const was = own.map(([x, y]) => {
    const c = cell(next, x, y);
    return { o: c.o, hold: c.hold, pid: c.pid, cart: c.cart, ck: c.ck, grip: c.grip };
  });
  for (const [x, y] of own) {
    const c = cell(next, x, y);
    c.o = NONE; c.hold = undefined; c.pid = undefined;
    c.cart = undefined; c.ck = undefined; c.grip = undefined;
  }
  return was;
}

const writeCell = (c, w) => {
  c.o = w.o; c.hold = w.hold; c.pid = w.pid; c.cart = w.cart; c.ck = w.ck; c.grip = w.grip;
};

/**
 * Writes what `lift` took from the cells `own` onto the cells (dx, dy) on from them. A cell whose
 * `swallowed` entry is truthy writes nothing: its thing was taken where it landed.
 */
function put(next, own, was, dx, dy, swallowed = null) {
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
  const takes = landed.map(([x, y], i) => takenBy(cell(next, x, y), was[i].o, site));
  const swallowed = takes.every(Boolean);
  if (!swallowed) put(next, own, was, dx, dy);
  return { was, landed, takes, swallowed };
}

/** Ends every hold that `own` is part of: its own, and each that a holder outside it has on it. */
const letGo = (next, own) => {
  for (const [x, y] of [...own, ...holdersOf(next, ...own[0])])
    if (holds(cell(next, x, y))) cell(next, x, y).grip = undefined;
};

const onDeck = (s, p, cid) => cartAt(s, p) === cid && cell(s, ...p).o === NONE;

/** `slideBody` for a load on a board. */
function slideLoad(next, at, dx, dy, step) {
  const c = cell(next, ...at), ch = chainOf(c), { cart, grip } = c;
  const to = [at[0] + dx, at[1] + dy];
  setChain(c, []); c.grip = undefined;
  if (onDeck(next, to, cart)) {
    setChain(cell(next, ...to), ch);
    ch.forEach((o, k) => step.moved.push(moves({ o, from: at, to, parent: cart, at: k })));
  } else if (unload(next, at, to, ch, ch[0], step)) return;
  cell(next, ...to).grip = grip;
}

/** Its caller has already established that the body fits. */
function slideBody(next, at, dx, dy, step) {
  if (ridesBoard(cell(next, ...at))) { slideLoad(next, at, dx, dy, step); return; }
  const own = bodyCells(next, at);
  const { was, takes, swallowed } = rollBy(next, own, dx, dy, 'pulled');
  nameMove(step, was, own, dx, dy);
  if (swallowed && step) step.gone.push(goneAs(step.moved.at(-1), takes[0]));
}

/** With `pushed`, the thing at `at` is a magnet that a like pole drives, not one that is drawn. */
const drawIn = (next, at, dx, dy, max, pushed = false) => {
  const own = pulledCells(next, at), c = cell(next, ...at);
  const deck = ridesBoard(c) ? c.cart : null;
  const os = pushed ? [c.o] : undefined, left = cellKeys(own);
  let k = 0, aboard = deck !== null;
  const to = j => [at[0] + dx * j, at[1] + dy * j];
  while (k < max || (pushed && !aboard && isGrease(cell(next, ...to(k))))) {
    const [tx, ty] = [dx * (k + 1), dy * (k + 1)];
    aboard = deck !== null && onDeck(next, to(k + 1), deck);
    if (!aboard && blockedCells(next, own, tx, ty, dx, dy, true).length) break;
    k++;
    if (!aboard && stopOn(next, own.map(([x, y]) => [x + tx, y + ty]), dx, dy, os, left)) break;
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

/** Breaks each pane that stops the thing at `at` from going one cell along (dx, dy). Returns whether one broke. */
function breakAhead(next, at, dx, dy, step) {
  const panes = blockedCells(next, pulledCells(next, at), dx, dy, dx, dy, true).filter(p => isPaneAt(next, p));
  for (const p of panes) breakPane(next, p, dx, dy, step);
  return panes.length > 0;
}

/**
 * Slides the thing at `at` up to `max` cells along (dx, dy), and returns how many it went. With
 * `breaks`, one that cannot start because of a pane breaks the pane: the slide and the break are
 * never in one step.
 */
function haul(next, at, dx, dy, max, step, breaks, pushed) {
  const went = drawIn(next, at, dx, dy, max, pushed);
  if (went) slideBody(next, at, dx * went, dy * went, step);
  else if (breaks && max) breakAhead(next, at, dx, dy, step);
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
      && haul(next, m, ...back, max, step, true, true) > 0;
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
  } else if (!mayWalk || !breakAhead(next, at, ...f, step)) backsOff();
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
  if (standsInTar(next, m) || arrivesAt(step, at)) return [m, 0];
  if (!anchored(next, at, m) && !standsInTar(next, at)) {
    return [m, haul(next, at, -f[0], -f[1], max, step, mayWalk)];
  }
  if (!mayWalk || holdersOf(next, ...m).length) return [m, 0];
  const went = haul(next, m, f[0], f[1], max, step, true);
  return [[m[0] + f[0] * went, m[1] + f[1] * went], went];
}

/**
 * `dx,dy` is the shove that carried the magnet at `mx,my` here. With no direction, the call asks
 * the same question of a magnet that did not move, which `settleMagnets` asks of every magnet.
 *
 * Returns whether it changed anything — a link taken or dropped is board state the account never
 * mentions, so nothing downstream can see it by looking at the step.
 */
function magnetResolve(next, mx, my, step, dx = 0, dy = 0) {
  if (cell(next, mx, my).grip === CUT) return false;
  let wrote = false;
  const f = DIRS[magnetFace(cell(next, mx, my).o)];

  // `grip` says which cell, so this asks after ONE edge and never works out which end of a group it
  // stands on.
  if (holds(cell(next, mx, my))) {
    const k = cell(next, mx, my).grip;
    // This runs after the magnet has moved, and what it holds has not moved with it — so the
    // offset is stale by exactly the shove. A shove is only ever along the facing or across it.
    const along = dx * f[0] + dy * f[1];
    const lag = [mx - dx + f[0] * k, my - dy + f[1] * k];   // where the load still stands
    if (along) {
      cell(next, mx, my).grip = k - along;
    } else if (dx || dy) {
      if (inGrid(next, ...lag) && drawIn(next, lag, dx, dy, 1)) {
        slideBody(next, lag, dx, dy, step);
        wrote = true;
      } else {
        cell(next, mx, my).grip = undefined;
        wrote = true;
      }
    }
    const at = gripTarget(next, mx, my);
    const g = cell(next, mx, my).grip;
    if (g === undefined || !at || g < 1 || g > MAGNET_REACH || !isMetal(cell(next, ...at))
        || ridesBoard(cell(next, ...at)) || repels(cell(next, mx, my).o, cell(next, ...at).o)) {
      if (holds(cell(next, mx, my))) wrote = true;
      cell(next, mx, my).grip = undefined;
    } else {
      const [to, drew] = closeGap(next, [mx, my], at, Math.min(2, g - 1), step, !(dx || dy));
      if (drew) {
        [mx, my] = to;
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
    openGap(next, [mx, my], p, k, step, !(dx || dy));
    return wrote;
  }
  const [to, drew] = closeGap(next, [mx, my], p, k - 1, step, !(dx || dy));
  const gap = k - drew;
  if (ridesBoard(cell(next, to[0] + f[0] * gap, to[1] + f[1] * gap))) return wrote || drew > 0;
  cell(next, ...to).grip = gap;
  return true;
}

/**
 * `toState` calls `settleAtRest` once for every board it builds, so no caller has to remember it.
 * The steps are thrown away: nothing has happened yet, and the stage is built from the board this
 * leaves rather than played into.
 */
export function settleAtRest(s) {
  if (settleMagnets(s, false).bounces) throw new Error('the magnets would never settle');
  return s;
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

function hookTow(next, cid, dx, dy) {
  const at = cartCells(next, cid)[0];
  if (!at) return;
  const ahead = [at[0] + dx, at[1] + dy];
  if (!inGrid(next, ...ahead)) return;
  const c = cell(next, ...ahead);
  if (!isMultiCell(c.o) || holdersOf(next, ...ahead).length) return;
  const f = gripAxis(next, ...at);
  if (!f) return;
  cell(next, ...at).grip = dx * f[0] + dy * f[1];
}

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
    if (!isMagnet(cell(s, x, y).o) || !gripTarget(s, x, y)) return;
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
      cell(next, ...draw).o = NONE;
      const { taken } = drop(next, past, [shoved], 'shoved by a drawer');
      step.moved.push(moves({ o: shoved, from: draw, to: past }));
      if (taken[0]) step.gone.push(leaves({ o: shoved, cells: [draw], ...taken[0] }));
    }
  }
  // `freePid` gives the new id. A count would weld the new piece to an old one.
  const open = CAB_OPENS[o], pid = freePid(next);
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
  const { taken } = drop(next, at, [shut], 'cabinet shut');
  next.rac = { x: s.rac.x + dx, y: s.rac.y + dy };
  return done(next, PUSH, mkStep({
    moved: [moves({ cells: own, lane: BODY_LANE, o: was, ref: pid, dx: px, dy: py })],
    spawned: [arrives({ o: shut, cells: [at], from: own[0] })],
    gone: [leaves({ cells: own, lane: BODY_LANE, o: was, ref: pid }),
           ...(taken[0] ? [leaves({ o: shut, cells: [at], ...taken[0] })] : [])],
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
  const c = cell(next, ...at);
  if (isCart(c) && isBarrow(cartKindOf(c)) && isHeavyCart(next, c.cart)) {
    if (step) step.moved.push(moves({ cells: cartCells(next, c.cart), lane: CART_LANE,
                                      ref: c.cart, dx: 0, dy: 0,
                                      effect: 'rattles', blow: [dx, dy] }));
    return;
  }
  const o = c.o;
  if (o === PANE) { breakPane(next, at, dx, dy, step ?? mkStep()); return; }
  if (!isCabinetClosed(o)) return;
  const f = DIRS[cabinetFace(o)];
  if (dx !== f[0] || dy !== f[1]) return;
  openInPlace(next, at, step ?? mkStep(), false);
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
  const kind = cartKindOf(cell(s, ...entry));
  const barrow = isBarrow(kind);
  const heavy = isHeavyCart(s, cid);
  const oneCell = barrow ? heavy : !skateRollsAlong(s, cid, dx);
  const swallows = !barrow || (barrowScoops(kind, dx, dy) && !heavy);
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
  const blame = first.filter(([x, y]) => !cartCanEnter(s, x, y, dx, dy, swallows));
  const tarred = n => files.some(f => isTar(cell(s, ...at(f[0], n))));
  if (blame.length && !tarred(0)) {
    const knocked = cloneState(s);
    const step = mkStep();
    for (const at of blame) strikeBack(knocked, at, dx, dy, step);
    if (step.spawned.length)
      return { ok: true, kind: PUSH, next: knocked,
               ...(trace && (f => ({ frames: f, steps: [step] }))([cloneState(s), knocked])) };
    if (step.moved.length) return { ok: false, reason: reasonFor(s, blame, 'canRoom'), blame };
  }
  if (!blame.length) files.forEach((f, i) => {
    const back = f[f.length - 1], out = cell(s, ...back).o;
    if (out === NONE || cell(s, ...first[i]).o === NONE) return;
    if (!tipFits(s, out, back, -dx, -dy)) blame.push(tipsInto(out, back, -dx, -dy));
  });
  if (blame.length && !barrow) {
    const next = cloneState(s);
    const step = mkStep();
    for (const f of files) {
      const tail = f[f.length - 1];
      const out = chainOf(cell(next, ...tail));
      const behind = at(tail, -1);
      if (!out.length || (behind[0] === s.rac.x && behind[1] === s.rac.y)) continue;
      if (!isOccupiable(next, ...behind) || !tipFits(next, out[0], behind, -dx, -dy)) continue;
      setChain(cell(next, ...tail), []);
      unload(next, tail, behind, out, landsAs(out[0]), step);
      tipOut(next, out[0], behind, -dx, -dy, step);
    }
    if (step.moved.length)
      return { ok: true, kind: PUSH, next,
               ...(trace && (f => ({ frames: f, steps: [step] }))([cloneState(s), next])) };
  }
  if (blame.length) return { ok: false, reason: reasonFor(s, blame, 'canRoom'), blame };

  const next = cloneState(s);
  const frames = trace ? [cloneState(s)] : null;
  const steps = trace ? [] : null;
  const loads = files.map(f => f.map(([x, y]) => ({ ch: chainOf(cell(s, x, y)) })));
  const repaint = (k, from) => files.forEach((f, i) => f.forEach((p, j) => {
    vacateCart(cell(next, ...at(p, from)));
    occupyCart(cell(next, ...at(p, k)), cid, kind, loads[i][j].ch);
  }));

  let n = 0, lastRoll = -1, stoppedAt = null, shed = false;
  // `held[i]` is the front slot of file i whose chain a field holds, with every slot behind it.
  const held = files.map(() => undefined);
  const catchLoads = under => files.forEach((f, i) => {
    for (let j = 0; j < (held[i] ?? f.length); j++) {
      const ch = loads[i][j].ch;
      if (ch.length && fieldTakes(next, [at(f[j], n)], [ch[0]], dx, dy, under)) { held[i] = j; return; }
    }
  });
  if (!barrow) catchLoads(cellKeys(cartCells(next, cid)));
  for (;;) {
    const ahead = aheadAt(n);
    const canShed = i => {
      const load = loads[i], out = load[load.length - 1];
      if (!out.ch.length) return true;
      return tipFits(next, out.ch[0], at(files[i][load.length - 1], n), -dx, -dy);
    };
    const mouth = swallows && (!barrow || n === 0);
    const stuck = files.some(f => isTar(cell(next, ...at(f[0], n))));
    const clear = ahead.every(([x, y]) => cartCanEnter(next, x, y, dx, dy, mouth)) && !stuck;
    const incoming = clear ? ahead.map(([x, y]) => cargoAt(next, x, y)) : ahead.map(() => []);
    // Which of them were CARTS before they were cargo. The board holds a cart there, so the
    // entry that takes one aboard has to name the cart lane rather than an occupant lane that
    // nothing answers to yet.
    const wasCart = ahead.map(([x, y]) => (clear && isScoopable(next, x, y) ? cell(next, x, y).cart : undefined));
    const rolling = clear && files.every((f, i) => !(incoming[i].length || held[i] !== undefined) || canShed(i));
    const taken = rolling ? incoming : ahead.map(() => []);
    const end = rolling ? n + 1 : n;              // where the cart stands once this step is over
    const step = trace ? mkStep(rolling
      ? { moved: [moves({ cells: cartCells(s, cid).map(p => at(p, n)), lane: CART_LANE,
                          ref: cid, dx, dy })] }
      : {}) : null;
    const spill = [];

    files.forEach((f, i) => {
      if (rolling && !taken[i].length && held[i] === undefined) return;
      if (!rolling && isBarrow(kind)) return;
      const load = loads[i], depth = load.length, out = load[depth - 1];
      const behind = at(f[depth - 1], end - 1);
      if (!rolling && out.ch.length
          && (!isOccupiable(next, ...behind) || !tipFits(next, out.ch[0], behind, -dx, -dy))) return;

      const from = rolling && !taken[i].length ? held[i] : 0;
      for (let j = depth - 1; j > from; j--) {
        const it = load[j] = load[j - 1];
        if (step) it.ch.forEach((o, k) => step.moved.push(
          moves({ o, from: at(f[j - 1], n), to: at(f[j], end), parent: cid, at: k })));
      }
      load[from] = { ch: taken[i] };
      if (held[i] !== undefined) held[i] = held[i] + 1 < depth ? held[i] + 1 : undefined;
      if (step && taken[i].length) {
        step.moved.push(wasCart[i] !== undefined
          ? moves({ cells: [ahead[i]], lane: CART_LANE, ref: wasCart[i],
                    from: ahead[i], to: at(f[0], end), parent: cid,
                    restsIn: FLOOR, becomes: taken[i][0], becomesRef: null })
          : moves({ o: taken[i][0], from: ahead[i], to: at(f[0], end), parent: cid }));
        for (let k = 1; k < taken[i].length; k++)
          step.moved.push(moves({ o: taken[i][k], from: ahead[i], to: at(f[0], end), parent: cid,
                                  at: wasCart[i] !== undefined ? k - 1 : k, rests: k }));
      }
      if (out.ch.length) {
        if (step) {
          const m = moves({ o: out.ch[0], from: at(f[depth - 1], n), to: behind, parent: null,
                            becomes: landsAs(out.ch[0]) });
          step.moved.push(m);
          tookIt(step, cell(next, ...behind), m);
        }
        spill.push([behind, out.ch]);
      }
    });

    repaint(end, n);
    if (rolling && tail.length) {
      const run = tail.map(c => at(c, n));
      nameMove(step, moveBody(next, run, dx, dy), run, dx, dy);
    }
    n = end;
    shed ||= spill.length > 0;
    for (const [[x, y], ch] of spill) {
      const m = step && step.moved.find(e =>
        e.o === ch[0] && restsOn(e)[0] === x && restsOn(e)[1] === y);
      land(next, [x, y], ch, step, m);
      tipOut(next, ch[0], [x, y], -dx, -dy, step);
    }
    if (trace && (rolling || step.moved.length)) {
      frames.push(cloneState(next)); steps.push(step);
      if (rolling) lastRoll = steps.length - 1;
    }
    if (!rolling) { stoppedAt = stuck ? null : ahead; break; }
    const aboard = cartCells(next, cid), under = cellKeys(aboard);
    if (barrow && fieldTakes(next, aboard, aboard.map(q => metalOf(cell(next, ...q))), dx, dy, under)) break;
    catchLoads(under);
    const slick = files.some(f => isGrease(cell(next, ...at(f[0], n))));
    if (!slick && (oneCell || (barrow && taken.some(ch => ch.length)))) break;
  }
  if (trace && lastRoll >= 0) steps[lastRoll].impact = true;

  const blow = mkStep();
  for (const at of stoppedAt ?? []) strikeBack(next, at, dx, dy, blow);
  if (n === 0 && !shed && !blow.spawned.length)
    return stoppedAt ? { ok: false, reason: reasonFor(s, stoppedAt, 'canRoom'), blame: stoppedAt }
      : { ok: false, reason: 'tar', blame: files.map(f => f[0]) };
  if (trace && (blow.moved.length || blow.spawned.length)) {
    frames.push(cloneState(next)); steps.push(blow);
  }

  if (!struck) stepIn(s, next, ...(tail.length ? [s.rac.x + dx, s.rac.y + dy] : entry));
  if (trace) for (let k = 1; k < frames.length; k++) frames[k].rac = { ...next.rac };

  return trace ? { ok: true, kind: PUSH, next, frames, steps } : { ok: true, kind: PUSH, next };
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
  const r = decide(s, dir, opts);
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
  const r = pushCart(ctx) ?? pushStop(ctx) ?? pushBag(ctx) ?? pushPane(ctx) ?? pushHeld(ctx)
    ?? pushOpenCabinet(ctx) ?? pushBody(ctx) ?? pushRollers(ctx) ?? pushClosedCabinet(ctx)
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
  const kind = cartKindOf(target);
  if (isBarrow(kind) && !barrowRollsAlong(kind, dx)) return barrowSideways(ctx);
  if (inAHold(s, tx, ty)) return towOrBreak(s, [tx, ty], dir, dx, dy, done, opts);
  const hooked = isBarrow(kind) ? barrowHook(ctx) : null;
  if (hooked) return hooked;
  const res = shoveCart(s, target.cart, [tx, ty], dx, dy, { trace: opts.trace === true });
  if (res.ok && isBarrow(kind)) {
    hookTow(res.next, target.cart, dx, dy);
    if (res.frames) hookTow(res.frames.at(-1), target.cart, dx, dy);
  }
  return res;
}

function barrowSideways({ s, dx, dy, tx, ty, target, done }) {
  const kind = cartKindOf(target);
  const to = [tx + dx, ty + dy], out = [to[0] + dx, to[1] + dy];
  const load = chainOf(target);
  if (!travelsInto(s, ...to, dx, dy)) return stoppedBy(s, [to], dx, dy, done);
  if (load.length && !travelsInto(s, ...out, dx, dy))
    return { ok: false, reason: reasonFor(s, [out], 'canRoom'), blame: [out] };
  if (load.length && !tipFits(s, load[0], out, dx, dy))
    return { ok: false, reason: reasonFor(s, [tipsInto(load[0], out, dx, dy)], 'canRoom'),
             blame: [tipsInto(load[0], out, dx, dy)] };
  const next = cloneState(s);
  const step = mkStep();
  cell(next, tx, ty).grip = undefined;
  cell(next, tx, ty).cart = undefined; cell(next, tx, ty).ck = undefined;
  setChain(cell(next, tx, ty), []);
  const landed = cell(next, ...to);
  landed.cart = target.cart; landed.ck = kind; setChain(landed, []);
  // Named in the CART lane: an occupant entry on this cell would name a sprite of code NONE,
  // which the stage does not hold and cannot animate.
  step.moved.push(moves({ cells: cartCells(s, target.cart), lane: CART_LANE,
                          ref: target.cart, dx, dy }));
  if (load.length) {
    unload(next, [tx, ty], out, load, landsAs(load[0]), step);
    tipOut(next, load[0], out, dx, dy, step);
  }
  stepIn(s, next, tx, ty);
  return done(next, PUSH, step);
}

function barrowHook({ s, dx, dy, tx, ty, done }) {
  const ahead = [tx + dx, ty + dy];
  if (!inGrid(s, ...ahead) || !isMultiCell(cell(s, ...ahead).o) || holdersOf(s, ...ahead).length)
    return null;
  const next = cloneState(s);
  const f = gripAxis(next, tx, ty);
  if (!f) return null;
  cell(next, tx, ty).grip = dx * f[0] + dy * f[1];
  return done(next, PUSH, mkStep());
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
  const step = mkStep({ gone: [leaves({ o: BAG, cells: [[tx, ty]] })] });
  for (const [fx, fy] of fan(tx, ty, dx, dy)) {
    const c = cell(next, fx, fy);
    const taken = takenBy(c, TRASH, 'torn open');
    step.spawned.push(arrives({ o: TRASH, cells: [[fx, fy]], from: [tx, ty] }));
    if (taken) step.gone.push(leaves({ o: TRASH, cells: [[fx, fy]], ...taken }));
    layTrash(c);
  }
  cell(next, tx, ty).o = NONE;
  next.rac = { x: tx, y: ty };
  return done(next, TEAR, step);
}

const isPaneAt = (s, p) => inGrid(s, ...p) && cell(s, ...p).o === PANE;

/** Turns the pane at `at`, shoved along (dx, dy), into glass on the cell `lands`. */
function shatter(next, at, lands, dx, dy, step) {
  cell(next, ...at).o = NONE;
  const c = cell(next, ...lands);
  if (!isGrate(c)) {
    if (isTar(c) || isGrease(c)) c.glassIn = c.ter;
    c.ter = GLASS;
  }
  step.gone.push(leaves({ o: PANE, cells: [at] }));
  step.spawned.push(arrives({ o: NONE, cells: [lands], from: at, blow: [dx, dy] }));
}

/** Breaks the pane at `at`, shoved along (dx, dy), on `next`, and writes it to `step`. */
function breakPane(next, at, dx, dy, step) {
  const ahead = [at[0] + dx, at[1] + dy];
  shatter(next, at, travelsInto(next, ...ahead, dx, dy) ? ahead : at, dx, dy, step);
}

/**
 * The answer to a push that cannot go on because of the cells `blame`. `flush` is those of them that
 * the pushed things touch.
 */
function stoppedBy(s, blame, dx, dy, done, flush = blame) {
  const panes = flush.filter(p => isPaneAt(s, p));
  if (!panes.length) return { ok: false, reason: reasonFor(s, blame, 'canRoom'), blame };
  const next = cloneState(s), step = mkStep();
  for (const at of panes) breakPane(next, at, dx, dy, step);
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

  // The leading end is the cell furthest along the shove, so a body needs no field to say
  // which end it is.
  const lead = own.reduce((a, b) => (a[0] * dx + a[1] * dy >= b[0] * dx + b[1] * dy ? a : b));

  // The roll axis is not stored. `rollsBody` reads it off the footprint.
  let k = 1;
  const rolls = rollsBody(o, own, dx);
  const travels = () => rolls || isGrease(cell(s, lead[0] + k * dx, lead[1] + k * dy));
  const stop = j => stopOn(s, own.map(([x, y]) => [x + j * dx, y + j * dy]), dx, dy, own.map(() => o), cellKeys(own));
  while (travels() && !clearAt(k + 1).length && !stop(k)) k++;

  const next = cloneState(s);
  const { takes: bodyTakes, swallowed } = rollBy(next, own, k * dx, k * dy, 'rolled body');
  const halted = swallowed || halts(stop(k));
  const first = mkStep({ moved: [moves({ cells: own, lane: BODY_LANE, o, ref: target.pid, dx: k * dx, dy: k * dy })],
    gone: swallowed ? [leaves({ cells: own, lane: BODY_LANE, o, ref: target.pid, ...bodyTakes[0] })] : [] });
  return handOn(ctx, first, next, opts.trace ? cloneState(next) : null,
                ROLL_AXIS.has(o) && !halted && [lead[0] + (k + 1) * dx, lead[1] + (k + 1) * dy]);
}

function pushRollers(ctx) {
  const { s, dx, dy, tx, ty, target, opts, done } = ctx;
  if (!rollsAlong(target, dx, dy)) return null;
  const train = [];
  for (let p = [tx, ty]; inGrid(s, ...p) && rollsAlong(cell(s, ...p), dx, dy); p = [p[0] + dx, p[1] + dy])
    train.push(p);
  const lead = train[train.length - 1];

  let k = 0, stuck = false;
  while (travelsInto(s, lead[0] + (k + 1) * dx, lead[1] + (k + 1) * dy, dx, dy)) {
    k++;
    if ((stuck = stopOn(s, [[lead[0] + k * dx, lead[1] + k * dy]], dx, dy) !== null)) break;
  }
  if (k === 0) {
    const ahead = [lead[0] + dx, lead[1] + dy];
    if (inGrid(s, ...ahead) && isCart(cell(s, ...ahead))) {
      // `train` runs rear-first; the cart wants it closest-first.
      const r = shoveCart(s, cell(s, ...ahead).cart, ahead, dx, dy,
                          { trace: opts.trace, tail: [...train].reverse() });
      if (r.ok) return r;
    }
    return stoppedBy(s, [ahead], dx, dy, done);
  }

  const caughtAt = fieldCatch(s, [...train].reverse(), cellKeys(train), dx, dy);
  const off = stopsOf(train.length, k, caughtAt).reverse();
  const free = !stuck && off.at(-1) === k && !caughtAt(0, k);
  const to = ([x, y], i) => [x + off[i] * dx, y + off[i] * dy];

  const rear = train[0];
  const rearIsWheelie = cell(s, ...rear).o === WHEELIE;
  const back = rearIsWheelie ? [rear[0] + (off[0] - 1) * dx, rear[1] + (off[0] - 1) * dy] : null;

  const rolled = cloneState(s);
  const was = lift(rolled, train);
  const swallowed = [];
  const costs = train.map((p, i) => {
    const cost = takenBy(cell(rolled, ...to(p, i)), was[i].o, 'train');
    if (cost) swallowed.push([p, was[i].o, cost]);
    return cost;
  });
  train.forEach((p, i) => put(rolled, [p], [was[i]], off[i] * dx, off[i] * dy, [costs[i]]));
  if (back && !swallowed.length && !isOccupiable(rolled, back[0], back[1]))
    return { ok: false, reason: reasonFor(s, [back], 'canRoom'), blame: [back] };

  const next = opts.trace ? cloneState(rolled) : rolled;
  const shedAt = back && !swallowed.length ? back : null;
  let shedTaken = null;
  if (shedAt) {
    cell(next, ...to(rear, 0)).o = WHEELIE_EMPTY;
    shedTaken = drop(next, shedAt, [BAG], 'shed behind a bin').taken[0];
  }

  const first = opts.trace && mkStep({
    moved: train.map((p, i) => moves({ o: cell(s, ...p).o, from: p, to: to(p, i) })),
    gone: swallowed.map(([[x, y], o, cost]) => leaves({ o, cells: [[x, y]], ...cost })),
    impact: true,
  });
  return handOn(ctx, first, next, rolled, free && [lead[0] + (k + 1) * dx, lead[1] + (k + 1) * dy], strike => {
    if (!shedAt) return;
    const rearTo = to(rear, 0);
    strike.moved.push(moves({ o: WHEELIE, from: rearTo, to: rearTo, becomes: WHEELIE_EMPTY }));
    strike.spawned.push(arrives({ o: BAG, cells: [shedAt], from: rearTo }));
    if (shedTaken) strike.gone.push(leaves({ o: BAG, cells: [shedAt], ...shedTaken }));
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

  let k = 1;
  while (travelsInto(s, head[0] + (k + 1) * dx, head[1] + (k + 1) * dy, dx, dy)) k++;

  const front = [...line].reverse(), caught = fieldCatch(s, front, cellKeys(line), dx, dy);
  const off = stopsOf(line.length, k, (i, j) =>
    !isGrease(cell(s, front[i][0] + j * dx, front[i][1] + j * dy)) || caught(i, j)).reverse();
  const landings = line.map(([x, y], i) => [x + off[i] * dx, y + off[i] * dy]);
  for (let i = 0; i < line.length; i++) {
    const [x, y] = line[i];
    if (cell(s, x, y).o !== BAG || i === line.length - 1) continue;
    if (isGlass(cell(s, ...landings[i]))) return { ok: false, reason: 'glass', blame: [landings[i]] };
  }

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
      drop(next, to, [what], 'swept');
      step.moved.push(moves({ o: what, from, to }));
      step.gone.push(leaves({ o: what, cells: [from], ...cost }));
      continue;
    }
    if (what === BAG && isGlass(cell(next, ...to))) {
      step.gone.push(leaves({ o: BAG, cells: [from] }));
      for (const [fx, fy] of fan(to[0], to[1], dx, dy)) {
        if (!isOccupiable(next, fx, fy)) continue;
        const taken = takenBy(cell(next, fx, fy), TRASH, 'burst by sweep');
        step.spawned.push(arrives({ o: TRASH, cells: [[fx, fy]], from: to }));
        if (taken) step.gone.push(leaves({ o: TRASH, cells: [[fx, fy]], ...taken }));
        layTrash(cell(next, fx, fy));
      }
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
    if (headMoved) headMoved.becomes.o = landsAs(headWas);
  }
  const broken = landings.filter((to, i) => off[i] > 1 && isPaneAt(next, to));
  return handOn(ctx, step, next, broken.length && opts.trace ? cloneState(next) : null, null,
                strike => broken.forEach(to => shatter(next, to, to, dx, dy, strike)));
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
  const setOff = at;
  if (into === null && !blame.length && !SLIDES[o].soaks) {
    const stop = q => stopOn(s, [q], dx, dy, [o], cellKeys([[tx, ty]]));
    while (isGrease(cell(s, ...at)) && travelsInto(s, at[0] + dx, at[1] + dy, dx, dy) && !stop(at))
      at = [at[0] + dx, at[1] + dy];
    halted = halts(stop(at));
  }
  const carried = at !== setOff;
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
  } else if (tips) {
    const { taken } = drop(next, c2, [drops], 'tipped');
    step.spawned.push(arrives({ o: drops, cells: [c2], from: [tx, ty] }));
    if (taken[0]) step.gone.push(leaves({ o: drops, cells: [c2], ...taken[0] }));
  }
  if (shove) applyIntoCart(s, next, into, shove, lands, step);
  else if (SLIDES[o].soaks) { soak(cell(next, ...at)); drop(next, at, [lands]); }
  else if (SLIDES[o].covers && cover(cell(next, ...at)))
    step.gone.push(leaves({ o, cells: [[tx, ty]], effect: 'covers' }));
  else drop(next, at, [lands]);

  const grip = cell(next, tx, ty).grip;
  cell(next, tx, ty).o = NONE;
  cell(next, tx, ty).grip = undefined;
  const hands = carried && !swallowed && !shove && !halted;
  return handOn(ctx, step, next, hands && opts.trace ? cloneState(next) : null, hands && [at[0] + dx, at[1] + dy], strike => {
    const rest = shove ? shove.file[0] : at;
    if (!isMagnet(o) || cell(next, ...rest).o !== o) return;
    cell(next, ...rest).grip = grip;
    magnetResolve(next, ...rest, hands ? strike : step, dx, dy);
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
  for (const o of deepCells(s)) k += BAGS_IN[o] ?? 0;
  return k;
}

export function trashHeld(s) {
  let k = 0;
  for (const row of s.cells) for (const c of row)
    if (isCart(c)) for (const o of chainOf(c)) if (o === TRASH) k++;
  return k;
}

const atExit = s => cell(s, s.rac.x, s.rac.y).exit;
export const exitLit = s => bagsLeft(s) === 0 && trashHeld(s) === 0;
export const isWon = s => exitLit(s) && atExit(s);

const SEP = '#';                        // below 65, which is the floor every lane is packed off

/** Canonical state key. Dropping a lane from it is a SILENT bug: a can riding in a cart would read
 *  exactly like a can on the floor.
 *
 * Piece ids are labelled by first appearance in raster order, so the key does not depend on which
 * ids are in play. The codes do not say which cells form one piece.
 *
 * A cart's kind is folded into its label, because two carts of different kinds that swap positions
 * would otherwise share a key.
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
  let kinds = '', pids = '', carts = '', links = '', holds = '';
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
        carts += String.fromCharCode(65 + cartLabels.get(cart) * CART_KINDS + cartKindOf(c));
      }
      // What is hooked to what is board state: the same pieces in the same cells, one pair
      // linked and one pair not, are two different boards.
      if (grip !== undefined && grip !== CUT) links += String.fromCharCode(78 + grip);
      // What a carried barrow is holding, and what THAT is holding. Variable length, so each
      // one is written with its own count — the cells it belongs to are the ones the kinds lane
      // already says hold a carried barrow, in this same order, and every one of them writes a
      // count even when it is nothing. Two boards differing only in what is stowed out of sight
      // are two boards, and without this the solver would take the second for the first.
      if (isCarriedBarrow(o)) {
        const h = c.hold ?? [];
        holds += String.fromCharCode(65 + h.length);
        for (const o of h) holds += String.fromCharCode(65 + o);
      }
    }
  }
  return `${kinds}${SEP}${pids}${SEP}${carts}${SEP}${links}${SEP}${holds}${SEP}${s.rac.x},${s.rac.y}`;
};
