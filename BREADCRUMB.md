fresh

## Summary

**`main` is pushed and the working tree is clean.** The whole-codebase review and its
refactors are committed: the `src/main.js` split, the dead-code removal, the tools' pack gates and
the review skill (`.claude/skills/codebase-review`). The last work: the refusal mark fades in and
away (`src/art/refusal.js`, tuned on `art/bench/refusal.html`), and a third sandbox room, S3, has
one bay for each case of a hit into a touching line of rolling things.

## Todos

Origins checked through #0 (never)

### Sequential

- [ ] #95 (asked 2026-12-11: "we need to finalize the rules and whatever that means") **Finalize
      the rules.** The first step is to agree what "final" means. Claude's draft, not yet the
      owner's:
      1. The owner plays every meeting and okays it: the three sandbox rooms
         (`index.html?acts=sandbox.tt`) and the matrix pack (`index.html?acts=matrix.tt`, written
         by `node tools/matrix.mjs --pack`).
      2. The open rule questions get answers. The audit of 2026-12-11 (chats and every
         breadcrumb version against `src/rules.js`; probes in `tmp/rules-audit/`) found these:
         - Code differs from the owner's words "Anything pushing the pane breaks it except the
           broom" (2026-12-10): (a) a thing shoved into a pane it touches is refused, and the
           pane stays whole; (b) a skateboard or barrow takes a pane aboard whole. Claude listed
           (b) as its own decision on 2026-12-10; the owner did not object.
         - Field "always on" (2026-12-10): a can on a skateboard at rest is outside the field.
           Claude's decision of 2026-12-10; the owner did not object.
         - "unless it was swept then it would just stick" (2026-11-06, a pane onto tar or
           grease): a swept pane slides over grease whole. The owner's note of 2026-12-10 on a
           swept bottle may override it.
         - "unheld metal only moves when something shoves it or when a magnet pulls it"
           (2026-09-28): a torn bag's spray moves a chair, and a chair is metal. Low confidence.
         - Never decided: a skateboard rolled into open water stops on it; two facing magnets
           hold each other; in T25 "Handed Along" (`levels/teach.tt`) the rug falls through two
           grates and no longer strikes the bicycle (`df194b2`).
         - Claude's observations: a full wheelie bin that a hit sets rolling never drops its
           bag; a pane broken into water, then filled with trash, still refuses the raccoon as
           glass.
      3. `node tools/landings.mjs` lists the landings the engine is never asked; each one is
         sorted into "cannot happen" or "needs an answer".
      4. The owner okays the rules and how they are implemented. Then the hold on level work
         lifts: the act rooms are walked again, and T25 and L60 get new declarations.
      **Owner:** what "final" means; this list is only a start.
- [ ] #96 (asked 2026-12-12: "I'd love to make a level editor for a human, a WYSIWYG style one that
      can be played and tested as its made") **Build the level editor.** The owner okayed the spec in
      § The level editor on 2026-12-12 and wants it built soon. It is a tangent, for the owner, for
      fun. The owner said yes to the spec, not yet to a start: ask before step 1.

## Context

### The level editor (#96, the spec)

A separate page, for the owner. What you see is the room, and you play it while you make it. The acts
still come from the search pipeline.

| Input | What happens |
|---|---|
| Drag a thing from the shelf to the board | A new one is set down. |
| Drag a thing on the board | It moves. A press takes the top thing of the cell. The empty half of a skateboard takes the board and its load. |
| Drag with Shift | It takes the skateboard or the barrow of that cell, with its load. |
| Drag a thing off the board | It is deleted. |
| Drop a thing where it does not fit | It goes back to where the drag began. |
| Click a thing, with no drag | It turns a quarter. A turn that does not fit does nothing. |
| Pick a paint, then press and drag | It lays wall, water, grease, tar or grate. A stroke that starts on the same paint wipes it. A second click on the paint puts the paint away. |
| + and − on each side of the board | A row or a column is added or removed on that side. |
| Arrow keys or WASD, at any time | He plays. |
| U | One step back, through moves and edits alike. A stroke is one step. |
| R | Back to the level. |
| Check Level | Green, red or Unknown at all times. It says nothing until it is clicked. |

