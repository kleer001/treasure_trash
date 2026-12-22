// Presentation and input only — the rules live in src/rules.js.
// ES modules need http://, so run ./run.sh rather than opening the file.
import { parseLevelPack, toGrid } from './format.js';
import { createProgress } from './progress.js';
import { installFocusReclaim } from './focus.js';
import { createDebugLog, createProbe } from './debug.js';
import { createCrow, createCrowMemory, TUNING } from './crow.js';
import { createCrowDebug } from './crowDebug.js';
import { createWatch } from './crowWatch.js';
import { createPlay, tell } from './play.js';
import { mulberry32 } from './rng.js';
import { createScreen, loadScreenArt } from './screen.js';
import { tracings } from './art/canTip.js';
import { createWipeTune } from './wipeTune.js';
import { createSound } from './sound.js';
import { createLostScan } from './lostScan.js';
import { createHud, pad } from './hud.js';
import { createPicker } from './picker.js';
import { createCrowPanel } from './crowPanel.js';
import { createWinWipe, WIPE } from './winWipe.js';
import { createLiveBoard } from './liveBoard.js';
import { stageFrom } from './stage.js';

// The pixel art is one canvas pixel to an art pixel, scaled up whole. `?plain` draws the placeholder shapes.
const PIXEL = !new URLSearchParams(location.search).has('plain');

const LEVELS = [];
// One entry per act: { label, from, to } as indices into LEVELS. The picker folds on it.
const ACT_OF = [];
const progress = createProgress(window.localStorage);
const sound = createSound(window.AudioContext || window.webkitAudioContext);
const hud = createHud(id => document.getElementById(id), progress);
// The play-by-play is null without `?debug`, and every call site is optional: the log is
// downstream of the game and may not be there at all.
const dbg = new URLSearchParams(location.search).has('debug')
  ? createDebugLog(document.getElementById('dbglog')) : null;
if(dbg){ document.getElementById('dbg').hidden = false; document.body.classList.add('debugging'); }
// The crow: `crow` says the lines, `watch` notices what he would say them about. Both are built
// once the packs have loaded, since what he notices depends on the running order.
let crow = null, watch = null, play = null;
let crowDbg = null;
const cv=document.getElementById('cv');
const board = await createLiveBoard({ cv, pixel: PIXEL, state: () => play.state, onFlash: () => sound.beep(false),
  look: () => ({ armed: play.armed, fan: LEVELS[play.cur].fan === true }),
  drawn: full => { paintHud(); if(full && PIXEL) present(); },
  overlay: {
    step: moving => {
      if(winWipe.step(moving) !== 'handover') return false;
      handOver(true);
      return true;
    },
    look: () => ({ leaving: winWipe.leaving(), leave: winWipe.live ? winWipe.style : null, wall: winWipe.live ? winWipe.drawWall : null }),
    live: () => winWipe.live,
    started: () => winWipe.started,
    cancel: () => winWipe.cancel(),
  },
});
const { clock, since, kick, render } = board;
const crowPanel = createCrowPanel({ pixel: PIXEL, clock, since, present: () => present(),
  els: { box: document.getElementById('crow'), veil: document.getElementById('veil'),
    face: document.getElementById('crowface'), line: document.getElementById('crowline') } });
const now = crowPanel.now;
let beat = false;      // this run set a new record for the room, and the win screen says so
let blocked = null;   // { cells, reason, dir }

let wipeSet = WIPE;
const winWipe = createWinWipe({ pixel: PIXEL, settings: () => wipeSet, room: () => play.cur, crow: () => crow, now,
  clock, since, chime: () => sound.chime(), kick });

const sendNote = note => fetch('/notes', { method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(note) }).then(r => { if(!r.ok) throw new Error(`HTTP ${r.status}`); });
if(new URLSearchParams(location.search).has('wipe'))
  wipeSet = createWipeTune(document.getElementById('wtune'), WIPE, {
    replay: () => { if(!play.won && !board.moving && !winWipe.live) winWipe.start(true); },
    snap: () => ({ level: LEVELS[play.cur].id, room: play.cur, last: winWipe.last }),
    send: sendNote,
  });

