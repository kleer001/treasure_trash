// The state key is the solver's identity function: two boards share a key only if they
// ARE the same board. If that ever fails, the solver silently treats an unvisited state as
// visited, and "provably minimal par" stops being proven — a wrong answer with no error.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stateKey, step, TERRAINS, WATER, BRIDGE, GLASS, GLASS_WATER, GLASS_BRIDGE, OCCUPANTS } from '../src/rules.js';
import { toState, toGrid, toWater } from '../src/format.js';

const board = codes => ({
  cols: codes.length, rows: 1, rac: { x: 0, y: 0 },
  cells: [codes.map(o => ({ o }))],
});

test('distinct boards get distinct keys, for occupant codes past a single digit', () => {
  assert.notEqual(stateKey(board([1, 0, 10])), stateKey(board([10, 1, 0])));
});

test('the key stays one character per cell, so the solver holds long keys cheaply', () => {
  const [grid] = stateKey(board([0, 1, 2, 3, 4])).split('#');
  assert.equal(grid.length, 5);
});

test('no cell can emit the separator, at any occupant code or terrain', () => {
  const sep = stateKey(board([0]))[1];
  const FLAGS = { [WATER]: { water: true }, [BRIDGE]: { bridge: true },
    [GLASS_WATER]: { water: true, ter: GLASS }, [GLASS_BRIDGE]: { bridge: true, ter: GLASS } };
  const lane = t => FLAGS[t] ?? { ter: t };
  for (const o of Object.values(OCCUPANTS).filter(Number.isInteger))
    for (let t = 0; t < TERRAINS; t++) for (const cart of [{}, { cart: 0 }]) {
      const c = { o, ...lane(t), ...cart };
      const key = stateKey({ cols: 1, rows: 1, rac: { x: 0, y: 0 }, cells: [[c]] });
      assert.notEqual(key[0], sep, `cell ${JSON.stringify(c)} emits the separator`);
    }
});

test('the same board always keys the same, and a moved raccoon does not', () => {
  assert.equal(stateKey(board([0, 1, 2])), stateKey(board([0, 1, 2])));
  const moved = board([0, 1, 2]);
  moved.rac = { x: 2, y: 0 };
  assert.notEqual(stateKey(board([0, 1, 2])), stateKey(moved));
});

const S = (grid, water) => toState({ id: 't', grid, water });

test('trash on floor and trash on water are different boards', () => {
  assert.notEqual(stateKey(S(['x@E'])), stateKey(S(['x@E'], ['~--'])));
});

test('a puddle and a filled cell key apart from the same cells with glass in them', () => {
  const keys = [...'~=*&+'].map(m => stateKey(S(['-@E'], [`${m}--`])));
  assert.equal(new Set(keys).size, keys.length);
});

test('one long couch and two short ones are different boards', () => {
  assert.notEqual(stateKey(S(['FFFF-', '--@--', 'E----'])),
                  stateKey(S(['FFGG-', '--@--', 'E----'])));
});

test('the piece lane is canonical — it keys on the partition, not on which ids are in play', () => {
  const a = S(['FFGG-', '--@--', 'E----']);
  const b = S(['HHKK-', '--@--', 'E----']);
  assert.equal(stateKey(a), stateKey(b));
});

test('a jug shoved in a circuit returns every occupant but not the board', () => {
  const start = S(['-------', '-------', '-------', '---i---', '---@---', '-------', 'E------'],
                  ['-------', '-------', '-------', '-------', '-------', '-------', '-------']);
  let s = start;
  for (const dir of 'urulruullddulldd' + 'rrlddrru') {
    s = step(s, dir);
    assert.ok(s, `the circuit went illegal at '${dir}'`);
  }
  assert.deepEqual(toGrid(s), toGrid(start), 'every occupant should be home');
  assert.equal(stateKey(s), stateKey(start));

  const wet = S(['-------', '-------', '-------', '---j---', '---@---', '-------', 'E------']);
  const poured = step(wet, 'u');
  assert.ok(toWater(poured).join('').includes('~'));
  assert.notEqual(stateKey(poured), stateKey(wet));
});
