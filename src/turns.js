// One board and its history, with no screen: what a press does to it, which way things face, a
// direction aimed but not committed, edits made by hand, and the way back.
import { explain, isWon, cloneState, MOVE } from './rules.js';
import { decorAfter } from './stage.js';

/** Every call answers with what happened, as `{ kind, ... }`. */
export function createTurns() {
  let state = null, history = [], decor = null, won = false, armed = null;
  // An edit's entry has no `dir`. The board that the last edit left is the level, and the moves
  // after it are a play of it.
  const played = () => history.slice(history.findLastIndex(h => !h.dir) + 1);

  return {
    get state() { return state; },
    get decor() { return decor; },
    get moves() { return played().length; },
    /** The moves that made the board, as `lurd` letters. With the level, they make a replay. */
    get path() { return played().map(h => h.dir).join(''); },
    get won() { return won; },
    /** The level: the board that the last edit left, as `{ board, faces }`. */
    get level() {
      const first = played()[0];
      return first ? { board: first.board, faces: first.decor } : { board: state, faces: decor };
    },
    /** The aimed direction, or null. */
    get armed() { return armed; },

    /** Starts again from `board`, wearing `faces`, with no history. */
    reset(board, faces = null) {
      state = board; history = []; decor = faces; won = false; armed = null;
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

    /**
     * Makes `board`, wearing `faces`, the board in hand and the level, in one step that `undo` takes
     * back. `within`: the change is part of the edit made last, and `undo` takes both back at once.
     */
    edit(board, faces, { within = false } = {}) {
      if (!within) history.push({ board: state, decor, dir: null });
      state = board; decor = faces; won = false; armed = null;
    },

    undo() {
      if (!history.length) return { kind: 'none' };
      ({ board: state, decor } = history.pop());
      won = false; armed = null;
      return { kind: 'undone' };
    },
  };
}
