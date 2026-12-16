import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FILLED_GLASS_LOOK, glassCell } from '../src/art/glass.js';

const alone = (x, y) => x === 0 && y === 0;
const ground = (x, y) => (x < 12 ? ['#111111', (y * 7 % 24) / 24] : ['#222222']);
const shown = mix => new Set(glassCell(0, 0, alone, { ...FILLED_GLASS_LOOK, mix }, ground).map(([x, y]) => `${x},${y}`));
const overScrap = cells => [...cells].filter(k => Number(k.split(',')[0]) < 12);

test('the mix sorts trash and glass from all the trash behind to all of it on top', () => {
  const [behind, half, onTop] = [0, 0.5, 1].map(shown);
  assert.equal(behind.size, glassCell(0, 0, alone, FILLED_GLASS_LOOK).length, 'every shard shows');
  assert.equal(overScrap(onTop).length, 0, 'no shard shows over a scrap');
  assert.ok(overScrap(half).length > 0 && overScrap(half).length < overScrap(behind).length);
  assert.equal(onTop.size, behind.size - overScrap(behind).length, 'the glass beside the scraps stays');
});
