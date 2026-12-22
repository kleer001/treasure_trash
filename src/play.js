// The game loop's bookkeeping, with no screen: the running order, the room in hand and its win.
// Its board is `src/turns.js`. The game draws it and the headless harness times it; both play it
// through here, so the two cannot keep different books.
import { toState } from './format.js';
import { createTurns } from './turns.js';

/**
 * `levels` is the running order and `progress` records a win the moment it lands. Every call answers
 * with what happened, as `{ kind, ... }`; `tell` passes that on to the crow.
 */
export function createPlay({ levels, progress }) {
  let cur = 0;
  const turns = createTurns();

  return {
    get cur() { return cur; },
    get state() { return turns.state; },
    get decor() { return turns.decor; },
    get moves() { return turns.moves; },
    get path() { return turns.path; },
    get won() { return turns.won; },
    get armed() { return turns.armed; },

    load(i, again = false) {
      cur = (i + levels.length) % levels.length;
      turns.reset(toState(levels[cur]));
      return { kind: 'loaded', again, cur, state: turns.state };
    },

    /** A direction key. `moving`: a shove is still playing out, and his paws are busy. */
    press(dir, moving) {
      if (turns.won) return { kind: 'handover' };
      const res = turns.press(dir, { moving, arm: levels[cur].arm === true });
      if (res.kind !== 'moved') return res;
      return { ...res, beat: res.won && progress.record(levels[cur].id, turns.moves) };
    },

    undo: () => turns.undo(),
  };
}

/** The crow hears what a call to `play` did. Called last, once the caller's own work is done. */
export function tell(watch, t, res) {
  if (res.kind === 'busy') watch.busy(t);
  else if (res.kind === 'refused') watch.refused(t, res.dir, res.r, res.prev);
  else if (res.kind === 'armed') watch.key(t);
  else if (res.kind === 'moved') watch.action(t, res.dir, res.r, res.prev);
  else if (res.kind === 'undone') watch.undo(t);
  else if (res.kind === 'loaded') {
    if (res.again) watch.restart(t, res.state);
    else watch.room(t, res.cur, res.state);
  }
}
