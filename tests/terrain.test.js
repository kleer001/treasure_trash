// The terrain lanes.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { explain, step, bagsLeft, stateKey } from '../src/rules.js';
import { toState, toGrid, toWater } from '../src/format.js';

const S = (grid, water, cart) => toState({ id: 't', grid, water, cart });
const push = (s, dir) => { const r = explain(s, dir); assert.ok(r.ok, `refused: ${r.reason}`); return r.next; };
const refuse = (s, dir) => { const r = explain(s, dir); assert.ok(!r.ok, 'expected a refusal'); return r.reason; };

// --- grease ---------------------------------------------------------------------------------

test('a slider shoved onto grease carries on to the end of the slick', () => {
  const s = S(['@c----E'], ['--%%%--']);
  assert.deepEqual(toGrid(push(s, 'r')), ['-@---cE']);
});

test('grease changes nothing for a roller, which already travelled', () => {
  const dry = S(['@w----E']);
  const slick = S(['@w----E'], ['--%%%--']);
  assert.deepEqual(toGrid(step(dry, 'r')), toGrid(step(slick, 'r')));
});

test('a body runs the slick like anything else', () => {
  assert.deepEqual(toGrid(push(S(['@FF---E'], ['--%%%--']), 'r')), ['-@--FFE'], 'the couch');
  assert.deepEqual(toGrid(push(S(['@JJ---E'], ['--%%%--']), 'r')), ['-@--JJE'], 'the open cabinet');
});

test('a body slides while all of it is on grease, and stops when any of it is off', () => {
  const entered = push(S(['@FF----E'], ['---%%%--']), 'r');
  assert.deepEqual(toGrid(entered), ['-@FF---E'], 'its rear is still on dry floor');
  assert.deepEqual(toGrid(push(entered, 'r')), ['--@--FFE'], 'and then all of it is on the grease');
  assert.deepEqual(toGrid(push(S(['@FF----E'], ['--%-----']), 'r')), ['-@FF---E'], 'grease under the rear only');
  assert.deepEqual(toGrid(push(S(['@UU----E'], ['---%----']), 'r')), ['-@UU---E'], 'a rug the way it does not roll');

  const floor = ['----', '-@--', null, '----', '----', '----', '---E'];
  for (const [name, row, cart] of [['couch', '-FF-'], ['bicycle', '-YY-'], ['skateboard', '----', '-PP-']]) {
    const at = r => floor.map((f, y) => (y === r ? row : y === 2 ? '----' : f));
    const board = at(2), carts = r => cart && floor.map((_, y) => (y === r ? cart : '----'));
    const slid = (...masks) => {
      const water = floor.map((_, y) => masks[y - 3] ?? '----');
      const next = push(S(board, water, carts(2)), 'd');
      return next.cells.findIndex(r => r.some(c => c.pid !== undefined || c.cart !== undefined));
    };
    assert.equal(slid('-%--', '-%--'), 3, `${name}: grease under its left half`);
    assert.equal(slid('--%-', '--%-'), 3, `${name}: grease under its right half`);
    assert.equal(slid('-%%-', '-%--'), 4, `${name}: stops half on the grease`);
    assert.equal(slid('-%%-', '-%%-'), 5, `${name}: crosses grease under all of it`);
  }
});

test('a body stops where the slick turns to tar', () => {
  assert.deepEqual(toGrid(push(S(['@FF----E'], ['--%%T---']), 'r')), ['-@-FF--E'],
    'it runs the grease and comes to rest in the tar');
});

test('grease does not lengthen a roll that already ran its course', () => {
  const dry = S(['@YY---E']), slick = S(['@YY---E'], ['--%%%--']);
  assert.deepEqual(toGrid(push(dry, 'r')), toGrid(push(slick, 'r')), 'the bicycle rolls the same');
});

test('a container settles its bill where it stops, not where it was shoved', () => {
  const s = S(['@C-----', 'E------'], ['--%%%--', '-------']);
  assert.deepEqual(toGrid(push(s, 'r')), ['-@---c$', 'E------']);
});

// --- tar ------------------------------------------------------------------------------------

