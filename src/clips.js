// The clips that play over a move in the pixel art: a container's dump, a bag's tear, a pane's
// shatter, the water a thing stirs on its way into the water, a cabinet's drawer, and a soak. A clip starts when the rules report
// its step, takes the sprites it draws so they wait under it, and ends when its drawing does. Nothing here touches the
// page: the sprite set, the stage, the clock and the frame length come in at the boundary.
import { BAG, TRASH, PANE, SPONGE, DIRS, inGrid, cell, restsOn, spanRestsOn, isGlass, cabinetFace, isCabinetOpen } from './rules.js';
import { shedOf, dressPiles, liquidOf, beatCells } from './stage.js';
import { SOAK, soakAt } from './art/soaked.js';
import { moveStart } from './art/press.js';
import { onTwos, keyAt } from './art/timing.js';
import { DRAWER, drawerEnd } from './art/cabinet.js';
import { PIXEL_CELL } from './pixel.js';

const RIP_BAND = { pile: 0.02, shadow: 0.0205, air: 0.021, bag: 0.04, pane: 0.04 };
/** A tear's or a break's layer's place in the sort, as the row of cells its foot is on and a band in that row. */
const ripFoot = ({ kind, foot }) => {
  const row = Math.ceil(foot / PIXEL_CELL) - 1;
  return row + RIP_BAND[kind] + (kind === 'air' ? 0.004 * (foot / PIXEL_CELL - row) : 0);
};

/**
 * `pixel` is whether the pixel art is on, the only mode with clips. `art` is its sprite set,
 * `stage()` the stage standing now, `clock()` the clock in ms, `since(t0)` the time since `t0` as
 * the drawings count it, and `frame` the length of one 60 Hz frame in ms.
 */
