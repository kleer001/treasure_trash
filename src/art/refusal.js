// The red mark on a cell that refused a press: how it looks and how long it shows.
import { keyAt } from './timing.js';

/**
 * The mark is a cross over a square, and the square is a tint and a border on the cell. `style` is
 * 'stroke' (smooth lines) or 'pixel' (whole art px). Colours are `#rrggbb`. `size` is the cross's
 * width in % of the cell; `crossAlpha`, `squareAlpha` and `tint` are strengths in %; `width`,
 * `outline` and `border` are canvas px. The cross and the square fade apart: each part's `In`,
 * `Hold` and `Out` are 60 Hz frames from the moment he reaches the thing.
 */
export const REFUSAL = {
  style: 'pixel', size: 42, width: 2, cross: '#c8321f', outline: 0, ink: '#19152b', crossAlpha: 100,
  crossIn: 4, crossHold: 4, crossOut: 8,
  tint: 12, tintColour: '#ff4b3e', border: 1, borderColour: '#ff4b3e', squareAlpha: 100,
  squareIn: 4, squareHold: 4, squareOut: 8,
};

const PARTS = ['cross', 'square'];

/** The keys of `part`'s strength, `[frame, value, ease]`, in frames from the moment he reaches the thing. */
const keysOf = part => {
  const up = REFUSAL[`${part}In`], hold = up + REFUSAL[`${part}Hold`];
  return [[0, 0], [up, 1, 'line'], [hold, 1, 'line'], [hold + REFUSAL[`${part}Out`], 0, 'line']];
};

/** How strong each part is `f` frames after he reaches the thing, as `{ cross, square }` from 0 to 1. */
export const markAt = f => Object.fromEntries(PARTS.map(p => [p, keyAt(keysOf(p), f)]));

/** The frame, from the moment he reaches the thing, at which every part is gone. */
export const markEnd = () => Math.max(...PARTS.map(p => keysOf(p).at(-1)[0]));
