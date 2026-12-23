import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toState, toGrid, toWater, toCart } from '../src/format.js';
import { NONE, BAG, CAN_FULL, TRASH, FURNITURE, SPONGE, MAG_R, GLASS, TAR, cell, inAHold, hasLiquid } from '../src/rules.js';
import { emptyBoard, pickUp, setDown, turn, paint, wipe, hasPaint, wipesAt, resize, settled } from '../src/place.js';

const B = (grid, water, cart) => toState({ id: 't', grid, water, cart });
const looks = s => [toGrid(s), toWater(s), toCart(s)];
const couch = { kind: 'body', o: FURNITURE, cells: [[0, 0], [1, 0]] };

test('a press takes the raccoon off the exit, then the exit', () => {
  const first = pickUp(B(['-$+']), [2, 0]);
  assert.deepEqual(first.thing, { kind: 'raccoon' });
  assert.equal(first.board.rac, null);
  const second = pickUp(first.board, [2, 0]);
  assert.deepEqual(second.thing, { kind: 'exit' });
  assert.equal(pickUp(second.board, [2, 0]), null);
});

test('a press takes the whole couch from any of its cells', () => {
  const r = pickUp(B(['@FFE']), [2, 0]);
  assert.deepEqual(r.thing, { kind: 'body', o: FURNITURE, cells: [[-1, 0], [0, 0]] });
  assert.deepEqual(toGrid(r.board), ['@--E']);
});

test('a press takes the load off a skateboard, the empty half the board and its load, and a cart press the board', () => {
  const s = B(['@$-E'], null, ['-PP-']);
  assert.deepEqual(looks(pickUp(s, [1, 0]).board), [['@--E'], null, ['-PP-']]);
  assert.deepEqual(pickUp(s, [2, 0]).thing, { kind: 'cart', cells: [[-1, 0], [0, 0]], loads: [BAG, NONE] });
  assert.deepEqual(looks(pickUp(s, [1, 0], { cart: true }).board), [['@--E'], null, null]);
});

test('a press takes the one-way arrow, then the glass, and gives back the tar under the glass', () => {
  const s = setDown(B(['@-E'], ['-^-']), { kind: 'glass' }, [1, 0]).board;
  const arrow = pickUp(s, [1, 0]), glass = pickUp(arrow.board, [1, 0]);
  assert.deepEqual([arrow.thing, glass.thing], [{ kind: 'oneway', dir: 'u' }, { kind: 'glass' }]);
  assert.equal(cell(glass.board, 1, 0).ter, undefined);
  const tar = pickUp(setDown(B(['@-E'], ['-T-']), { kind: 'glass' }, [1, 0]).board, [1, 0]).board;
  assert.equal(cell(tar, 1, 0).ter, TAR);
});

test('a press takes nothing from bare floor or a wall', () => {
  const s = B(['#@-E']);
  assert.equal(pickUp(s, [0, 0]), null);
  assert.equal(pickUp(s, [2, 0]), null);
});

test('taking metal out of a magnet\'s hold ends the hold', () => {
  const held = B(['@-qCE']);
  assert.ok(inAHold(held, 2, 0));
  assert.ok(!inAHold(pickUp(held, [3, 0]).board, 2, 0));
});

test('a loose thing goes down on floor, and not on a wall, the exit, a thing or the raccoon', () => {
  const s = B(['#@C-E']), can = { kind: 'loose', o: CAN_FULL };
  assert.deepEqual(toGrid(setDown(s, can, [3, 0]).board), ['#@CCE']);
  for (const at of [[0, 0], [1, 0], [2, 0], [4, 0]]) assert.equal(setDown(s, can, at), null, `${at}`);
});

test('a thing set down on a skateboard rides it', () => {
  const s = B(['@--E'], null, ['-PP-']);
  assert.deepEqual(looks(setDown(s, { kind: 'loose', o: CAN_FULL }, [2, 0]).board), [['@-CE'], null, ['-PP-']]);
});

