// The running board on a canvas: the animation clock, the ticker, a press played out on the stage,
// the undo rewind and the drawing of the room.
import { createSprites } from './sprites.js';
import { createPixelSprites, loadPixelArt, PIXEL_CELL } from './pixel.js';
import { createClips } from './clips.js';
import { FRAME_MS, FRAME_RATE } from './art/timing.js';
import { createBoardPaint } from './boardPaint.js';
import { createRewind } from './rewind.js';
import { createMotion } from './motion.js';

const TWOS = 2 * 1000 / FRAME_RATE;
const PAD = 9;
const NO_OVERLAY = { live: () => false, started: () => false, step: () => false,
  look: () => ({ leaving: null, leave: null, wall: null }), cancel(){} };

/**
 * `cv` is the canvas the room is drawn on. `pixel` picks the pixel art over the placeholder shapes.
 * `state()` is the board in hand. `onFlash()` hears a refusal reach its flash.
 * `look()` adds the owner's fields to each frame passed to `createBoardPaint().paint`.
 * `drawn(full)` runs after each render. `full` is false when the rewind owns the canvas.
 *
 * `overlay`, when the owner has one, animates over the board:
 * - `step(moving)` runs once a tick, before the render. True means the tick is taken over.
 * - `look()` adds its fields to each frame, as `look()` above does.
 * - `live()` says whether it still animates, `started()` whether it ends the tape of the move in
 *   play, and `cancel()` stops it.
 */
export async function createLiveBoard({ cv, pixel, state, onFlash, look, drawn, overlay = NO_OVERLAY }){
  const CS = pixel ? PIXEL_CELL : 76;
  // The animation clock, in ms. The probe can hold it and step it a frame at a time.
  let heldMs = null, raf = 0;
  const clock = () => heldMs ?? performance.now();
  const since = t0 => Math.floor((clock() - t0) / TWOS) * TWOS;
  // One ticker for every animation, so a rejection, a slide and the wipe cannot fight over `raf`.
  const kick = () => { raf ||= requestAnimationFrame(tick); };

  const ctx = cv.getContext('2d');
  const SP = pixel ? createPixelSprites({ ctx, art: await loadPixelArt(new URL('./art/', import.meta.url)) })
    : createSprites({ ctx, cell: CS, pad: PAD });
  const clips = createClips({ pixel, art: SP, stage: () => motion.stage, clock, since, frame: FRAME_MS });
  const motion = createMotion({ clips, pixel, state, clock, since, kick, onFlash });
  const rewind = createRewind({ ctx, pixel, clock, since, kick });
  const painter = createBoardPaint({ ctx, art: SP, clips, cs: CS, pad: PAD, pixel });

  function tick(){
    raf = 0;
    if(rewind.playing) rewind.step();
    motion.step();
    if(overlay.step(motion.moving)) return;
    clips.prune();
    render();
    if(!animating()) rewind.still();
    if(animating({ shimmer: true })) kick();
  }
  /** Whether anything drawn is still changing. `shimmer` also counts the lit door, which never stops. */
  const animating = ({ shimmer = false } = {}) =>
    motion.live({ shimmer }) || overlay.live() || rewind.playing || clips.anyLive();

  function cancel(){
    if(raf) cancelAnimationFrame(raf); raf = 0;
    motion.cancel(); overlay.cancel(); rewind.end();
  }

  function render(){
    if(rewind.playing){ drawn(false); return; }
    const s = state();
    if(pixel) motion.syncDoor();
    cv.width = s.cols * CS; cv.height = s.rows * CS;
    painter.paint({
      state: s, board: motion.board, stage: motion.stage, sprites: motion.stage.sprites,
      ...motion.view(), moving: motion.moving, ...look(), ...overlay.look(),
      w: cv.width, h: cv.height, cs: CS,
    });
    if(rewind.recording) rewind.record(overlay.started());
    drawn(true);
  }

  return {
    cs: CS, clock, since, kick, render, animating,
    get stage(){ return motion.stage; },
    get moving(){ return motion.moving; },
    get busy(){ return motion.busy; },

    /**
     * Plays a direction key on the stage. `turn(moving)` makes the press on the board and answers
     * as `turns.press` does; this answers the same.
     */
    press(dir, turn){
      rewind.end();
      if(motion.refusing){ cancel(); render(); }
      const res = turn(motion.moving);
      if(res.kind === 'busy') motion.markBusy();
      else if(res.kind === 'refused') motion.refuse(dir, res.r);
      else if(res.kind === 'moved'){
        // A cut move ends its tape on the landed drawing, so its rewind jumps where this play did.
        if(motion.moving){ motion.land(); render(); }
        const kept = structuredClone(motion.stage);
        motion.play(dir, res);
        rewind.start(kept);
      }
      return res;
    },
    /** Takes a move back on the stage. `back()` takes it back on the board and answers as `turns.undo` does. */
    undo(back){
      cancel();
      const res = back();
      if(res.kind === 'none') return res;
      const tape = rewind.pop();
      motion.restore(tape.stage); clips.reset();
      if(tape.steps.length){ motion.snapDoor(); rewind.play(tape); }
      return res;
    },
    /**
     * Puts an edit of the board on the stage. `apply(kept)` makes the edit on the board, where
     * `kept` is the stage from before it, and answers `{ stage, prev, r }`: the stage to show, and,
     * when the edit plays out, the board `prev` that the steps of `r` start from. `within`: the
     * edit is part of the one made last, and `undo` goes back past both.
     */
    edit(apply, { within = false } = {}){
      cancel();
      const kept = structuredClone(motion.stage), { stage, prev, r } = apply(kept);
      if(!within) rewind.start(kept);
      motion.restore(stage);
      if(r) motion.unfold(prev, r);
      render();
    },
    /** Drops what the room before left on the stage. `rest` builds the next one. */
    clear(){ cancel(); motion.newRoom(); rewind.reset(); clips.reset(); },
    /** The stage built fresh from the board in hand. `seed` deals the draw seeds. */
    rest(seed, decor){ motion.rest(seed, decor); },

    /** The animation clock, for the probe: stop it, step it on by `n` 60 Hz frames, or let it run again. */
    hold(){ heldMs = performance.now(); },
    step(n){ heldMs += n * 1000 / FRAME_RATE; cancelAnimationFrame(raf); tick(); },
    run(){ heldMs = null; kick(); },
  };
}
