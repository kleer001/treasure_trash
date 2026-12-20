// The stage turns the rules' motion account into things with positions.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  explain, moves as movement, arrives as arrival, leaves as removal,
  CAN_EMPTY, CAN_FULL, TRASH, BAG, WHEELIE, WHEELIE_EMPTY, FURNITURE, TIRE_H,
} from '../src/rules.js';
import { laneOf, CART_LANE } from '../src/handles.js';
import { toState } from '../src/format.js';
import {
  stageFrom, applyStep, advance, settle, rollEase, easeOut, pileLook, bump, NUDGE, dressPiles, timeline, CELL_MS,
  CART, COUCH, RACCOON,
} from '../src/stage.js';
import { FRAME_MS } from '../src/art/timing.js';

const S = (grid, cart, water) => toState({ id: 't', grid, cart, water });
const rolled = step => step.moved.some(m => laneOf(m.handle) === CART_LANE);
const of = (stage, kind) => stage.sprites.filter(sp => sp.kind === kind);
const one = (stage, kind) => {
  const m = of(stage, kind);
  assert.equal(m.length, 1, `expected exactly one ${String(kind)}, found ${m.length}`);
  return m[0];
};
function play(grid, dir, { cart, water } = {}, sample = null) {
  const s = S(grid, cart, water);
  const r = explain(s, dir, { trace: true });
  assert.ok(r.ok, `refused (${r.reason})`);
  const stage = stageFrom(s, 1);
  r.steps.forEach((step, i) => {
    applyStep(stage, step, r.frames[i + 1].rac);
    if (sample) { advance(stage, 0.5); sample(stage, i, r.steps.length); }
    settle(stage);
  });
  return { stage, r };
}

test('a board becomes one sprite per thing, pieces included', () => {
  const stage = stageFrom(S(['@c-$-E', '-FF---'], ['--PP--', '------']));
  assert.equal(one(stage, RACCOON).x, 0);
  assert.equal(one(stage, CART).ref !== undefined, true);
  assert.deepEqual(one(stage, COUCH).cells, [[0, 0], [1, 0]]);
  assert.equal(of(stage, CAN_EMPTY).length, 1);
  assert.equal(of(stage, BAG).length, 1);
});

test('a cart sprite carries its own cell offsets, and they never change', () => {
  const { stage } = play(['@---E', '-----'], 'r', { cart: ['-PP--', '-----'] });
  assert.deepEqual(one(stage, CART).cells, [[0, 0], [1, 0]]);
});

test('cargo starts out parented to the skateboard it is standing in', () => {
  const stage = stageFrom(S(['@c--E'], ['-PP--']));
  const can = one(stage, CAN_EMPTY);
  assert.equal(can.parent, one(stage, CART).ref);
});

test('a pile being taken aboard does not move a hair', () => {
  let midBeat = null;
  const { stage } = play(['@--x-#', 'E-----'], 'r', { cart: ['-PP---', '------'] },
    (st, i) => { if (i === 0) midBeat = { ...of(st, TRASH)[0] }; });
  assert.equal(midBeat.x, 3, 'exactly where it was, half-way through the beat');
  assert.equal(midBeat.y, 0);
  assert.equal(midBeat.nudge, null, 'and it was never given one');
  assert.ok(of(stage, TRASH).length >= 1);
});

test('cargo that shifts a slot is nudged, so the swap is visible at all', () => {
  const s = S(['@-ccc-F-', '------F-', 'E-------'], ['-PP-----', '--------', '--------']);
  const r = explain(s, 'r', { trace: true });
  const stage = stageFrom(s, 1);
  applyStep(stage, r.steps[0], r.frames[1].rac);
  const can = of(stage, CAN_EMPTY).find(sp => sp.ax === 2 && sp.ay === 0);
  assert.ok(can, 'the can that started in the skateboard s rightmost cell');
  assert.deepEqual([can.tx, can.ty], [2, 0], 'the board does not move it');
  advance(stage, 0.5);
  assert.ok(can.x > 2.05, `it should be visibly out of place mid-beat, was ${can.x}`);
  assert.ok(can.x <= 2 + NUDGE + 1e-9, 'but never further than a quarter cell');
  const arriving = of(stage, CAN_EMPTY).find(sp => sp.id !== can.id && sp.tx === 3);
  assert.ok(arriving, 'the can being loaded');
  assert.equal(arriving.nudge, null, 'the one being loaded is not nudged');
  assert.equal(arriving.x, 3, 'so it holds still mid-beat');
  settle(stage);
  assert.equal(can.x, 2, 'and it lands exactly where the board says');
});

