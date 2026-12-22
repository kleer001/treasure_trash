// Whether a level can be won, for the level editor's Check Level: what the board says at once, and
// a search that stops at the first win it finds.
import { step, isWon, stateKey, garbageLeft, holdsGarbage } from './rules.js';
import { pressAll } from './solver.js';

// The search holds at most this many cells over all its positions: about one second.
const MAX_CELLS = 2_000_000;

/** How far the raccoon is from the nearest garbage, or from the exit when none is left, in cells, with walls not counted. */
function nearest(s) {
  const garbage = garbageLeft(s) > 0;
  let near = Infinity;
  for (let y = 0; y < s.rows; y++) for (let x = 0; x < s.cols; x++) {
    const c = s.cells[y][x];
    if (garbage ? holdsGarbage(c) : c.exit) near = Math.min(near, Math.abs(x - s.rac.x) + Math.abs(y - s.rac.y));
  }
  return near;
}

/**
 * What the level says before any search: `{ kind: 'missing', what }` when it has no raccoon or no
 * exit, `{ kind: 'played' }` when the presses `keys`, as `lurd` letters, win it, and null otherwise.
 */
export function atOnce(level, keys) {
  if (!level.rac) return { kind: 'missing', what: 'raccoon' };
  if (!level.cells.some(row => row.some(c => c.exit))) return { kind: 'missing', what: 'exit' };
  if (!keys) return null;
  let s = level;
  for (const dir of keys) {
    s = step(s, dir);
    if (!s) return null;
  }
  return isWon(s) ? { kind: 'played' } : null;
}

/**
 * Searches from `level`, the position with the least garbage first, then the one where the raccoon
 * is nearest to what is left. Answers `{ kind: 'found' }`, `{ kind: 'none', garbage }` with the least
 * garbage any position had, or `{ kind: 'unknown' }` when it holds `maxCells` cells of positions.
 */
export function searchWin(level, maxCells = MAX_CELLS) {
  const far = level.cols + level.rows, limit = maxCells / (level.cols * level.rows);
  const seen = new Set([stateKey(level)]), buckets = [];
  let low = 0, least = Infinity;
  const add = s => {
    const g = garbageLeft(s), p = g * far + nearest(s);
    least = Math.min(least, g);
    (buckets[p] ??= { boards: [], head: 0 }).boards.push(s);
    low = Math.min(low, p);
  };
  add(level);
  for (;;) {
    while (low < buckets.length && !(buckets[low]?.head < buckets[low]?.boards.length)) low++;
    if (low === buckets.length) return { kind: 'none', garbage: least };
    const bucket = buckets[low], s = bucket.boards[bucket.head];
    bucket.boards[bucket.head++] = null;
    if (isWon(s)) return { kind: 'found' };
    pressAll(s, (dir, r, k) => { if (!seen.has(k)) { seen.add(k); add(r.next); } });
    if (seen.size > limit) return { kind: 'unknown' };
  }
}
