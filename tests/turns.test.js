import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTurns } from '../src/turns.js';
import { toState, toGrid } from '../src/format.js';

const B = grid => toState({ id: 't', grid });
const level = t => toGrid(t.level.board);

test('the level is the board the last edit left, and the moves after it are its play', () => {
  const t = createTurns();
  t.reset(B(['@---E']));
  t.edit(B(['@-$-E']), null);
  t.press('r', { moving: false, arm: false });
  assert.deepEqual(toGrid(t.state), ['-@$-E']);
  assert.deepEqual(level(t), ['@-$-E']);
  assert.equal(t.path, 'r');
  t.edit(B(['-@$$E']), null);
  assert.equal(t.moves, 0);
  assert.deepEqual(level(t), ['-@$$E']);
});

test('an edit within the last one is taken back with it', () => {
  const t = createTurns();
  t.reset(B(['@---E']));
  t.edit(B(['@$--E']), null);
  t.edit(B(['@$$-E']), null, { within: true });
  t.undo();
  assert.deepEqual(toGrid(t.state), ['@---E']);
  assert.equal(t.undo().kind, 'none');
});
