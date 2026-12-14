import { test } from 'node:test';
import assert from 'node:assert/strict';
import { explain, MAGNET_REACH, inAHold, restsOn, OCCUPANTS } from '../src/rules.js';
import { anchorOf } from '../src/handles.js';
import { toState, toGrid, toCart, toWater } from '../src/format.js';

const S = (grid, water, cart) => toState({ id: 't', grid, water, cart });
const push = (s, dir) => { const r = explain(s, dir); assert.ok(r.ok, `refused: ${r.reason}`); return r.next; };
const refuse = (s, dir) => { const r = explain(s, dir); assert.ok(!r.ok, 'expected a refusal'); return r.reason; };
/** How many cells are in a hold at all — a holder gripping, or a body being gripped. */
const held = s => {
  let n = 0;
  for (let y = 0; y < s.rows; y++) for (let x = 0; x < s.cols; x++) if (inAHold(s, x, y)) n++;
  return n;
};

test('the nearest metal within reach is alongside before anyone has moved', () => {
  const s = S(['@q-c---E']);
  assert.equal(toGrid(s)[0], '@qc----E', 'the can came to it as the room opened');
  assert.equal(held(s), 2, 'magnet and can are one group');
});

test('reach is exactly three, and nothing beyond it is taken', () => {
  assert.equal(MAGNET_REACH, 3);
  assert.equal(held(S(['@q--c--E'])), 2, 'three: taken');
  assert.equal(held(S(['@q---c--E'])), 0, 'four: not taken');
});

test('a wall stops the field; a thing standing in the way does not', () => {
  assert.equal(held(push(S(['@q-#-c--E']), 'r')), 0, 'the wall blocks it entirely');
  const past = push(S(['@q-s-c--E']), 'r');
  assert.equal(held(past), 2, 'the sponge does not block the field');
  assert.equal(toGrid(past)[0], '-@qsc---E', 'so the can closes as far as it can and stops there');
});

test('what is not metal is never taken', () => {
  assert.equal(held(S(['@q-s---E'])), 0, 'a sponge is not metal');
  assert.equal(held(S(['@q-d---E'])), 0, 'nor is cardboard');
  assert.equal(held(S(['@q-h---E'])), 2, 'the chair is');
});

test('a shove into what it holds is refused, as any slider into an object is', () => {
  assert.equal(refuse(S(['@q-c---E']), 'r'), 'canRoom', 'the chain makes it no special case');
});

test('what is held drags its holder when it is pushed', () => {
  let s = S(['-------', '-@qc---', '-------', 'E------']);
  for (const d of ['u', 'r', 'r']) s = push(s, d);
  assert.equal(toGrid(push(s, 'd'))[2], '--qc---', 'the magnet came along');
});

test('a shove across the field carries what is held along with it', () => {
  let s = S(['-------', '-@qw---', '-------', '-------', 'E------']);
  assert.equal(held(s), 2, 'holding from the off');
  for (const d of ['u', 'r']) s = push(s, d);
  const after = push(s, 'd');
  assert.equal(toGrid(after)[2], '--qw---', 'both went down, still side by side');
  assert.equal(held(after), 2, 'and it is still held');
});

test('what cannot keep pace is let go, and the magnet goes on alone', () => {
  let s = S(['-------', '-@qw---', '---#---', '-------', 'E------']);
  for (const d of ['u', 'r']) s = push(s, d);
  const after = push(s, 'd');
  assert.equal(toGrid(after)[1], '--@w---', 'the bin stayed where the wall left it');
  assert.equal(toGrid(after)[2], '--q#---', 'and the magnet carried on down');
  assert.equal(held(after), 0, 'the chain let go');
});

test('a magnet takes hold of something already held, and the first hold survives', () => {
  const s = S(['---------', '-@---FF--', '---------', 'E--------']);
  const cart = toState({ id: 't', grid: ['---------', '-@---FF--', '---------', 'E--------'],
                         cart: ['---------', '----r----', '---------', '---------'] });
  cart.cells[1][4].grip = 1;                     // the barrow is towing the couch ahead of it
  cart.cells[1][2].o = 34;                       // a magnet facing the towing barrow
  const after = push(cart, 'r');
  assert.equal(after.cells[1][4].grip, 1, 'the tow is untouched');
  assert.equal(held(after), 4, 'magnet, barrow and both couch cells, one chain');
  assert.ok(s, 'board builds');
});

