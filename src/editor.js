// The level editor: the room is the board you play, and you change it by hand as you play it.
import { createTurns } from './turns.js';
import { createLiveBoard } from './liveBoard.js';
import { probeBoard } from './debug.js';
import { KEY, pageKey } from './keys.js';
import { emptyBoard, pickUp, setDown, turn, paint, wipe, wipesAt, resize, settled, PAINT_NAMES } from './place.js';
import { shelfBoard } from './shelf.js';
import { stageFrom, carryLook, decorOf } from './stage.js';
import { stateKey } from './rules.js';
import { loadRooms, saveRooms, roomOf, facesOf } from './rooms.js';
import { atOnce } from './winSearch.js';

const NEW_SIZE = 8, SEED = 1;
// A press that moves less than this, in screen px, is a click.
const CLICK_PX = 4;
const $ = id => document.getElementById(id);

const turns = createTurns();
const shelf = shelfBoard();
const store = await loadRooms();
let open = null;

const boardCv = $('board'), shelfCv = $('shelf');
const roomView = await createLiveBoard({ cv: boardCv, pixel: true, state: () => turns.state, onFlash: () => {},
  look: () => ({ armed: turns.armed, fan: false }), drawn: () => fit(boardCv, $('roomwrap'), EDGE_PX) });
const shelfView = await createLiveBoard({ cv: shelfCv, pixel: true, state: () => shelf, onFlash: () => {},
  look: () => ({ armed: null, fan: false }), drawn: () => fit(shelfCv, $('shelfwrap')) });
shelfView.rest(SEED, null);

// The thing in hand, drawn on a board of its own size that follows the pointer.
const ghostCv = $('ghost');
let ghost = null;
const ghostView = await createLiveBoard({ cv: ghostCv, pixel: true, state: () => ghost.board, onFlash: () => {},
  look: () => ({ armed: null, fan: false }), drawn: () => {} });

function showGhost(thing, e) {
  const cells = thing.cells ?? [[0, 0]], xs = cells.map(c => c[0]), ys = cells.map(c => c[1]);
  const at = [-Math.min(...xs), -Math.min(...ys)];
  const board = setDown(emptyBoard(Math.max(...xs) + at[0] + 1, Math.max(...ys) + at[1] + 1), thing, at).board;
  ghost = { board, at };
  ghostView.clear(); ghostView.rest(SEED, null); ghostView.render();
  const k = boardCv.getBoundingClientRect().width / boardCv.width;
  ghostCv.style.width = `${ghostCv.width * k}px`; ghostCv.style.height = `${ghostCv.height * k}px`;
  ghostCv.hidden = false;
  moveGhost(e);
}
function moveGhost(e) {
  const r = ghostCv.getBoundingClientRect(), cs = r.width / ghost.board.cols;
  ghostCv.style.left = `${e.clientX - (ghost.at[0] + 0.5) * cs}px`;
  ghostCv.style.top = `${e.clientY - (ghost.at[1] + 0.5) * cs}px`;
}
function hideGhost() { ghostView.clear(); ghostCv.hidden = true; }

// ---- edits ----

/** The sprites that `thing` stands as, set down alone on the room with its pressed cell on `at`. */
const spritesOf = (thing, at) =>
  stageFrom(setDown(emptyBoard(turns.state.cols, turns.state.rows), thing, at).board, SEED).sprites;

/** Where each sprite of the room went, when the thing that stood as `was` now stands as `now`. */
function moved(was, now) {
  const went = new Map(), left = [...now];
  for (const sp of was) {
    const i = left.findIndex(n => n.kind === sp.kind && n.o === sp.o);
    went.set(`${sp.kind} ${sp.x},${sp.y}`, left.splice(i, 1)[0]);
  }
  return sp => { const w = went.get(`${sp.kind} ${sp.x},${sp.y}`); return w ? [w.x, w.y] : [sp.x, sp.y]; };
}

/** A stage for `board` that keeps the look of each thing on `kept`. */
function stageFor(board, kept, whereNow) {
  const stage = stageFrom(board, SEED, null);
  carryLook(kept, stage, whereNow);
  return stage;
}

/**
 * Makes `board` the level, its magnets pulled. `whereNow` says where each sprite of the board in
 * hand went. `drop`, when the edit set a thing down, is `{ before, step }`: the board without the
 * thing, and the step that `setDown` answered, which plays when the ground took the thing.
 * `within`: the edit is part of the one made last. Answers whether the board took the edit.
 */
function commit(board, { whereNow, drop, within = false } = {}) {
  const level = settled(board);
  if (!level) return;
  roomView.edit(kept => {
    const stage = stageFor(level, kept, whereNow);
    turns.edit(level, decorOf(stage), { within });
    if (!drop?.step.gone.length || stateKey(level) !== stateKey(board)) return { stage };
    return { stage: stageFor(drop.before, kept, whereNow), prev: drop.before,
      r: { ok: true, steps: [drop.step], frames: [drop.before, board] } };
  }, { within });
  saveRoom();
  return true;
}

