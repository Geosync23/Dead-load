# Dead Load

A demolition physics toy that runs in the browser. Pick a concrete building, take out its supports, and watch the load move until something gives.

The load on every bond in the structure is solved live. Damage builds up under sustained stress, so a weakened building can creak for a while before it falls. Rubble, furniture and rebar stay where they land.

## Run it

```
npm install      # only needed to rebuild the simulation worker
npm start        # http://localhost:8080
```

There is no build step for the page itself. After changing anything in `src/sim`, run `npm run worker` to rebuild `vendor/sim-worker.js`.

## Layout

| Path | What it holds |
| --- | --- |
| `src/sim` | Structural solver, fracture, rigid bodies (Rapier), tools, buildings. Runs in a Web Worker |
| `src/render` | three.js renderer, city, materials, camera, rebar strands |
| `src/fx`, `src/audio` | Dust, glass, sparks and synthesised sound |
| `src/ui` | HUD, touch input, C4 planning |
| `src/main.js` | Connects simulation, renderer and UI |
| `docs` | Internal interfaces between those parts |
| `test` | Node and Playwright checks, for example `node test/fuzz.mjs gate med` |

The browser checks expect Playwright with Chromium to be installed.

## Third party

three.js (MIT) and Rapier (Apache-2.0) are bundled in `vendor`; licences are in `vendor/licenses`.
