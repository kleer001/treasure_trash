// Which magnets on the stage show their field, since when, and the drawing of it.
import { isMagnet, magnetActs, magnetFace, magnetLeft, DIRS } from './rules.js';
import { MAGNET } from './art/magnet.js';
import { at } from './art/stills.js';
import { PIXEL_CELL as C } from './pixel.js';
import { RACCOON, restsOver } from './stage.js';
import { FRAME_MS } from './art/timing.js';
import { FIELD, fieldAt, fieldEnd, fieldLines, fieldPx, flowAt, reachAt } from './art/field.js';

/** The poles of the magnet drawn by `sp`. */
function polesOf(sp) {
  const f = magnetFace(sp.kind), spr = MAGNET[magnetLeft(sp.kind)][f], [fx, fy] = DIRS[f];
  const [x0, y0] = at(spr, sp.x, sp.y).map(Math.round);
  return Object.entries(spr.tips).map(([pole, [x, y]]) =>
    ({ x: x0 + x, y: y0 + y, q: pole === 'N' ? 1 : -1, own: true, turn: Math.atan2(fy, fx) }));
}

/** The poles that the magnet drawn by `from` raises on the near side of the metal in cell (x, y). */
function raisedOn([x, y], from) {
  const [fx, fy] = DIRS[magnetFace(from.kind)];
  const mx = Math.round((x + 0.5) * C) - fx * C / 4, my = Math.round((y + 0.5) * C) - fy * C / 4;
  return polesOf(from).map(p => ({ x: fx ? mx : p.x, y: fy ? my : p.y, q: -p.q * FIELD.metal / 100 }));
}

/** The pixels of `field`, traced again only when something that shapes them has changed. */
function pixelsOf(field, reach, ran) {
  const { a, b, off } = field;
  const poles = [...polesOf(a), ...(isMagnet(b.kind) ? polesOf(b) : raisedOn([b.x + off[0], b.y + off[1]], a))];
  const key = [...poles.flatMap(p => [p.x, p.y]), reach, ran, ...Object.values(FIELD)].join();
  if (field.drawn?.key !== key) field.drawn = { key, px: fieldPx(fieldLines(poles), poles, reach, ran) };
  return field.drawn.px;
}

/** `clock()` is the animation clock and `since(t0)` its time on twos, both in ms. */
export function createMagnetField({ clock, since }) {
  // One for each field: `a` is the sprite of the magnet, `b` the sprite of what it acts on, `stays`
  // whether they still act on each other, and `end` when they stopped, or null. One that stays also has
  // `off`, the cell of `b` it acts on from b's anchor. `drawn` keeps the pixels of the last frame.
  let fields = [];
  const frames = t0 => since(t0) / FRAME_MS;

  function actsOn(stage, board) {
    const covering = p => stage.sprites.filter(sp => sp.kind !== RACCOON && restsOver(sp, p));
    const out = [];
    for (const { at: from, on, pushes } of magnetActs(board)) {
      const a = covering(from).find(sp => isMagnet(sp.kind));
      const there = covering(on), b = there.find(sp => isMagnet(sp.kind)) ?? there[0];
      const f = { a, b, off: [on[0] - b.tx, on[1] - b.ty], what: pushes ? 'push' : 'stick', stays: true, end: null };
      if (!out.some(p => alike(p, f))) out.push(f);
    }
    return out;
  }

  const alike = (p, q) => p.what === q.what && p.end === null
    && ((p.a === q.a && p.b === q.b) || (p.a === q.b && p.b === q.a));
  /** Whether the step that landed brought the two of a push closer. */
  const closer = ({ a, b }) => Math.hypot(a.tx - b.tx, a.ty - b.ty) < Math.hypot(a.ax - b.ax, a.ay - b.ay);

  return {
    /** The fields of a stage that nothing has moved on yet. */
    rest(stage, board) { fields = actsOn(stage, board).map(f => ({ ...f, t0: -Infinity })); },
    /** A step landed on `stage`, and `next` is the board it leaves. */
    note(stage, step, next) {
      const now = clock();
      // One that still shows starts over at full strength.
      const burst = last => (last ? now - Math.min(since(last.t0), FIELD.pushIn * FRAME_MS) : now);
      const startedOn = ([x, y]) => stage.sprites.find(sp => isMagnet(sp.kind) && !sp.depth && sp.ax === x && sp.ay === y);
      const acting = actsOn(stage, next);
      const sent = step.pushes.map(([by, of]) => ({ a: startedOn(by), b: startedOn(of), what: 'push', stays: false, end: null }));
      const on = [...acting, ...sent.filter(f => !acting.some(p => alike(p, f)))].map(f => {
        const last = fields.find(p => alike(p, f));
        const anew = !last?.stays || sent.some(p => alike(p, f)) || (f.what === 'push' && closer(f));
        return { ...f, t0: anew ? burst(last) : last.t0 };
      });
      fields = [...fields.filter(p => !on.some(f => alike(p, f)))
        .map(p => (p.stays && p.end === null ? { ...p, end: now } : p)), ...on];
    },
    prune() {
      fields = fields.filter(f => (f.end !== null ? frames(f.end) < FIELD.stickOut
        : f.stays || frames(f.t0) < fieldEnd(f.what)));
    },
    live: () => fields.length > 0,
    draw(ctx, over) {
      if (over !== FIELD.front) return;
      for (const field of fields) {
        const { what, stays, t0, end } = field, f = frames(t0);
        const left = end === null ? 1 : Math.max(0, 1 - frames(end) / FIELD.stickOut);
        ctx.save();
        ctx.fillStyle = FIELD.colour;
        for (const [x, y, k] of pixelsOf(field, reachAt(what, f), flowAt(since(0) / 1000))) {
          ctx.globalAlpha = k * left * fieldAt(what, f, stays) * FIELD.alpha / 100;
          ctx.fillRect(x, y, 1, 1);
        }
        ctx.restore();
      }
    },
  };
}
