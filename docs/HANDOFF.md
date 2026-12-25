# Handoff: where things stand

Keep this file current. It is the first thing to read after a context reset or an account change.

## Snapshot (24 December 2026)
- **Works:** main menu, two game modes with a presenter, free destruction with 21 buildings, 11 tools, three materials, destructible neighbourhood, replays, three save slots, physics lab with 56 dials and switches, volumetric smoke, water.
- **`SIM_BUILD` 12**, `TAPE_VERSION` 1.
- **This repository is the home of the project from now on.** It carries the full history of the earlier repository `Demolition-`, which is no longer updated.
- **Play link** (opens only for its owner): https://claude.ai/artifact/LJUVKyWCfWSuBnyWUidR9h. How to update it: `PUBLISHING.md`.
- Never tested by us on a real phone, and nobody but the owner has heard the sound. Speed figures in these docs come from a server without a graphics card.

## Waiting for the owner's decision
### Balance, later
The owner first found steel a little too strong, then asked to leave it alone: it will be dialled in during balancing. Do not change it before that.
**The preset Heavy fall must not become the default** (an accidental request, withdrawn).

### Game modes
Main menu, Keep It Standing and Drop Zone are built (v7). The other five are listed in the menu as "Later"; Contracts and One Shot were suggested as the next ones. Waiting for play impressions of the first two.

## Why towers tip the way they do
Settled with the owner in builds 11 and 12: no brake while tipping, folded steel tires, links respect leverage, and `topple` 1.5 by default (extra turning force once a large part leans; not real physics, 0 switches it off). Two Belts in steel with all legs of three floors blown, average time to 45 degrees and energy: old way 12.1 s / 218 MJ, without push 11.1 s / 275 MJ, push 1: 7.5 s / 409 MJ, push 2: 6.2 s / 808 MJ. Without a push the tower lands flat on its own wide foot and nothing pulls it over. The preset Old way brings back the former tipping; recordings from older builds choose it by themselves.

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
| v6.6 | Push of 1.5 while tipping, cars are wrecked but never vanish, furniture notices when its floor is gone, petrol station explodes in two stages |
| v7 | Main menu after the splash screen, presenter Dot Plumb, modes Keep It Standing and Drop Zone |
