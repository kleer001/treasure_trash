// The development surface, behind `?debug`: a play-by-play for a person to read, and a probe for
// a driver to query. Presentation only, and strictly downstream — both read what the game already
// produced. Nothing in here decides anything about a move.
//
// It takes its element at the boundary the way `progress` takes its store, so what it writes
// can be read by a plain object in a test.
import { OCCUPANTS, restsOn } from './rules.js';
import { census, stageFrom } from './stage.js';
import { toGrid } from './format.js';

// Occupant names come from rules.js, so a log line names a piece as the engine does. Derived
// rather than listed: a code added to the engine is named here without a second edit.
const NAME = Object.fromEntries(Object.entries(OCCUPANTS)
  .filter(([, v]) => typeof v === 'number').map(([k, v]) => [v, k]));
const named = o => NAME[o] ?? `?${o}`;
const at = ([x, y]) => `${x},${y}`;
const cart = n => `cart#${n}`;

const rests = m =>
  (m.becomes !== m.o ? ` becomes ${named(m.becomes)}` : '')
  + (m.parent != null ? ` in ${cart(m.parent)}` : '');

const span = e => `${e.o === null ? '' : named(e.o)}${e.ref === null ? '' : `#${e.ref}`} ${e.handle}`
  + (e.cells.length > 1 ? ` ${e.cells.map(at).join(' ')}` : '');

const linesOf = step => {
  const out = [];
  if (step.impact) out.push('impact');
  for (const m of step.moved)
    out.push(`${span(m)}->${at(restsOn(m))}` + rests(m) + (m.effect ? ` ${m.effect}` : ''));
  for (const s of step.spawned)
    out.push(`+${span(s)}` + (s.from ? ` from ${at(s.from)}` : '')
      + (s.parent != null ? ` in ${cart(s.parent)}` : '') + (s.effect ? ` ${s.effect}` : ''));
  for (const g of step.gone)
    out.push(`-${span(g)}` + (g.effect ? ` ${g.effect}` : ''));
  return out;
};

/**
 * `el` is the scrolling log. `cap` bounds the DOM: a session can run to very many moves, and the
 * interesting one is the last one.
 */
export function createDebugLog(el, cap = 240) {
  const add = (head, lines, cls) => {
    const e = document.createElement('div');
    e.className = cls ? `e ${cls}` : 'e';
    const h = document.createElement('b');
    h.textContent = head;
    e.append(h);
    if (lines.length) e.append(lines.join('\n'));
    el.append(e);
    while (el.childElementCount > cap) el.firstElementChild.remove();
    el.scrollTop = el.scrollHeight;
  };
  return {
    /** Logs a move that landed: `r` is the explain result, with `kind`, `next` and `steps`. */
    action(n, dir, from, r) {
      add(`${n} ${dir} ${r.kind}`,
        [`rac ${at([from.x, from.y])}->${at([r.next.rac.x, r.next.rac.y])}`,
          ...r.steps.flatMap(linesOf)]);
    },
    /** Logs a move that did not land: `r` is the explain result, with `reason` and `blame`. */
    refused(dir, r) {
      add(`- ${dir} refused: ${r.reason}`, r.blame.map(b => `blame ${at(b)}`), 'no');
    },
    note(text) { add(text, [], 'mark'); },
    /** Which way things face after a press: what the board does not hold, so it is told apart. */
    decor(d) {
      add('facing', [...(d ?? [])].map(([h, { heading, lie }]) =>
        `${h} ${heading ?? '-'}${lie ? ` lies ${lie}` : ''}`));
    },
  };
}


/**
 * The probe: what a driver asks the running game, instead of looking at it.
 *
 * A screenshot answers "what is on the canvas" in pixels somebody then has to interpret, and it
 * cannot say what the board underneath believes.
 *
 * `matrix.mjs` lands steps on a stage directly. Everything between an arrow key and that call —
 * the input handler, the timeline, the animation frame that walks it — is only ever exercised by
 * the page, and is where a step that names nothing goes unnoticed and a step naming a piece that
 * was never built throws.
 *
 * `read` is how it reaches the game: the game hands over questions rather than its variables, so
 * the probe cannot build a stage the game would not have built.
 */
/**
 * A probe of `board`, a live board, and `turns`, the board and history behind it. `seed()` is the
 * draw seed of the room's stage, `level()` names the room, and `mute(v)` hushes the page.
 */
export const probeBoard = (board, turns, { seed, level, mute }) => createProbe({
  stage: () => board.stage,
  refStage: () => stageFrom(turns.state, seed(), turns.decor),
  decor: () => turns.decor,
  grid: () => toGrid(turns.state),
  idle: () => !board.animating(),
  level, mute,
  moves: () => turns.moves,
  won: () => turns.won,
  armed: () => turns.armed,
  hold: board.hold,
  run: board.run,
  step: (n = 1) => board.step(n),
});