test('tar keeps what enters it, and the raccoon walks over it freely', () => {
  const s = S(['@c---E'], ['--T---']);
  const stuck = push(s, 'r');
  assert.deepEqual(toGrid(stuck), ['-@c--E']);
  assert.equal(refuse(stuck, 'r'), 'tar');
  assert.ok(explain(S(['@--E'], ['-T--']), 'r').ok, 'he crosses tar himself');
});

test('a single foot in the tar holds a whole couch', () => {
  const s = S(['@FF--', 'E----'], ['---T-', '-----']);
  const moved = push(s, 'r');
  assert.equal(refuse(moved, 'r'), 'tar');
});

// --- one-way --------------------------------------------------------------------------------

test('a one-way cell admits its own direction and no other', () => {
  assert.ok(explain(S(['@--E'], ['->--']), 'r').ok, 'rightward, through a rightward cell');
  assert.equal(refuse(S(['@--E'], ['-<--']), 'r'), 'oneway', 'and not against it');
});

test('a one-way binds what is pushed as well as who pushes', () => {
  assert.equal(refuse(S(['@c--E'], ['--<--']), 'r'), 'oneway');
});

// --- sewer grate ----------------------------------------------------------------------------

test('a grate swallows what is shoved into it, bags and all', () => {
  const s = S(['@C--E'], ['--O--']);
  assert.equal(bagsLeft(s), 1);
  const after = push(s, 'r');
  assert.deepEqual(toGrid(after), ['-@--E']);
  assert.equal(bagsLeft(after), 0, 'the can took its bag down with it');
});

test('a bin rolled into a grate goes down holding its bag, and sheds nothing', () => {
  const s = S(['@W--E'], ['---O-']);
  const after = push(s, 'r');
  assert.equal(bagsLeft(after), 0);
  assert.ok(!toGrid(after).join('').includes('$'), 'nothing was shed on the way down');
});

test('a grate takes a body only when the whole of it fits in one', () => {
  const room = ['#####', '#@---', '#UU--', '#----', '#----', '#---E', '#####'];
  const both = S(room, ['-----', '-----', '-----', '-----', '-OO--', '-----', '-----']);
  assert.deepEqual(toGrid(push(both, 'd')),
                   ['#####', '#----', '#@---', '#----', '#----', '#---E', '#####']);

  const one = S(room, ['-----', '-----', '-----', '-----', '-O---', '-----', '-----']);
  assert.deepEqual(toGrid(push(one, 'd')),
                   ['#####', '#----', '#@---', '#----', '#UU--', '#---E', '#####']);
});

test('the raccoon crosses a grate that swallows objects', () => {
  assert.ok(explain(S(['@--E'], ['-O--']), 'r').ok);
});

test('trash laid on a grate falls straight through', () => {
  const bare = S(['------', '-@$---', 'E-----']);
  const drained = S(['------', '-@$---', 'E-----'], ['------', '---O--', '------']);
  const count = st => (toGrid(push(st, 'r')).join('').match(/x/g) ?? []).length;
  assert.equal(count(bare), 5, 'a fan is five cells');
  assert.equal(count(drained), 4, 'and one of them went down the drain');
});

// --- broken glass ---------------------------------------------------------------------------

test('the raccoon may not step on broken glass', () => {
  assert.equal(refuse(S(['@--E'], ['-*--']), 'r'), 'glass');
});

test('glass stays in the puddle it breaks into, and trash that fills the puddle leaves it there', () => {
  const broke = push(S(['@g---E'], ['--~---']), 'r');
  assert.equal(toWater(broke)[0], '--&---');
  const filled = push(S(['@rx--E'], ['---&--']), 'r');
  assert.equal(toWater(filled)[0], '---+--');
  assert.equal(refuse(S(['@----E'], ['-+----']), 'r'), 'glass');
});

test('cardboard covers glass in a puddle and in a filled one, and he walks over it', () => {
  for (const mark of ['&', '+']) {
    const s = push(S(['@d---E'], [`--${mark}---`]), 'r');
    assert.equal(toWater(s)[0], '--_---', mark);
    assert.ok(explain(s, 'r').ok, mark);
  }
});

