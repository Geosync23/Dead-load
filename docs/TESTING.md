# Testing

## The quick regression
`bash test/check.sh` runs six parts of about a minute each; every part also runs alone:

| Part | Question |
| --- | --- |
| `default` | Did the default physics change? Compares fingerprints of 7 fixed collapses with `finger.expected.txt`, bit for bit |
| `old` | Do the "Old way" switches still give the same results as before? (`finger.oldway.txt`; bit for bit build 10 until build 12 changed how cars and furniture react) |
| `stand` | Do all buildings stand by themselves in every material they support? |
| `replay` | Do recordings, also with other materials and dials, end exactly the same? |
| `fuzz` | Does random abuse with all tools crash anything? |
| `page` | Does the real page work: sandboxed frame, building switcher, gestures? |

It also checks that `vendor/sim-worker.js` matches the sources. After an **intended** physics change: raise `SIM_BUILD`, run `npm run worker`, then `bash test/check.sh baseline`.

Browser checks need Playwright with Chromium (`require('playwright')` must resolve).

## Tools for a closer look
| Script | Use |
| --- | --- |
| `mats.mjs id material stand\|fell\|low\|top\|half [physJSON]` | One building: does it stand, how does it come down, bends and tears |
| `heavy.mjs id label physJSON dir...` | Fall behaviour averaged over directions, with the neighbourhood |
| `legs.mjs id material size physJSON\|old\|new [modes\|fell<dir>]` | Blow the legs of a tower: time to 45 degrees, speed, energy, anything flung |
| `cars.mjs id kind material` | Every car: gone, below ground, hanging in the air, overlapping |
| `petrol.mjs`, `onfire.mjs id dir [nofuel]`, `boomshot.mjs gas\|garage smoke out` | The petrol station: reach, effect on a tower lying on it, pictures in slow motion |
| `modes.mjs menu\|stand\|zone index WxH out [taps] [fall]` | Plays a mode through the real page with real taps, pictures and texts |
| `jenga.mjs id material bold\|careful\|random seed` | A bot plays Keep It Standing |
| `drop.mjs id material all\|side<deg>[low2] size x,z,w,d` (`N=` limits charges) | Where a building lands, share inside a zone |
| `tip.mjs id label physJSON` | Tilt, speed and size of the falling part, second by second. `b` marks the brake |
| `glass.mjs id material n seed` | Glass left while supports disappear one by one |
| `quake.mjs id amp ratio`, `wave.mjs id size quality secs power` | Those tools |
| `tools.mjs id material tool` | The same attack against each material |
| `steelweak.mjs id secs 'part of a scenario name,...'` | Weak points of the steel buildings |
| `steelgeo.mjs`, `steelfill.mjs`, `steelcount.mjs` | Geometry, C4 patterns, piece counts in steel |
| `conv.mjs id material` | Convergence of the load solver, plain against coarse |
| `dials.mjs part parts` | Every dial at both ends |
| `speed.mjs id material kind quality` | Time per step: median, p95, worst |
| `settle.mjs`, `dust.mjs`, `reload.mjs` | Coming to rest, dust, memory over many rebuilds |
| `shake.mjs id material fell\|c4` | How much the camera shakes |
| `closeup.mjs id out x,y,z yaw,pitch,dist [bench\|-] [wait]` | Screenshot of a detail in steel, into `shots/` |
| `steelshot.mjs id action wait out WxH`, `labshot.mjs`, `labrun.mjs`, `hoodlook.mjs`, `wavelook.mjs` | Screenshots of the real game |
| `colour.mjs`, `crackcol.mjs` | Concrete must keep its colour |

Other files in `test` are leftovers from single investigations. They may be out of date.

## How to read results
- Collapses are chaotic. A tiny change gives another outcome, so compare averages, not single runs.
- Scripts stop after about 50 seconds of real time. A low number of steps means the run was cut short, not that nothing happened. Print the simulated time.
- A test can pass for the wrong reason. Make sure it really reached the situation you care about.
- Times are from a server without a graphics card: useful to compare, useless as phone figures.
- In headless browsers frames are slow, so anything that depends on real time (camera shake, hold gestures) looks worse than on a device.
- Scripts that call `Sim` methods directly must wake it first (see `SIMULATION.md`, "Coming to rest").
- Screenshots go to `shots/`, which is not committed. Check the file's age before trusting a picture.
