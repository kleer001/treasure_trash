// The pieces that answer a terrain lane.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { explain, stateKey, pour, GLASS, TAR, GREASE, PANE, inAHold } from '../src/rules.js';
import { toState, toGrid, toWater } from '../src/format.js';

const S = (grid, water) => toState({ id: 't', grid, water });
const push = (s, dir) => { const r = explain(s, dir); assert.ok(r.ok, `refused: ${r.reason}`); return r.next; };
const refuse = (s, dir) => { const r = explain(s, dir); assert.ok(!r.ok, 'expected a refusal'); return r.reason; };
const run = (s, dirs) => [...dirs].reduce((acc, d) => push(acc, d), s);

// --- the sponge -----------------------------------------------------------------------------

test('the sponge takes water off the cell it lands on, and is not spent doing it', () => {
  const s = run(S(['@s---E'], ['---~~-']), 'rr');
  assert.equal(toWater(s)[0][3], '-', 'the cell it landed on is dry');
  assert.ok(toGrid(s)[0].includes('s'), 'and the sponge is still a sponge');
});

test('a sponge does not skate across grease — it stops on the first cell and dries it', () => {
  const s = push(S(['@s---E'], ['--%%%-']), 'r');
  assert.deepEqual(toGrid(s), ['-@s--E']);
  assert.equal(toWater(s)[0], '---%%-', 'only the cell it landed on');
});

test('the sponge is lost to tar, and stranded on glass', () => {
  const tarred = push(S(['@s---E'], ['--T---']), 'r');
  assert.equal(refuse(tarred, 'r'), 'tar');
  const shards = push(S(['@s---E'], ['--*---']), 'r');
  assert.equal(refuse(shards, 'r'), 'glass');
});

// --- flattened cardboard --------------------------------------------------------------------

test('cardboard is spent covering a hazard, and the cell becomes walkable', () => {
  for (const mask of ['--T---', '--*---', '--~---']) {
    const s = push(S(['@d---E'], [mask]), 'r');
    assert.ok(!toGrid(s)[0].includes('d'), `${mask}: the sheet is spent`);
    assert.equal(toWater(s)[0][2], '_', `${mask}: and the cell is covered`);
    assert.ok(explain(s, 'r').ok, 'and he can now walk onto it');
  }
});

test('on ordinary floor cardboard is just a sheet on the floor, and slides on grease', () => {
  const plain = push(S(['@d---E']), 'r');
  assert.deepEqual(toGrid(plain), ['-@d--E'], 'one cell, still a sheet');
  const slick = push(S(['@d---E'], ['--%%--']), 'r');
  assert.deepEqual(toGrid(slick), ['-@--dE'], 'and it is not a sponge — grease carries it');
});

test('cardboard falls into a grate rather than covering it', () => {
  const s = push(S(['@d---E'], ['--O---']), 'r');
  assert.ok(!toGrid(s)[0].includes('d'), 'gone');
  assert.equal(toWater(s)[0][2], 'O', 'and the grate is still a grate');
});

// --- the pane of glass ----------------------------------------------------------------------

test('a pane shatters into the next cell and leaves broken glass there', () => {
  const s = push(S(['@g---E']), 'r');
  assert.ok(!toGrid(s)[0].includes('g'), 'the pane is gone');
  assert.equal(toWater(s)[0][2], '*', 'and what it left is a hazard, not trash');
});

test('a pane shoved onto tar shatters, and its glass takes the cell', () => {
  assert.equal(toWater(push(S(['@g---E'], ['--T---']), 'r'))[0][2], '*');
});

test('a pane shoved onto grease slides through it, and shatters on the first cell that is not grease', () => {
  for (const [ground, name] of [['-', 'floor'], ['~', 'water'], ['T', 'tar']]) {
    const s = push(S(['@g-----E'], [`--%%${ground}---`]), 'r');
    assert.equal(toGrid(s)[0], '-@-----E', name);
    assert.equal(s.cells[0][4].ter, GLASS, name);
    assert.equal(toWater(s)[0].slice(2, 4), '%%', `${name}: the grease is as it was`);
  }
  const drained = push(S(['@g-----E'], ['--%%O---']), 'r');
  assert.equal(toWater(drained)[0], '--%%O---', 'a grate takes the glass');
});

