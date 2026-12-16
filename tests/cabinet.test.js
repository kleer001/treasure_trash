// The filing cabinet.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { explain, isMultiCell, CABC_R, CABO_R, cell, isCart } from '../src/rules.js';
import { BODY_LANE } from '../src/handles.js';

const bodies = born => born.filter(e => e.lane === BODY_LANE);
import { toState, toGrid, toCart } from '../src/format.js';

const S = (grid, water, cart) => toState({ id: 't', grid, water, cart });
const push = (s, dir) => { const r = explain(s, dir); assert.ok(r.ok, `refused: ${r.reason}`); return r.next; };
const refuse = (s, dir) => { const r = explain(s, dir); assert.ok(!r.ok, 'expected a refusal'); return r.reason; };

test('open is a piece, shut is an occupant', () => {
  assert.equal(isMultiCell(CABO_R), true);
  assert.equal(isMultiCell(CABC_R), false);
});

test('struck on the back, the drawer comes out and the cabinet stays put', () => {
  const after = toGrid(push(S(['-------', '-------', '-@m----', '-------', 'E------']), 'r'));
  assert.equal(after[2], '-@JJ---', 'it did not move; it is two cells now');
});

test('the step says the shut one is gone and a piece was born', () => {
  const r = explain(S(['-------', '-@m----', '-------', 'E------']), 'r', { trace: true });
  const [step] = r.steps;
  assert.equal(step.gone.length, 1, 'the shut cabinet leaves the stage');
  const [body] = bodies(step.spawned);
  assert.deepEqual(body.cells, [[2, 1], [3, 1]], 'and a two-cell piece arrives');
  assert.equal(body.handle, '2,1/body');
});

test('an impact that opens a cabinet says so too', () => {
  const r = explain(S(['--------', '-@w--m--', '--------', 'E-------']), 'r', { trace: true });
  assert.ok(r.ok, `refused: ${r.reason}`);
  const gone = r.steps.flatMap(st => st.gone),
        born = bodies(r.steps.flatMap(st => st.spawned));
  assert.equal(gone.length, 1, 'the shut cabinet leaves the stage');
  assert.deepEqual(born.map(b => b.cells), [[[5, 1], [6, 1]]], 'and the two-cell piece arrives');
});

test('struck on any other face it is an ordinary shove, and stays shut', () => {
  assert.equal(toGrid(push(S(['-------', '--@----', '--m----', '-------', 'E------']), 'd'))[3],
    '--m----', 'it went one cell, still shut');
  assert.equal(toGrid(push(S(['-------', '--m@---', '-------', 'E------']), 'l'))[1],
    '-m@----', 'shoved back onto itself, still shut');
});

test('the drawer shoves what stands in its way', () => {
  const after = toGrid(push(S(['-------', '-@m-c--', '-------', 'E------']), 'r'));
  assert.equal(after[1], '-@JJc--', 'the can went on one cell to make room');
});

test('a drawer with nowhere to go refuses the blow', () => {
  assert.equal(refuse(S(['------', '-@m#--', '------', 'E-----']), 'r'), 'canRoom');
});

test('run drawer-first into something, it shuts and comes to rest against it', () => {
  const after = toGrid(push(S(['-------', '-@JJ#--', '-------', 'E------']), 'r'));
  assert.equal(after[1], '--@m#--', 'the piece is gone and a shut one stands against the wall');
});

test('shoved on the drawer toward the body it closes, and stays where it is', () => {
  const after = toGrid(push(S(['--------', '-JJ@----', '--------', 'E-------']), 'l'));
  assert.equal(after[1], '-m@-----', 'closed, one cell, and it did not move');
});

test('shoved anywhere else an open cabinet moves as one rigid thing', () => {
  assert.equal(toGrid(push(S(['--------', '-@JJ----', '--------', 'E-------']), 'r'))[1],
    '--@JJ---');
  assert.equal(toGrid(push(S(['--------', '-@------', '-JJ-----', 'E-------']), 'd'))[2],
    '-@------', 'and across its own axis just as far');
});

test('grease moves an open cabinet on by its base, and never by its drawer', () => {
  const lands = (name, grid, water, dir, want) => assert.deepEqual(toGrid(push(S(grid, water), dir)), want, name);
  lands('the drawer goes onto it first', ['@JJ----E'], ['---%%---'], 'r', ['-@JJ---E']);
  lands('the base follows it on', ['-@JJ---E'], ['---%%---'], 'r', ['--@--JJE']);
  for (const [cab, drawer, base] of [['II', '-%--', '--%-'], ['JJ', '--%-', '-%--']]) {
    const grid = ['-@--', `-${cab}-`, '----', '----', '---E'];
    const on = mask => ['----', '----', mask, '----', '----'];
    lands(`${cab} sideways, under the drawer`, grid, on(drawer), 'd', ['----', '-@--', `-${cab}-`, '----', '---E']);
    lands(`${cab} sideways, under the base`, grid, on(base), 'd', ['----', '-@--', '----', `-${cab}-`, '---E']);
  }
});