function handOver(keep = false){
  const w = winWipe.detach();
  if(play.cur < LEVELS.length - 1) load(play.cur + 1); else render();
  // Drawn again before the frame is shown: the load drew the new room with no wall over it.
  if(keep && w){
    winWipe.attach(w);
    render(); kick();
  }
}
// ---- input ----
function act(dir){
  sound.unlock();
  if(play.won){ handOver(); return; }
  if(winWipe.live){ winWipe.cancel(); render(); }
  const res = board.press(dir, moving => play.press(dir, moving));
  const r = res.r;
  if(res.kind === 'refused'){
    dbg?.refused(dir, r);
    dbg?.decor(play.decor);
    blocked = { cells:r.blame, reason:r.reason, dir };
  }
  else if(res.kind === 'armed'){ blocked = null; sound.beep(true); }
  else if(res.kind === 'moved'){
    dbg?.action(play.moves, dir, res.prev.rac, r);
    dbg?.decor(play.decor);
    blocked = null;
    if(play.won){ beat = res.beat; winWipe.start(); dbg?.note(`won in ${play.moves}`); }
    readLost();
  }
  render();
  tell(watch, now(), res);
}
function undo(){
  const res = board.undo(() => play.undo());
  if(res.kind === 'none') return;
  blocked=null;
  readLost(); render(); dbg?.note(`undo -> ${play.moves}`);
  tell(watch, now(), res);
}
function restart(){ load(play.cur, true); }
function load(i, again = false){
  board.clear();
  const res = play.load(i, again);
  blocked=null; beat=false;
  lostScan.start(play.state);
  dbg?.note(`-- ${pad(LEVELS[play.cur].id)} ${LEVELS[play.cur].name ?? ''} --`);
  board.rest(play.cur + 1, play.decor); render();
  tell(watch, now(), res);
}

// The verdict is wanted once per room, and every move after it is a lookup, so it runs on idle
// time rather than competing with the arrow key. `requestIdleCallback` reports the idle time left.
// The timeout stops a page that is never idle from never answering at all.
const askIdle = window.requestIdleCallback
  ? cb => requestIdleCallback(cb, { timeout: 400 })
  : cb => requestAnimationFrame(() => cb({ timeRemaining: () => 6 }));
const dropIdle = window.cancelIdleCallback
  ? h => cancelIdleCallback(h)
  : h => cancelAnimationFrame(h);
const lostScan = createLostScan({ askIdle, dropIdle, onVerdict: dead => {
  readLost(); render();
  watch.scanned(now(), dead);
} });
const readLost = () => lostScan.check(play.state, play.won);

// ---- render ----
// In the pixel art the room is drawn off screen, and the screen frames it.
const screenCv = document.getElementById('screen');
const screen = PIXEL ? createScreen({ canvas: screenCv, art: await loadScreenArt(new URL('./art/', import.meta.url)), C: board.cs }) : null;
// Where the screen may go: the page's width, and the window's height below the screen's top edge.
const screenSpace = () => ({ w: document.documentElement.clientWidth,
  h: innerHeight - (screenCv.getBoundingClientRect().top + scrollY), dpr: devicePixelRatio });
let space = null;
if(PIXEL){ document.body.classList.add('pixel'); space = screenSpace(); addEventListener('resize', () => { space = screenSpace(); kick(); }); }
if(PIXEL) for(const job of tracings()) askIdle(job);

function paintHud(){
  hud.paint({ level: LEVELS[play.cur], state: play.state, moves: play.moves, won: play.won, armed: play.armed,
    busy: board.busy, blocked, beat, lost: lostScan.lost });
}

function present(){
  const L = LEVELS[play.cur];
  screen.paint({ room: cv, cols: play.state.cols, rows: play.state.rows, space, left: `${pad(L.id)}  ${L.name ?? ''}`, right: `Moves ${play.moves}  Par ${L.par}`,
    ...crowPanel.screenView(),
    wall: winWipe.live ? (c, w, h) => winWipe.drawWall(c, { w, h }) : null });
}

// ---- wire up ----
const KEY={ArrowUp:'u',ArrowDown:'d',ArrowLeft:'l',ArrowRight:'r',
  w:'u',s:'d',a:'l',d:'r',W:'u',S:'d',A:'l',D:'r'};
// The itch embed runs in an iframe on another origin, and its fullscreen button leaves focus on
// the parent document — `keydown` simply stops arriving. Clicking back in normally heals it, but
// focusing the frame is the default action of the very press this game cancels.
installFocusReclaim(window);