test('the nudge goes out and comes back, harder on the way back', () => {
  assert.equal(bump(0), 0);
  assert.ok(Math.abs(bump(1)) < 1e-12, 'it ends where it started');
  const peak = Math.max(...Array.from({ length: 101 }, (_, i) => bump(i / 100)));
  assert.ok(Math.abs(peak - 1) < 1e-9, 'and reaches full throw once');
  const out = bump(0.31) - bump(0.30), back = bump(0.81) - bump(0.80);
  assert.ok(Math.abs(back) > Math.abs(out), 'the return is the collision, so it is quicker');
});

test('riding cargo travels with the skateboard, cell for cell', () => {
  const s = S(['@--x--#', 'E------'], ['-PP----', '-------']);
  const r = explain(s, 'r', { trace: true });
  const stage = stageFrom(s, 1);
  const seen = [];
  r.steps.forEach((step, i) => {
    applyStep(stage, step, r.frames[i + 1].rac);
    advance(stage, 0.5);
    const cart = one(stage, CART), pile = of(stage, TRASH)[0];
    if (rolled(step) && pile && pile.parent !== null)
      seen.push([+(pile.x - cart.x).toFixed(3), pile.y - cart.y]);
    settle(stage);
  });
  const riding = seen.slice(1);
  assert.ok(riding.length > 1, 'the pile rode for more than one beat');
  const [first] = riding;
  for (const off of riding) assert.deepEqual(off, first, 'the offset from the skateboard never drifts');
});

test('a shed pile stops dead once the skateboard has rolled on', () => {
  const s = S(['@--xxx---#', 'E---------'], ['-PP-------', '----------']);
  const r = explain(s, 'r', { trace: true });
  const stage = stageFrom(s, 1);
  const rode = new Set(), hitOn = new Map(), rest = new Map();
  r.steps.forEach((step, i) => {
    applyStep(stage, step, r.frames[i + 1].rac);
    advance(stage, 0.5);
    if (rolled(step)) for (const sp of of(stage, TRASH)) {
      if (sp.parent !== null) { rode.add(sp.id); continue; }
      if (!rode.has(sp.id)) continue;
      if (!hitOn.has(sp.id)) { hitOn.set(sp.id, i); continue; }
      const at = `${sp.x},${sp.y}`;
      if (!rest.has(sp.id)) rest.set(sp.id, at);
      else assert.equal(at, rest.get(sp.id), `pile ${sp.id} drifted after being shed`);
    }
    settle(stage);
  });
  assert.equal(hitOn.size, 1, 'exactly one pile was shed mid-roll');
  assert.equal([...rest.values()][0], '3,0', 'and it stayed on the cell it was picked up from');
});

test('cargo already aboard does not advance on a step that takes something in', () => {
  const s = S(['@--xxx-#', 'E-------'], ['-PP-----', '--------']);
  const r = explain(s, 'r', { trace: true });
  const stage = stageFrom(s, 1);
  let takes = 0;
  r.steps.forEach((step, i) => {
    const piles = of(stage, TRASH);
    const aboard = new Map(piles.filter(sp => sp.parent !== null).map(sp => [sp.id, `${sp.tx},${sp.ty}`]));
    const loose = new Set(piles.filter(sp => sp.parent === null).map(sp => sp.id));
    applyStep(stage, step, r.frames[i + 1].rac);
    settle(stage);
    const cells = of(stage, TRASH).map(sp => `${sp.x},${sp.y}`);
    assert.equal(new Set(cells).size, cells.length, `two piles share a cell after step ${i}`);
    if (!of(stage, TRASH).some(sp => loose.has(sp.id) && sp.parent !== null)) return;
    takes++;
    for (const sp of of(stage, TRASH))
      if (aboard.has(sp.id)) assert.equal(`${sp.tx},${sp.ty}`, aboard.get(sp.id), `pile ${sp.id} advanced on step ${i}`);
  });
  assert.ok(takes >= 2, `the skateboard took a pile in on ${takes} step(s)`);
});

test('tipped cargo genuinely travels, and is somewhere in between mid-beat', () => {
  let mid = null;
  const { stage } = play(['@cc-#', 'E----'], 'r', { cart: ['-PP--', '-----'] },
    (st, i, total) => { if (i === total - 1) mid = of(st, CAN_EMPTY).map(sp => sp.x); });
  assert.ok(mid.some(x => !Number.isInteger(x)), 'something was between cells during the tip');
  assert.equal(of(stage, CAN_EMPTY).length, 2, 'both cans still exist');
});

