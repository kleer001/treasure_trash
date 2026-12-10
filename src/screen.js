// The pixel screen: the strip over the room, the room on the alley, and the crow's dock. It draws
// what it is handed and keeps no game state.
import { wallTile } from './art/room.js';
import { BAYER } from './art/spread.js';
import { FRAME_MS, FRAME_RATE, onTwos } from './art/timing.js';

/** Sizes in screen px. `W` by `H` is the smallest screen. The room is drawn at `BOARD` screen px per
 *  art px at most, and the screen at `ZOOM` device px per screen px. `SETTLE` is how many frames his
 *  panel takes to drop to its dock after a speech, and `VEIL` is the share of that drop over which
 *  the veil lifts. */
export const SCREEN = { W: 480, H: 270, STRIP: 16, DOCK: 48, PORTRAIT: 40, GAP: 4, BOARD: 1.5, ZOOM: 2, SETTLE: 40, VEIL: 0.6 };
/** His panel's drop to the dock, between its start and its rest: `[k, up, sx, sy]`, `k` of the way through. */
export const DROP = [[0.55, 0, 1.06, 0.88], [0.75, 14, 0.98, 1.04], [0.9, 0, 1.03, 0.96]];
const INK = '#f2ead8', STRIP_INK = '#e8dcc8', STRIP_BG = '#120d14', DOCK_BG = '#0f171c', BOX_BG = '#1c2b33';

/** The baked font, `src/art/font.json`, and the crow's portraits: `src/art/crow.json` and the
 *  atlas `src/art/crow.png`, one 40 px frame a cell, his stills on the first row. */
export async function loadScreenArt(base) {
  const get = async f => { const r = await fetch(new URL(f, base)); if (!r.ok) throw new Error(`cannot load ${f} (${r.status})`); return r; };
  const [font, crow, atlas] = await Promise.all([get('font.json').then(r => r.json()), get('crow.json').then(r => r.json()),
    get('crow.png').then(r => r.blob()).then(b => createImageBitmap(b))]);
  return { font, crow, atlas };
}

