# Buildings, materials, neighbourhood

## The list
| id | Name | Floors | Height | Idea |
| --- | --- | --- | --- | --- |
| corner | Corner House | 3 | 11 m | Small, bearing walls |
| court | Marlow Court | 5 | 17 m | Wide apartment block, lots of redundancy |
| stilts | The Overhang | 6 | 25 m | Five floors on eight tall legs |
| exchange | Harbor Exchange | 9 | 33 m | Glass office with a stiff core |
| needle | The Needle | 19 | 62 m | Tall and slender; the most pieces |
| stack | Mill Stack | 1 | 46 m | Chimney beside its boiler house |
| twins | The Tandem | 14 | 45 m | Two towers, one sky bridge |
| gate | The Gate | 10 | 33 m | Office arch |
| spire | The Spire | 26 | 85 m | Tallest of the concrete designs |
| loop | The Loop | 12 | 39 m | Two towers joined at foot and top |
| logs | Crosswise | 9 | 29 m | Long blocks stacked like firewood |
| crooked | Crooked Tom | 11 | 36 m | Leaning on purpose; one cut is enough |
| topheavy | Top Heavy | 8 | 27 m | Upside-down pyramid |
| garage | Level Five | 5 | 16 m | Open parking decks full of cars |
| cooling | Number Two | 1 | 36 m | Cooling tower shell |
| viaduct | Old Viaduct | 1 | 11 m | Road on piers |
| scales | The Scales | 12 | 55 m | Steel only. Floors hang from a roof truss on four mast legs |
| xtower | Two Belts | 24 | 88 m | Steel only. Frame with two belt trusses (formerly Double Cross, hence the id) |
| longarm | The Long Arm | 4 | 41 m | Steel only. 13 m cantilever held by stays and an anchor block |
| fourlegs | Four on the Floor | 14 | 69 m | Steel only. Concrete tower on a steel table |
| clearspan | The Clear Span | 1 | 15 m | Steel only. Truss hall with a hung restaurant |

Weak points of the steel designs, checked with `test/steelweak.mjs`: Scales, two mast legs on one side (one is not enough). Two Belts, two corner columns or three on one side (one corner is not enough). Long Arm, back stays **and** rear legs (either alone is not enough). Four on the Floor, two adjacent legs. Clear Span has shown no cheap way down yet.

## Materials
| | Default | Concrete | Steel |
| --- | --- | --- | --- |
| Meaning | The tuned game | Weaker, brittle, more powder, less rebar | Steel columns, beams, floor trusses |
| Starts at (share of strength) | about 0.4 | about 0.6, at most 0.67 | 0.27 for steel joints |
| Harbor Exchange, medium charges on the ground-floor columns | mostly down in 5 to 7 s | about 4 s | nothing happens; full charges bring it down |

`steelize(k, full)` in `buildings.js` converts a finished concrete design:
- columns become steel columns, beams join neighbouring columns on every column line;
- open-web trusses run under each floor, one direction per storey, as many as the piece budget (about 2650) allows;
- partitions are trimmed so they end below the steel;
- **full frames** (`FULL`: spire, needle, exchange, gate, loop, crooked, twins) also lose the concrete core: four steel columns with ring beams and light partitions around the lift. Cores are found from their walls.
- Stiffness against swaying comes from rigid joints. **Do not add X-bracing** (see `DESIGN.md`).

A building that only works in steel sets `mats: ['steel']` in its entry.

## Adding a building
1. Add an entry to `BUILDINGS` (id, name, floors, height, tag, blurb, optional `mats`), a palette to `PAL`, a generator to `MAKE`. Steel designs go into `steelworks.js`.
2. Write the generator with the `Kit` (class in `buildings.js`):
   - `slab`, `wall` (with openings), `window`, `col`, `core`, `storey` (a whole rectangular floor), `parapet`, `rail`, `boxDecor` (no physics), `prop` and `room` (furniture), `add` (any convex polyhedron with its Voronoi sites), `grid` (sites)
   - steel: `scol(x,z,y0,y1,w)`, `beam([x0,top,z0],[x1,top,z1],{w,h,profile})` along x or z, `brace(a,b,{w})` for stays and truss diagonals, `member` for special cases
   - push every floor height to `k.floorsY`
3. **Every load needs a face to travel through.** Bonds come from shared faces: slabs rest on beams or walls, beams end on column faces. Keep footprints within about 32 x 24 m, total pieces under about 2500 at quality med.
4. Add a calibration target in `Sim.calibrate` if the default of 0.43 does not suit it.
5. Add a silhouette in `src/ui/elevations.js` and the id to a filter in `KINDS` (`ui.js`).
6. Check: `node test/mats.mjs <id> <material> stand` for every material, `... fell`, `node test/steelgeo.mjs <id>` for steel, a screenshot, then `bash test/check.sh`.

## Neighbourhood
`src/shared/hood.js` is pure data: houses, shop, filling station, and about 160 street things with size and mass. The renderer builds the city from it and the simulation its bodies, so both always agree. Houses are cut into coarse panels; facades hang on those chunks. Setting "Neighbourhood: Scenery" leaves all of it out of the simulation.
