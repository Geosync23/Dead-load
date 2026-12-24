# Handoff: where things stand

Keep this file current. It is the first thing to read after a context reset or an account change.

## Snapshot (24 December 2026)
- **Works:** 21 buildings, 11 tools, three materials, destructible neighbourhood, replays, three save slots, physics lab with 56 dials and switches, volumetric smoke, water.
- **`SIM_BUILD` 11**, `TAPE_VERSION` 1.
- **This repository is the home of the project from now on.** It carries the full history of the earlier repository `Demolition-`, which is no longer updated.
- **Play link** (opens only for its owner): https://claude.ai/artifact/LJUVKyWCfWSuBnyWUidR9h. How to update it: `PUBLISHING.md`.
- Never tested by us on a real phone, and nobody but the owner has heard the sound. Speed figures in these docs come from a server without a graphics card.

## Waiting for the owner's decision
### Should towers get a push while they tip?
The owner finds that big towers tip over too slowly and wants them to crash down. Done with their approval in build 11:
- the brake for settling rubble only acts on large parts that have landed (`Sim.landed`);
- folded steel joints weaken as they turn and carry (`wear` in `stepLinks`, dial `hingeFade`);
- hinge and rebar forces now respect leverage (`lever`). Without that a whole tower could be spun up to 270 degrees per second and fling debris. The old brake had hidden it.
Both old behaviours are switches in the Lab, marked "Old way" (`oldBrake`, `oldHinge`, preset Old way), and are bit for bit build 10 (`test/check.sh old`). Recordings older than build 11 turn them on by themselves.

**It helped, but not enough on its own.** Two Belts in steel, all columns of the lowest three floors blown (`test/legs.mjs`), average time to 45 degrees and energy:

| | Time to 45 degrees | Energy |
| --- | --- | --- |
| Old way (7 charge sizes) | 12.1 s | 218 MJ |
| Build 11 default (same 7) | 11.1 s | 275 MJ |
| `topple` 1 (4 sizes) | 7.5 s | 409 MJ |
| `topple` 2 (4 sizes) | 6.2 s | 808 MJ |
| Preset Heavy fall (4 sizes) | 7.6 s | 652 MJ |

Why: with every leg gone at once the tower drops and lands flat on its own 14 m wide foot, dead centre. Nothing pulls it to one side, and a real tower also needs seconds to start tipping. **Asked the owner:** may `topple` get a default of about 1 to 2? It is not real physics. Do not change it before they answer.
**The preset Heavy fall must not become the default.** That request was an accident and was withdrawn.

### Game modes
Pitched, nothing built. See `DESIGN.md`, "Game modes".

## Ideas and known limits
- `r.mass` of a falling part is not updated when pieces break off it (Rapier's own mass is right). Harmless so far, but links and impact limits read it.
- The two largest steel towers (The Needle, The Spire) are the heaviest to run. First dials to try: `detail`, quality Low, neighbourhood Scenery.
- Cutting everything at once causes one long step (0.2 to 0.5 s on our server).
- Fold-down of big buildings in the default material is mostly vertical; sideways falls depend on where you cut.
- Android app (APK) is planned. `src/platform.js` already has the hooks.
- Later wishes: vehicles with full part-by-part destruction, more materials, campaign or puzzle mode with limited charges.

## Sister project
New City, an open-world life simulation with the same look, lives in its own repository (`New-city-test`) with its own brief. It shares no code with this one.

## How the work has been done
One lead owns `src/sim`, `src/main.js`, `src/session.js`, `src/platform.js`; helpers have owned `src/render` + `src/shared/hood.js`, and `src/ui` + `src/fx` + `src/audio` + `index.html`. That split keeps parallel work free of conflicts. Interfaces are written down before anyone starts (see `history/`).

## Log
| Step | What changed |
| --- | --- |
| v1 | Load solver, fracture, rebar, 6 buildings, hammer, C4, ball, cannon, cutter, load view, tips |
| v2 | C4 patterns, groups and phases, close-up camera, folding HUD, quake, winch, lance, drop weight, 5 buildings |
| v3 | Wave with conserved water, buildings about 30% stronger, even concrete colour, dust limits |
| v3.1 | Volumetric smoke option |
| v4 | Exact repeatability, replays, save states, strength taken back a little |
| v4.1 | Rubble freezes when it has settled, speed 1x by default, connected cracks, varied smoke |
| v5 | Destructible neighbourhood, 5 buildings |
| v5.1 | Wave can be aimed and has a force slider, quakes far stronger at the top |
| v5.2 | Switcher fix, physics memory freed on rebuild, a dead worker is restarted |
| v6 | Physics lab, materials Concrete and Steel, steel that yields, two-level solver, 5 steel buildings |
| v6.1 | Two-finger slide in every tool |
| v6.2 | Steel without cross bracing: moment frames, floor trusses, steel cores |
| v6.3 | Camera shake only for big hits, with a setting |
| v6.4 | Glass breaks when its opening is bent out of square |
| v6.5 | Towers are no longer braked while they tip, folded steel gives way, hinge leverage fixed, Old way switches in the Lab |
