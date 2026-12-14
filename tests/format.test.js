import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLevelPack, formatLevelPack } from '../src/format.js';

test(':fan is an on/off key that is off unless the room says on', () => {
  const room = fan => `:level  F\n${fan}:par    0\n:solve  r\n:grid\n@E\n:end\n`;
  const on = parseLevelPack(room(':fan    on\n'));
  assert.equal(on.levels[0].fan, true);
  assert.equal(parseLevelPack(room('')).levels[0].fan, undefined);
  assert.throws(() => parseLevelPack(room(':fan    yes\n')), /:fan wants on\|off/);
  assert.match(formatLevelPack(on), /^:fan {4}on$/m);
  assert.doesNotMatch(formatLevelPack(parseLevelPack(room(':fan    off\n'))), /:fan/);
});