test('a bag that lands on broken glass tears open, whatever let it go', () => {
  const tears = (name, grid, water, left, cart) => {
    const s = S(grid, water, cart), r = explain(s, 'r', { trace: true });
    assert.deepEqual(toGrid(r.next), left, name);
    assert.equal(stateKey(r.next), stateKey(explain(s, 'r').next), `${name}: traced or not`);
  };
  tears('tipped out of a can', ['-----', '@C---', '----E'], ['-----', '---*-', '-----'],
        ['---xx', '-@cxx', '---xE']);
  tears('dropped behind a bin', ['-------', '@W---#-', '------E'], ['-------', '---*---', '-------'],
        ['---xx--', '-@-xw#-', '---xx-E']);
});

test('a push is refused when the trash of a bag it lets go of onto glass would land on a thing', () => {
  const refused = (name, grid, water, blame, dir = 'r', cart) => {
    const r = explain(S(grid, water, cart), dir);
    assert.deepEqual([r.ok, r.reason, r.blame], [false, 'fan', blame], name);
    assert.deepEqual(explain(S(grid, water, cart), dir, { trace: true }).blame, blame, `${name}: traced`);
  };
  refused('tipped out of a can', ['---s-', '@C---', '----E'], ['-----', '---*-', '-----'], [[3, 0]]);
  refused('tipped, with the thing straight ahead', ['-----', '@C--s', '----E'], ['-----', '---*-', '-----'], [[4, 1]]);
  refused('dropped behind a bin', ['---c---', '@W---#-', '------E'], ['-------', '---*---', '-------'], [[3, 0]]);
  refused('fallen off a skateboard', ['-@---', '--$c-', '-----', '-##--', '----E'], ['-----', '--*--', '-%%--', '-----', '-----'],
          [[3, 1]], 'd', ['-----', '-PP--', '-----', '-----', '-----']);
});

test('a bag that falls off a skateboard onto glass tears, and none of its trash lands on the raccoon', () => {
  const s = S(['-@---', '--$--', '-----', '-##--', '----E'], ['-----', '--*--', '-%%--', '-----', '-----'],
              ['-----', '-PP--', '-----', '-----', '-----']);
  assert.deepEqual(toGrid(push(s, 'd')), ['-----', '-@xx-', '---x-', '-##--', '----E']);
});

test('a swept bag tears on glass where another bag lay', () => {
  assert.deepEqual(toGrid(push(S(['------', '@r$$--', '-----E'], ['------', '---*%-', '------']), 'r')),
    ['---xx-', '-@rxx$', '---xxE']);
});

test('a bag that a level puts on broken glass stays whole while other things move', () => {
  assert.deepEqual(toGrid(push(S(['@c--$E'], ['----*-']), 'r')), ['-@c-$E']);
});

test('objects rest on broken glass, and he cannot shove one that does', () => {
  const s = S(['@c--E'], ['--*--']);
  const on = push(s, 'r');
  assert.deepEqual(toGrid(on), ['-@c-E'], 'the can sits on the glass');
  assert.equal(refuse(on, 'r'), 'glass', 'and he cannot follow it in to push it again');
});

// --- water, unchanged -----------------------------------------------------------------------

test('poured water washes grease and tar off the cell it lands on', () => {
  const s = S(['@j--E'], ['---%-']);
  const after = push(s, 'r');
  assert.equal(toWater(after)[0][3], '~', 'the grease is gone, and the cell is water');
});

test('water poured into a grate drains away', () => {
  const s = S(['@j--E'], ['---O-']);
  const after = push(s, 'r');
  assert.equal(toWater(after)[0][3], 'O', 'still a grate, and dry');
});

test('a tyre shoved out of water does not take the raccoon in with it', () => {
  const s = S(['-------', '-@O---E', '-------'], ['-------', '--~----', '-------']);
  const r = explain(s, 'r');
  assert.ok(r.ok, `expected the shove to be legal, got ${r.reason}`);
  assert.deepEqual(r.next.rac, { x: 1, y: 1 }, 'he stays on the bank');
  assert.deepEqual(toWater(r.next), ['-------', '--~----', '-------'], 'the canal is still there');
});