export function createClips({ pixel, art, stage, clock, since, frame }) {
  let dumps = [], rips = [], breaks = [], floats = [], drawers = [], soaks = [];
  const sprites = () => stage().sprites;

  const frameOf = c => Math.round(since(c.t0) / frame);
  const ripAt = r => { const g = Math.floor(since(r.t0) / frame); return onTwos(g) - r.move; };
  const stillAt = (sp, [x, y]) => sprites().includes(sp) && sp.tx === x && sp.ty === y;
  const dumpLive = d => since(d.t0) < d.end * frame && stillAt(d.container, d.at);
  const ripLive = r => ripAt(r) < r.clip.end && (!r.piles || r.piles.every((sp, i) => stillAt(sp, r.cells[i])));
  const floatLive = fl => frameOf(fl) < fl.tin + art.wadeEnd && stillAt(fl.sp, fl.at);
  const drawerLive = d => frameOf(d) < d.end && stillAt(d.sp, d.rest);
  const soakOn = s => soakAt(s.len, frameOf(s));
  // A sheet's soak outlives its sprite, which the cell takes over. A sponge's ends when it moves on.
  const soakLive = s => since(s.t0) < s.len * frame && (s.of === 'cardboard' || stillAt(s.sp, s.at));

  // The clip draws what the container shed as well, so that sprite waits under it.
  function noteDump(step, frames) {
    for (const m of step.moved) {
      if (m.o === m.becomes) continue;
      const out = shedOf(step, m);
      if (!out) continue;
      const row = art.shedFor(m.becomes, out);
      const [x, y] = restsOn(m), [bx, by] = out.cells[0];
      const container = sprites().find(sp => sp.kind === m.becomes && sp.tx === x && sp.ty === y);
      const shed = sprites().find(sp => sp.kind === row.sheds && sp.tx === bx && sp.ty === by
        && !sp.dying && (row.spentAtLanding || !sp.spent || sp.falls));
      const clip = container && shed
        && art.dump(m.becomes, { container, shed, from: m.cells[0], to: [x, y], shedTo: [bx, by], moveFrames: frames, down: !!shed.falls });
      if (clip) dumps.push({ container, shed, at: [x, y], shedTo: [bx, by], t0: clock(), ...clip });
    }
  }

  /** The share of the beat of `step` that passes before a thing it moves comes to rest on `at`; 0 when none does. */
  const arrival = (step, [x, y]) => {
    const m = step.moved.find(e => spanRestsOn(e).some(p => p[0] === x && p[1] === y));
    return m ? ((m.wait ?? 0) + Math.abs(m.dx) + Math.abs(m.dy)) / beatCells(step) : 0;
  };

  // The clip draws the pane and the glass it breaks into, and lays their ground while it plays.
  function noteBreak(step, after, frames) {
    for (const gone of step.gone.filter(g => g.o === PANE)) {
      const [fx, fy] = gone.cells[0];
      const out = step.spawned.find(e => e.blow && e.from[0] === fx && e.from[1] === fy);
      if (!out || !isGlass(cell(after, ...out.cells[0]))) continue;
      const [tx, ty] = out.cells[0], [bx, by] = out.blow;
      const dir = Object.keys(DIRS).find(d => DIRS[d][0] === bx && DIRS[d][1] === by);
      breaks.push({ pane: sprites().find(sp => sp.handle === gone.handle), at: [tx, ty],
        t0: clock() + arrival(step, [fx - bx, fy - by]) * frames * frame,
        ...art.shatter({ dir, from: [fx, fy], to: [tx, ty], has: (x, y) => inGrid(after, x, y) && isGlass(cell(after, x, y)) }) });
    }
  }

  function noteFloat(step, after, frames) {
    for (const m of step.moved) {
      if (m.o !== m.becomes) continue;
      const [x, y] = restsOn(m), c = cell(after, x, y);
      if (!c.water || c.bridge) continue;
      const thing = sprites().find(sp => sp.kind === m.o && sp.tx === x && sp.ty === y);
      if (thing) floats.push({ sp: thing, at: [x, y], t0: clock(), tin: frames, path: [] });
    }
  }

  // The clip draws the cabinet a step opens or shuts, and hides the drawings the step swaps for it.
  // A shut that moves the cabinet slides it on as the drawer goes in, at the pace of the shove that
  // moves it.
  function noteDrawer(step, frames) {
    const e = step.spawned.find(e => cabinetFace(e.o));
    const sp = e && sprites().find(s => s.handle === e.handle && !s.spent);
    if (!sp) return;
    const face = cabinetFace(e.o), f = DIRS[face], open = isCabinetOpen(e.o);
    // A cabinet that the step moves has the handle of where it went, so it answers to its piece id.
    const hide = step.gone.filter(g => cabinetFace(g.o)).map(g => sprites().find(s => s !== sp
      && (s.handle === g.handle || (g.ref !== null && s.spent && s.ref === g.ref))));
    const slides = !open && step.moved.some(m => cabinetFace(m.o) && (m.dx || m.dy));
    const at = open ? step.gone.find(g => cabinetFace(g.o)).cells[0] : e.cells[0];
    const knocked = open ? arrival(step, [at[0] - f[0], at[1] - f[1]]) : 0;
    const way = open ? 'open' : 'shut';
    const mover = slides ? hide.find(s => s && (s.tx !== s.ax || s.ty !== s.ay)) : null;
    drawers.push({ sp, hide, face, way, rest: [sp.tx, sp.ty], at, slide: slides ? f : [0, 0],
      shove: open || slides ? f : [-f[0], -f[1]], t0: clock() + knocked * frames * frame,
      mover, end: drawerEnd(DRAWER, way) });
  }

  function noteSoak(step, after, frames) {
    for (const sp of sprites().filter(s => s.covers && s.covering && !soaks.some(k => k.sp === s)))
      soaks.push({ of: 'cardboard', sp, at: [sp.tx, sp.ty], under: sp.under, t0: clock(), len: SOAK.cardboard });
    for (const m of step.moved.filter(m => m.o === SPONGE)) {
      const [x, y] = restsOn(m), sp = sprites().find(s => s.kind === SPONGE && s.tx === x && s.ty === y);
      const kind = sp?.soaking;
      if (!kind) continue;
      soaks.push({ of: 'sponge', sp, at: [x, y], kind, already: sp.soaked === kind, drains: liquidOf(cell(after, x, y)) !== kind,
        has: (a, b) => (a === x && b === y) || (inGrid(after, a, b) && liquidOf(cell(after, a, b)) === kind),
        t0: clock() + frames * frame, len: SOAK.sponge });
    }
  }

  function drawDrawer(d) {
    const g = frameOf(d), k = DRAWER[d.way], j = keyAt(k.jolt, g) / PIXEL_CELL;
    const out = d.mover ? 1 - (sprites().includes(d.mover) ? d.mover.along ?? 0 : 1) : keyAt(k.out, g);
    art.cabinet(d.at[0] - d.slide[0] * out + d.shove[0] * j, d.at[1] - d.slide[1] * out + d.shove[1] * j, d.face, out);
  }

  // The water reads the thing's whole way in, so each frame keeps where the stage drew it. A frame
  // the screen skipped is put on the line between the frames drawn either side of it, or the speed
  // the water reads from it would jump.
  function wade(fl, own) {
    const f = frameOf(fl), path = fl.path;
    path[f] ??= { x: fl.sp.x, y: fl.sp.y };
    const at = g => {
      let i = Math.min(g, path.length - 1), j = g;
      while (i >= 0 && !path[i]) i--;
      while (j < path.length && !path[j]) j++;
      const a = path[i], b = path[j];
      if (!a || !b || i === j) return a ?? b;
      const u = (g - i) / (j - i);
      return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
    };
    art.wade(fl.sp.kind, at, f, own, fl.sp.lie, fl.sp.seed ?? 0);
  }

  // The piles take their seeds and scraps from the clip when the step lands.
  function landRip(step) {
    const r = rips.find(r => !r.piles && step.gone.some(g => g.handle === r.handle));
    if (!r) return;
    r.piles = dressPiles(stage(), r.handles, r.clip.piles);
  }

  return {
    /** `after` is the board once the step has landed. `frames` is how many screen frames its beat takes. */
    note(step, after, frames) {
      if (!pixel) return;
      noteDump(step, frames);
      noteBreak(step, after, frames);
      noteFloat(step, after, frames);
      noteDrawer(step, frames);
      noteSoak(step, after, frames);
      landRip(step);
    },

    /** A tear aimed `dir` by the press that began at `pose`. */
    startRip(dir, step, pose) {
      if (!pixel) return;
      const gone = step.gone.find(g => g.o === BAG), spawned = step.spawned.filter(e => e.o === TRASH);
      const bag = sprites().find(sp => sp.handle === gone.handle), cells = spawned.map(e => e.cells[0]);
      rips.push({ t0: pose.t0, move: moveStart(pose.segs), handle: gone.handle, bag, cells, handles: spawned.map(e => e.handle),
        piles: null, clip: art.rip({ dir, bag: gone.cells[0], seed: bag.seed, cells }) });
    },

    reset() { dumps = []; rips = []; breaks = []; floats = []; drawers = []; soaks = []; },

    prune() {
      dumps = dumps.filter(dumpLive);
      rips = rips.filter(ripLive);
      breaks = breaks.filter(b => frameOf(b) < b.end);
      floats = floats.filter(floatLive);
      drawers = drawers.filter(drawerLive);
      soaks = soaks.filter(soakLive);
    },

    /** Read after `prune`. Until then a finished clip still counts as live. */
    anyLive: () => !!(dumps.length || rips.length || breaks.length || floats.length || drawers.length || soaks.length),

    /** A thunk that draws the ground a live clip lays on cell (x, y), or null when none does. */
    groundOn(x, y) {
      const pour = dumps.find(d => d.ground && d.shedTo[0] === x && d.shedTo[1] === y);
      if (pour) return () => pour.ground(frameOf(pour));
      const broke = breaks.find(b => b.at[0] === x && b.at[1] === y);
      if (broke) return () => broke.ground(frameOf(broke));
      const s = soaks.find(s => s.at[0] === x && s.at[1] === y && since(s.t0) >= 0
        && (s.of === 'cardboard' ? !sprites().includes(s.sp) : s.drains));
      if (!s) return null;
      return s.of === 'cardboard' ? () => art.covered(x, y, s.under, soakOn(s)) : () => art.drain(x, y, s.kind, soakOn(s), s.has);
    },

    /** How far `sp`'s soak has gone, 0 to 1: 1 when it has none under way. */
    soakOf(sp) {
      const s = soaks.find(s => s.sp === sp);
      return s && !s.already ? soakOn(s) : 1;
    },

    /** Whether a live clip draws `sp`'s own sprite: a torn bag, its piles or a broken pane. */
    owns: sp => rips.some(r => r.bag === sp || r.piles?.includes(sp)) || breaks.some(b => b.pane === sp),

    /** Returns true when a live clip has `sp`, drawn or hidden, so the caller leaves it alone. `own()`
     *  draws `sp` as it is drawn with no clip. */
    paint(sp, own) {
      if (dumps.some(d => d.shed === sp)) return true;
      const dump = dumps.find(d => d.container === sp);
      if (dump) { dump.draw(frameOf(dump)); return true; }
      const fl = floats.find(fl => fl.sp === sp);
      if (fl) { wade(fl, own); return true; }
      const dr = drawers.find(d => d.sp === sp || d.hide.includes(sp));
      if (dr) { if (dr.sp === sp) drawDrawer(dr); return true; }
      return false;
    },

    /** Every live tear's and break's layers as `[foot, paint]`, tears first. */
    layers() {
      return [...rips.flatMap(r => r.clip.layers(ripAt(r))), ...breaks.flatMap(b => b.layers(frameOf(b)))]
        .map(l => [ripFoot(l), l.paint]);
    },
  };
}