// The listeners go on before the art and the crow have loaded; until then a key has nothing to act on.
addEventListener('keydown',e=>{
  if(!play || e.ctrlKey || e.altKey || e.metaKey || e.target.closest?.('input,textarea')) return;
  if(picker.isOpen()){
    if(e.key==='Escape'){ e.preventDefault(); picker.close(); }
    return;
  }
  const skipKey = e.key==='Escape'||e.key===' '||e.key==='Enter';
  if(crowPanel.speaking){ if(skipKey || e.key in KEY) e.preventDefault(); if(skipKey) crow.press(now()); return; }
  if(e.key in KEY){ e.preventDefault(); act(KEY[e.key]); }
  else if(skipKey){ e.preventDefault(); watch.key(now()); crow.press(now()); }
  else if(e.key==='u'||e.key==='U'){ undo(); }
  else if(e.key==='r'||e.key==='R'){ restart(); }
  else if(e.key==='<'){ load(play.cur-1); }
  else if(e.key==='>'){ load(play.cur+1); }
});
// One delegated listener for every button under the board, so the layout is markup-only.
const MOVEACT={up:'u',down:'d',left:'l',right:'r'};
document.getElementById('controls').addEventListener('click',e=>{
  const btn=e.target.closest('[data-act]'); if(!play || !btn || crowPanel.speaking) return;
  const a=btn.dataset.act;
  if(a in MOVEACT){ act(MOVEACT[a]); }
  else if(a==='undo')undo(); else if(a==='restart')restart();
  else if(a==='next')load(play.cur+1); else if(a==='prev')load(play.cur-1);
});

// `?acts=` names the packs to load, comma-separated. A scratch pack loads the same way, so a new
// piece runs in the real game before it belongs in an act.
const ACTS = new URLSearchParams(location.search).get('acts')?.split(',') ?? ['act1.tt', 'act2.tt'];
// The pack names itself. The file name is the fallback, so a pack with no `:pack` line still gets
// a heading rather than an empty one. The label is short enough to sit on one line beside the
// room range.
const actLabel = (name, file) =>
  (name ?? '').split('—').pop().replace(/\s*\(.*\)\s*$/, '').trim()
  || file.replace(/\.tt$/, '');
async function loadAsset(path, as){
  // Resolved against this module, not the document: on a project Pages site the page sits a
  // directory down, so a document-relative '../' climbs out of the deployment entirely.
  const res = await fetch(new URL(`../${path}`, import.meta.url));
  if(!res.ok) throw new Error(`cannot load ${path} (${res.status}) — serve with ./run.sh`);
  return as === 'bytes' ? res.arrayBuffer() : res.text();
}
for(const act of ACTS){
  const pack = parseLevelPack(await loadAsset(`levels/${act}`));
  const from = LEVELS.length;
  LEVELS.push(...pack.levels);
  ACT_OF.push({ label: actLabel(pack.meta.pack, act), from, to: LEVELS.length - 1 });
}
sound.setChime(await loadAsset('sfx/win-chime.mp3', 'bytes'));
{
  const memory = createCrowMemory(window.localStorage);
  // Which variant he picks is cosmetic, so it may differ from one sitting to the next.
  const rng = mulberry32(Date.now());
  const events = JSON.parse(await loadAsset('dialogue/crow.json'));
  crowDbg = dbg && createCrowDebug(document.getElementById('cdbg'), { events, tuning: TUNING,
    snap: () => ({ query: location.search, level: LEVELS[play.cur].id, room: play.cur, moves: play.moves, won: play.won, armed: play.armed, path: play.path,
      board: toGrid(play.state) }),
    send: sendNote });
  crow = createCrow({ events, rng, memory,
    onLog: r => { if(r.type === 'say') dbg?.note(`crow ${r.key}`); crowDbg?.note(r); } });
  watch = createWatch({ crow, levels: LEVELS, acts: ACT_OF, progress, memory, rng });
  play = createPlay({ levels: LEVELS, progress });
}
const $ = id => document.getElementById(id);
const picker = createPicker({
  els: { grid: $('lvlgrid'), sheet: $('sheet'), button: $('picker'), close: $('pickclose') },
  levels: LEVELS, acts: ACT_OF, progress, current: () => play.cur, choose: i => load(i),
});

// The probe reaches the game through questions, not variables: it must not be able to build a
// reference stage on a seed the game did not use, or read a board mid-animation and call the
// difference a fault. It is built after boot, since `idle` reads the clips.
if(dbg) window.__tt = createProbe({
  stage: () => board.stage,
  refStage: () => stageFrom(play.state, play.cur + 1, play.decor),
  decor: () => play.decor,
  grid: () => toGrid(play.state),
  idle: () => !board.animating(),
  level: () => LEVELS[play.cur].id,
  moves: () => play.moves,
  won: () => play.won,
  armed: () => play.armed,
  mute: v => sound.mute(v),
  hold: board.hold,
  run: board.run,
  step: (n = 1) => board.step(n),
});
load(0);
crowPanel.start({ crow, watch, debug: crowDbg, state: () => play.state });
