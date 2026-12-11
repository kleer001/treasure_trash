import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toState } from '../src/format.js';
import { explain } from '../src/rules.js';
import { FRAME_MS } from '../src/art/timing.js';

globalThis.matchMedia ??= () => ({ matches: false });
const { createMotion } = await import('../src/motion.js');

test('the refusal mark fades in when he reaches the thing and then is gone', () => {
  const s = toState({ id: 'm', grid: ['#@E'] });
  let t = 0;
  const m = createMotion({ clips: {}, pixel: false, state: () => s, clock: () => t, since: t0 => t - t0,
    kick() {}, onFlash() {} });
  m.rest(1, null);
  const r = explain(s, 'l', { trace: true });
  assert.equal(r.ok, false);
  m.refuse('l', r);
  const marks = [];
  for (m.step(); m.live(); t += FRAME_MS, m.step()) marks.push(m.view().mark);
  for (const part of ['cross', 'square']) {
    assert.equal(marks[0][part], 0);
    assert.equal(Math.max(...marks.map(k => k[part])), 1);
  }
  assert.equal(m.view().mark, null);
});