test('metal already held stays put, and a loose magnet goes to it', () => {
  const s = S(['@q-c-p--E']);
  assert.equal(toGrid(s)[0], '@qcp----E', 'the can came to the first magnet; the second came to the can');
  assert.equal(held(s), 3, 'one group of three');
});

test('a magnet something holds does not go to an anchor; it holds it where it stands', () => {
  const s = S(['----l--', 'qq--c--', '@-----E']);
  assert.deepEqual(toGrid(s).slice(0, 2), ['----l--', 'qq--c--'], 'nothing moved');
  assert.equal(s.cells[1][1].grip, 3, 'the held magnet has the can at three');
  assert.equal(held(s), 4, 'both chains, and nothing torn off either');
});

// A step names each thing once, and the stage resolves every entry before it moves any.
test('a magnet shoved into reach of an anchor goes to it on the next beat, not the same one', () => {
  const s = S(['-------', 'q-c----', '----p--', '----@-E']);
  assert.equal(toGrid(s)[1], 'qc-----');
  const r = explain(s, 'u', { trace: true });
  assert.ok(r.ok, `refused: ${r.reason}`);
  assert.equal(toGrid(r.next)[1], 'qcp----', 'it went to the can');
  assert.deepEqual(r.steps.map(st => st.moved.map(m => [anchorOf(m.cells), restsOn(m)])),
    [[[[4, 2], [4, 1]]], [[[4, 1], [2, 1]]]], 'the shove, then the walk');
});

test('a field that something is drawn into after its magnet was asked still takes it', () => {
  const s = S(['-l---', '-----', 'c-sp-', '@---E']);
  assert.deepEqual(toGrid(s).slice(0, 3), ['-----', '-l---', '-csp-'],
    'the can stopped against the sponge, under the first magnet, and that magnet came down to it');
  assert.equal(held(s), 3);
});

test('a grate takes a magnet, and there is no field left to resolve', () => {
  const s = S(['--@----', '--qc---', '-------', 'E------'],
              ['-------', '-------', '--O----', '-------']);
  const r = explain(s, 'd');
  assert.ok(r.ok, `refused: ${r.reason}`);
  assert.deepEqual(toGrid(r.next), ['-------', '--@c---', '-------', 'E------'],
    'the magnet went down the grate and the can stayed');
  assert.equal(held(r.next), 0, 'and what it held is let go');
});

test('a magnet shoved into a cart rides in it, and its field resolves from there', () => {
  const s = S(['-------', '-@q----', 'E------'], null, ['-------', '---PP--', '-------']);
  const r = explain(s, 'r');
  assert.ok(r.ok, `refused: ${r.reason}`);
  assert.deepEqual(toGrid(r.next), ['-------', '--@q---', 'E------'], 'the magnet is in the near slot');
  assert.deepEqual(toCart(r.next), ['-------', '---PP--', '-------'], 'the cart has not moved');
});

test('a cart slot over a grate still holds what is shoved into it', () => {
  const s = S(['-------', '-@q----', 'E------'], ['-------', '---O---', '-------'],
              ['-------', '---PP--', '-------']);
  const r = explain(s, 'r');
  assert.ok(r.ok, `refused: ${r.reason}`);
  assert.deepEqual(toGrid(r.next), ['-------', '--@q---', 'E------'], 'the cart holds it over the grate');
});

test('a magnet cannot pull anything through the raccoon, or onto him', () => {
  // `isOccupiable` cannot see the raccoon.
  const s = S(['#######', '#--C--#', '#--@--#', '#--f--#', '#----E#', '#######']);
  const r = explain(s, 'd');
  assert.ok(r.ok, `refused: ${r.reason}`);
  assert.deepEqual(toGrid(r.next), ['#######', '#-----#', '#--C--#', '#--@--#', '#--f-E#', '#######'],
    'it closes as far as the cell above him and stops; he is not stood on and not passed');
});

