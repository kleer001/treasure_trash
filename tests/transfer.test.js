// Transfer on impact.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { explain } from '../src/rules.js';
import { toState, toGrid, toCart } from '../src/format.js';

const S = (grid, water) => toState({ id: 't', grid, water });
const push = (s, dir) => { const r = explain(s, dir); assert.ok(r.ok, `refused: ${r.reason}`); return r.next; };
const refuse = (s, dir) => { const r = explain(s, dir); assert.ok(!r.ok, 'expected a refusal'); return r.reason; };

test('a roller that strikes a stationary roller hands its motion on and stays put', () => {
  const s = S(['@w--w----', 'E--------']);
  assert.deepEqual(toGrid(push(s, 'r')), ['-@-w----w', 'E--------']);
});

test('the hand-off is not a special power of one piece — it cascades', () => {
  const s = S(['@w-w-w---', 'E--------']);
  const after = toGrid(push(s, 'r'))[0];
  assert.equal(after, '-@w-w---w', 'each in turn takes the roll and passes it on');
});

test('rollers already touching are shoved as one, and do not hand off between themselves', () => {
  const s = S(['@ww-----', 'E-------']);
  assert.deepEqual(toGrid(push(s, 'r')), ['-@----ww', 'E-------']);
});

test('a slider is not a roller, so it neither travels nor hands anything on', () => {
  assert.equal(refuse(S(['@cw-----', 'E-------']), 'r'), 'canRoom');
  assert.deepEqual(toGrid(push(S(['@c-w----', 'E-------']), 'r')), ['-@cw----', 'E-------']);
});

test('a train with nowhere at all to go is refused, as one roller always was', () => {
  assert.equal(refuse(S(['@ww', 'E--']), 'r'), 'canRoom');
});

test('a full bin sheds from the back of the train, where the only free cell is', () => {
  const s = S(['@WW-----', 'E-------']);
  const after = toGrid(push(s, 'r'))[0];
  assert.equal((after.match(/\$/g) ?? []).length, 1, 'one bag, not two');
  assert.equal((after.match(/w/g) ?? []).length, 1, 'and one of the bins is now empty');
});

test('a full bin drops its bag behind it when it stops, whatever set it rolling', () => {
  for (const [why, row, after, more] of [
    ['a tyre', '@o-W----', '-@o---$w'],
    ['a tyre, for one cell', '@o-W-#--', '-@o$w#--'],
    ['another bin', '@W-W----', '@$w---$w'],
    ['a hit on two touching bins', '@o-WW---', '-@o--$wW'],
    ['a shove that drives a skateboard ahead of it', '@W------', '-@--$w--', { cart: ['--PP----', '--------'] }],
    ['a shove whose front falls down a grate', '@Wo-----', '-@-$w---', { water: ['-----O--', '--------'] }],
  ]) {
    const s = toState({ id: 't', grid: [row, 'E-------'], ...more });
    assert.equal(toGrid(push(s, 'r'))[0], after, why);
  }
});

test('a full bin keeps its bag with no free cell behind it, on a skateboard, or swept', () => {
  assert.equal(toGrid(push(S(['@oW-----', 'E-------']), 'r'))[0], '-@----oW', 'a tyre behind it');
  assert.ok(!toGrid(push(S(['@rW-----', 'E-------']), 'r'))[0].includes('$'), 'swept by a broom');
  const aboard = toState({ id: 't', grid: ['@-W-----', 'E-------'], cart: ['-PP-----', '--------'] });
  assert.ok(!toGrid(push(aboard, 'r'))[0].includes('$'), 'carried by a skateboard');
});

test('what drives a skateboard stops where it would stop with no skateboard ahead of it', () => {
  const bare = '------------';
  for (const [why, below, water, after] of [
    ['a grate takes the first, and the bin stops behind it', bare, '------O-----', '-@--$w------'],
    ['a magnet holds the first, and the bin stops behind it', '------f-----', bare, '-@--$wo-----'],
  ]) {
    const room = { id: 't', grid: ['@Wo---------', below, 'E-----------'], water: [water, bare, bare] };
    assert.equal(toGrid(push(toState(room), 'r'))[0], after, `${why}, alone`);
    const driving = push(toState({ ...room, cart: ['---PP-------', bare, bare] }), 'r');
    assert.equal(toGrid(driving)[0], after, `${why}, behind a skateboard`);
    assert.equal(toCart(driving)[0], '----------PP', 'and the skateboard rolls on');
  }
});

test('a load that falls off the back of a skateboard stops what drives it', () => {
  const s = toState({ id: 't', grid: ['@occ--c-----', 'E-----------'], cart: ['--PP--------', '------------'] });
  const after = toGrid(push(s, 'r'))[0];
  assert.equal(after.slice(0, 5), '-@-oc');
  assert.equal((after.match(/c/g) ?? []).length, 3);
});