/** Moves the thing pressed at `from` on `source` to cell `to` of the room, or off it when `to` is null. */
function carry(source, from, to, cartToo) {
  const onRoom = source === 'room';
  const up = pickUp(onRoom ? turns.state : shelf, from, { cart: cartToo });
  if (!up) return;
  const base = onRoom ? up.board : turns.state;
  if (!to) { if (onRoom) commit(base); return; }
  const down = setDown(base, up.thing, to);
  if (!down) return;
  commit(down.board, { whereNow: onRoom ? moved(spritesOf(up.thing, from), spritesOf(up.thing, to)) : undefined,
    drop: { before: base, step: down.step } });
}

function turnAt(at) {
  const t = turn(turns.state, at);
  if (t) commit(t.board, { whereNow: moved(spritesOf(t.was, at), spritesOf(t.now, at)), drop: t });
}

function grow(side, by) {
  const next = resize(turns.state, side, by);
  if (!next) return;
  const dx = side === 'left' ? by : 0, dy = side === 'top' ? by : 0;
  commit(next, { whereNow: sp => [sp.x + dx, sp.y + dy] });
}

// ---- paint ----

let brush = null;
for (const name of PAINT_NAMES) {
  const b = $(`paint-${name}`);
  b.onclick = () => {
    brush = brush === name ? null : name;
    for (const n of PAINT_NAMES) $(`paint-${n}`).classList.toggle('on', n === brush);
    boardCv.classList.toggle('painting', !!brush);
  };
}

/** One stroke is one edit: the first cell makes it, and each cell after changes it. */
function strokeAt(stroke, at) {
  const key = String(at);
  if (stroke.done.has(key)) return;
  stroke.done.add(key);
  const next = (stroke.wipes ? wipe : paint)(turns.state, at, stroke.name);
  if (!next) return;
  if (commit(next, { within: stroke.started })) stroke.started = true;
}

// ---- the pointer ----

const cellOf = (cv, s, e) => {
  const r = cv.getBoundingClientRect();
  const at = [Math.floor((e.clientX - r.left) / r.width * s.cols), Math.floor((e.clientY - r.top) / r.height * s.rows)];
  return at[0] >= 0 && at[1] >= 0 && at[0] < s.cols && at[1] < s.rows ? at : null;
};
let press = null;

boardCv.addEventListener('pointerdown', e => {
  const at = cellOf(boardCv, turns.state, e);
  if (!at) return;
  e.preventDefault();
  if (brush) {
    press = { stroke: { name: brush, wipes: wipesAt(turns.state, at, brush), done: new Set(), started: false } };
    strokeAt(press.stroke, at);
  } else press = { source: 'room', at, x: e.clientX, y: e.clientY, cartToo: e.shiftKey };
});
shelfCv.addEventListener('pointerdown', e => {
  const at = cellOf(shelfCv, shelf, e), up = at && pickUp(shelf, at);
  if (!up) return;
  e.preventDefault();
  press = { source: 'shelf', at, x: e.clientX, y: e.clientY };
  showGhost(up.thing, e);
});
addEventListener('pointermove', e => {
  if (!ghostCv.hidden) moveGhost(e);
  if (!press?.stroke) return;
  const at = cellOf(boardCv, turns.state, e);
  if (at) strokeAt(press.stroke, at);
});
addEventListener('pointerup', e => {
  const p = press;
  press = null;
  if (!ghostCv.hidden) hideGhost();
  if (!p || p.stroke) return;
  if (p.source === 'room' && Math.hypot(e.clientX - p.x, e.clientY - p.y) < CLICK_PX) { turnAt(p.at); return; }
  carry(p.source, p.at, cellOf(boardCv, turns.state, e), p.cartToo);
});

// ---- the sides ----

for (const b of document.querySelectorAll('[data-side]'))
  b.onclick = () => grow(b.dataset.side, Number(b.dataset.by));

// ---- the keys ----

function act(dir) {
  if (!turns.state.rac) return;
  roomView.press(dir, moving => turns.press(dir, { moving, arm: false }));
  roomView.render();
  if (turns.won) { win = turns.path; saveRoom(); }
}
function undo() {
  if (roomView.undo(() => turns.undo()).kind === 'none') return;
  roomView.render();
  saveRoom();
}
function toLevel() {
  while (turns.moves) undo();
}

addEventListener('keydown', e => {
  if (!pageKey(e)) return;
  if (e.key in KEY) { e.preventDefault(); act(KEY[e.key]); }
  else if (e.key === 'u' || e.key === 'U') undo();
  else if (e.key === 'r' || e.key === 'R') toLevel();
});
$('undo').onclick = undo;
$('clear').onclick = () => commit(emptyBoard(turns.state.cols, turns.state.rows));
$('reset').onclick = toLevel;