export function createProbe(read) {
  const errors = [];
  // The throw that matters happens inside an animation frame, where nothing is awaiting it: it
  // reaches no caller and shows up here or nowhere.
  addEventListener('error', e => errors.push(e.message ?? String(e.error)));
  addEventListener('unhandledrejection', e => errors.push(String(e.reason)));

  const check = (since = 0) => {
    const mine = census(read.stage()), theirs = census(read.refStage());
    return {
      level: read.level(), moves: read.moves(), won: read.won(), armed: read.armed(),
      agree: JSON.stringify(mine) === JSON.stringify(theirs),
      drawnButGone: mine.filter(k => !theirs.includes(k)),
      onBoardButUndrawn: theirs.filter(k => !mine.includes(k)),
      errors: errors.slice(since),
    };
  };

  // Waits until the game is at rest, so a beat is checked where the player sees it, not mid-slide.
  // The wait is bounded: a stuck animation is a result, not a hang.
  const settled = (limit = 600) => new Promise(done => {
    let n = 0;
    const spin = () => (read.idle() || ++n > limit) ? done(n <= limit) : requestAnimationFrame(spin);
    spin();
  });

  return {
    check,
    grid: () => read.grid(),
    /** Where each sprite is drawn now, as `{ kind, x, y }` in cells. */
    sprites: () => read.stage().sprites.map(({ kind, x, y }) => ({ kind, x, y })),
    /** Which way things face, by handle: `[handle, { heading, lie }]` pairs. */
    decor: () => [...(read.decor() ?? [])],
    /** `walk` mutes the game. A person debugging by hand calls `mute(false)` to hear it. */
    mute: v => read.mute(v),
    /**
     * One record per key. The walk stops at the first beat that disagrees, errors, does not
     * settle or does not land, because each later beat starts from the state that beat left.
     * `landed` is false for a key the game refused, held or took for something else. A key that
     * arms a push lands. A key that wins lands, and the next room may have started by the time
     * the beat settles.
     */
    async walk(keys) {
      read.mute(true);                 // a sweep is many beats; every refusal in them buzzes
      const out = [], since = errors.length;
      for (const k of keys) {
        const key = KEYNAME[k];
        if (!key) throw new Error(`walk: '${k}' is not a direction`);
        const before = { moves: read.moves(), level: read.level(), armed: read.armed() };
        press(key);
        const rested = await settled();
        const r = { key: k, ...check(since), rested };
        r.landed = r.moves === before.moves + 1 || r.level !== before.level || r.armed !== before.armed;
        out.push(r);
        if (!r.agree || r.errors.length || !rested || !r.landed) break;
      }
      return out;
    },

    /**
     * Drive a plan from `tools/sweep.mjs`.
     *
     * The plan says what is worth pressing; this says whether the screen kept up with it. A run
     * that stops short stopped on a fault, so the meetings past that point were never had — they
     * come back as `missed` rather than being quietly dropped from the count.
     */
    async sweep(plan) {
      const out = [];
      for (const room of plan) {
        for (let i = 0; i < room.runs.length; i++) {
          const run = room.runs[i];
          if (!this.goto(room.id)) {
            out.push({ room: room.id, error: 'no such room in this pack',
                       missed: room.runs.slice(i).flatMap(r => r.covers.flatMap(c => c.had)) });
            break;
          }
          const beats = await this.walk(run.keys);
          const bad = beats.find(b => !b.agree || b.errors.length || !b.rested || !b.landed);
          const reached = beats.filter(b => b.landed).length;
          out.push({
            room: room.id, run: i + 1, keys: run.keys.length, walked: reached,
            ok: !bad,
            had: run.covers.filter(c => c.after <= reached).flatMap(c => c.had),
            missed: run.covers.filter(c => c.after > reached).flatMap(c => c.had),
            fault: bad ? { key: bad.key, atBeat: beats.length, landed: bad.landed, errors: bad.errors,
                           drawnButGone: bad.drawnButGone,
                           onBoardButUndrawn: bad.onBoardButUndrawn } : null,
          });
        }
      }
      return {
        runs: out.length,
        meetings: out.reduce((n, r) => n + (r.had?.length ?? 0), 0),
        unmet: out.flatMap(r => r.missed ?? []),
        clean: out.every(r => r.ok),
        faults: out.filter(r => !r.ok || r.error),
        lines: out.map(r => `${r.room}#${r.run} ${r.walked}/${r.keys} keys`
          + ` ${r.had?.length ?? 0} meetings${r.ok ? '' : ' FAULT'}`),
      };
    },

    /** The animation clock: stop it, step it on by `n` 60 Hz frames, or let it run again. */
    hold: () => read.hold(),
    step: (n = 1) => read.step(n),
    run: () => read.run(),
    idle: () => read.idle(),

    /**
     * Steps the picker round to room `id` and starts it clean. Returns false when the pack has no
     * such id.
     */
    goto(id) {
      for (let i = 0; i < LEVEL_SEARCH && read.level() !== id; i++) press('>');
      if (read.level() !== id) return false;
      press('r');
      return true;
    },
  };
}

// Bounds `goto`. It must be at least the room count of a pack, so one full turn reaches any id.
const LEVEL_SEARCH = 400;
const press = key => dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));

// The solve alphabet the level files are written in. A `.sol` marks a push by capitalising its
// direction, and the keyboard has no such distinction.
const KEYNAME = {
  u: 'ArrowUp', d: 'ArrowDown', l: 'ArrowLeft', r: 'ArrowRight',
  U: 'ArrowUp', D: 'ArrowDown', L: 'ArrowLeft', R: 'ArrowRight',
};
