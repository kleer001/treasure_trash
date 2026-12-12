fresh

## Summary

**`main` is pushed and the working tree is clean.** The whole-codebase review and its
refactors are committed: the `src/main.js` split, the dead-code removal, the tools' pack gates and
the review skill (`.claude/skills/codebase-review`). The last work was the refusal mark: it fades
in and away, its look and timing live in `src/art/refusal.js`, and `art/bench/refusal.html` tunes
it.

## Todos

Origins checked through #0 (never)

No open todos.

## Context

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

Nothing is in progress. Ask the owner which open question to take, or take new work.

/home/menser/Dropbox/ai/code/treasure_trash
