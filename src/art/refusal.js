// The red mark on a cell that refused a press: how it looks and how long it shows.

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

/** The parts of the mark that fade apart. */
export const PARTS = ['cross', 'square'];

/** How strong `part` is `f` frames after he reaches the thing, 0 to 1. */
export function markAt(part, f) {
  const up = REFUSAL[`${part}In`], hold = REFUSAL[`${part}Hold`], out = REFUSAL[`${part}Out`];
  if (f < 0) return 0;
  if (f < up) return f / up;
  if (f < up + hold) return 1;
  return Math.max(0, 1 - (f - up - hold) / out);
}

/** The frame, from the moment he reaches the thing, at which every part is gone. */
export const markEnd = () => Math.max(...PARTS.map(p => REFUSAL[`${p}In`] + REFUSAL[`${p}Hold`] + REFUSAL[`${p}Out`]));