test('trash set down on water fills it, and a can set down on a grate falls', () => {
  const filled = setDown(B(['@--E'], ['--~-']), { kind: 'loose', o: TRASH }, [2, 0]);
  assert.deepEqual(looks(filled.board), [['@--E'], ['--=-'], null]);
  assert.deepEqual(filled.step.gone.map(g => g.effect), ['fills']);
  const fell = setDown(B(['@--E'], ['--O-']), { kind: 'loose', o: CAN_FULL }, [2, 0]);
  assert.deepEqual(toGrid(fell.board), ['@--E']);
  assert.deepEqual(fell.step.gone.map(g => g.effect), ['falls']);
});

test('a sponge set down on water stays on it, and the water stays', () => {
  const s = setDown(B(['@--E'], ['--~-']), { kind: 'loose', o: SPONGE }, [2, 0]).board;
  assert.deepEqual(looks(s), [['@-sE'], ['--~-'], null]);
});

test('a couch on grates falls whole, and one half on a grate stays', () => {
  const whole = setDown(B(['@---E'], ['-OO--']), couch, [1, 0]);
  assert.deepEqual(toGrid(whole.board), ['@---E']);
  assert.deepEqual(whole.step.gone.map(g => g.effect), ['falls']);
  assert.deepEqual(toGrid(setDown(B(['@---E'], ['-O---']), couch, [1, 0]).board), ['@FF-E']);
});

test('a skateboard goes down only on free cells', () => {
  const board = { kind: 'cart', cells: [[0, 0], [1, 0]], loads: [CAN_FULL, NONE] };
  assert.deepEqual(looks(setDown(B(['@--E']), board, [1, 0]).board), [['@C-E'], null, ['-PP-']]);
  assert.equal(setDown(B(['@--E']), board, [2, 0]), null);
});

test('a raccoon or an exit set down takes the place of the one the board has', () => {
  const s = B(['@-$E']);
  assert.deepEqual(toGrid(setDown(s, { kind: 'raccoon' }, [3, 0]).board), ['--$+']);
  assert.deepEqual(toGrid(setDown(s, { kind: 'exit' }, [1, 0]).board), ['@E$-']);
  assert.equal(setDown(s, { kind: 'raccoon' }, [2, 0]), null);
  assert.equal(setDown(B(['@-E'], ['-~-']), { kind: 'raccoon' }, [1, 0]), null);
});

test('glass goes down on tar and keeps the tar under it, and not under the raccoon', () => {
  const c = cell(setDown(B(['@-E'], ['-T-']), { kind: 'glass' }, [1, 0]).board, 1, 0);
  assert.equal(c.ter, GLASS);
  assert.ok(hasLiquid(c, TAR));
  assert.equal(setDown(B(['@-E']), { kind: 'glass' }, [0, 0]), null);
});

test('a turn takes a magnet, a tire and a one-way arrow a quarter round', () => {
  assert.deepEqual(toGrid(turn(B(['@q-E']), [1, 0]).board), ['@l-E']);
  assert.deepEqual(toGrid(turn(B(['@o-E']), [1, 0]).board), ['@O-E']);
  assert.deepEqual(toWater(turn(B(['@--E'], ['-^--']), [1, 0]).board), ['->--']);
});

test('a couch, an open cabinet and a skateboard turn about the cell pressed', () => {
  assert.deepEqual(toGrid(turn(B(['@--', '-FF', '--E']), [1, 1]).board), ['@--', '-F-', '-FE']);
  assert.deepEqual(toGrid(turn(B(['@---', '-A--', '-A--', '---E']), [1, 1]).board), ['@---', 'JJ--', '----', '---E']);
  assert.deepEqual(looks(turn(B(['@--', '-$-', '--E'], null, ['---', '-PP', '---']), [2, 1]).board),
    [['@-$', '---', '--E'], null, ['--P', '--P', '---']]);
});

