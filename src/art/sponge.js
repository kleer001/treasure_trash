// The sponge is drawn by hand, seen from the side.
import { stretch } from './stretch.js';
import { pixelsOf } from './pile.js';
import { C } from './flight.js';

const PALETTE = { k: '#19152b', a: '#6f5a2e', b: '#b8913a', c: '#e3c35a', d: '#f1eccb' };
const ROWS = [
  '....kkkkkkkkkkkkkkkk....',
  '..kkccbbbbbbbbbbcccckk..',
  '.kddddddddddddddddddddk.',
  '.kcccccccccccccccaaccck.',
  '.kcccccccccaaacccabccck.',
  '.kccaaaccccaabcccccccck.',
  '.kccaabcccccccacccaacck.',
  '.kccccccccaccccccccabck.',
  '.kcccaaccccccccccccccck.',
  '.kcccccccccccccaaacccck.',
  '.kccccccaaaacccaabcccck.',
  '.kccccccaaabcccccccacck.',
  '.kcacccccccccaaccccccck.',
  '.kcccccccccccccccccccck.',
  '..kbbbbbbbbbbbbbbbbbbk..',
  '...kkkkkkkkkkkkkkkkkk...',
];

export { PALETTE as SPONGE_PALETTE };

/** `SPONGE_LOOK` is the sponge's size in px, and how far it stands off the middle of its cell's foot. */
export const SPONGE_LOOK = { w: 23, h: 21, dx: 0, dy: -1 };
/** Where a sponge drawn at `look` has its top-left corner, in px from its cell's top-left corner. */
export const spongeAt = look => [Math.floor((C - look.w) / 2) + look.dx, C - look.h - 1 + look.dy];
/** Returns the drawing at `look`'s size, as rows. */
export const spongeRows = ({ w, h }) => stretch(ROWS, h, 3, 2).map(r => stretch([...r], w, 3, 3).join(''));

/** Returns `{ w, h, dx, dy, px: [x, y, colour] }`, with its bottom row on the ground. */
export function spongeSprite(look) {
  const rows = spongeRows(look);
  return { w: look.w, h: look.h, dx: look.dx, dy: look.dy,
    px: pixelsOf(rows, PALETTE) };
}
export const SPONGE = spongeSprite(SPONGE_LOOK);