export function createScreen({ canvas, art: { font, crow, atlas }, C }) {
  const { W, H, STRIP, DOCK, PORTRAIT, GAP, BOARD, ZOOM, SETTLE, VEIL } = SCREEN;
  const layer = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const g = canvas.getContext('2d'), hud = layer(W, H), hg = hud.getContext('2d'), panel = layer(W, DOCK), pg = panel.getContext('2d');

  const glyph = ch => { const gl = font.glyphs[ch]; if (!gl) throw new Error(`the font has no ${JSON.stringify(ch)}`); return gl; };
  const widthOf = str => [...str].reduce((w, ch) => w + glyph(ch).adv, 0);
  function text(ctx, str, x, y, col) {
    ctx.fillStyle = col;
    for (const ch of str) { const gl = glyph(ch); for (const [a, b] of gl.px) ctx.fillRect(x + a, y + b, 1, 1); x += gl.adv; }
  }
  function wrap(str, max) {
    const out = [];
    for (const word of str.split(' ')) {
      const next = out.length ? `${out.at(-1)} ${word}` : word;
      if (out.length && widthOf(next) <= max) out[out.length - 1] = next; else out.push(word);
    }
    return out;
  }

  // The alley round the room, in art px: as much of it as a board area of `bw` by `bh` shows.
  function alley(cols, rows, bw, bh) {
    const c = layer(bw, bh), ag = c.getContext('2d');
    const rx = Math.floor((bw - cols * C) / 2), ry = Math.floor((bh - rows * C) / 2);
    ag.translate(rx, ry);
    for (let y = -Math.ceil(ry / C); y * C + ry < bh; y++) for (let x = -Math.ceil(rx / C); x * C + rx < bw; x++) wallTile(ag, x, y, C);
    ag.setTransform(1, 0, 0, 1, 0, 0);
    ag.fillStyle = 'rgba(12, 8, 16, 0.5)'; ag.fillRect(0, 0, bw, bh);
    return { c, rx, ry };
  }

  // The screen for a room in `space` (CSS px, and the device px per CSS px). The board draws at a
  // whole number `s` of device px per art px, so no art column is dropped or doubled: the largest
  // that fits the space, up to BOARD. The screen grows past W by H to hold the whole room.
  let fit = null;
  function fitFor(cols, rows, space) {
    const key = `${cols} ${rows} ${space.w} ${space.h} ${space.dpr}`;
    if (fit?.key === key) return fit;
    const rw = cols * C, rh = rows * C;
    const s = Math.max(1, Math.min(BOARD * ZOOM, Math.floor(space.w * space.dpr / rw),
      Math.floor((space.h * space.dpr - (STRIP + DOCK) * ZOOM) / rh)));
    const w = Math.max(W, Math.ceil(rw * s / ZOOM)), area = Math.max(H - STRIP - DOCK, Math.ceil(rh * s / ZOOM));
    const h = STRIP + area + DOCK, middle = h / 2 - DOCK / 2;
    canvas.width = w * ZOOM; canvas.height = h * ZOOM;
    Object.assign(canvas.style, { width: `${canvas.width / space.dpr}px`, height: `${canvas.height / space.dpr}px` });
    hud.width = w; hud.height = h; panel.width = w;
    const keys = [[0, middle, 1, 1], ...DROP, [1, 0, 1, 1]];
    return (fit = { key, s, w, h, area, middle, keys, alley: alley(cols, rows, Math.ceil(w * ZOOM / s), Math.ceil(area * ZOOM / s)) });
  }

  /** `face` is one of his stills or clips, `ms` how long it has been up. */
  function portrait(ctx, x, y, face, ms) {
    const still = crow.stills.indexOf(face), clip = crow.clips[face];
    if (still < 0 && !clip) throw new Error(`the crow has no face ${face}`);
    const on2 = onTwos(Math.floor(ms / FRAME_MS));
    const [col, row] = clip ? [Math.min(clip.frames - 1, Math.floor(on2 * crow.fps / FRAME_RATE)), clip.row] : [still, 0];
    ctx.drawImage(atlas, col * crow.size, row * crow.size, crow.size, crow.size, x, y, PORTRAIT, PORTRAIT);
  }

  function paintPanel(v, faceMs, width) {
    const px = GAP + PORTRAIT + GAP;
    pg.fillStyle = DOCK_BG; pg.fillRect(0, 0, width, DOCK);
    portrait(pg, GAP, GAP, v.face, faceMs);
    pg.fillStyle = BOX_BG; pg.fillRect(px, GAP, width - px - GAP, PORTRAIT);
    if (!v.talking) return;
    let start = 0;
    wrap(v.line, width - px - GAP - 10).forEach((l, i) => {
      text(pg, l.slice(0, Math.max(0, v.text.length - start)), px + 5, GAP + 5 + i * font.line, INK);
      start += l.length + 1;
    });
  }

  // The veil over the room during a speech, `n` sixteenths of its pixels.
  const veils = Array.from({ length: 17 }, (_, n) => {
    const c = layer(4, 4), vg = c.getContext('2d');
    vg.fillStyle = DOCK_BG;
    for (let i = 0; i < 16; i++) if (BAYER[i] < n) vg.fillRect(i % 4, Math.floor(i / 4), 1, 1);
    return hg.createPattern(c, 'repeat');
  });

  // His panel `k` of the way through its drop to the dock: `up` is px above the dock's middle, and
  // `sx`, `sy` are its squash. `keys` starts at the screen's middle, so it comes with the fit.
  const EASE = [u => u * u, u => 1 - (1 - u) ** 2, u => u * u, u => u];
  function drop(k, keys) {
    const i = Math.max(0, keys.findIndex(([at]) => at >= k) - 1);
    const [k0, up0, sx0, sy0] = keys[i], [k1, up1, sx1, sy1] = keys[i + 1], e = EASE[i]((k - k0) / (k1 - k0));
    return { up: up0 + (up1 - up0) * e, sx: sx0 + (sx1 - sx0) * e, sy: sy0 + (sy1 - sy0) * e };
  }

  return {
    /** `room` is the room's canvas in art px, `cols` by `rows` cells. `space` is where the screen
     *  may go: `{ w, h }` CSS px and `dpr` device px per CSS px. `crow` is the crow's view;
     *  `faceMs` how long his face has been up, `settle` frames since his last speech ended, null
     *  during one. `wall(ctx, w, h)` draws the wipe over a board area of w by h screen px. */
    paint({ room, cols, rows, space, left, right, crow: v, faceMs, settle, wall }) {
      const f = fitFor(cols, rows, space), a = f.alley, s = f.s;
      g.imageSmoothingEnabled = false;
      g.save(); g.beginPath(); g.rect(0, STRIP * ZOOM, f.w * ZOOM, f.area * ZOOM); g.clip();
      g.drawImage(a.c, 0, STRIP * ZOOM, a.c.width * s, a.c.height * s);
      g.drawImage(room, a.rx * s, STRIP * ZOOM + a.ry * s, room.width * s, room.height * s);
      g.restore();

      hg.clearRect(0, 0, f.w, f.h);
      if (wall) { hg.save(); hg.translate(0, STRIP); hg.beginPath(); hg.rect(0, 0, f.w, f.area); hg.clip(); wall(hg, f.w, f.area); hg.restore(); }
      hg.fillStyle = STRIP_BG; hg.fillRect(0, 0, f.w, STRIP);
      text(hg, left, 6, 4, STRIP_INK);
      text(hg, right, f.w - 6 - widthOf(right), 4, STRIP_INK);

      paintPanel(v, faceMs, f.w);
      const k = settle === null ? 0 : Math.min(1, settle / SETTLE), veil = settle === null ? 16 : Math.round(16 * Math.max(0, 1 - k / VEIL));
      if (veil) { hg.fillStyle = veils[veil]; hg.fillRect(0, 0, f.w, f.h - DOCK); }
      hg.fillStyle = DOCK_BG; hg.fillRect(0, f.h - DOCK, f.w, DOCK);
      const d = settle === null ? { up: f.middle, sx: 1, sy: 1 } : drop(k, f.keys);
      const w = Math.round(f.w * d.sx), h = Math.round(DOCK * d.sy);
      hg.drawImage(panel, Math.round((f.w - w) / 2), Math.round(f.h - DOCK / 2 - d.up - h / 2), w, h);
      g.drawImage(hud, 0, 0, f.w * ZOOM, f.h * ZOOM);
    },
  };
}