test('a turn that does not fit does nothing, and a thing with no way round does not turn', () => {
  assert.equal(turn(B(['@FFE']), [1, 0]), null);
  assert.equal(turn(B(['@$-E']), [1, 0]), null);
});

test('a paint does not go where a thing stands, and a stroke over its own paint does nothing', () => {
  const s = B(['@C-E'], ['--~-']);
  for (const at of [[0, 0], [1, 0], [3, 0]]) assert.equal(paint(s, at, 'tar'), null, `${at}`);
  assert.equal(paint(s, [2, 0], 'water'), null);
});

test('a wall laid over water takes the water away', () => {
  const s = paint(B(['@--E'], ['--~-']), [2, 0], 'wall');
  assert.deepEqual(looks(s), [['@-#E'], null, null]);
});

test('water takes the grease off a cell and keeps its glass', () => {
  const s = B(['@--E'], ['-%*-']);
  assert.deepEqual(toWater(paint(s, [1, 0], 'water')), ['-~*-']);
  assert.deepEqual(toWater(paint(s, [2, 0], 'water')), ['-%&-']);
});

test('grease and tar go under glass', () => {
  const s = B(['@-E'], ['-*-']);
  assert.ok(hasPaint(paint(s, [1, 0], 'grease'), [1, 0], 'grease'));
  assert.ok(hasPaint(paint(s, [1, 0], 'tar'), [1, 0], 'tar'));
  assert.equal(cell(paint(s, [1, 0], 'tar'), 1, 0).ter, GLASS);
});

test('a grate takes glass away', () => {
  assert.deepEqual(toWater(paint(B(['@-E'], ['-*-']), [1, 0], 'grate')), ['-O-']);
});

test('a wipe takes its own paint off and leaves the rest', () => {
  const s = B(['@---E'], ['-&=O-']);
  assert.deepEqual(toWater(wipe(s, [1, 0], 'water')), ['-*=O-']);
  assert.deepEqual(toWater(wipe(s, [2, 0], 'water')), ['-&-O-']);
  assert.equal(wipe(s, [3, 0], 'water'), null);
});

test('a line added on the left moves everything one cell right', () => {
  const s = resize(B(['@-FF', '---E']), 'left', 1);
  assert.deepEqual(toGrid(s), ['-@-FF', '----E']);
  assert.deepEqual(s.rac, { x: 1, y: 0 });
});

test('a line taken away takes every thing on it, whole', () => {
  assert.deepEqual(toGrid(resize(B(['@--F', '--EF']), 'right', -1)), ['@--', '--E']);
  assert.deepEqual(toGrid(resize(B(['@-FF', '---E']), 'right', -1)), ['@--', '---']);
});

test('a board keeps its last line', () => {
  assert.equal(resize(emptyBoard(1, 1), 'top', -1), null);
});

test('a board with no raccoon settles its magnets', () => {
  let s = setDown(emptyBoard(5, 1), { kind: 'loose', o: MAG_R }, [0, 0]).board;
  s = setDown(s, { kind: 'loose', o: CAN_FULL }, [3, 0]).board;
  assert.deepEqual(toGrid(settled(s)), ['qC---']);
});

test('floor and erase take every ground off, and a stroke of them never wipes', () => {
  const grounds = ['wall', 'water', 'grease', 'tar', 'grate'];
  const s = grounds.reduce((b, name, x) => paint(b, [x, 0], name), emptyBoard(grounds.length, 1));
  for (const brush of ['floor', 'erase']) {
    const bare = grounds.reduce((b, _, x) => paint(b, [x, 0], brush), s);
    for (const [x] of grounds.entries()) for (const g of grounds) assert.ok(!hasPaint(bare, [x, 0], g), `${brush}: ${g} on ${x}`);
    assert.equal(paint(bare, [0, 0], brush), null);
    assert.equal(wipesAt(bare, [0, 0], brush), false);
  }
});
