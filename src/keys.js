// The keys that play a board, for every page that has one.

/** The direction, as a `lurd` letter, that each key plays. */
export const KEY = { ArrowUp: 'u', ArrowDown: 'd', ArrowLeft: 'l', ArrowRight: 'r',
  w: 'u', s: 'd', a: 'l', d: 'r', W: 'u', S: 'd', A: 'l', D: 'r' };

/** Whether keydown `e` is the page's to act on: not a shortcut, and not a word being typed. */
export const pageKey = e => !(e.ctrlKey || e.altKey || e.metaKey || e.target.closest?.('input,textarea'));