test('a pane that slides into something on the grease shatters there, and moves nothing', () => {
  const s = push(S(['@g--o--E'], ['--%%%---']), 'r');
  assert.equal(toGrid(s)[0], '-@--o--E');
  assert.equal(toWater(s)[0], '--%*%---');
});

test('a pane that slides is drawn whole on the grease, then breaks', () => {
  const { frames, steps } = explain(S(['@g-----E'], ['--%%----']), 'r', { trace: true });
  assert.equal(steps.length, 2);
  assert.equal(toGrid(frames[1])[0], '-@-g---E');
  assert.deepEqual(steps[1].gone.map(g => [g.o, g.cells]), [[PANE, [[3, 0]]]]);
});

test('glass that breaks onto tar or grease keeps it under it for its look, and the cell is only glass', () => {
  const bare = push(S(['@g-c-E']), 'r');
  for (const [mark, code] of [['T', TAR], ['%', GREASE]]) {
    const s = push(S(['@g-c-E'], [`--${mark}---`]), 'r');
    assert.equal(s.cells[0][2].glassIn, code, mark);
    assert.equal(stateKey(s), stateKey(bare), `${mark}: the board is the board of glass on floor`);
  }
});

test('water poured over glass in tar takes the tar away', () => {
  const s = push(S(['@g---E'], ['--T---']), 'r');
  pour(s.cells[0][2]);
  assert.equal(s.cells[0][2].glassIn, undefined);
});

test('a pane with nowhere to fall breaks where it stands, and he stays put', () => {
  const s = push(S(['@gc--E']), 'r');
  assert.equal(toGrid(s)[0], '@-c--E');
  assert.equal(toWater(s)[0][1], '*');
});

test('a pane shoved over water breaks into it, and over a grate falls through it', () => {
  const wet = push(S(['@g---E'], ['--~---']), 'r');
  assert.equal(toGrid(wet)[0], '-@---E');
  assert.ok(wet.cells[0][2].water && wet.cells[0][2].ter === GLASS);
  assert.equal(toWater(push(S(['@g---E'], ['--O---']), 'r'))[0][2], 'O');
});

test('a thing shoved into a pane it touches breaks it, and nothing else moves', () => {
  for (const [name, grid, ahead] of [
    ['can', ['@cg--E'], 3], ['full can', ['@Cg--E'], 3], ['sponge', ['@sg--E'], 3], ['magnet', ['@fg--E'], 3],
    ['tyre', ['@og--E'], 3], ['train of tyres', ['@oog-E'], 4], ['bicycle', ['@YYg-E'], 4], ['couch', ['@FFg-E'], 4],
    ['open cabinet', ['@JJg-E'], 4],
  ]) {
    const s = push(S(grid), 'r');
    assert.equal(toGrid(s)[0], grid[0].replace('g', '-'), name);
    assert.equal(toWater(s)[0][ahead], '*', name);
  }
});

test('cargo pushed off a skateboard into a pane breaks it, and a load tipped two cells on does not', () => {
  const s = push(toState({ id: 't', grid: ['@cccg--E'], cart: ['--PP----'] }), 'r');
  assert.equal(toGrid(s)[0], '@ccc---E');
  assert.equal(toWater(s)[0][5], '*');
  assert.equal(refuse(S(['@C-g--E']), 'r'), 'canRoom');
});

test('a drawer that shoves a thing into a pane breaks the pane, and stays shut', () => {
  const s = push(S(['@mcg--E']), 'r');
  assert.equal(toGrid(s)[0], '@mc---E');
  assert.equal(toWater(s)[0][4], '*');
});

test('what a magnet holds breaks a pane it is shoved into, and the hold stays', () => {
  const held = S(['-@cg-E', '--f---']);
  assert.ok(inAHold(held, 2, 0));
  const after = push(held, 'r');
  assert.equal(toGrid(after)[0], '-@c--E');
  assert.equal(toWater(after)[0][4], '*');
  assert.ok(inAHold(after, 2, 0));
});

test('a thing shoved into a pane with nowhere to fall breaks it where it stands', () => {
  const s = push(S(['@cgc-E']), 'r');
  assert.equal(toGrid(s)[0], '@c-c-E');
  assert.equal(toWater(s)[0][2], '*');
});