test('a sprite keeps its identity, and its seed, across a whole action', () => {
  const s = S(['@-x--#', 'E-----'], ['-PP---', '------']);
  const stage = stageFrom(s, 7);
  const before = { ...of(stage, TRASH)[0] };
  const r = explain(s, 'r', { trace: true });
  r.steps.forEach((step, i) => { applyStep(stage, step, r.frames[i + 1].rac); settle(stage); });
  const after = of(stage, TRASH).find(sp => sp.id === before.id);
  assert.ok(after, 'the same pile is still on the stage');
  assert.equal(after.seed, before.seed, 'and it looks the same wherever it ended up');
});

test('a torn bag dies and its trash is born flying out of it', () => {
  const s = S(['-----', '--$--', '--@--', 'E----']);
  const stage = stageFrom(s);
  const r = explain(s, 'u', { trace: true });
  applyStep(stage, r.steps[0], r.frames[1].rac);
  assert.equal(one(stage, BAG).dying, true);
  const born = of(stage, TRASH);
  assert.equal(born.length, 5);
  for (const sp of born) assert.deepEqual([sp.ax, sp.ay], [2, 1], 'all five start at the bag');
  settle(stage);
  assert.equal(of(stage, BAG).length, 0, 'the bag is gone once the beat ends');
});

test('a wheelie bin carries its bag the whole way, then drops it out of the BIN', () => {
  const s = S(['-----', '-----', '-----', '--W--', 'E-@--']);
  const stage = stageFrom(s);
  const r = explain(s, 'u', { trace: true });

  applyStep(stage, r.steps[0], r.frames[1].rac);
  assert.equal(of(stage, BAG).length, 0, 'nothing comes out before it has hit anything');
  assert.deepEqual([one(stage, WHEELIE).tx, one(stage, WHEELIE).ty], [2, 0], 'it travels, still full');
  settle(stage);

  applyStep(stage, r.steps[1], r.frames[2].rac);
  const bag = one(stage, BAG);
  assert.deepEqual([bag.ax, bag.ay], [2, 0], 'the bag comes out of the bin, where the bin stopped');
  assert.deepEqual([bag.tx, bag.ty], [2, 1]);
  assert.equal(of(stage, WHEELIE).length, 0, 'the bin is empty for the whole of the bag s flight');
  assert.equal(one(stage, WHEELIE_EMPTY).y, 0, 'so it never draws as two bags at once');
  settle(stage);
  assert.equal(one(stage, WHEELIE_EMPTY).y, 0);
});

test('trash spent filling the canal leaves the stage', () => {
  const { stage } = play(['-x#', '@-#', 'E--'], 'r',
    { cart: ['-P-', '-P-', '---'], water: ['~--', '---', '---'] });
  assert.equal(of(stage, TRASH).length, 0, 'the pile became a crossing');
});

test('advance interpolates and settle lands exactly on the target', () => {
  const s = S(['-----', '--c--', '--@--', 'E----']);
  const stage = stageFrom(s);
  const r = explain(s, 'u', { trace: true });
  applyStep(stage, r.steps[0], r.frames[1].rac);
  advance(stage, 0.25);
  assert.equal(one(stage, CAN_EMPTY).y, 1 - 0.25);
  settle(stage);
  assert.equal(one(stage, CAN_EMPTY).y, 0);
  assert.equal(one(stage, CAN_EMPTY).ay, 0, 'the anchor follows, ready for the next beat');
});

test('a beat is paced by the CELL, so he walks his one while the bin crosses three', () => {
  const s = S(['-----', '-----', '-----', '--W--', 'E-@--']);
  const stage = stageFrom(s);
  const r = explain(s, 'u', { trace: true });
  applyStep(stage, r.steps[0], r.frames[1].rac);
  const cells = 3;

  advance(stage, 1 / 6, cells);
  assert.equal(one(stage, RACCOON).y, 3.5, 'half a cell of roll is half his step');
  advance(stage, 1 / 3, cells);
  assert.equal(one(stage, RACCOON).y, 3, 'one cell of roll and he is home');
  assert.equal(one(stage, WHEELIE).y, 2, 'while the bin still has two to run');
  advance(stage, 0.5, cells);
  assert.equal(one(stage, RACCOON).y, 3, 'and he holds there rather than creeping');
  assert.equal(one(stage, WHEELIE).y, 1.5);
  settle(stage);
  assert.equal(one(stage, WHEELIE).y, 0, 'settle still lands everything');
});