test('a hold that a push breaks is gone on the beat the push lands, with no empty beat after', () => {
  const s = S(['---l-', '--@q-', 'E----']);
  s.cells[0][3].grip = 1;
  const r = explain(s, 'r', { trace: true });
  assert.equal(r.steps.length, 1);
  assert.equal(r.frames.at(-1).cells[0][3].grip, undefined);
});

// Shoving the held thing, not the magnet, is what reaches `towMove`, and a link of plain
// occupants has neither a cart id nor a piece id to be named by.
test('a tow of plain occupants says what moved', () => {
  let s = S(['@----', '-q-c-', '-----', '----E']);
  for (const d of ['r', 'r']) s = push(s, d);
  assert.deepEqual(toGrid(s), ['--@--', '-qc--', '-----', '----E'], 'held, and he is above the can');
  const r = explain(s, 'd', { trace: true });
  assert.ok(r.ok, `refused: ${r.reason}`);
  const moved = r.steps.flatMap(st => st.moved);
  assert.deepEqual(moved.map(m => [anchorOf(m.cells), restsOn(m)]).sort(),
    [[[1, 1], [1, 2]], [[2, 1], [2, 2]]].sort(), 'the magnet and the can both travelled');
});

test('a hold breaks when the group cannot travel, and what is pushed goes on alone', () => {
  const s = S(['#####', '##l-#', '#-c@#', '#E--#', '#####']);
  assert.equal(held(s), 2, 'the magnet holds the can below it from the off');
  const after = push(s, 'l');
  assert.equal(toGrid(after)[2], '#c@-#', 'the can went on');
  assert.equal(toGrid(after)[1], '##l-#', 'the magnet is walled in and could not follow');
  assert.equal(held(after), 0, 'so the hold broke');
});

test('a magnet that cannot follow is scraped off, and the rest of the group still travels', () => {
  const s = S(['######', '##-###', '##l--#', '#qc--#', '#-@-E#', '######']);
  assert.equal(held(s), 3, 'both magnets hold the can');
  const after = push(s, 'u');
  assert.deepEqual(toGrid(after).slice(1, 4), ['##l###', '##c--#', '#q@--#'],
    'the one above came up with the can; the walled one stayed');
  assert.equal(held(after), 2, 'and only its hold was cut');
});

test('a scraped magnet takes nothing for the rest of the beat, and takes hold again after it', () => {
  const s = S(['########', '##-#####', '#qY----#', '#-Y----#', '#-@---E#', '########']);
  assert.equal(held(s), 3, 'the magnet holds the bicycle');
  const after = push(s, 'u');
  assert.deepEqual(toGrid(after).slice(1, 3), ['##Y#####', '#qY----#'], 'still looking at it');
  assert.equal(held(after), 0, 'but the cut holds for the beat');
  assert.equal(held(push(after, 'r')), 3, 'and the next beat takes it back');
});

test('a barrow hook is never cut by the scrape, so the barrow still tows what it holds', () => {
  const s = S(['#l#----', '@-FF---', '-------', 'E------'], null,
              ['-------', '-r-----', '-------', '-------']);
  s.cells[1][1].grip = 1;
  assert.equal(held(s), 4, 'the magnet holds the barrow, and the barrow the couch');
  const after = push(s, 'r');
  assert.deepEqual(toGrid(after).slice(1, 2), ['-@-FF--'], 'barrow and couch went on together');
  assert.equal(after.cells[1][2].grip, 1, 'and the barrow still holds the couch');
  assert.equal(held(after), 3, 'only the magnet let go');
});

test('a barrow hook is never cut, so a couch blocked at its far end refuses the whole tow', () => {
  const s = S(['-l-----', '@-FF#--', '-------', 'E------'], null,
              ['-------', '-r-----', '-------', '-------']);
  s.cells[1][1].grip = 1;
  assert.equal(refuse(s, 'r'), 'canRoom', 'the couch cannot go, and no magnet is there to scrape');
});