// ---- check level ----

const CAN_WIN = { color: 'green', text: () => 'It can be won.' };
const VERDICTS = {
  played: CAN_WIN,
  found: CAN_WIN,
  missing: { color: 'red', text: v => `There is no ${v.what}.` },
  none: { color: 'red', text: v => v.garbage ? `No win. At best, ${v.garbage} garbage is left.` : 'No win. He cannot reach the exit.' },
  looking: { color: 'unknown', text: () => 'Still looking.' },
  unknown: { color: 'unknown', text: () => 'Too many positions to search. Win it to prove it.' },
};

// `win`: the keys of the owner's last win, which count while they still win the level.
let win = null, verdict = null, judged = null, searched = false, worker = null, told = false;

function say(v) {
  verdict = v;
  $('check').className = VERDICTS[v.kind].color;
  $('says').textContent = told ? VERDICTS[v.kind].text(v) : '';
  return v;
}

const stop = () => { worker?.terminate(); worker = null; };

/** Judges the level, and answers the verdict: at once from the board and the owner's win, or else by one search off the page. */
function judge() {
  const { board } = turns.level, key = JSON.stringify(board), now = atOnce(board, win);
  if (key !== judged) { judged = key; searched = false; told = false; stop(); }
  if (now) { stop(); return say(now); }
  if (searched) return verdict;
  searched = true;
  worker = new Worker(new URL('./winSearch.worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = e => { stop(); say(e.data); };
  worker.postMessage(board);
  return say({ kind: 'looking' });
}

$('check').onclick = () => { told = true; say(verdict); };

// ---- rooms ----

const ids = () => Object.keys(store.rooms).sort((a, b) => a - b);
let saves = Promise.resolve();

/** Sends `changes` to the file, one after another, and shows whether the last one was kept. */
function send(changes) {
  const status = $('status'), id = open;
  status.textContent = 'saving';
  saves = saves.then(() => saveRooms(id, changes)).then(
    () => { status.textContent = 'saved'; document.body.classList.remove('unsaved'); },
    e => { status.textContent = `not saved: ${e.message}`; document.body.classList.add('unsaved'); });
}

function saveRoom() {
  const room = roomOf(turns.level, $('note').value, judge().kind === 'played' ? win : null);
  if (JSON.stringify(room) === JSON.stringify(store.rooms[open])) return;
  store.rooms[open] = room;
  send({ [open]: room });
  list();
}

function list() {
  const el = $('rooms');
  el.replaceChildren(...ids().map(id => {
    const b = document.createElement('button'), { cols, rows } = store.rooms[id].board;
    b.textContent = `${id}  ${cols}×${rows}`;
    b.classList.toggle('on', id === open);
    b.onclick = () => show(id, {});
    return b;
  }));
}

/** Opens room `id`, and saves that it is open with `changes`, when given. */
function show(id, changes) {
  open = id;
  const room = store.rooms[id];
  turns.reset(room.board, facesOf(room));
  roomView.clear();
  roomView.rest(SEED, turns.decor);
  roomView.render();
  $('note').value = room.note;
  win = room.win;
  judge();
  list();
  if (changes) send(changes);
}

/** Opens a new empty room, and saves it with `changes`. */
function newRoom(changes = {}) {
  const id = String(Math.max(0, ...ids().map(Number)) + 1);
  store.rooms[id] = roomOf({ board: emptyBoard(NEW_SIZE, NEW_SIZE), faces: null }, '', null);
  show(id, { ...changes, [id]: store.rooms[id] });
}

$('new').onclick = () => newRoom();
$('delete').onclick = () => {
  const gone = open;
  if (!confirm(`Delete room ${gone}?`)) return;
  delete store.rooms[gone];
  const next = ids()[0];
  if (next) show(next, { [gone]: null }); else newRoom({ [gone]: null });
};
$('note').addEventListener('input', saveRoom);

// ---- size on screen ----

// The room's area also holds the buttons on each side of the board.
const EDGE_PX = 80;

/** Sizes canvas `cv` to whole screen px for each art px, as large as `room` holds less `edge` px. */
function fit(cv, room, edge = 0) {
  const r = room.getBoundingClientRect();
  const k = Math.max(1, Math.floor(Math.min((r.width - edge) / cv.width, (r.height - edge) / cv.height)));
  const w = `${cv.width * k}px`, h = `${cv.height * k}px`;
  if (cv.style.width !== w || cv.style.height !== h) { cv.style.width = w; cv.style.height = h; }
}
new ResizeObserver(() => { roomView.render(); shelfView.render(); }).observe(document.body);
if (store.rooms[store.open]) show(store.open);
else if (ids().length) show(ids()[0], {}); else newRoom();
shelfView.render();

if (new URLSearchParams(location.search).has('debug'))
  window.__tt = probeBoard(roomView, turns, { seed: () => SEED, level: () => 'editor', mute: () => {} });