- **The level** is the board as the last edit left it. The moves after that are a play. A drag works
  in the middle of a play too, and makes that board the level.
- **A thing is placed, not pushed** (owner: "as if it were swept into place"). It goes down whole, and
  nothing tips, breaks or soaks. `src/rules.js` decides what the ground takes, through the landing
  code that it has. What falls in a grate or fills water plays the game's animation.
- **Magnets pull as soon as an edit ends,** because the rules never leave a board with a pull not yet
  done. One U takes back the edit and the pull together.
- **On the shelf:** the raccoon and the exit, one of each on a board; every piece; broken glass and
  the one-way arrow as tiles. The couch is the two-cell couch, the one size that has art.
- **On the page:** the shelf, the paints, the board, undo, reset, Check Level, the list of named rooms
  with New and Delete, a note field and the save status. The art is the pixel art. A new room is
  8 × 8. There is no largest size.

**Check Level** judges the level, not the play.

| Button | When | What a click says |
|---|---|---|
| Green | The search found a win, or the owner won the level. | It can be won. |
| Red | There is no raccoon, or no exit. | Which one is missing. |
| Red | The search tried every position, and there is no win. | How much garbage is left at best, or that he cannot reach the exit. |
| Unknown | The search still runs, or it reached its limit. | Still looking, or: win it to prove it. |

A win by the owner is saved with the room as its keys. A load plays the keys through the rules, and the
button is green when they still win.

The answer is words only: no board is shown, and no par. The search goes to the position with the
least garbage first, then to the one where he is nearest to the garbage, or to the exit when none is
left. It stops at the first win. It runs in a worker, and an edit drops the search in progress. Its
limit is 2 million cells over all the positions that it holds, about one second.

Measured with `node tmp/level-editor/limit.mjs`: the 61 act rooms are all green, 0.3 s at worst; 52
act rooms, each after a losing move, are all red, 0.02 s at worst. Of 108 random rooms with a quarter
of the cells walls, 93 get an answer; with no walls, 54 of 108. The search in `src/solver.js` visits
every position, and it ran out of memory on the 26 × 19 sandbox room; this one wins that room in 49 ms
(`tmp/level-editor/greedy.mjs`).

**Where things go:**

| File | Job |
|---|---|
| `src/turns.js` (new) | One board and its history: press, undo, edit, reset. Comes out of `src/play.js`, which keeps the running order and the records. |
| `src/liveBoard.js` (new) | The running board: the clock, the ticker, the action playback, the rewind and the drawing of the room. Comes out of `src/main.js`. |
| `src/main.js` | What only the game has: the crow, the win wipe, the picker, the packs, the status line and the debug panel. |
| `src/place.js` (new) | Board in, board out: pick up, set down, turn, paint, resize. It knows no screen. |
| `src/rules.js` | Exports the code that `place.js` needs. No rule changes. |
| `src/solver.js` | The loop over the four presses, which `analyze` and `deadScan` both have, becomes one function. The new search is its third user. |
| `src/shelf.js` (new) | What is on the shelf, as a board. The painter draws it like any other board. |
| `src/winSearch.js` (new) | The search, and its worker file beside it. |
| `src/editor.js`, `level-editor.html` (new) | The page: pointer, keys, shelf, buttons, room list. |
| `run.sh` | `POST /rooms` writes or deletes one room in `levels/editor.json`. This machine only, as `/notes` is. |

- **A room is saved as its board, in JSON, not as `.tt`.** `.tt` has no way to write broken glass in
  water, or a barrow's hold on a piece. JSON keeps the board, and which way each thing lies.
- **The drawing keeps its look across an edit.** A stage built fresh deals the draw seeds again, so
  after an edit each thing keeps the seed that it had.
