// The pixel art as a sprite set: the calls `createSprites` in sprites.js answers, drawn at C px a
// cell with every pixel whole. A position comes in cells and may be part way through a move; it
// is rounded to the pixel.
import { C, FLOOR, SEAM } from './art/flight.js';
import { createTrash, pileLayout, drawPile, hexPixels } from './art/pile.js';
import { wallTile } from './art/room.js';
import { createStills, at, moved } from './art/stills.js';
import { createCanTip } from './art/canTip.js';
import { createJugTip, bakedJug } from './art/jugTip.js';
import { createBagRip } from './art/bagRip.js';
import { createBoxTip } from './art/boxTip.js';
import { paneShatter } from './art/paneShatter.js';
import { CROSSING_LOOK, canalCell, outline } from './art/water.js';
import { REST, afloat } from './art/afloat.js';
import { layTrash, wetPixels } from './art/wetPile.js';
import { meets } from './art/solid.js';
import { wake, wakeEnd } from './art/wake.js';
import { SKATEBOARD } from './art/skateboard.js';
import { door } from './art/door.js';
import { SPONGE, spongeAt } from './art/sponge.js';
import { CARDBOARD } from './art/cardboard.js';
import { SOAKED_LOOK, soakedSponge, soakedCardboard, drained } from './art/soaked.js';
import { liquidOf, SPLASH, kindIn } from './stage.js';
import { GRATE } from './art/grate.js';
import { ONEWAY } from './art/oneway.js';
import { TYRE } from './art/tyre.js';
import { bicycle } from './art/bicycle.js';
import { CHAIR } from './art/chair.js';
import { BROOM } from './art/broom.js';
import { drawerSprite } from './art/cabinet.js';
import { RUG, TURNS } from './art/rug.js';
import { COUCH } from './art/couch.js';
import { MAGNET } from './art/magnet.js';
import { LOOKS, slickCell } from './art/slick.js';
import { GLASS_LOOK, FILLED_GLASS_LOOK, glassCell, seenOver } from './art/glass.js';
import { ACTIONS, draw, mirror } from './art/cartoon.js';
import { VIEW, place } from './art/press.js';
import { shrunk } from './art/stretch.js';
import { SINK_FRAMES, evenEnd, onTwos } from './art/timing.js';
import { cell, inGrid, BAG, TRASH, CAN_FULL, CAN_EMPTY, BIN, BIN_EMPTY, JUG, JUG_EMPTY, WHEELIE_EMPTY, PANE, GREASE, TAR, GLASS } from './rules.js';

export const PIXEL_CELL = C;

/** The art's data files, fetched relative to `base`, the URL of `src/art/`. */
export async function loadPixelArt(base) {
  const get = f => fetch(new URL(f, base)).then(r => { if (!r.ok) throw new Error(`${f}: HTTP ${r.status}`); return r.json(); });
  const [A, D, LOOK, O, W, J] = await Promise.all(['assets.json', 'items.json', 'look.json', 'objects.json', 'wheelie.json', 'jug.json'].map(get));
  return { A, D, LOOK, O, W, J };
}

