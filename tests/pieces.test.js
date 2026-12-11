// The pieces that answer a terrain lane.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { explain, stateKey, pour, GLASS, TAR, GREASE } from '../src/rules.js';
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

test('a pane shoved onto tar or grease shatters, and its glass takes the cell', () => {
  for (const ter of 'T%') assert.equal(toWater(push(S(['@g---E'], [`--${ter}---`]), 'r'))[0][2], '*', ter);
});

test('glass that breaks onto tar or grease keeps it under it for its look, and the cell is only glass', () => {
  const bare = push(S(['@g---E']), 'r');
  for (const [mark, code] of [['T', TAR], ['%', GREASE]]) {
    const s = push(S(['@g---E'], [`--${mark}---`]), 'r');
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

test('a hit passes through a touching line of rolling things to the far end', () => {
  assert.deepEqual(toGrid(push(S(['@o--oo---E']), 'r')), ['-@-oo---oE']);
  assert.deepEqual(toGrid(push(S(['@o--ooo--E']), 'r')), ['-@-ooo--oE']);
  const pane = push(S(['@o--oog--E']), 'r');
  assert.deepEqual(toGrid(pane), ['-@-ooo---E']);
  assert.deepEqual(toWater(pane), ['-------*--']);
  assert.deepEqual(toGrid(push(S(['@o--co---E']), 'r')), ['-@-oco---E']);
});