- **`stageFrom` mints the raccoon only when the board has him,** and the editor sends no key to the
  rules without him.

**Order of work.** Each step is one commit, and each needs the owner's yes.

1. **`refactor`: cut `src/main.js` and `src/play.js`.** The game must not change.
   `tests/play.test.js` and `tools/crowsim.mjs` run with no edit. The drawing snapshots are equal
   before and after. Headless on one small and one large room, the same keys give the same canvas
   pixels before and after on a held clock; the keys include a refusal, a tear, an undo, a restart and
   a win.
2. **`feat`: `src/place.js`,** with the exports from `src/rules.js`. One tiny board for each case in
   `tests/place.test.js`. `verify.mjs`, `conform.mjs` and `matrix.mjs` answer as before.
3. **`feat`: the page with drag, turn, paint, size, play, undo and reset.** A test fails for a piece
   that has no place on the shelf.
4. **`feat`: rooms that save themselves.** They come before Check Level, so that no room is lost while
   the owner tries the page.
5. **`feat`: Check Level.** `tests/deadscan.test.js` and `verify.mjs` answer as before.

**Done when,** in the browser:

- A room is built from an empty board, played, changed in the middle of the play, and won, with no
  reload. U goes back to the empty board, one step at a time.
- After every edit, the stage agrees with a stage built fresh from the board, and a drag changes the
  look of no thing that it did not touch.
- The button is green for a level that the owner has won and the search could not, after a
  reload too.
- A reload gives back every room, the open room and its note. A failed save shows on the page.

### The gates

`npm test`, `node tools/verify.mjs`, `node tools/conform.mjs`, `node tools/matrix.mjs`. A rules
change is also walked headless in the browser. Do not use meeting sweeps (`tools/sweep.mjs` with
`__tt.sweep`).

Known failures, reported and not fixed (rules before levels): `npm test` fails "every bench pack
still plays the solution it declares" on T25 "Handed Along"; `verify.mjs` fails L60's declared
shortest-solve count and trap count.

### Proof for a refactor of `src/rules.js` or the drawing

- Golden master: `bash tmp/d1/golden.sh <tree root> <label> 24 500` (about 7 minutes; delete the
  1.7 GB `.jsonl` after), then `node tmp/rq/gmdiff.mjs` on the changed rooms.
- Speed: `node tmp/d1/bench.mjs <tree root> 5 3000` on a quiet machine. Above about 3% slower is
  a defect.
- Drawing snapshots: `ROOT=<tree> node tmp/d3/snapshot.mjs <out>` (shell) and
  `ROOT=<tree> node tmp/d4/snapshot.mjs <out>` (art); `cmp` old against new.
- **Never put a copy of the tree under `tmp/`.** `verify.mjs` fails "the engine is defined once"
  on it.

### Headless checks

Node and Playwright Firefox (`/home/menser/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.js`),
never the Playwright MCP. The dev server is on port 8000. Route `**/notes` to 204. Open
`index.html?debug&pixel`, press Escape four times, then `__tt.goto`, `__tt.walk`, `__tt.grid`. A
room with `:arm on` needs two presses per shove.

### Governance

- **Commits and pushes are the owner's call.** Ask first, every time.
- **Every todo number in a reply carries a short description of the work.**
- **`CLAUDE.md` § NO PROSE IS EVER A RULE. NOTHING IS SHIPPED. Rules before levels.**
- **Do not mention `engine/` at all.**
- **Reviews and refactors cover `src/`, `tools/` and `tests/` only.**
- **The owner is still working out the base rules. All level work is suspended** (owner,
  2026-12-11).

### The pixel art

Target look: `art/reference/alley-gold.png`. Benches: `art/bench/`; tuned values are the defaults
in the `src/art/` files and `art/bench/trash/look.json`. Bench notes land in
`tmp/notes/notes.jsonl`. GPU work only 23:00–05:00.

## Next Step

Start #95 (finalize the rules): agree with the owner what "final" means before any work.

/home/menser/Dropbox/ai/code/treasure_trash
