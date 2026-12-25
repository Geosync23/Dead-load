# Architecture

```
 main thread                                              worker
 -----------                                              ------
 ui/ui.js  --commands {c:...}-->  sim/host.js  =======>   sim/worker.js -> sim/loop.js -> sim/sim.js
 session.js (replay, save)                                 pacing, tapes     struct.js  load solver
      ^                                                                      vendor/rapier.js  rigid bodies
      |                                                                      water, gear, c4, lab, neighbours
 main.js  <------ 'built' once, then a 'frame' per step ==================
   | interpolates poses to the display rate
   +--> render/world.js   +--> fx/fx.js   +--> audio/audio.js   +--> ui
```

- **The simulation is authoritative** for physics, structure and picking. The main thread only draws and collects input.
- `sim/host.js` tries a module worker, then the bundled copy `vendor/sim-worker.js` from a blob (needed in sandboxed frames without an origin), then the main thread. If a worker dies or does not answer `init`, it starts a new one and asks again.
- `sim/loop.js` paces fixed steps of 1/60 s. If the device cannot keep up it drops time: the game plays in slow motion. It also records and plays tapes.
- `src/main.js` blends the last two snapshots. A piece that just broke off starts from its parent's pose on screen (`births`).
- `window.__game` exposes `{session, platform, world, host, fx, audio, ui, stats, start}` for tests and debugging.

## Folders
| Path | Content |
| --- | --- |
| `src/sim` | Simulation. See `SIMULATION.md` |
| `src/shared` | Pure data used on both sides: `physics.js` (dials, presets), `hood.js` (neighbourhood) |
| `src/render` | three.js renderer, city, materials, camera |
| `src/fx`, `src/audio` | Dust, smoke, glass shards, sparks; synthesised sound |
| `src/ui` | HUD, input, C4 planning, lab, saves, player |
| `vendor` | three.js r188, Rapier 0.21 (SIMD build, WASM embedded), the bundled worker, licences |
| `test` | Node and Playwright checks |

## The core trick: rest space and body slots
Every vertex is stored where it was **built** (rest space). A chunk belongs to a body *slot*; `world = q(slot) * (rest + sag) + t(slot)`. Slot 0 is whatever still stands (identity). Breaking off only changes a chunk's slot number, so nothing jumps, patterns stay continuous across cracks, and the renderer keeps one append-only geometry.

Limits (`src/sim/const.js`): 2048 slots, 12288 chunks, 600000 vertices.

Two float textures drive all building shaders:
- `bodyTex`, 2 texels per slot: `[qx,qy,qz,qw] [tx,ty,tz,0]`
- `chunkTex`, 2 texels per chunk: `[slot, util, damage, flag] [sagx,sagy,sagz, scorch]`
  - `flag` 1 visible, 0 gone, 2 split into newer chunks but its attached decor stays and follows its heir
  - `util` 0 to about 1.5, 1 = failing. `scorch` 0..1 soot, 1..2 heat (glowing)

Geometry batch: `{pos f32x3, nrm i8x3, mat u8, cid u16, idx u32}`, flat shaded. Material ids are `MAT` in `const.js` (0 raw fracture, 1 exterior, 2 interior, 3 floor, 4 roof, 5 core concrete, 6 accent, 7 to 10 decor, 11 brick, 12 steel).

## Messages from the simulation
**`built`**: `{info, geo, chunkCount, panes, props, floorsY, columns, steel, mat, hood, token}`
- `panes`: `{id, cid, c: 12 floats (4 corners), n}`; `props`: `{id, type, slot, p, yaw, s, hue}`
- `steel.members`: `{id, kind: col|beam|brace|plate, cids in order, a, b, w, h, up, profile?}`; `profile: 'truss'` draws an open web
- `hood`: chunk ranges of the houses, slots of the street things, cut planes

**`frame`** (one per step): `{n, time, slots, bodies f32x8 per slot, chunks f32x8 per chunk or null, geo or null, births [child,parent,...], events, stats, water}`

**`stats`**: `stepMs, bodies, awake, chunks, standing 0..1, topY, strain 0..1, over, c4 {total, by, firing}, quake {nat, res, a, on}, winch, wreck, water {total,bucket,moving,pooled,drained,rate}, hood {hit,down,things}, lab {v,tilt,speed,hit,drop,fallTime,energy,done}, tape, still`

**Others**: `ack`, `tape`, `arrived`, `replayEnd`, `drift`, `warn`, `error`. Messages carry the `token` of the build they belong to; old ones are ignored.

## Events (`{e: ...}`, positions in world space)
`impact` `dust` `powder` `crack` `creak` `glass` `blast` `hit` `miss` `cut` `rebar` `rebarSnap` `steelBend` `steelTear` `clang` `slam` `lance` `splash` `bucketIn` `bucketTip` `bucketOut` `ball` `ballGone` `propBreak` `propWreck` `thingBreak` (`live`: dented but still a body) `hood` `c4` `c4g` `c4off` `c4ghost` `boomGroup` `winchOn` `tips` `pick` `down` `settled` `note`
At most about 420 per step; events with an `id` or `list` always get through. Field details: `history/architecture*.md`.

## Commands (`host.send({c: ...})`)
| Command | Fields |
| --- | --- |
| `init` | `building, seed, quality low/med/high, hood bool, mat default/concrete/steel, phys {id:value}, token, tape?, mode?` |
| `hammer` | `o, d` (ray), `power` |
| `c4` | `o, d, size, g 1..8, spread one/mirror/quad/oct/corners/row/columns/core/all, floors this/up/low3/all/alt, every` |
| `c4preview` `c4fill` `c4undo` `c4clear` `c4pick` `c4group` | planning; `c4fill` takes `mode corners/columns/core/all/max` and `floors` |
| `boom` | `delays {group: seconds}, stagger` |
| `cut` | `rays [[o,d],[o,d]]`; `cutTap` `o, d` |
| `wreck` `wreckTo` `wreckFree` | ball on a chain |
| `cannon` | `o, d, speed, density, radius`; `clearBalls` |
| `quake` | `on, amp, freq, dir` |
| `winch` `winchTo` `winchFree` `winchOff`, `lance`, `drop` | heavier plant |
| `wave` | `o, d, size, power` or `from [x,z], to [x,z]`; `waterClear` |
| `phys` | `set {id: value}`; `bench` `kind fell/low/top/half, dir` degrees |
| `peek` | `o, d` -> event `peek` with the piece a finger means: box, weight on it, own weight. Not recorded |
| `take` | `cid`: pull that piece out cleanly -> event `take` |
| `zone` | `x, z, w, d, yaw`: weigh what lies inside -> `stats.zone {in, out, up}` |
| `limit` | `c4`: most charges that can be placed |
| `view` | camera and hidden houses, so a tap hits what is visible |
| `time` `quality` `tips` `pick` `note` | housekeeping |
| `tape` `seek` `takeOver` | replays |

`floors` must be one of the listed words; anything else means all floors.

## Replays and saves ("tapes")
A tape is the list of commands with the step they were given on, plus building, seed, quality, material and changed dials. A few kilobytes; extension `.deadload`. Saved setups are the same thing, replayed at full speed until the end. Every 120 steps a hash is stored; a mismatch during playback raises `drift`. `checkTape` validates imported files. `session.js` is the main-thread side.

## Storage and platform
`src/platform.js` hides where the game runs: Android wrapper (`window.DeadLoadNative`), browser `localStorage`, or the hosted page's private database, else memory. The hooks for an app are described at the top of that file. UI settings use `localStorage` keys `deadload.ui.*`; building and quality use `deadload.building` and `deadload.quality`.