test('a thing that rolls into a pane stops there, and the pane breaks onto the cell ahead', () => {
  const s = push(S(['@o--g--E']), 'r');
  assert.equal(toGrid(s)[0], '-@-o---E');
  assert.equal(toWater(s)[0][5], '*');
});

test('a thing that slides on grease into a pane stops there, and the pane breaks onto the cell ahead', () => {
  const s = push(S(['@c---g-E'], ['--%%%---']), 'r');
  assert.equal(toGrid(s)[0], '-@--c--E');
  assert.equal(toWater(s)[0], '--%%%-*-');
});

test('a thing that sticks in tar, falls through a grate or is caught by a field strikes nothing past it', () => {
  for (const [name, s] of [
    ['tyre in tar', S(['@o-g--E'], ['--T----'])],
    ['tyre through a grate', S(['@o-g--E'], ['--O----'])],
    ['can on grease into tar', S(['@c--g-E'], ['--%T---'])],
    ['bicycle into tar', S(['@YY-g-E'], ['---T---'])],
    ['tyre in a field', S(['---l----', '@o--g--E'])],
  ]) assert.ok(toGrid(push(s, 'r')).join('').includes('g'), `${name}: the pane is whole`);
});

test('a drawer shoved open breaks a pane in its way, onto the cell ahead or where it stands', () => {
  const ahead = push(S(['@mg--E']), 'r');
  assert.equal(toGrid(ahead)[0], '@JJ--E');
  assert.equal(toWater(ahead)[0][3], '*');
  const boxed = push(S(['@mgc-E']), 'r');
  assert.equal(toGrid(boxed)[0], '@JJc-E');
  assert.equal(toWater(boxed)[0][2], '*');
});

// --- the multi-cell rollers -----------------------------------------------------------------

test('a rug rolls broadside and shifts one cell along its length', () => {
  assert.deepEqual(toGrid(push(S(['@UU---E']), 'r')), ['-@UU--E'], 'end-on: one cell');
  const broadside = toGrid(push(S(['--------', '-@------', '-UU-----', '--------', '--------', 'E-------']), 'd'));
  assert.deepEqual(broadside,
    ['--------', '--------', '-@------', '--------', '--------', 'EUU-----'],
    'broadside: it travels to the far wall, like every other roller');
});

test('a bicycle is the same rule at two cells, and takes its axis the same way', () => {
  assert.deepEqual(toGrid(push(S(['@YY---E']), 'r')), ['-@--YYE']);
});

// Every multi-cell KIND is numbered from the same counter. Restart it per kind and a couch and
// a rug both hold piece 0 — `pieceCells` looks a piece up by id alone, so shoving one would
// silently drag the other, and the board would be right about nothing.
test('pieces of different kinds never share an id', () => {
  const s = S(['-FF-UU--YY-', '-@---------', 'E----------']);
  const ids = s.cells[0].filter(c => c.pid !== undefined).map(c => c.pid);
  assert.equal(new Set(ids).size, 3, 'couch, rug and bicycle are three pieces');
  assert.deepEqual(toGrid(s), ['-FF-UU--YY-', '-@---------', 'E----------'], 'and each writes back as itself');
});

test('shoving one multi-cell piece leaves its neighbours where they are', () => {
  const s = S(['-----------', '-FF-UU--YY-', '-@---------', 'E----------']);
  const after = toGrid(push(s, 'u'));
  assert.equal(after[0], '-FF--------', 'the couch went up');
  assert.equal(after[1], '-@--UU--YY-', 'and the rug and the bicycle did not');
});

test('a hit rolls a touching line of rolling things as one, as a shove would', () => {
  assert.deepEqual(toGrid(push(S(['@o--oo---E']), 'r')), ['-@-o---ooE']);
  assert.deepEqual(toGrid(push(S(['@o--ooo--E']), 'r')), ['-@-o--oooE']);
  assert.deepEqual(toGrid(push(S(['@o--oo#--E']), 'r')), ['-@-ooo#--E']);
  const pane = push(S(['@o--oog--E']), 'r');
  assert.deepEqual(toGrid(pane), ['-@-ooo---E']);
  assert.deepEqual(toWater(pane), ['-------*--']);
  assert.deepEqual(toGrid(push(S(['@o--co---E']), 'r')), ['-@-oco---E']);
});
