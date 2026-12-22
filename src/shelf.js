// What the level editor offers to set down, as a board: each thing in a slot of its own.
import {
  NONE, BAG, CAN_FULL, CAN_EMPTY, TRASH, BIN, BIN_EMPTY, WHEELIE, WHEELIE_EMPTY, JUG, JUG_EMPTY,
  SPONGE, CARDBOARD, PANE, TIRE_H, CHAIR, BROOM, CABC_U, MAG_U, MAGN_U, FURNITURE, BICYCLE, RUG, CABO_R,
} from './rules.js';
import { emptyBoard, setDown } from './place.js';

const PAIR = [[0, 0], [1, 0]];
const THINGS = [
  { kind: 'raccoon' }, { kind: 'exit' }, { kind: 'glass' }, { kind: 'oneway', dir: 'u' },
  ...[BAG, CAN_FULL, CAN_EMPTY, TRASH, BIN, BIN_EMPTY, WHEELIE, WHEELIE_EMPTY, JUG, JUG_EMPTY,
    SPONGE, CARDBOARD, PANE, TIRE_H, CHAIR, BROOM, CABC_U, MAG_U, MAGN_U].map(o => ({ kind: 'loose', o })),
  ...[FURNITURE, BICYCLE, RUG, CABO_R].map(o => ({ kind: 'body', o, cells: PAIR })),
  { kind: 'cart', cells: PAIR, loads: [NONE, NONE] },
];

// A slot is two cells wide, for the things of two cells, and a line of floor keeps slots apart.
const ACROSS = 4, SLOT_W = 3, SLOT_H = 2;

export function shelfBoard() {
  const rows = Math.ceil(THINGS.length / ACROSS);
  let s = emptyBoard(ACROSS * SLOT_W - 1, rows * SLOT_H - 1);
  THINGS.forEach((thing, i) => {
    const at = [(i % ACROSS) * SLOT_W, Math.floor(i / ACROSS) * SLOT_H];
    const put = setDown(s, thing, at);
    if (!put) throw new Error(`the shelf has no room for ${JSON.stringify(thing)}`);
    s = put.board;
  });
  return s;
}