test('the pusher never gets closer than a cell to what he shoved', () => {
  const s = S(['-----', '-----', '-----', '--W--', 'E-@--']);
  const stage = stageFrom(s);
  const r = explain(s, 'u', { trace: true });
  applyStep(stage, r.steps[0], r.frames[1].rac);
  for (let i = 0; i <= 100; i++) {
    advance(stage, i / 100, 3);
    const gap = one(stage, RACCOON).y - one(stage, WHEELIE).y;
    assert.ok(gap >= 1 - 1e-12, `only ${gap.toFixed(3)} of a cell behind at u=${i / 100}`);
  }
});

test('a beat with no cell count is one clock, however far its pieces fly', () => {
  const s = S(['-----', '-----', '-----', '--W--', 'E-@--']);
  const stage = stageFrom(s);
  const r = explain(s, 'u', { trace: true });
  applyStep(stage, r.steps[0], r.frames[1].rac);
  advance(stage, 0.5);
  assert.equal(one(stage, RACCOON).y, 3.5);
  assert.equal(one(stage, WHEELIE).y, 1.5, 'both half-way at half-way');
});

test('rollEase covers the distance exactly, never decelerating', () => {
  for (const cells of [1, 2, 4, 9]) {
    assert.equal(rollEase(0, cells), 0);
    assert.ok(Math.abs(rollEase(1, cells) - 1) < 1e-12, `cells=${cells} must arrive at 1`);
    let prev = -1;
    for (let t = 0.01; t <= 1; t += 0.01) {
      const v = (rollEase(t, cells) - rollEase(t - 0.01, cells)) / 0.01;
      assert.ok(v >= prev - 1e-9, `cells=${cells} slowed down at t=${t.toFixed(2)}`);
      prev = Math.max(prev, v);
    }
    const last = (rollEase(1, cells) - rollEase(0.99, cells)) / 0.01;
    assert.ok(last >= 0.9, `cells=${cells} should hit at cruise speed, got ${last.toFixed(3)}`);
  }
});

test('a pile looks the same every time it is asked, and different per seed', () => {
  assert.deepEqual(pileLook(12345), pileLook(12345));
  assert.notDeepEqual(pileLook(12345), pileLook(12346));
  const [hero, mid, accent] = pileLook(99);
  assert.ok(hero.r > mid.r && mid.r > accent.r, 'largest first, so small pieces draw on top');
  assert.equal(hero.tone, mid.tone, 'two pieces carry the dominant tone');
  assert.notEqual(accent.tone, hero.tone, 'and the third is an accent, never the same');
});

test('a pile stays inside its own cell', () => {
  for (let s = 1; s <= 400; s++) for (const pc of pileLook(s)) {
    assert.ok(Math.abs(pc.ox) + pc.r < 0.5, `seed ${s} spills sideways`);
    assert.ok(Math.abs(pc.oy) + pc.r < 0.5, `seed ${s} spills vertically`);
  }
});

test('piles are actually tellable apart — the looks do not collapse', () => {
  const seen = new Map();
  for (let s = 1; s <= 500; s++) {
    const [hero] = pileLook(s);
    const k = `${hero.tone}:${hero.shape}`;
    seen.set(k, (seen.get(k) ?? 0) + 1);
  }
  assert.ok(seen.size >= 16, `only ${seen.size} of 20 looks appear`);
  const worst = Math.max(...seen.values()) / 500;
  assert.ok(worst < 0.15, `one look takes ${(worst * 100).toFixed(0)}% of all piles`);
});

test('easeOut is the other envelope: it arrives slowing down', () => {
  assert.equal(easeOut(0), 0);
  assert.equal(easeOut(1), 1);
  const last = (easeOut(1) - easeOut(0.99)) / 0.01;
  const mid = (easeOut(0.5) - easeOut(0.49)) / 0.01;
  assert.ok(last < mid, 'it is slower at the end than in the middle');
});