export function createPixelSprites({ ctx, art: { A, D, LOOK, O, W, J } }) {
  const T = createTrash(D, { accents: LOOK.accents, diagonals: LOOK.diagonals });
  const still = createStills({ T, A, O, LOOK, J });
  const tipClip = createCanTip(A.bag);
  const pourClip = createJugTip({ drawing: bakedJug(J).drawing, full: J.full, dy: J.dy });
  const STYLE = { outline: LOOK.outline, shadow: LOOK.shadow }, LAY = { min: LOOK.min, max: LOOK.max, C, spill: LOOK.spill };
  const ripClip = createBagRip({ T, BAG: A.bag, LAY, STYLE });
  const boxClip = createBoxTip({ T, still, LAY, STYLE, SPREAD: LOOK.spread });
  const BIKE = bicycle();
  // The sitting frame of each facing, which he holds between presses.
  const SIT = Object.fromEntries(['u', 'd', 'l', 'r'].map(d => {
    const s = draw(ACTIONS[VIEW[d]].crawl[0]);
    return [d, d === 'l' ? mirror(s) : s];
  }));
  let board = null;
  const wet = (x, y) => inGrid(board, x, y) && (cell(board, x, y).water || cell(board, x, y).bridge);
  const lane = ter => (x, y) => inGrid(board, x, y) && (cell(board, x, y).ter === ter || cell(board, x, y).glassIn === ter);
  const GROUND_HAS = { water: wet, filled: wet, tar: lane(TAR), grease: lane(GREASE) };
  /** What cell `c` lies in: 'water', 'filled', 'tar' or 'grease', or null for bare floor. */
  const groundOf = c => liquidOf(c) ?? (c.bridge ? 'filled' : liquidOf({ ter: c.glassIn }));
  const glassLookOn = under => (under === 'filled' ? FILLED_GLASS_LOOK : GLASS_LOOK);
  const canalPx = (cx, cy, own, has) => {
    const kind = (x, y) => (x === cx && y === cy ? own : !has(x, y) ? null
      : inGrid(board, x, y) && cell(board, x, y).bridge ? 'crossing' : 'water');
    return canalCell(T, cx, cy, C, kind, CROSSING_LOOK).map(p => (p.packed ? [p.x, p.y, p.packed, p.height] : [p.x, p.y, p.water]));
  };
  /** The soaked pile in filled cell (cx, cy). The piles beside it can lie into the cell, so they are laid with it. */
  const pileIn = (cx, cy) => {
    const filled = (x, y) => (x === cx && y === cy) || (inGrid(board, x, y) && cell(board, x, y).bridge);
    const cells = [-1, 0, 1].flatMap(b => [-1, 0, 1].map(a => [cx + a, cy + b])).filter(([x, y]) => filled(x, y));
    const list = layTrash(T, LOOK.spread, { C, W: board.cols, H: board.rows, cells, kind: (x, y) => (filled(x, y) ? 'filled' : 'floor') });
    return wetPixels(T, STYLE, { C, wrap: LOOK.spread.wrap, cells }, list).filter(([x, y]) => Math.floor(x / C) === cx && Math.floor(y / C) === cy);
  };
  const slickPx = look => (x, y, has) => slickCell(x, y, has, look).map(([a, b, c]) => [x * C + a, y * C + b, c]);
  /** What each ground draws over cell (x, y)'s floor, in room px. `has(x, y)` says which cells hold the same. */
  const GROUND = {
    water: (x, y, has) => canalPx(x, y, 'water', has),
    filled: (x, y, has) => [...canalPx(x, y, 'crossing', has), ...pileIn(x, y)],
    tar: slickPx(LOOKS.tar),
    grease: slickPx(LOOKS.grease),
  };
  // A frame draws the same board's ground again, so each cell's is worked out once for each board.
  let grounds = new Map(), groundsOf = null;
  const groundPx = (x, y, under, has = GROUND_HAS[under]) => {
    if (!under) return [];
    if (has !== GROUND_HAS[under]) return GROUND[under](x, y, has);
    if (groundsOf !== board) { grounds = new Map(); groundsOf = board; }
    const id = `${under}/${x},${y}`;
    if (!grounds.has(id)) grounds.set(id, GROUND[under](x, y, has));
    return grounds.get(id);
  };
  /** The ground at each room px, as `seenOver` reads it, of ground pixels `px` laid on the floor. */
  const belowOf = px => {
    const at = new Map(px.map(([a, b, ...seen]) => [`${a},${b}`, seen]));
    return (a, b) => at.get(`${a},${b}`) ?? [(a + 1) % C === 0 || (b + 1) % C === 0 ? SEAM : FLOOR];
  };

  const P = v => Math.round(v * C);
  const put = (px, x0, y0) => { for (const [a, b, col] of px) { ctx.fillStyle = col; ctx.fillRect(x0 + a, y0 + b, 1, 1); } };
  const standing = (spr, x, y) => put(spr.px, P(x) + Math.floor((C - spr.w) / 2), P(y) + C - spr.h - 1);
  // Each water cell's outline gives the pixels of the room that are water.
  let shores = new Map(), shoresOf = null;
  const shore = (cx, cy) => {
    if (shoresOf !== board) { shores = new Map(); shoresOf = board; }
    const id = `${cx},${cy}`;
    if (!shores.has(id)) {
      const c = inGrid(board, cx, cy) && cell(board, cx, cy);
      shores.set(id, c && c.water && !c.bridge ? outline(cx, cy, C, wet) : null);
    }
    return shores.get(id);
  };
  const water = {
    wet: (x, y) => { const cx = Math.floor(x / C), cy = Math.floor(y / C); return !!shore(cx, cy)?.inside(x - cx * C, y - cy * C); },
    open: (x, y) => { const cx = Math.floor(x / C), cy = Math.floor(y / C), s = shore(cx, cy); return !!s?.inside(x - cx * C, y - cy * C) && !s.rim(x - cx * C, y - cy * C); },
  };
  /** How far into the water a thing drawn at (x, y) has come, 0 to 1. */
  const afloatAt = (x, y) => {
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, w = (cx, cy) => (shore(cx, cy) ? 1 : 0);
    return (1 - fx) * (1 - fy) * w(x0, y0) + fx * (1 - fy) * w(x0 + 1, y0) + (1 - fx) * fy * w(x0, y0 + 1) + fx * fy * w(x0 + 1, y0 + 1);
  };
  /** Drawing `s`, its `px` from its top-left `s.x, s.y` px into cell (x, y), `a` of the way into the water,
   *  with `s.parts` the solids that show it, as `meets` in solid.js takes them: `s`, `w` px wide, its top-left
   *  `x0, y0`, `met`, how it meets the water, and `yw`, the middle of its first rows under water. */
  const floatOf = (s, x, y, a) => {
    const x0 = P(x) + s.x, y0 = P(y) + s.y + Math.round(REST.sink * a);
    const met = meets(s, s.parts, { deep: REST.line, rows: REST.reflectRows }), ws = [...met.line.values()];
    const yw = ws.length ? Math.round(ws.reduce((t, w) => t + w, 0) / ws.length) : Math.max(...s.px.map(p => p[1])) + 1;
    return { a, s, w: Math.max(...s.px.map(p => p[0])) + 1, x0, y0, met, yw: y0 + yw };
  };
  /** Thing `o` drawn at (x, y) as far into the water as it has come. The bag's last row is the shadow it stands on. */
  const floating = (o, x, y, seed, lie) => {
    const st = still(o, 0, 0, seed, lie), a = afloatAt(x, y);
    const s = o === BAG && a >= 1 ? { ...st, px: st.px.filter(p => p[1] < st.h - 1) } : st;
    return floatOf({ ...s, parts: [{ name: st.solid, upright: st.from, lie }] }, x, y, a);
  };
  const drawFloat = fl =>
    put(fl.a ? afloat(fl.s, fl.x0, fl.y0, fl.met, water) : fl.s.px.map(([a, b, c]) => [fl.x0 + a, fl.y0 + b, c]), 0, 0);
  const thing = (o, x, y, seed, lie) => drawFloat(floating(o, x, y, seed, lie));
  /** The drawings `look(kind)` makes for each kind of soaking that `SOAKED_LOOK[of]` has, by kind. */
  const soakedLooks = (of, look) => Object.fromEntries(Object.keys(SOAKED_LOOK[of]).map(k => [k, look(k)]));
  const SPONGE_LOOKS = soakedLooks('sponge', soakedSponge), CARDBOARD_LOOKS = soakedLooks('cardboard', soakedCardboard);
  // A soak goes in steps, so it draws a handful of drawings, each made once.
  const SOAK_STEPS = 16, partSoaked = new Map();
  const PART_SOAKED = { sponge: (kind, k) => soakedSponge(kind, undefined, undefined, k), cardboard: (kind, k) => soakedCardboard(kind, undefined, k) };
  const soaking = (of, kind, soak) => {
    const n = Math.round(soak * SOAK_STEPS), key = `${of}/${kind}/${n}`;
    if (!partSoaked.has(key)) partSoaked.set(key, PART_SOAKED[of](kind, n / SOAK_STEPS));
    return partSoaked.get(key);
  };
  /** What the cell nearest (x, y) holds that a thing on it soaks up, as `liquidOf` in stage.js says. */
  const liquidAt = (x, y) => { const cx = Math.round(x), cy = Math.round(y); return inGrid(board, cx, cy) ? liquidOf(cell(board, cx, cy)) : null; };
  /** Draws `px` as the solid `name`, its top-left `dx, dy` px into cell (x, y), `a` of the way into the water. */
  const floated = (name, px, dx, dy, x, y, a = afloatAt(x, y)) => drawFloat(floatOf({ px, x: dx, y: dy, parts: [{ name }] }, x, y, a));
  const upright = (name, spr, x, y) => floated(name, spr.px, Math.floor((C - spr.w) / 2), C - spr.h - 1, x, y);
  /** How far into the water `cells`, moved by (ox, oy), have come on average. */
  const spanAfloat = (cells, ox, oy) => cells.reduce((t, [x, y]) => t + afloatAt(x + ox, y + oy), 0) / cells.length;
  const placeholder = (x, y, label, w = 1, h = 1) => {
    const x0 = P(x) + 2, y0 = P(y) + 2, W = w * C - 4, H = h * C - 4;
    ctx.fillStyle = '#5b5560'; ctx.fillRect(x0, y0, W, H);
    ctx.fillStyle = '#c9c1cc';
    ctx.fillRect(x0, y0, W, 1); ctx.fillRect(x0, y0 + H - 1, W, 1); ctx.fillRect(x0, y0, 1, H); ctx.fillRect(x0 + W - 1, y0, 1, H);
    ctx.font = '7px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(label, x0 + W / 2, y0 + H / 2);
  };
  // The wheelie bin's drawings, rendered from its 3D model. Its pixels are two hex digits into the
  // palette, '..' for none.
  const decoded = new Map();
  const wheelieFrame = f => {
    if (!decoded.has(f)) decoded.set(f, hexPixels(f.rows, f.w, W.palette).map(([x, y, c]) => [f.x + x, f.y + y, c]));
    return decoded.get(f);
  };
  /** `rest` is the frame from which the pair marked `'shed'` goes down a grate, or null when it stays. */
  const drawLayers = (layers, f, along, rest = null) => {
    for (const [, px, shed] of layers(f, along).sort((a, b) => a[0] - b[0])) put(shed && rest !== null && f >= rest ? sunk(px, f - rest) : px, 0, 0);
  };
  /** `px` `f` frames after it came to rest on a grate. */
  const sunk = (px, f) => shrunk(px, 1 - onTwos(f) / SINK_FRAMES);
  /** The dump clip of tip clip `{ layers, end }`, whose contents come to rest at frame `rest`, for a
   *  container `along` of the way through its move. */
  const tipped = ({ layers, end }, rest, down, along) => ({
    end: down ? Math.max(end, evenEnd(rest + SINK_FRAMES)) : end,
    draw: f => drawLayers(layers, f, along, down ? rest : null),
  });
  /** One row per container kind once it has emptied. `sheds` is the kind that comes out of it, and
   *  `spentAtLanding` is set when that kind is spent as it lands. `draw(spec)` gives the clip, `{ end,
   *  draw(f), ground?(f) }`, drawn `f` screen frames from the start of its move. `down` is set when
   *  the contents land on a grate. */
  const DUMPS = {
    [CAN_EMPTY]: {
      sheds: BAG,
      draw: ({ container, from, to, shedTo, moveFrames, down }) => {
        const clip = tipClip({ dir: container.lie, from, to, bagTo: shedTo, moveFrames });
        return tipped(clip, clip.keys.rest, down, container.along);
      },
    },
    [JUG_EMPTY]: {
      sheds: SPLASH, spentAtLanding: true,
      draw: ({ container, from, to, shedTo: [wx, wy], moveFrames }) => {
        const { layers, ground, end } = pourClip({ dir: container.lie, from, to, wetAt: [wx, wy], moveFrames,
          wet: (x, y) => (x === wx && y === wy) || wet(x, y) });
        return { end, draw: f => drawLayers(layers, f, container.along), ground: f => put(ground(f) ?? [], 0, 0) };
      },
    },
    [BIN_EMPTY]: {
      sheds: TRASH,
      draw: ({ container, shed, from, to, shedTo, moveFrames, down }) => {
        const clip = boxClip({ dir: container.lie, from, to, pileAt: shedTo, seed: container.seed, pileSeed: shed.seed, moveFrames });
        return tipped(clip, clip.keys.last, down, container.along);
      },
    },
    [WHEELIE_EMPTY]: {
      sheds: BAG,
      draw: ({ container: c, shedTo: [bx, by], down }) => {
        const fs = W.dump[c.heading], rest = fs.length * 2, bag = moved(A.bag.px, ...at(A.bag, bx, by));
        const layers = f => [[P(c.y) + C, moved(wheelieFrame(fs[Math.min(fs.length - 1, Math.floor(f / 2))]), P(c.x), P(c.y))],
          ...(down && f >= rest ? [[(by + 1) * C, bag, 'shed']] : [])];
        return tipped({ layers, end: rest }, rest, down, c.along);
      },
    },
  };
  const rowOf = o => {
    if (!DUMPS[o]) throw new Error(`no dump for container kind ${o}`);
    return DUMPS[o];
  };
  const span = cells => {
    const xs = cells.map(c => c[0]), ys = cells.map(c => c[1]);
    return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs) + 1, h: Math.max(...ys) - Math.min(...ys) + 1 };
  };

  return {
    /** Sets the board the ground is read from. */
    setBoard(b) { board = b; },
    wall(x, y) { wallTile(ctx, x, y, C); },
    floor(x, y) {
      ctx.fillStyle = FLOOR; ctx.fillRect(P(x), P(y), C, C);
      ctx.fillStyle = SEAM; ctx.fillRect(P(x) + C - 1, P(y), 1, C); ctx.fillRect(P(x), P(y) + C - 1, C, 1);
    },
    water(x, y, filled, seed = 0, fill = 0) {
      this.floor(x, y);
      put(groundPx(x, y, filled || fill >= 1 ? 'filled' : 'water'), 0, 0);
    },
    grease(x, y) { this.floor(x, y); put(groundPx(x, y, 'grease'), 0, 0); },
    tar(x, y) { this.floor(x, y); put(groundPx(x, y, 'tar'), 0, 0); },
    /** `under`: what the glass lies in, 'water', 'filled', 'tar' or 'grease', or null for bare floor; by default the board's.
     *  `has(x, y)` says which cells hold the same. `look` is the look of the glass. */
    glass(x, y, under = groundOf(cell(board, x, y)), has = GROUND_HAS[under], look = glassLookOn(under)) {
      const ground = groundPx(x, y, under, has);
      this.floor(x, y); put(ground, 0, 0);
      put(glassCell(x, y, lane(GLASS), look, belowOf(ground)), P(x), P(y));
    },
    /** `under` is what lies under the sheet covering the cell: a key of `SOAKED_LOOK.cardboard`, `'glass'`, or null. */
    covered(x, y, under, soak = 1) {
      if (under === 'glass') this.glass(x, y); else this.floor(x, y);
      put((CARDBOARD_LOOKS[under] && soak < 1 ? soaking('cardboard', under, soak) : CARDBOARD_LOOKS[under] ?? CARDBOARD).px, P(x), P(y));
    },
    /** The `kind` slick on cell (x, y), `k` of it gone into the sponge there. `has(x, y)` says whether a cell holds the same slick. */
    drain(x, y, kind, k, has) { this.floor(x, y); put(drained(kind, x, y, has, k), 0, 0); },
    grate(x, y) { this.floor(x, y); put(GRATE.px, P(x), P(y)); },
    oneway(x, y, dir) { this.floor(x, y); put(ONEWAY[dir].px, P(x), P(y)); },
    /** `roll` is how far the shutter is up and the shimmer's frame. */
    exit(x, y, lit, dir, roll = { open: lit ? 1 : 0, frame: 0 }) { put(door(roll.open, roll.frame), P(x), P(y)); },

    /** `scraps` lie under the pile, in px on its cell. */
    trash(x, y, { seed = 0, k = 1, scraps = null } = {}) {
      const pile = pileLayout(T, seed, LAY);
      const pieces = k >= 1 ? pile.pieces : pile.pieces.slice(0, Math.round(pile.pieces.length * k));
      if (scraps) put(scraps, P(x), P(y));
      drawPile(ctx, T, { ...pile, pieces }, P(x), P(y), STYLE);
    },
    bag(x, y, k = 1) {
      if (k >= 1 && afloatAt(x, y)) thing(BAG, x, y);
      else if (k > 0) standing(k > 0.66 ? A.bag : k > 0.33 ? A.open : A.burst, x, y);
    },
    /** How many frames after a thing stops the water it stirred takes to go still. */
    wadeEnd: wakeEnd(),
    /** The path that `wake` reads for thing `o` on `at(f)`, which returns its cell `{ x, y }` `f` frames in. */
    wadePath(o, at, lie = null) { return f => { const { x, y } = at(f); return { ...floating(o, x, y, 1, lie), fx: x * C, fy: y * C }; }; },
    /** The water thing `o` stirs `t` frames along the path `at(f)`, which returns its cell `{ x, y }` `f`
     *  frames in, with `draw()` drawing the thing between the water and the drops over it. */
    wade(o, at, t, draw, lie = null, seed = 0) {
      const b = wake({ path: this.wadePath(o, at, lie), t, open: water.open, seed });
      put(b.under, 0, 0);
      draw();
      put(b.over, 0, 0);
    },
    can(x, y, full, lie = null) { thing(full ? CAN_FULL : CAN_EMPTY, x, y, 1, lie); },
    recycleBin(x, y, full, lie = null) { thing(full ? BIN : BIN_EMPTY, x, y, 1, lie); },
    jug(x, y, full = true, lie = null) { thing(full ? JUG : JUG_EMPTY, x, y, 1, lie); },
    wheelie(x, y, full) { floated('wheelie', wheelieFrame(full ? W.full : W.empty), 0, 0, x, y); },
    /** `o`'s dump row, for `out`, the stage spawn that came out of `o`. */
    shedFor(o, out) {
      const row = rowOf(o), kind = kindIn(out.lane, out.o, out.effect);
      if (row.sheds !== kind) throw new Error(`container kind ${o} sheds ${kind}, and its dump takes ${row.sheds}`);
      return row;
    },
    /** The clip of `o`'s dump for `spec`. */
    dump(o, spec) { return rowOf(o).draw(spec); },
    /** The clip of a torn bag from `createBagRip`, each layer's `px` given as `paint()`. */
    rip(spec) {
      const clip = ripClip(spec);
      return { ...clip, layers: t => clip.layers(t).map(({ kind, foot, px }) => ({ kind, foot, paint: () => put(px, 0, 0) })) };
    },
    /** The clip of a pane breaking from `paneShatter`, each layer's `px` given as `paint()`, and
     *  `ground(f)` drawing the glass down over its cell's water, tar or grease, on a floor already drawn. */
    shatter(spec) {
      const [x, y] = spec.to, look = glassLookOn(groundOf(cell(board, x, y)));
      const clip = paneShatter({ ...spec, look });
      const ground = f => {
        const kind = groundOf(cell(board, x, y)), under = groundPx(x, y, kind);
        put(under, 0, 0);
        put(seenOver(clip.ground(f), belowOf(under), look), 0, 0);
      };
      return { end: clip.end, ground,
        layers: f => clip.layers(f).map(({ kind, foot, px }) => ({ kind, foot, paint: () => put(px, 0, 0) })) };
    },
    pane(x, y) { thing(PANE, x, y); },
    skateboard(cells, ox = 0, oy = 0) {
      const s = span(cells), b = SKATEBOARD[s.w > 1 ? 'x' : 'y'];
      floated(s.w > 1 ? 'skateboard' : 'skateboardUp', b.px, Math.floor((s.w * C - b.w) / 2), Math.floor((s.h * C - b.h) / 2), s.x + ox, s.y + oy, spanAfloat(cells, ox, oy));
    },
    furniture(cells, ox = 0, oy = 0) {
      const s = span(cells);
      const v = s.w === 2 && s.h === 1 ? COUCH.front : s.w === 1 && s.h === 2 ? COUCH.left : null;
      if (v) floated(s.w > 1 ? 'couch' : 'couchUp', v.px, Math.floor((s.w * C - v.w) / 2), s.h * C - v.h - 1, s.x + ox, s.y + oy, spanAfloat(cells, ox, oy));
      else placeholder(s.x + ox, s.y + oy, 'couch', s.w, s.h);
    },
    raccoon(x, y, heading = 'd') { standing(SIT[heading], x, y); },
    /** Draws the raccoon mid-press: `seg` toward `dir` from cell (x, y). `stay`: he ends on the cell he
     *  started from. `over` draws only the parts that go in front of what he pushes. */
    pressing(seg, dir, x, y, { stay = false, over = false } = {}) {
      const p = place(stay && seg.f.dx > 0 ? { f: { ...seg.f, dx: 0 } } : seg, dir, x, y);
      put(over ? p.over : p.px, p.x, p.y);
    },
    /** A lone splash has no look of its own: the clip of the pour draws the whole spray. */
    splash() {},

    /** `soaked` is what it soaked up last: a key of `SOAKED_LOOK.sponge`, or null. `soak` is how far a sponge that is soaking has gone, 0 to 1. */
    sponge(x, y, soaked = null, soak = 1) {
      const kind = liquidAt(x, y) ?? soaked;
      const s = kind && soak < 1 ? soaking('sponge', kind, soak) : SPONGE_LOOKS[kind] ?? SPONGE;
      const [ox, oy] = spongeAt(s);
      put(s.px, P(x) + ox, P(y) + oy);
    },
    /** `soak` is how far a sheet that is soaking has gone, 0 to 1. */
    cardboard(x, y, soaked = null, soak = 1) {
      const kind = liquidAt(x, y) ?? soaked;
      put((kind && soak < 1 ? soaking('cardboard', kind, soak) : CARDBOARD_LOOKS[kind] ?? CARDBOARD).px, P(x), P(y));
    },
    tyre(x, y, horizontal) { upright(horizontal ? 'tyreH' : 'tyreV', TYRE[horizontal ? 'H' : 'V'], x, y); },
    chair(x, y) { upright('chair', CHAIR, x, y); },
    broom(x, y) { upright('broom', BROOM, x, y); },
    magnet(x, y, face, left) { upright('magnet', MAGNET[left][face], x, y); },
    /** `out` is how far the drawer is out: 0 shut, 1 fully out. */
    cabinet(x, y, face, out) {
      const s = drawerSprite(face, out), up = s.raised?.at;
      const parts = up ? [{ name: 'cabinet', at: s.px.flatMap((_, i) => (up.has(i) ? [] : [i])) }, { name: 'drawer', at: [...up], base: s.raised.lift }]
        : [{ name: 'cabinet' }];
      drawFloat(floatOf({ ...s, x: Math.floor(C / 2) - s.ax, y: C - s.foot - 2, parts }, x, y, afloatAt(x, y)));
    },
    // The open cabinet's drawing carries its drawer.
    drawer() {},
    bicycle(cells, ox = 0, oy = 0) {
      const s = span(cells);
      const b = s.h > 1 ? BIKE.up : BIKE.side;
      floated(s.h > 1 ? 'bicycleUp' : 'bicycle', b.px, Math.floor((s.w * C - b.w) / 2), s.h * C - b.h - 1, s.x + ox, s.y + oy, spanAfloat(cells, ox, oy));
    },
    rug(cells, ox = 0, oy = 0) {
      const s = span(cells), x = s.x + ox, y = s.y + oy, across = s.w > s.h;
      const k = ((Math.round((across ? y : x) * 4) % TURNS) + TURNS) % TURNS;
      const d = RUG[across ? 'across' : 'up'][k];
      floated(across ? 'rug' : 'rugUp', d.px, Math.floor(s.w * C / 2) - d.ax, Math.floor(s.h * C / 2) - d.ay, x, y, spanAfloat(cells, ox, oy));
    },
    hold(x0, y0, x1, y1) {
      ctx.fillStyle = '#d6d3b0';
      const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * C;
      for (let i = 0; i <= n; i += 2) ctx.fillRect(P(x0 + 0.5 + (x1 - x0) * i / n), P(y0 + 0.5 + (y1 - y0) * i / n), 1, 1);
    },
    grip(x, y) { ctx.fillStyle = '#ffcf00'; ctx.fillRect(P(x + 0.5) - 1, P(y + 0.5) - 1, 3, 3); },
  };
}
