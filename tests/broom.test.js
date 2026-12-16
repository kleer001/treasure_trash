// The broom.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { explain, inAHold, GLASS, PANE } from '../src/rules.js';
import { toState, toGrid, toWater } from '../src/format.js';

const S = (grid, water) => toState({ id: 't', grid, water });
const push = (s, dir) => { const r = explain(s, dir); assert.ok(r.ok, `refused: ${r.reason}`); return r.next; };
const refuse = (s, dir) => { const r = explain(s, dir); assert.ok(!r.ok, 'expected a refusal'); return r.reason; };

test('a line of mixed kinds goes one cell, and only the head sheds', () => {
  assert.deepEqual(toGrid(push(S(['@rcbC--E']), 'r')), ['-@rcbc$E']);
});

test('a line into a wall does not move, and nothing sheds', () => {
  assert.equal(refuse(S(['-@rcC', 'E----']), 'r'), 'canRoom');
});

test('a bag travels when it is swept, and does not burst', () => {
  const after = toGrid(push(S(['@r$----E']), 'r'));
  assert.equal(after[0], '-@r$---E', 'still a bag, one cell along');
});

test('a bag swept onto broken glass bursts where it lands', () => {
  const s = push(S(['@r$----E'], ['---*----']), 'r');
  assert.ok(!toGrid(s)[0].includes('$'), 'the bag is gone');
  assert.ok(toGrid(s)[0].includes('x'), 'and it left trash behind');
});

test('a sweep is refused when the trash of a bag that tears on glass would land on a thing', () => {
  const glass = ['------', '---*--', '------'];
  const inLine = explain(S(['------', '@r$c--', '-----E'], glass), 'r');
  assert.deepEqual([inLine.ok, inLine.reason, inLine.blame], [false, 'fan', [[3, 1]]], 'a can ahead of it in the line');
  const beside = explain(S(['---c--', '@r$---', '-----E'], glass), 'r');
  assert.deepEqual([beside.ok, beside.reason, beside.blame], [false, 'fan', [[3, 0]]], 'a can beside the glass');
});

test('a bag that a sweep bursts leaves trash on the glass, and fills the puddle that holds it', () => {
  const at = mark => push(S(['------', '@r$---', '-----E'], ['------', `---${mark}--`, '------']), 'r');
  assert.equal(toGrid(at('*'))[1], '-@rxx-');
  assert.equal(toWater(at('&'))[1], '---+--');
  assert.equal(toGrid(at('&'))[1], '-@r-x-');
});

test('on grease each thing in a swept line slides until it is off the slick', () => {
  assert.deepEqual(toGrid(push(S(['@rc----E'], ['-%%%%---']), 'r')), ['-@--rc-E']);
  assert.deepEqual(toGrid(push(S(['@rc----E']), 'r')), ['-@rc---E'], 'and one cell off it');
});

test('a swept pane at the head of the line rides whole', () => {
  const swept = push(S(['@rg--E']), 'r');
  assert.equal(toGrid(swept)[0], '-@rg-E');
  assert.equal(toWater(swept), null);
});

test('a swept pane with something in front of it rides whole', () => {
  assert.equal(toGrid(push(S(['@rgc-E']), 'r'))[0], '-@rgcE');
});

test('a swept pane over the canal does not break', () => {
  const s = push(S(['@rg--E'], ['---~--']), 'r');
  assert.equal(toGrid(s)[0], '-@rg-E', 'still a pane');
  assert.equal(toWater(s)[0][3], '~', 'and still the canal');
});

test('a pane swept onto tar sticks there whole', () => {
  const s = push(S(['@rg--E'], ['---T--']), 'r');
  assert.equal(toGrid(s)[0], '-@rg-E', 'still a pane');
  assert.equal(toWater(s)[0][3], 'T', 'and still tar');
  assert.equal(refuse(s, 'r'), 'tar');
});

test('a pane swept over grease slides through it, and shatters where it leaves it', () => {
  for (const [ground, name] of [['-', 'floor'], ['~', 'water'], ['T', 'tar']]) {
    const s = push(S(['@rg-----E'], [`---%%${ground}---`]), 'r');
    assert.ok(!toGrid(s)[0].includes('g'), `${name}: the pane is gone`);
    assert.equal(s.cells[0][5].ter, GLASS, `${name}: and its glass is on the first cell off the grease`);
  }
});

test('a pane that a sweep slides into something on the grease shatters there', () => {
  const s = push(S(['@rg--c--E'], ['---%%%---']), 'r');
  assert.equal(toGrid(s)[0].includes('g'), false);
});

test('a pane that slides in a swept line is drawn whole until it lands, then breaks', () => {
  const { frames, steps } = explain(S(['@rg----E'], ['---%%---']), 'r', { trace: true });
  assert.equal(steps.length, 2);
  assert.equal(toGrid(frames[1])[0][5], 'g');
  assert.deepEqual(steps[1].gone.map(g => [g.o, g.cells]), [[PANE, [[5, 0]]]]);
});

test('what the line sweeps into a grate is gone', () => {
  const s = push(S(['@rC---E'], ['---O---']), 'r');
  assert.equal(toGrid(s)[0], '-@r---E');
});

test('a line holding something stuck in tar will not move at all', () => {
  const stuck = push(S(['@rc----E'], ['---T----']), 'r');
  assert.equal(refuse(stuck, 'r'), 'tar');
});

test('a sweep carries what a cell holds, not only what is standing on it', () => {
  const s = S(['-@rq-----E']);
  s.cells[0][4].o = 7;
  s.cells[0][3].grip = 1;
  const after = push(s, 'r');
  const held = after.cells[0].map((_, i) => (inAHold(after, i, 0) ? i : null)).filter(i => i !== null);
  assert.deepEqual(held, [4, 5], 'the hold moved with the pair, not stayed on the broom');
});