test('no cut field is left on any board of a traced scrape', () => {
  const s = S(['######', '##-###', '##l--#', '#qc--#', '#-@-E#', '######']);
  const r = explain(s, 'u', { trace: true });
  assert.ok(r.ok, `refused: ${r.reason}`);
  assert.ok(r.frames.length > 1, 'the scrape is traced');
  for (const b of [...r.frames, r.next])
    for (const row of b.cells) for (const c of row)
      assert.notEqual(c.grip, 0, 'a cut field is still on a traced board');
});

test('a hold that CAN travel still travels, and is not broken by the chance to break', () => {
  const s = S(['#####', '#-l-#', '#-c@#', '#E--#', '#####']);
  const after = push(s, 'l');
  assert.equal(toGrid(after)[1], '#l--#', 'the magnet came along');
  assert.equal(toGrid(after)[2], '#c@-#', 'above what it holds');
  assert.equal(held(after), 2, 'still one group');
});

test('a pull over an arrow that points its way goes the whole way in one beat', () => {
  const r = explain(S(['q---c@', '-----E'], ['-<----', '------']), 'l', { trace: true });
  assert.ok(r.ok, `refused: ${r.reason}`);
  assert.equal(r.frames.length, 3, 'the shove, then one pull');
  assert.equal(toGrid(r.frames[2])[0], 'qc--@-');
});

// --- the field catches what travels through it -------------------------------------------------

test('a tyre rolling across a face stops in the field and is drawn in', () => {
  const s = push(S(['---l----', '--------', '@o-----E']), 'r');
  assert.deepEqual(toGrid(s), ['---l----', '---o----', '-@-----E']);
});

test('a tyre rolling straight at the face rolls on into it', () => {
  assert.equal(toGrid(push(S(['@o----pE']), 'r'))[0], '-@---opE');
});

test('a train of tyres stops where its lead is caught, and what is behind stops against it', () => {
  assert.deepEqual(toGrid(push(S(['---l----', '@oo----E']), 'r')), ['---l----', '-@oo---E']);
});

test('a can sliding on grease stops in the field, though the grease runs on', () => {
  const s = push(S(['---l-----', '@c------E'], ['---------', '--%%%%%--']), 'r');
  assert.equal(toGrid(s)[1], '-@-c----E');
});

test('a magnet sliding on grease stops where its field meets metal, then draws it in', () => {
  const s = push(S(['@l------E', '---------', '----c----'], ['--%%%%%--', '---------', '---------']), 'r');
  assert.deepEqual(toGrid(s), ['-@--l---E', '----c----', '---------']);
});

test('a bicycle stops whole when one of its cells enters the field', () => {
  assert.equal(toGrid(push(S(['----l--', '@YY---E']), 'r'))[1], '-@-YY-E');
});

test('in a swept line on grease, the field holds the metal; what is behind stops, what is ahead goes on', () => {
  const s = push(S(['----l-----', '@rcj-----E'], ['----------', '--%%%%%%--']), 'r');
  assert.equal(toGrid(s)[1], '-@-rc---jE');
});

test('a can on a skateboard stays in the field, and the board rolls on', () => {
  const s = push(S(['----l----', '@-c-----E'], undefined, ['---------', '-PP------']), 'r');
  assert.equal(toGrid(s)[1], '-@--c---E');
  assert.equal(toCart(s)[1], '------PP-');
});

test('a magnet on a skateboard stays where its field meets metal, and the board rolls on', () => {
  const s = push(S(['@-l-----E', '---------', '-----c---'], undefined, ['-PP------', '---------', '---------']), 'r');
  assert.deepEqual(toGrid(s), ['-@---l--E', '-----c---', '---------']);
  assert.equal(toCart(s)[0], '------PP-');
});

test('a can on a skateboard that a tyre sets rolling stays in the field, and the board rolls on', () => {
  const s = push(S(['-----l-----', '@o--c-----E'], undefined, ['-----------', '---PP------']), 'r');
  assert.equal(toGrid(s)[1], '-@o--c----E');
  assert.equal(toCart(s)[1], '--------PP-');
});

test('a barrow is metal, so it stops whole in the field', () => {
  const s = push(S(['----l----', '@-------E'], ['---------', '--%%%%%--'], ['---------', '-r-------']), 'r');
  assert.equal(toCart(s)[1], '----r----');
});