test('what goes down a grate moves as it would onto the floor, then shrinks', () => {
  const stage = { sprites: [], nextId: 0 };
  applyStep(stage, {
    moved: [], impact: false,
    spawned: [arrival({ o: BAG, cells: [[3, 1]], from: [1, 1] }), arrival({ o: TRASH, cells: [[3, 2]], from: [1, 2] })],
    gone: [removal({ o: BAG, cells: [[3, 1]], effect: 'falls' })],
  });
  const [bag, floor] = stage.sprites;
  assert.equal(bag.falls, true);
  assert.equal(bag.spent, true, 'the board never received it');

  for (const u of [0.3, 0.6, 1]) {
    advance(stage, u);
    assert.equal(bag.x, floor.x, `at ${u}`);
    assert.equal(bag.deflate, 1, `whole at ${u}`);
  }
  advance(stage, 1, 0, 0.3);
  assert.ok(bag.deflate < 1 && bag.deflate > 0, 'going once it is there');
  advance(stage, 1, 0, 1);
  assert.equal(bag.deflate, 0, 'gone within a cell of travel time');
  settle(stage);
  assert.deepEqual(stage.sprites, [floor], 'and off the stage');
});

test('a beat that ends in a grate keeps the travel of the floor, and adds only the time to go down', () => {
  const s = (water = null) => S(['@C--E', '-----'], null, water);
  const [floor] = timeline(explain(s(), 'r', { trace: true }), CELL_MS);
  const [grate] = timeline(explain(s(['--O--', '-----']), 'r', { trace: true }), CELL_MS);
  assert.ok(grate.items[0].step.gone.some(g => g.effect === 'falls'));
  assert.deepEqual([grate.cells, grate.move, grate.pace], [floor.cells, floor.move, floor.pace]);
  assert.ok(grate.dur > floor.dur && grate.dur <= floor.dur + CELL_MS, 'and goes down quickly');
});

test('a thing that a skateboard train drops in a grate goes on shrinking through the steps after', () => {
  const s = toState({ id: 't', grid: ['#@o-----#', '#E#######'], cart: ['---PP----', '---------'], water: ['----O----', '---------'] });
  const r = explain(s, 'r', { trace: true });
  const [seg] = timeline(r, CELL_MS);
  const k = seg.items.findIndex(it => it.step.gone.some(g => g.effect === 'falls'));
  assert.ok(seg.roll && k >= 0 && k < seg.items.length - 1, 'it drops part-way through a run of steps');
  assert.ok(seg.dur > seg.move, 'and the run gives it time to go');
  const stage = stageFrom(s, 1);
  for (const it of seg.items.slice(0, k + 1)) { settle(stage, true); applyStep(stage, it.step, it.racTo, it.board); }
  advance(stage, 1, 1);
  const tyre = stage.sprites.find(sp => sp.falls);
  assert.equal(tyre.deflate, 1, 'whole when it gets there');
  settle(stage, true);
  assert.ok(stage.sprites.includes(tyre), 'still there as the next step starts');
  applyStep(stage, seg.items[k + 1].step, seg.items[k + 1].racTo, seg.items[k + 1].board);
  advance(stage, 0.5, 1);
  assert.ok(tyre.deflate < 1 && tyre.deflate > 0, 'and shrinking');
  settle(stage);
  assert.ok(!stage.sprites.includes(tyre), 'gone once the action settles');
});

test('a thing that travels into a grate is taken once, not deflated on the way as well', () => {
  const stage = stageFrom(S(['@-C-E', '-----']), 1);
  const can = one(stage, CAN_FULL);
  applyStep(stage, {
    moved: [movement({ o: CAN_FULL, cells: [[2, 0]], dx: 1, dy: 0 })],
    gone: [removal({ o: CAN_FULL, cells: [[2, 0]], effect: 'falls' })],
    spawned: [], impact: false,
  });
  assert.equal(can.falls, true);
  assert.ok(!can.dying, 'the drop is the whole of how it leaves');

  advance(stage, 1);
  assert.equal(can.deflate, 1, 'still whole when it gets there');
  advance(stage, 1, 0, 1);
  assert.equal(can.deflate, 0, 'and all the way down soon after');
  settle(stage);
  assert.equal(of(stage, CAN_FULL).length, 0, 'off the stage');
});

test('a body can be born mid-action, and lands where a rebuilt stage would put it', () => {
  const stage = stageFrom(S(['@---E', '-----']), 1);
  applyStep(stage, {
    moved: [], gone: [], impact: false,
    spawned: [arrival({ lane: 'body', ref: 0, o: FURNITURE, cells: [[1, 1], [2, 1]] })],
  });
  settle(stage);
  const born = one(stage, COUCH);
  const rebuilt = one(stageFrom(S(['@---E', '-FF--']), 1), COUCH);
  for (const k of ['kind', 'ref', 'o', 'tx', 'ty'])
    assert.deepEqual(born[k], rebuilt[k], `born ${k}`);
  assert.deepEqual(born.cells, rebuilt.cells, 'and the same footprint, in offsets');
});

