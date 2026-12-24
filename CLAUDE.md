# Dead Load: working guide

Browser demolition game with a real structural load simulation. Plain ES modules, three.js, Rapier (WASM). No framework, no TypeScript, no bundler for the page.
Main target: a high-end Android phone, touch first, portrait and landscape. Desktop mouse works too.

**Read first when you are new or your context was compacted: `docs/HANDOFF.md`** (state, open work, decisions waiting for the owner). Then the doc for the area you touch:

| Doc | When |
| --- | --- |
| `docs/HANDOFF.md` | Always. Current state and next steps. Update it at the end of every piece of work |
| `docs/DESIGN.md` | Before changing how something looks, feels or behaves. Holds what the owner wants and has rejected |
| `docs/ARCHITECTURE.md` | Threads, data flow, message protocol, data layouts |
| `docs/SIMULATION.md` | Anything in `src/sim`: solver, fracture, steel, rubble, water, repeatability |
| `docs/RENDER-UI.md` | Anything in `src/render`, `src/fx`, `src/audio`, `src/ui` |
| `docs/BUILDINGS.md` | Adding or changing buildings, materials, the neighbourhood |
| `docs/PHYSICS-DIALS.md` | Every tunable number (generated from `src/shared/physics.js`) |
| `docs/TESTING.md` | What to run and how to read it |
| `docs/PUBLISHING.md` | The play link, the hosted page's limits, the later Android app |
| `docs/history/` | The original interface contracts v1 to v6. Background, may be outdated |

## Commands
```
npm install                 # esbuild for the worker bundle, only needed once
npm start                   # http://localhost:8080
npm run worker              # REQUIRED after any change in src/sim or src/shared
bash test/check.sh          # quick regression (about 4 minutes, in parts of a minute)
bash test/check.sh default  # only: did the default physics change?
npm run docs                # regenerate docs/PHYSICS-DIALS.md
```

## Rules that have bitten us
1. **Rebuild `vendor/sim-worker.js`** (`npm run worker`) after touching `src/sim` or `src/shared`. The hosted page runs the bundle, not the modules. Commit both.
2. **Raise `SIM_BUILD`** in `src/sim/tape.js` whenever simulation results can change. Replays are command logs, so the game must know they may drift.
3. **The simulation must stay deterministic.** Use `this.rnd()`, never `Math.random` or time. `detmath.js` replaces trigonometry with exact versions; keep its import first in `sim.js`. Adding or removing one `rnd()` call changes every later result.
4. **"Default" is what the owner plays.** Change its physics only when asked. `test/check.sh default` compares bit for bit with `test/finger.expected.txt`; refresh that file only for an intended change.
5. **Concrete keeps one even colour.** No tint from stress, damage, soot or movement outside the load view. Damage shows as thin connected cracks only.
6. **Names in `ui.js` are one big scope.** A helper once shadowed the `onBuilding` callback and silently broke the building switcher. Run `test/switch.mjs` after UI work.
7. **Measure before and after.** Collapses are chaotic: one run proves nothing. Average several directions or seeds before claiming a change.
8. **Look at it.** Numbers have passed while the picture was wrong. Take a screenshot of the real game for anything visible.
9. A slower device does not stutter, the game goes into slow motion (`Loop.tick`). "It falls slowly" can mean the physics or the frame budget.

## Conventions
- Metres, kilograms, seconds. Y up, ground at y = 0, building centred on the origin, target plot within about +-16 m.
- `src/sim` is dense on purpose (hot loops, typed arrays). Match the style around you; comment why, not what.
- User-visible text: short, plain, dry humour in the building blurbs.
- This repository is public. No personal data, no private links beyond what is already here, no secrets.
- Commit straight to `main` unless told otherwise. No pull request unless asked.