test('tar holds: a pull stops in it, metal in it draws the magnet over, and a magnet in it stays put', () => {
  assert.equal(toGrid(S(['@q--c--E'], ['---T----']))[0], '@-qc---E');
  assert.equal(toGrid(S(['@q--c--E'], ['----T---']))[0], '@--qc--E');
  const stuck = S(['@q--c--E'], ['-T------']);
  assert.equal(toGrid(stuck)[0], '@q--c--E');
  assert.equal(held(stuck), 2);
});

test('a pull across a grate drops the metal through it', () => {
  assert.equal(toGrid(S(['@q--c--E'], ['---O----']))[0], '@q-----E');
});

// --- what rides a parked skateboard ------------------------------------------------------------

const parked = (grid, cart, water) => toState({ id: 't', grid, water, cart });

test('a can on a parked skateboard slides off to the magnet, and the board stays put', () => {
  const s = parked(['@q---c--E'], ['----PP---']);
  assert.equal(toGrid(s)[0], '@q---c--E', 'four away is out of reach');
  const off = parked(['@q--c---E'], ['----PP---']);
  assert.equal(toGrid(off)[0], '@qc-----E');
  assert.equal(toCart(off)[0], '----PP---');
  assert.equal(held(off), 2, 'on the floor it is held like any other');
});

test('a can on the far slot slides along the deck and off it', () => {
  const s = parked(['@-q-c---E'], ['---PP----']);
  assert.equal(toGrid(s)[0], '@-qc----E', 'the near slot is as far as it can go');
  assert.equal(toCart(s)[0], '---PP----');
});

test('a magnet beside the deck lifts a can off it sideways', () => {
  const s = parked(['---l----', '--------', '---c----', '@------E'], ['--------', '--------', '--PP----', '--------']);
  assert.deepEqual(toGrid(s), ['---l----', '---c----', '--------', '@------E']);
  assert.equal(toCart(s)[2], '--PP----');
});

test('a magnet shoved into reach of a can on a board takes it off on the same beat', () => {
  const r = explain(parked(['@q---c---E'], ['-----PP---']), 'r', { trace: true });
  assert.ok(r.ok, `refused: ${r.reason}`);
  assert.equal(toGrid(r.next)[0], '-@qc-----E');
  assert.equal(toCart(r.next)[0], '-----PP---');
  assert.deepEqual(r.steps.map(st => st.moved.map(m => [anchorOf(m.cells), restsOn(m)])),
    [[[[1, 0], [2, 0]], [[5, 0], [3, 0]]]]);
});

test('what is not metal stays on the board', () => {
  assert.equal(toGrid(parked(['@q--s---E'], ['----PP---']))[0], '@q--s---E');
});

test('a thing in the near slot keeps the can behind it aboard', () => {
  const s = parked(['@q-sc---E'], ['---PP----']);
  assert.equal(toGrid(s)[0], '@q-sc---E');
  assert.equal(held(s), 0);
});

test('a barrow on a parked skateboard slides off with its load, and is a barrow again', () => {
  const s = parked(['@---q----E'], ['------PP--']);
  Object.assign(s.cells[0][7], { o: OCCUPANTS.BAR_R, hold: [OCCUPANTS.SPONGE] });
  const after = push(s, 'r');
  assert.equal(toGrid(after)[0], '-@--qs---E');
  assert.equal(toCart(after)[0], '-----rPP--');
  assert.equal(held(after), 2);
});

test('a magnet that faces stuck metal slides off a parked board to it', () => {
  const s = parked(['@q--c---E'], ['-PP------'], ['----T----']);
  assert.equal(toGrid(s)[0], '@--qc---E');
  assert.equal(toCart(s)[0], '-PP------', 'the board stays put');
});

test('two magnets that face one can on a deck come to rest', () => {
  const s = parked(['@-q-cp--E'], ['---PP----']);
  assert.equal(toGrid(s)[0], '@-qc-p--E', 'the first magnet has it');
});

test('a can that a side magnet has stays where it is when the board rolls on', () => {
  const s = push(parked(['--l-----', '@-c----E'], ['--------', '-PP-----']), 'r');
  assert.equal(toGrid(s)[1], '-@c----E');
  assert.equal(toCart(s)[1], '-----PP-');
  assert.equal(held(s), 2);
});

