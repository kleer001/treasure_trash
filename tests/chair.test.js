// The office chair.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { explain } from '../src/rules.js';
import { toState, toGrid } from '../src/format.js';

const S = grid => toState({ id: 't', grid });
const push = (s, dir) => { const r = explain(s, dir); assert.ok(r.ok, `refused: ${r.reason}`); return r.next; };

test('a chair in the way of a burst refuses it, as any other thing does', () => {
  for (const grid of [['-----', '--h--', '--$--', '--@--', 'E----'],
                      ['-----', '-h---', '--$--', '--@--', 'E----'],
                      ['-----', '-----', '-h$--', '--@--', 'E----']]) {
    const r = explain(S(grid), 'u');
    assert.ok(!r.ok, grid.join('/'));
    assert.equal(r.reason, 'fan');
    assert.equal(r.blame.length, 1, 'only the chair is in the way');
  }
});

test('a shove from the raccoon rolls it instead, all the way', () => {
  const along = toGrid(push(S(['@h-----E']), 'r'));
  assert.equal(along[0], '-@----hE', 'the length of the alley, not one cell');
  const r = explain(S(['-h------', '-@------', 'E-------']), 'u');
  assert.ok(!r.ok);
  assert.equal(r.reason, 'canRoom');
});
