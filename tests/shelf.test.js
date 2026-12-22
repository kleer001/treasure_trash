import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shelfBoard } from '../src/shelf.js';

test('the shelf offers one raccoon and one exit', () => {
  const shelf = shelfBoard();
  assert.ok(shelf.rac);
  assert.equal(shelf.cells.flat().filter(c => c.exit).length, 1);
});