test('a can pulled off a board over a grate falls in it', () => {
  const s = parked(['@q--c---E'], ['----PP---'], ['---O-----']);
  assert.equal(toGrid(s)[0], '@q------E');
});

test('a deck over tar or a grate does not stop the can that slides off it', () => {
  for (const t of ['T', 'O'])
    assert.equal(toGrid(parked(['@q--c---E'], ['---PP----'], [`---${t}${t}----`]))[0], '@qc-----E', t);
});

// --- a pull into a pane --------------------------------------------------------------------------

test('a can drawn into a pane breaks it, then goes on to the magnet over the glass', () => {
  const r = explain(S(['@q--gc--E']), 'r', { trace: true });
  assert.ok(r.ok, `refused: ${r.reason}`);
  assert.equal(toGrid(r.next)[0], '-@qc----E');
  assert.equal(toWater(r.next)[0], '---*-----', 'the glass lies one cell on from the pane');
  const at = r.steps.findIndex(st => st.gone.some(g => g.o === OCCUPANTS.PANE));
  assert.ok(at > 0 && !r.steps[at].moved.length, 'the pane breaks on a beat of its own');
});

test('a pane with nowhere to go breaks where it stands', () => {
  const s = push(S(['@q-g-c--E']), 'r');
  assert.equal(toGrid(s)[0], '-@qc----E');
  assert.equal(toWater(s)[0], '---*-----');
});

test('a magnet that goes to stuck metal breaks the pane in its way', () => {
  const s = push(S(['@q--gc--E'], ['-----T---']), 'r');
  assert.equal(toGrid(s)[0], '-@--qc--E');
  assert.equal(toWater(s)[0], '----*T---');
});

test('a pane between a magnet and what it has no pull on stays whole', () => {
  assert.equal(toGrid(push(S(['@q--gs--E']), 'r'))[0], '-@q-gs--E');
});

// --- poles ---------------------------------------------------------------------------------------

/** The row a lane comes to rest as, with the raccoon out of it. */
const lane = (row, cart, water) => {
  const w = row.length, off = ['-'.repeat(w), `@${'-'.repeat(w - 2)}E`];
  const pad = m => m && [m, ...off.map(() => '-'.repeat(w))];
  return toState({ id: 't', grid: [row, ...off], water: pad(water), cart: pad(cart) });
};
const rests = (...a) => toGrid(lane(...a))[0];

test('face to face, unlike poles pull and like poles push', () => {
  assert.equal(rests('--q--p---'), '--qp-----');
  assert.equal(rests('--4--3---'), '--43-----');
  assert.equal(rests('--q--3---'), '--q---3--', 'out to one past the reach');
  assert.equal(rests('--4--p---'), '--4---p--');
});

test('a magnet that meets the side of another goes by the pole on that side', () => {
  for (const [row, after] of [
    ['--f--p---', '-f---p---'], ['--1--p---', '----1p---'], ['--f--3---', '----f3---'], ['--1--3---', '-1---3---'],
    ['--l--p---', '-l---p---'], ['--2--p---', '----2p---'],
    ['---q--f--', '---q---f-'], ['---q--1--', '---q1----'],
  ]) assert.equal(rests(row), after, row);
});

test('the back of a magnet is plain metal, whichever its poles are', () => {
  for (const row of ['--p--p---', '--3--p---', '--p--3---'])
    assert.equal(rests(row), `----${row[2]}${row[5]}---`);
});

test('a magnet that pushes one that is stuck goes back itself', () => {
  assert.equal(rests('--q--3#--'), '-q---3#--');
  assert.equal(rests('--q--3---', undefined, '-----T---'), '-q---3---', 'stuck in tar');
  assert.equal(rests('#q--3#---'), '#q--3#---', 'and with both stuck, neither moves');
});

test('the raccoon squeezes two that push, and they spring apart when he lets go', () => {
  const s = push(S(['@q---3#E']), 'r');
  assert.equal(toGrid(s)[0], '-@q--3#E', 'he holds it there');
  const t = S(['@q---3#', '------E']);
  const held1 = push(t, 'r');
  const r = explain(held1, 'd', { trace: true });
  assert.ok(r.ok, `refused: ${r.reason}`);
  assert.equal(toGrid(r.next)[0], '-q---3#');
  assert.deepEqual(r.steps.at(-1).moved.map(m => [anchorOf(m.cells), restsOn(m)]), [[[2, 0], [1, 0]]]);
});

