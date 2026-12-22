import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toState } from '../src/format.js';
import { atOnce, searchWin } from '../src/winSearch.js';

const room = (...grid) => toState({ id: 't', grid });

test('a level with no raccoon or no exit is missing it', () => {
  const noRaccoon = { ...room('@-E'), rac: null };
  const noExit = room('@-E');
  noExit.cells[0][2].exit = false;
  assert.deepEqual(atOnce(noRaccoon, 'r'), { kind: 'missing', what: 'raccoon' });
  assert.deepEqual(atOnce(noExit, 'r'), { kind: 'missing', what: 'exit' });
});

test('keys that win the level say so, and other keys say nothing', () => {
  assert.deepEqual(atOnce(room('@-E'), 'rr'), { kind: 'played' });
  assert.equal(atOnce(room('@-E'), 'r'), null);
  assert.equal(atOnce(room('@-E'), null), null);
});

test('the search finds a win', () => {
  assert.deepEqual(searchWin(room('@-E')), { kind: 'found' });
});

test('with no win, the search answers the least garbage any position had', () => {
  assert.deepEqual(searchWin(room('@-E', '###', '$--')), { kind: 'none', garbage: 1 });
  assert.deepEqual(searchWin(room('@b-E')), { kind: 'none', garbage: 0 });
});

test('the search stops unknown at its limit', () => {
  assert.deepEqual(searchWin(room('@------E'), 8), { kind: 'unknown' });
});
