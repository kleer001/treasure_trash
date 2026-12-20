/** Returns `list` stretched or squeezed to `n` by its middle. The first `lo` items and the last `hi` items stay as drawn. So a drawing's rims and ink outline keep their width. */
export const stretch = (list, n, lo, hi) => {
  const mid = list.slice(lo, list.length - hi), m = n - lo - hi;
  return [...list.slice(0, lo), ...Array.from({ length: m }, (_, i) => mid[Math.floor((i * mid.length) / m)]), ...list.slice(list.length - hi)];
};

/** Returns the drawing `d`, `{ w, h, px }` with each pixel `[x, y, colour]`, resized to w × h, nearest pixel.
 *  The first `lo` and the last `hi` rows and columns stay as drawn. */
export const resized = (d, w, h, lo = 0, hi = 0) => {
  const grid = Array.from({ length: d.h }, () => Array(d.w).fill(null));
  for (const [x, y, c] of d.px) grid[y][x] = c;
  return { w, h, px: stretch(grid, h, lo, hi).flatMap((r, y) => stretch(r, w, lo, hi).flatMap((c, x) => (c ? [[x, y, c]] : []))) };
};

/** Returns the pixels `px`, each `[x, y, colour]`, at `k` of their size about their middle, nearest pixel. */
export const shrunk = (px, k) => {
  if (k <= 0 || !px.length) return [];
  const xs = px.map(p => p[0]), ys = px.map(p => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0 + 1, h = Math.max(...ys) - y0 + 1;
  const d = resized({ w, h, px: px.map(([x, y, c]) => [x - x0, y - y0, c]) }, Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)));
  const ox = x0 + Math.floor((w - d.w) / 2), oy = y0 + Math.floor((h - d.h) / 2);
  return d.px.map(([x, y, c]) => [ox + x, oy + y, c]);
};
