# Handoff: where things stand

Keep this file current. It is the first thing to read after a context reset or an account change.

## Snapshot (24 December 2026)
- **Works:** 21 buildings, 11 tools, three materials, destructible neighbourhood, replays, three save slots, physics lab with 53 dials, volumetric smoke, water.
- **`SIM_BUILD` 10**, `TAPE_VERSION` 1.
- **This repository is the home of the project from now on.** It carries the full history of the earlier repository `Demolition-`, which is no longer updated.
- **Play link** (opens only for its owner): https://claude.ai/artifact/LJUVKyWCfWSuBnyWUidR9h. How to update it: `PUBLISHING.md`.
- Never tested by us on a real phone, and nobody but the owner has heard the sound. Speed figures in these docs come from a server without a graphics card.

## Waiting for the owner's decision
### Tall towers tip too slowly, most of all in steel
Reported on Two Belts with charges on the columns and corners of the lowest three floors: the top-heavy tower hangs on and turns over very slowly. The owner wants it to tip over and crash down.
**Asked to talk first. Do not implement before they say so.** What was proposed:

1. **The brake.** `Sim.sync` damps bodies that have been slow for about 0.75 s so that rubble settles (`r.touch > 45`: `tipDrag`, `tipSpin` for parts above 20 pieces). A tower that starts to tip is large and slow and gets caught. Proposal: only brake what has landed (there is already a height test for `r.laid`).
   Measured on The Spire, default material: 14 degrees after 7 s with the brake; flat in 8 s without.
2. **Steel hinges.** An overloaded steel joint becomes a link that holds with up to 11 MN and stretches 0.7 to 1.5 m before it tears (`steelBroke`, `newLinks`, `stepLinks`). Hundreds of them hold a tower up. Proposal: still bend and groan, but lose strength quickly once the joint has turned or stretched under real weight.
3. **Not first:** the extra push (`topple`), because it is not real physics.

Acceptance test: Two Belts in steel, charges on columns and corners of floors 1 to 3; it must visibly tip and land hard. Average several directions (`test/heavy.mjs`).
Open question to the owner: was everything in slow motion, or only the tower? The first would be the phone's frame budget.

**The preset Heavy fall must not become the default.** That request was an accident and was withdrawn.

### Game modes
Pitched, nothing built. See `DESIGN.md`, "Game modes".

## Ideas and known limits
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
