# Simulation

Everything in `src/sim`. One step is 1/60 s, in this order (`Sim.step`): delayed actions, C4 plan, gear, lab, water, islands, wrecking ball and links, Rapier, contacts, static solve, dynamic solve, islands again, `sync`, `settle`, `judge`.

| File | Job |
| --- | --- |
| `sim.js` | The `Sim` class: construction, fracture, contacts, damage, tools, rest, output |
| `struct.js` | Load solver (`Struct`) and its coarse correction for steel (`Coarse`) |
| `buildings.js` | Building kit and generators, steel conversion, fracture into chunks |
| `steelworks.js` | Buildings designed for steel |
| `geom.js` | Convex polyhedra: clip, Voronoi, contact patches, mass properties |
| `lab.js` | Dials, wild forces, long falls, test bench, measurements |
| `c4.js` | Charge placement patterns, groups, timing |
| `rules.js` | What the game modes need: inspect and pull out a piece, landing zone, charge limit |
| `gear.js` | Quake, winch, lance, drop weight |
| `water.js` | Bucket, particles, flood sheet |
| `neighbours.js` | Destructible surroundings |
| `loop.js`, `tape.js`, `host.js`, `worker.js` | Pacing, recording, transport |
| `detmath.js` | Exact replacements for `Math` functions that differ between engines |

## Structure model
- A building is cut into convex **chunks** (Voronoi cells of each wall, slab, column). Every shared face is a **bond**: an elastic beam-like joint with normal, shear, bending and torsion stiffness.
- `Struct.solve` finds the displacement of every chunk with a warm-started conjugate gradient, only a few iterations per step. That is deliberate: after a column goes, load visibly migrates instead of jumping.
- Stiffness is far lower than real concrete (`E0`), so sag is visible; `sag` exaggerates it further.
- **Utilisation** (`utilOf`) = demand over capacity in tension, compression and shear. 1 means failing.
- **Calibration** (`calibrate`): the untouched building is solved once and every member is sized so that it starts at a chosen share of its strength (per-building table, default around 0.4; Concrete about 0.6, Steel 0.27). This is why every design stands, and why making a member thinner does not weaken a building: only removing alternative load paths does.

## Damage over time (`damage`)
Above `creepAt` (0.72) a bond wears at a rate that grows steeply with overload, softens, and sheds load to its neighbours, which may then start to wear. That produces creaking, delay and progressive collapse. In falling parts the same routine runs with a much higher rate; only the worst cracks open per step, which relieves the rest.

`breakBond(e, how)` with `how` = stress, hit, cut or blast. Reinforced bonds leave **rebar links** behind: force-capped, plastic, then they snap.

## Steel
- Members are chunks about 1.3 to 2 m long (`steel: true`), never shattered. Bond kind 2; braces are kind 3, bonds between two chunks that do not touch.
- `yields`: past its strength a joint keeps carrying that load and stretches (stiffness is reduced step by step), so load moves on. After enough stretching it becomes a **hinge**: the bond is cut and one strong link remains (`steelBroke` -> `newLinks` -> `stepLinks`). It holds with a capped force and bending moment, tires as it turns and carries (`wear`), and tears when it is worn out or stretched too far (`snapped`, event `steelTear`). Pulls on a link take leverage into account (`lever`), or large parts spin up.
- Cut, melted or blown joints get no hinge. A charge must sit on the steel to sever it.
- A blow bends a member at its weakest joint; it must not take all joints at once, or columns turn into flying stubs.
- **Two-level solver.** Plain iteration needs over 1000 rounds to notice that a tall stiff frame is tipping, so towers used to stand on legs that were gone. `Coarse` also moves storey-high blocks as rigid bodies in a small exact solve; about 60 rounds are enough, with the same answer. Only used when steel is present, so the other materials are bit for bit unchanged. `test/conv.mjs` shows both.

## Islands, falling, contacts
- `islands` floods the bond graph; what is no longer connected to the ground becomes a Rapier body (`detach`), keeping sag, colour and velocity.
- `contacts` turns contact forces into loads on both structures. Members crush at their capacity, impacts knock pieces loose, and Rapier's too-hard stop is corrected by giving back the momentum the broken concrete could not absorb (`carry`).
- `solveDynamic` stresses falling parts against their own inertia, so they break up on impact.
- Load control: `this.awake / this.q.awake` measures how busy the physics is. When crowded, concrete gets tougher and the smallest crumbs become dust.

## Coming to rest
One wobbling piece keeps a whole heap awake in a physics engine. So:
- Pieces that were slow for about 0.75 s get strong damping (`sync`, `touch > 45`). Large parts only once they have `landed`: low, or quiet for seconds without gaining speed. Before build 11 tipping towers were braked too (switch `oldBrake`).
- What rests on the ground or on something at rest is **frozen** (`tryFreeze`) and costs nothing. `thaw`, `release` and `letGo` free it when it is hit or loses its support.
- `calmT` counts quiet steps; dust fades with it. When nothing moves at all the sim is `still` and stops stepping.
- Tests that act on the sim directly must reset this: `m.touched = true; m.still = false; m.rested = 0; m.calmT = 0`.

## Furniture, cars, petrol
- Furniture (`prop`) breaks and disappears when hit hard. **Cars, vans and the digger never do** (`metal`): `crumple` lowers their colliders once, the renderer dents them, and they stay solid bodies. Owner's rule: nothing solid may lose its collision while it is visible.
- Props start asleep. `footing` checks a few of them per step with a short ray and wakes those whose floor has gone; without it they hang in the air.
- A pump calls `fuel`: a blast per pump, then once per site the underground tank, 0.8 s later, about twice as wide. Both are ordinary `blast` events with `fuel` 1 or 2.

## Glass
`glaze` finds the structural pieces at the four corners of each pane and gives the pane its own limit from a hash of its position (no random call). `rack` breaks it when those pieces move apart relative to each other. Moving along with a floor does no harm. Blasts, hits and falling parts break glass directly.

## Water
Particles for moving water, a height field (128 x 128 cells of 1 m) for calm water, exchanging volume so that bucket + moving + pooled + drained stays constant. `punch` scales the force on the structure (size and power sliders). Standing houses are solid cells until they are torn open.

## Neighbourhood
Houses are ordinary chunks flagged with `nb`, asleep until something hits them (`rouse`); on first waking their members are sized once. `lull` puts them back to sleep. Street things are fixed bodies until touched.

## Lab
`src/shared/physics.js` lists every dial with range, default and whether it acts at once. `Lab.apply` pushes values into the engine; code reads `this.P.<id>`. Defaults must reproduce the shipped game exactly. `toggle` makes a dial a switch, `old` marks it as former behaviour. To add one: a line in `PARAMS`, use it in the sim, `npm run docs`. The UI picks it up by itself.
`bench` repeats the same demolition; `stat` reports the largest falling part.

## Repeatability
Same building, seed, quality and commands on the same steps give bit-identical results on every device.
- Random numbers only through the seeded `rnd`. Never iterate in an order that depends on time.
- No dependence on frame rate: the main thread cannot influence a step except through logged commands.
- Values that go into a tape are rounded before they are executed (`Recorder.take`).

## Quality tiers
`Q` in `sim.js`: how many bodies may be awake before load control starts (200 / 320 / 470), solver iterations, shards per break. The tier also scales how finely a building is cut. The tape stores it, because it changes results.