test('a tyre that hits a loaded skateboard that cannot move takes nothing off it', () => {
  const s = toState({ id: 't', grid: ['@o--cc#--', 'E--------'], cart: ['----PP---', '---------'] });
  assert.equal(toGrid(push(s, 'r'))[0], '-@-occ#--');
});

test('a load never falls off a skateboard onto the raccoon', () => {
  const s = toState({ id: 't', grid: ['--@C-----', '---f----E'], cart: ['---PP----', '---------'] });
  const r = explain(s, 'r');
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'canRoom');
});

test('a roll that ends down a grate carries the bag down with it', () => {
  const s = toState({ id: 't', grid: ['@W--', 'E---'], water: ['---O', '----'] });
  const after = toGrid(push(s, 'r'))[0];
  assert.ok(!after.includes('W') && !after.includes('$'), 'bin and bag both gone');
});

// --- anisotropy -----------------------------------------------------------------------------

test('a tyre rolls along its axis and is shoved one cell across it', () => {
  assert.deepEqual(toGrid(push(S(['@o----E']), 'r')), ['-@---oE'], 'along: to the far end');
  const across = toGrid(push(S(['------', '-@----', '-o----', '------', 'E-----']), 'd'));
  assert.deepEqual(across, ['------', '------', '-@----', '-o----', 'E-----'], 'across: one cell');
});

test('a tyre takes a hand-off along its axis, and refuses one across it', () => {
  assert.deepEqual(toGrid(push(S(['@w--o-E']), 'r')), ['-@-w-oE'], 'along: the roll carries on');
  assert.deepEqual(toGrid(push(S(['@w--O-E']), 'r')), ['-@-wO-E'], 'across: it blocks instead');
});

test('a rolling rug hands its motion to a bicycle pointing down the lane', () => {
  const after = toGrid(push(S(['-@--------', '-UU-------', '----------', '-Y--------', '-Y--------',
                               '----------', '----------', 'E---------']), 'd'));
  assert.equal(after[2], '-UU-------', 'the rug stopped against it');
  assert.equal(after[7], 'EY--------', 'and the bicycle went on to the wall');
});

test('and stops dead against one lying across the lane', () => {
  const after = toGrid(push(S(['-@--------', '-UU-------', '----------', '-YY-------', 'E---------']), 'd'));
  assert.equal(after[2], '-UU-------', 'the rug rolled up to it');
  assert.equal(after[3], '-YY-------', 'no hand-off: the bicycle cannot roll that way');
});

test('a single-cell roller and a multi-cell one hand off to each other', () => {
  const after = toGrid(push(S(['@w--U-----', '----U-----', '----------', 'E---------']), 'r'));
  assert.equal(after[0], '-@-w-----U', 'the bin stopped against the rug, which rolled on');
  assert.equal(after[1], '---------U');
});

test('a pane breaks only when a thing goes on into its cell, never when one stops beside it', () => {
  const pane = (grid, water) => toGrid(push(S(grid, water), 'r')).join('').includes('g');
  for (const [why, grid] of [
    ['a can, one cell', ['-----', '@c-g-', '-----', '-----', '----E']],
    ['a couch, one cell', ['-----', '@F-g-', '-F---', '-----', '----E']],
    ['a bicycle pushed across its wheels', ['-----', '@Y-g-', '-Y---', '-----', '----E']],
  ]) assert.ok(pane(grid), `${why} stops beside the pane`);
  for (const [why, grid, water] of [
    ['a can flush against it', ['-----', '@cg--', '-----', '-----', '----E']],
    ['a can slid on grease', ['------', '@c--g-', '------', '------', '-----E'], ['------', '--%%--', '------', '------', '------']],
    ['a couch slid on grease', ['------', '@F--g-', '-F----', '------', '-----E'], ['------', '--%%--', '--%%--', '------', '------']],
  ]) assert.ok(!pane(grid, water), `${why} breaks the pane`);
});

test('a thing that a wall holds passes nothing on, whether it is struck or shoved', () => {
  const grid = ['@---', 'O---', '----', 'UU--', '#o--', '----', '-g-E'];
  const struck = push(S(grid), 'd');
  assert.deepEqual(toGrid(struck).slice(2, 7), ['O---', 'UU--', '#o--', '----', '-g-E']);
  assert.equal(refuse(struck, 'd'), 'canRoom');
  const pane = push(S(['@---', 'O---', '----', 'UU--', '#g--', '----', '---E']), 'd');
  assert.deepEqual(toGrid(pane).slice(2, 5), ['O---', 'UU--', '#g--']);
  assert.equal(refuse(pane, 'd'), 'canRoom');
});

test('two things that strike one thing in the same beat both stop against it', () => {
  const grid = ['@---', 'FF--', '----', '----', 'OO--', '----', '----', 'UU--', '----', '----', '---E'];
  const water = ['----', '----', '%%--', '%%--', '----', '----', '----', '----', '----', '----', '----'];
  const s = push(S(grid, water), 'd');
  assert.deepEqual(toGrid(s).slice(4, 11), ['----', '----', 'OO--', '----', '----', '----', 'UU-E']);
});