test('tar and a grate stop an open cabinet by its base, and never by its drawer', () => {
  const board = cab => ['-@--', `-${cab}-`, '----', '----', '---E'];
  for (const [cab, drawer, base] of [['II', '-T--', '--T-'], ['JJ', '--T-', '-T--']]) {
    const start = mask => S(board(cab), ['----', mask, '----', '----', '----']);
    assert.deepEqual(toGrid(push(start(drawer), 'd'))[2], `-${cab}-`, `${cab}: tar under the drawer`);
    assert.equal(refuse(start(base), 'd'), 'tar', `${cab}: tar under the base`);
  }
  for (const [ter, name] of [['T', 'tar'], ['O', 'grate']])
    assert.deepEqual(toGrid(push(S(board('JJ'), ['----', '----', `-%${ter}-`, '----', '----']), 'd'))[3], '-JJ-',
      `the drawer slides over a ${name}`);
});

test('a cabinet may start a level open, at any facing, and writes back as itself', () => {
  for (const grid of [
    ['--@-', '--A-', '--A-', 'E---'],
    ['--@-', '--D-', '--D-', 'E---'],
    ['-@--', '-II-', '----', 'E---'],
    ['-@--', '-JJ-', '----', 'E---'],
  ]) assert.deepEqual(toGrid(S(grid)), grid);
});

test('two cabinets standing flush are two pieces, and keep their letters', () => {
  const grid = ['---------', '-@IIJJ---', '---------', 'E--------'];
  assert.deepEqual(toGrid(S(grid)), grid);
});

test('half a cabinet cannot be written down at all', () => {
  assert.throws(() => S(['-@--', '-J--', '----', 'E---']), /an open cabinet is exactly two/);
  assert.throws(() => S(['-@--', '-J--', '-J--', 'E---']), /across its own facing/);
});

test('a rolling thing that stops against its back knocks it open', () => {
  const after = toGrid(push(S(['--------', '-@w--m--', '--------', 'E-------']), 'r'));
  assert.equal(after[1], '--@-wJJ-', 'the bin rolled up to it and it opened');
});

test('a blow on any other face just stops the thing that struck it', () => {
  const after = toGrid(push(S(['--------', '-@w--k--', '--------', 'E-------']), 'r'));
  assert.equal(after[1], '--@-wk--', 'facing away from the blow, so it stays shut');
});

test('a blow with no room for the drawer leaves it shut', () => {
  const after = toGrid(push(S(['-------', '-@w-m#-', '-------', 'E------']), 'r'));
  assert.equal(after[1], '--@wm#-', 'nowhere for the drawer to go');
});

test('a swept line knocks it open, and the sweep is spent doing it', () => {
  const after = toGrid(push(S(['--------', '-@rcm---', '--------', 'E-------']), 'r'));
  assert.equal(after[1], '-@rcJJ--', 'nothing swept; it opened');
});

test('a cart pushed onto a shut cabinet takes it aboard', () => {
  const s = S(['---------', '-@--m---E', '---------'], null, ['---------', '--PP-----', '---------']);
  const r = explain(s, 'r');
  assert.ok(r.ok, `refused: ${r.reason}`);
  const at = toGrid(r.next)[1].indexOf('m');
  assert.ok(at >= 0, 'the cabinet is still on the board');
  assert.ok(isCart(cell(r.next, at, 1)), 'and it is riding in the cart rather than standing');
});

test('a skateboard set rolling into its back takes it aboard, as a shoved one does', () => {
  const r = explain(S(['-@o-----m-E', '-----------'], null, ['----PP-----', '-----------']), 'r');
  assert.equal(toGrid(r.next)[0], '--@o----m-E');
  assert.equal(toCart(r.next)[0], '--------PP-');
});

test('shut it goes down a grate; open it spans one', () => {
  const shut = push(S(['-------', '--@----', '--m----', '-------', 'E------'],
                      ['-------', '-------', '-------', '--O----', '-------']), 'd');
  assert.equal(toGrid(shut)[3], '-------', 'the cabinet is gone');
  const open = push(S(['--------', '-@JJ----', '--------', 'E-------'],
                      ['--------', '--------', '--------', '--------']), 'r');
  assert.equal(toGrid(open)[1], '--@JJ---', 'and a body simply travels');
});

test('folded in over a grate it goes down it', () => {
  const folded = push(S(['---------', '-@JJ#----', '---------', 'E--------'],
                        ['---------', '---O-----', '---------', '---------']), 'r');
  assert.equal(toGrid(folded)[1], '--@-#----', 'the drawer went home and the cabinet fell');

  const closed = push(S(['---------', '--JJ@----', '---------', 'E--------'],
                        ['---------', '--O------', '---------', '---------']), 'l');
  assert.equal(toGrid(closed)[1], '---@-----', 'and closing in place over one is the same fall');
});

test('shut it runs a slick', () => {
  const after = push(S(['-------', '--@----', '--m----', '-------', '-------', 'E------'],
                       ['-------', '-------', '-------', '--%----', '--%----', '-------']), 'd');
  assert.equal(toGrid(after)[5], 'E-m----', 'grease carried it to the end of the slick');
});
