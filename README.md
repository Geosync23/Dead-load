# Dead Load

A demolition physics toy that runs in the browser. Pick a building, take out its supports, and watch the load move until something gives.

The load on every joint of the structure is solved live. Damage builds up under sustained stress, so a weakened building can creak for a while before it falls. Rubble, furniture, rebar and bent steel stay where they land.

- 21 buildings, from a corner house to an 88 m steel tower; most of them in three materials
- Sledgehammer, C4 with patterns and timed groups, wrecking ball, cannon, cutter, thermal lance, winch, drop weight, earthquake, and a giant bucket of water
- A neighbourhood that can be destroyed as well
- Load view, exact replays, save slots, and a physics lab with 56 dials

## Run it

```
npm install      # only needed to rebuild the simulation worker
npm start        # http://localhost:8080
```

There is no build step for the page itself. After changing anything in `src/sim` or `src/shared`, run `npm run worker` to rebuild `vendor/sim-worker.js`.

## Documentation

| | |
| --- | --- |
| [Handoff](docs/HANDOFF.md) | Current state, open questions, change log |
| [Design](docs/DESIGN.md) | Goals, decisions and their reasons, game mode ideas |
| [Architecture](docs/ARCHITECTURE.md) | Threads, data layouts, messages and commands |
| [Simulation](docs/SIMULATION.md) | Load solver, damage, steel, rubble, water, repeatability |
| [Renderer and interface](docs/RENDER-UI.md) | Graphics, effects, sound, HUD, gestures |
| [Buildings](docs/BUILDINGS.md) | The list, materials, how to add one |
| [Physics dials](docs/PHYSICS-DIALS.md) | Every tunable value |
| [Testing](docs/TESTING.md) | Checks and how to read them |
| [Publishing](docs/PUBLISHING.md) | Play link, hosting limits, Android plans |

[CLAUDE.md](CLAUDE.md) is the short working guide for AI coding sessions.

## Third party

three.js (MIT) and Rapier (Apache-2.0) are bundled in `vendor`; licences are in `vendor/licenses`.
