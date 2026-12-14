import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toState } from '../src/format.js';
import { explain, magnetActs } from '../src/rules.js';
import { stageFrom, applyStep, settle, timeline, CELL_MS } from '../src/stage.js';
import { createMagnetField } from '../src/magnetField.js';
import { FIELD, fieldAt, fieldEnd, fieldLines, reachAt } from '../src/art/field.js';
import { FRAME_MS } from '../src/art/timing.js';

const room = row => toState({ id: 't', grid: [row, '---------E'] });
const pushesOf = row => explain(room(row), 'r', { trace: true }).steps.flatMap(s => s.pushes);

/** The strength and the x of each pixel drawn, by playing a shove of `row` and looking `f` frames on. */
function play(row) {
  let now = 0;
  const field = createMagnetField({ clock: () => now, since: t0 => now - t0 });
  const s = room(row), stage = stageFrom(s);
  field.rest(stage, s);
  let from = s;
  const press = d => {
    const r = explain(from, d, { trace: true });
    assert.equal(r.ok, true);
    for (const it of timeline(r, CELL_MS).flatMap(seg => seg.items)) {
      applyStep(stage, it.step, it.racTo, it.board);
      field.note(stage, it.step, it.next);
      settle(stage);
    }
    from = r.next;
  };
  const look = () => {
    const px = [];
    const ctx = { save() {}, restore() {}, globalAlpha: 1, fillRect(x) { px.push([this.globalAlpha, x]); } };
    field.prune();
    field.draw(ctx, FIELD.front);
    return px.filter(([k]) => k > 0);
  };
  return { press, look, wait: f => { now += f * FRAME_MS; }, field };
}

test('a push tells which two magnets it was between, and a pull tells of none', () => {
  assert.deepEqual(pushesOf('@q---3----'), [[[1, 0], [5, 0]]]);
  assert.deepEqual(pushesOf('@q---p----'), []);
  assert.deepEqual(pushesOf('@q---c----'), []);
});

test('a hold keeps a field, and a push loses it', () => {
  for (const [row, lasts] of [['@q---c----', true], ['@q---p----', true], ['@q---3----', false]]) {
    const g = play(row);
    assert.equal(g.look().length, 0, row);
    g.press('r'); g.wait(FIELD.stickIn);
    assert.ok(g.look().length > 0, row);
    g.wait(1000);
    assert.equal(g.look().length > 0, lasts, row);
    assert.equal(g.field.live(), lasts, row);
  }
});

const most = g => Math.max(0, ...g.look().map(([k]) => k));
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
const REST = FIELD.alpha / 100 * FIELD.stickRest / 100;

test('a room that opens on a hold shows it at its resting strength', () => near(most(play('@--qc-----')), REST));

test('two magnets that push and cannot part keep the glow of a hold', () => {
  const g = play('@q----3#--');
  g.press('r'); g.wait(1000);
  near(most(g), 0);
  g.press('r'); g.wait(FIELD.pushIn);
  near(most(g), FIELD.alpha / 100);
  g.wait(1000); near(most(g), REST);
  g.press('r'); near(most(g), FIELD.alpha / 100);
  g.wait(1000); near(most(g), REST);
  g.press('l'); g.wait(FIELD.pushIn);
  near(most(g), FIELD.alpha / 100);
  g.wait(1000); near(most(g), REST);
  g.press('l'); g.wait(1000);
  near(most(g), 0);
});

test('a magnet in tar pushes nothing, and one that holds pulls', () => {
  const acts = (row, water) => magnetActs(toState({ id: 't', grid: [row, '@--------E'], water: water && [water, '----------'] }));
  assert.deepEqual(acts('-#q-3#----').map(a => a.pushes), [true, true]);
  assert.deepEqual(acts('-#q-3#----', '--T-------').map(a => a.at), [[4, 0]]);
  assert.deepEqual(acts('---qp-----').map(a => a.pushes), [false, false]);
});

test('the strength and the reach run from their starts to their ends', () => {
  for (const what of ['stick', 'push']) {
    assert.equal(fieldAt(what, 0), 0);
    assert.equal(fieldAt(what, FIELD[`${what}In`]), 1);
    assert.equal(reachAt(what, 0), FIELD.reachStart);
    assert.equal(reachAt(what, fieldEnd(what)), FIELD.reachEnd);
    assert.equal(fieldAt(what, Infinity, true), FIELD.stickRest / 100);
  }
  assert.equal(fieldAt('push', fieldEnd('push'), false), 0);
});

test('a curve from N ends on S', () => {
  const pole = (x, q) => ({ x, y: 0, q, own: true, turn: 0 });
  const curves = fieldLines([pole(0, 1), pole(14, -1)]);
  assert.ok(curves.some(c => Math.hypot(c.at(-1)[0] - 14, c.at(-1)[1]) < 3));
});