test('a magnet shoved into reach of one that it pushes sends it off on the same beat', () => {
  const r = explain(S(['@q---3---E']), 'r', { trace: true });
  assert.ok(r.ok, `refused: ${r.reason}`);
  assert.equal(toGrid(r.next)[0], '-@q---3--E');
  assert.equal(held(r.next), 0);
  assert.deepEqual(r.steps.map(st => st.moved.map(m => [anchorOf(m.cells), restsOn(m)])),
    [[[[1, 0], [2, 0]], [[5, 0], [6, 0]]]]);
});

test('a pushed magnet stops in tar, falls in a grate and slides on over grease', () => {
  assert.equal(rests('#q-3-----', undefined, '----T----'), '#q--3----');
  assert.equal(rests('-q-3-----', undefined, '----T----'), 'q---3----', 'and the one that pushes goes back');
  assert.equal(rests('-q-3-----', undefined, '----O----'), '-q-------');
  assert.equal(rests('-q-3-----', undefined, '-----%%--'), '-q-----3-');
});

test('a pushed magnet is caught by the pull of a third', () => {
  const s = toState({ id: 't', grid: ['-----l---', '---------', '-q-3-----', '@-------E'] });
  assert.deepEqual(toGrid(s).slice(0, 3), ['-----l---', '-----3---', '-q-------']);
});

test('a pushed magnet slides off a parked skateboard, and the board stays put', () => {
  const s = lane('--q--3---', '----PP---');
  assert.equal(toGrid(s)[0], '--q---3--');
  assert.equal(toCart(s)[0], '----PP---');
});

test('a magnet that slides past one that pushes it is not caught', () => {
  const s = push(S(['----l-----', '@1-------E'], ['----------', '--%%%%%%--']), 'r');
  assert.equal(toGrid(s)[1], '-@------1E');
});

test('a magnet in a hold is not pushed, and pushes nothing', () => {
  const s = toState({ id: 't', grid: ['---c----', '---f-p--', '@------E'] });
  assert.equal(toGrid(s)[1], '---f---p', 'so the other one goes back');
});

test('a magnet pushed into a pane breaks it', () => {
  const s = lane('#q-3g----');
  assert.equal(toGrid(s)[0], '#q---3---');
  assert.equal(toWater(s)[0], '-----*---');
});

// --- what would never settle ---------------------------------------------------------------------

const BOUNCE = ['##########', '#4------3#', '#---1----#', '#---@---E#', '##########'];

test('a shove that would leave a magnet bouncing between two is refused, and marks that magnet', () => {
  const r = explain(S(BOUNCE), 'u', { trace: true });
  assert.ok(!r.ok);
  assert.equal(r.reason, 'magnets');
  assert.deepEqual(r.blame, [[4, 2]]);
  assert.equal(explain(S(BOUNCE), 'u').ok, false, 'and with no trace asked');
});

test('five cells and seven cells between the same two settle', () => {
  assert.equal(rests('#4--1--3#'), '#4--1--3#');
  assert.equal(rests('#4--1----3#'), '#4---1---3#');
});

test('a magnet with room behind it backs off rather than send another to bounce', () => {
  assert.equal(rests('#4--1---3---#'), '#4---1---3--#');
});

test('a walk that lets go of a magnet that would bounce is refused too', () => {
  const s = push(S(['##########', '#--------#', '#4--1s--3#', '#----@--E#', '##########']), 'u');
  assert.equal(toGrid(s)[2], '#4--1@--3#', 'he took the place of the sponge');
  for (const d of ['d', 'r']) {
    const r = explain(s, d, { trace: true });
    assert.equal(r.reason, 'magnets', d);
    assert.deepEqual(r.blame, [[4, 2]]);
  }
});

test('a room that could never settle does not load', () => {
  assert.throws(() => lane('#4--1---3#'), /never settle/);
});