test('a body born onto a handle the stage is already holding is loud, not quietly doubled', () => {
  const stage = stageFrom(S(['@---E', '-FF--']), 1);
  const ref = one(stage, COUCH).ref;
  assert.throws(() => applyStep(stage, {
    moved: [], gone: [], impact: false,
    spawned: [arrival({ lane: 'body', ref, o: FURNITURE, cells: [[1, 1], [2, 1]] })],
  }), /already answers/);
});

test('a body swapped for something else leaves the stage', () => {
  const stage = stageFrom(S(['@---E', '-FF--']), 1);
  const ref = one(stage, COUCH).ref;
  applyStep(stage, {
    impact: false,
    spawned: [arrival({ o: BAG, cells: [[1, 1]], from: [1, 1] })],
    moved: [movement({ lane: 'body', o: FURNITURE, ref, cells: [[1, 1], [2, 1]], dx: 0, dy: 0 })],
    gone: [removal({ lane: 'body', o: FURNITURE, ref, cells: [[1, 1], [2, 1]] })],
  });
  settle(stage);
  assert.equal(of(stage, COUCH).length, 0, 'the body is gone');
  assert.equal(of(stage, BAG).length, 1, 'and what replaced it is on the stage');
});

test('dressPiles gives each named sprite the seed and scraps of its own pile, in order', () => {
  const stage = { sprites: [{ handle: 'a' }, { handle: 'b' }, { handle: 'c' }] };
  const got = dressPiles(stage, ['c', 'a'], [{ seed: 1, scraps: 'x' }, { seed: 2, scraps: 'y' }]);
  assert.deepEqual(got.map(sp => sp.handle), ['c', 'a']);
  assert.deepEqual([stage.sprites[0].seed, stage.sprites[0].scraps], [2, 'y']);
  assert.deepEqual([stage.sprites[2].seed, stage.sprites[2].scraps], [1, 'x']);
  assert.equal(stage.sprites[1].seed, undefined);
});

test('a thing that rolls down a grate keeps pace with the train it rolls in', () => {
  const s = S(['@oo----E'], null, ['-----O--']);
  const r = explain(s, 'r', { trace: true });
  const [seg] = timeline(r, CELL_MS);
  const stage = stageFrom(s, 1);
  applyStep(stage, r.steps[0], r.frames[1].rac);
  const [rear, front] = of(stage, TIRE_H).sort((a, b) => a.ax - b.ax);
  assert.equal(front.falls, true);
  for (const u of [0.2, 0.4]) {
    advance(stage, u, seg.pace);
    assert.equal(front.x - front.ax, rear.x - rear.ax, `at ${u}`);
    assert.equal(front.deflate, 1, `whole at ${u}`);
  }
});

test('a thing struck down a chain keeps still until the thing before it has rolled up to it', () => {
  const s = S(['#------------#', '#-@h-o-o-----#', '#-----------E#']);
  const r = explain(s, 'r', { trace: true });
  const stage = stageFrom(s, 1);
  applyStep(stage, r.steps[0], r.frames[1].rac, r.frames[0]);
  settle(stage);
  const step = r.steps[1], [near, far] = of(stage, TIRE_H).sort((a, b) => a.x - b.x);
  applyStep(stage, step, r.frames[2].rac, r.frames[1]);
  const cells = timeline({ steps: [step], frames: r.frames.slice(1) }, CELL_MS)[0].cells;
  advance(stage, 1 / cells, cells);
  assert.equal(near.x, 6, 'the first tyre has arrived');
  assert.equal(far.x, 7, 'and the second has not yet set off');
  advance(stage, 1, cells);
  assert.equal(far.x, 12);
});

test('every beat lasts a whole number of ticks of a clock on twos', () => {
  for (const gap of [2, 3, 4, 5, 6]) {
    const grid = ['@--', 'w--', ...Array(gap - 1).fill('---'), 'x--', '--E'];
    const r = explain(toState({ id: 't', grid }), 'd', { trace: true });
    assert.ok(r.ok);
    for (const seg of timeline(r, CELL_MS)) assert.equal(Math.round(seg.dur / FRAME_MS) % 2, 0, `a roll of ${gap - 1}`);
  }
});
