// One board and its history, with no screen: what a press does to it, which way things face, a
// direction aimed but not committed, and the way back.
import { explain, isWon, cloneState, MOVE } from './rules.js';
import { decorAfter } from './stage.js';

/** Every call answers with what happened, as `{ kind, ... }`. */
export function createTurns() {
  let state = null, history = [], decor = null, won = false, armed = null;

  return {
    get state() { return state; },
    get decor() { return decor; },
    get moves() { return history.length; },
    /** The moves that made the board, as `lurd` letters. With the board they start from, they make a replay. */
    get path() { return history.map(h => h.dir).join(''); },
    get won() { return won; },
    /** The aimed direction, or null. */
    get armed() { return armed; },

    /** Starts again from `board`, with no history. */
    reset(board) {
      state = board; history = []; decor = null; won = false; armed = null;
    },

    /** A direction key. `moving`: a move still plays on the stage. `arm`: the room arms its actions. */
    press(dir, { moving, arm }) {
      const r = explain(state, dir, { trace: true });
      if (moving && (!r.ok || r.kind !== MOVE)) return { kind: 'busy', dir, r };
      const prev = state;
      if (!r.ok) {
        decor = decorAfter(state, decor, dir, r); armed = null;
        return { kind: 'refused', dir, r, prev };
      }
      if (arm && r.kind !== MOVE && armed !== dir) {
        armed = dir;
        return { kind: 'armed', dir, r };
      }
      history.push({ board: cloneState(state), decor, dir });
      decor = decorAfter(state, decor, dir, r);
      state = r.next; armed = null; won = isWon(state);
      return { kind: 'moved', dir, r, prev, won };
    },

    undo() {
      if (!history.length) return { kind: 'none' };
      ({ board: state, decor } = history.pop());
      won = false; armed = null;
      return { kind: 'undone' };
    },
  };
}
