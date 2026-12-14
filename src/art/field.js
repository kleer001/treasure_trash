// A magnet's field lines: the curves between its poles, and how long they show.
import { fadeKeys, keyAt } from './timing.js';

/**
 * `lines` is how many curves leave each tip. `reachStart` and `reachEnd` are how far from a tip they
 * show, in art px, as they come up and as they finish, and `soft` the share of that, in %, over which
 * they fade. `metal` is how hard plain metal draws them, in % of a magnet. `alpha` is their strength in %, `width` their thickness in art px. `dash` and
 * `gap` are art px along a curve, and `flow` how far the dashes run from N to S in a second.
 *
 * `stick` and `push` are the two times they show, in 60 Hz frames from the start of the pull or the
 * push. `stickRest` is the strength in % that stays for as long as the two magnets, or the magnet and
 * the metal, act on each other.
 */
export const FIELD = {
  lines: 12, reachStart: 12, reachEnd: 32, soft: 60, metal: 80,
  colour: '#c0d0e6', alpha: 85, width: 1, dash: 5, gap: 2, flow: 12, front: false,
  stickIn: 6, stickHold: 20, stickOut: 30, stickRest: 45,
  pushIn: 3, pushHold: 14, pushOut: 24,
};

/** How strong the field is `f` frames after a `what`, 'stick' or 'push', began: 0 to 1. `stays` is
 *  whether the two still act on each other. */
export const fieldAt = (what, f, stays) => keyAt(fadeKeys(FIELD, what, stays ? FIELD.stickRest / 100 : 0), f);

/** The frame, from the moment a `what` began, at which its field has faded. */
export const fieldEnd = what => fadeKeys(FIELD, what).at(-1)[0];

/** How far from a tip the field shows `f` frames after a `what` began, in art px. */
export const reachAt = (what, f) => keyAt([[0, FIELD.reachStart], [fieldEnd(what), FIELD.reachEnd, 'out']], f);

const START = 3, STEP = 1, LONGEST = 420;

/**
 * The curves through `poles`, each `{ x, y, q }` in art px, where `q` is above 0 for N and below for
 * S. Curves leave only a pole with `own` set, spread evenly about its `turn`, in radians. Each curve is a list of `[x, y, along]`, and `along`
 * grows from N to S.
 */
export function fieldLines(poles) {
  const { lines } = FIELD;
  const pull = (x, y) => {
    let ex = 0, ey = 0;
    for (const p of poles) {
      const dx = x - p.x, dy = y - p.y, d = dx * dx + dy * dy + 0.01;
      ex += p.q * dx / d; ey += p.q * dy / d;
    }
    const n = Math.hypot(ex, ey) || 1;
    return [ex / n, ey / n];
  };
  const out = [];
  for (const from of poles.filter(p => p.own)) {
    const way = Math.sign(from.q);
    for (let i = 0; i < lines; i++) {
      const a = from.turn + (i + 0.5) / lines * 2 * Math.PI;
      let x = from.x + START * Math.cos(a), y = from.y + START * Math.sin(a), end = null;
      const path = [[x, y, 0]];
      for (let s = STEP; s < LONGEST && !end; s += STEP) {
        const [ax, ay] = pull(x, y), [bx, by] = pull(x + way * ax * STEP / 2, y + way * ay * STEP / 2);
        x += way * bx * STEP; y += way * by * STEP;
        path.push([x, y, way * s]);
        end = poles.find(p => p.q * way < 0 && Math.hypot(x - p.x, y - p.y) < START);
      }
      // A curve from N to a tip's S is the same one that leaves that S.
      if (way > 0 || !end?.own) out.push(path);
    }
  }
  return out;
}

/** How far the dashes have run `seconds` into the flow, in whole art px. */
export const flowAt = seconds => Math.round(FIELD.flow * seconds);

/** The pixels of `curves` within `reach` of a tip, `[x, y, strength]` with the strength from 0 to 1, once the dashes have run `ran` px. */
export function fieldPx(curves, poles, reach, ran) {
  const { dash, gap, soft, width } = FIELD, beat = dash + gap;
  const tips = poles.filter(p => p.own), at = new Map(), near = reach * (1 - soft / 100);
  for (const path of curves) {
    const px = [];
    for (const [x, y, along] of path) {
      const p = [Math.floor(x), Math.floor(y), along, x, y], last = px.at(-1), before = px.at(-2);
      if (last && last[0] === p[0] && last[1] === p[1]) continue;
      // A step round a corner would leave a doubled pixel in a thin line.
      if (before && Math.abs(before[0] - p[0]) === 1 && Math.abs(before[1] - p[1]) === 1) px.pop();
      px.push(p);
    }
    for (const [a, b, along, x, y] of px) {
      const run = along - ran;
      if (gap && ((run % beat) + beat) % beat >= dash) continue;
      const d = Math.min(...tips.map(t => Math.hypot(x - t.x, y - t.y)));
      const k = d <= near ? 1 : Math.max(0, (reach - d) / (reach - near));
      if (k > 0) for (let j = 0; j < width; j++) for (let i = 0; i < width; i++) {
        const key = `${a + i},${b + j}`;
        if (!(at.get(key)?.[2] >= k)) at.set(key, [a + i, b + j, k]);
      }
    }
  }
  return [...at.values()];
}
