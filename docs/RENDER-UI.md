# Renderer, effects, sound, interface

## Renderer (`src/render`, facade: `world.js`)
Built for a phone GPU: few draw calls, no per-chunk CPU work, no `discard` in the far view, everything procedural.

| File | Job |
| --- | --- |
| `chunks.js`, `materials/chunkMaterial.js` | The building: one append-only batch, posed in the vertex shader from the two data textures. Patterns and cracks live in rest space |
| `steel.js`, `materials/steelMaterial.js` | Steel members as one skinned mesh: H, box, angle, open-web truss. Each vertex blends between the pieces on both sides of the nearest joint; no triangle spans a joint |
| `rebar.js` | Bars as small rope simulations that bend, stay kinked, snap and whip |
| `glass.js` | Intact panes. Shards are in `fx/glass.js` |
| `hood.js` | Neighbours: part of the city mesh while asleep, moved to a dynamic batch when hit |
| `city.js`, `architecture.js`, `builder.js`, `materials/cityMaterial.js` | The static diorama in a handful of draw calls |
| `water.js` | Screen-space fluid from particles and flood sheet; nothing runs without water |
| `materials/xrayMaterial.js` | Load view |
| `balls.js`, `gear.js`, `bucket.js`, `props.js` | Crane, balls, charges, tips, winch, weight, bucket, furniture |
| `camera.js` | Damped orbit rig, long lens far out to wide lens close up, shake |
| `sky.js`, `post.js`, `cover.js` | Light and shadow, HDR and bloom, interior darkening |

Facade calls used by the glue: `load, appendGeo, setBodies, setChunks, event, setWreck, setWinch, setWater, setAim, setQuake, setLoadView, setTips, setQuality, resize, render, shake, shaking, focus, orbit, pan, zoom, closeTo, move, resetView, getPose, setPose, ray, slotPoint, paneInfo`.

Rules: colour of a piece never depends on stress, damage amount, soot or travel (rule 5 in `CLAUDE.md`). Cracks are driven by damage only and never shrink.

Fixture without physics: `node serve.mjs 8111`, then `/src/render/dev/index.html?b=exchange&mat=steel` (parameters at the top of `dev/fixture.js`).

## Effects (`src/fx`)
`fx.js` merges hundreds of events per frame on a 3 m grid and turns the strongest cells into particles, within a budget per quality tier.
- **Shake:** all kicks of a frame go through one place in `update`. `calm` falls with every hit and recovers over seconds, so a first blow lands in full and a rumble fades. Small events must not call `addShake`. `setShake(0..1)` is the user's setting.
- **Smoke:** the same puffs drawn as cards (`smoke.js`) or as a volume (`volume.js`). Volumetric measures itself when switched on, lowers its own quality, and falls back to cards.
- Dust is only accepted where the air is not already full.

## Sound (`src/audio/audio.js`)
Fully synthesised. Percussive sounds are rendered once into buffers after the first gesture. Steel buildings moan and ping under load instead of creaking (`setMaterial`).

## Interface (`src/ui`)
| File | Job |
| --- | --- |
| `ui.js` | HUD, tools, sheets, result card. One large scope: watch for shadowed names |
| `input.js` | All pointer input |
| `c4.js`, `groups.js`, `pictos.js` | Charge planning and phases |
| `lab.js`, `physset.js` | Physics lab, built from the table in `shared/physics.js` |
| `materials.js` | Material chips; choice remembered per building |
| `saved.js`, `player.js` | Save slots, replay library, replay player |
| `modes.js` | Main menu and game modes: lists, rounds, scoring, results. Hides the free game's controls with `data-mode` on `#hud` |
| `presenter.js` | Dot: portrait with moods, speech bubble, scenes, big calls |
| `near.js` | Close-up controls |
| `elevations.js`, `title.js`, `icons.js`, `ramp.js`, `style.css` | Drawings, title screen, icons, load colours, styles |

### Gestures
| Gesture | Effect |
| --- | --- |
| Tap | The tool acts. Double tap flies close to that place |
| One finger drag | Orbits, unless the tool needs the drag (cutter, ball, winch, lance, wave aim, painting C4) |
| Two fingers drag | Slides the camera, in every tool. Pinch zooms, a clear twist turns; both have a dead zone so a slide stays pure |
| Three fingers drag | Orbits |
| Mouse | Right drag orbits, middle or shift drag pans, wheel zooms |

A second finger cancels whatever the first one had started. Hold times (`HOLD` in `input.js`) leave room for the second finger to land.

Tool kinds: `look, tap, hold, place, grab, slice` decide how a press is read.

### Game modes, technically
`createModes` gets the same tools as the rest of `ui.js`. While a mode runs it decides what a tap means (`kind`, `act`), what a building is made of (`init` forces the mode's material and the default physics), and receives all events and stats. `built` starts the mode's flow for every fresh build. Banners, tips and the result card of the free game stay silent (`modes.quiet`).
To add a mode: an entry in `MODES`, its levels, a `begin` branch with the introduction, a tick, a result. Progress is stored under `deadload.ui.modes`.
`/#free` skips the menu; most tests use it. World markings: `world.setZone`, `world.setMark`.
Beware of shared class names: the C4 pop-up owns `.pop`.

### Settings
Quality, Smoke, Neighbourhood, Camera shake, Sound, Tips, Vibration. Stored under `deadload.ui.*`.

Interface harness without the simulation: `/src/ui/dev/index.html`.
