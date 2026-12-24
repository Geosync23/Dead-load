> Superseded by the documents one level up. Kept as background: these were the interface agreements while the first six versions were built. "CONTRACT.md" is architecture.md here.

# Dead Load v6 - physics lab, materials (default / concrete / steel), steel that bends, new steel buildings
## Physics lab
 src/shared/physics.js (LEAD): PARAMS, GROUPS, PRESETS, DEFAULTS, cleanPhysics. Sim reads them live. Commands: {c:'phys',set:{id:value,...}} (merges; live ones act at once, others at the next build),
 init option phys:{...} (only differences from default). Recordings and saved states carry them. stats.lab = {tilt degrees of the largest falling part, speed m/s of it, hit: hardest impact so far MN, drop: metres fallen, fallTime s, energy MJ} | null.
 {c:'bench',kind:'fell'|'low'|'top'|'half', dir degrees}  the same scripted demolition every time, to compare settings: fell = remove the lowest supports on one side, low = all lowest supports, top = drop the upper third, half = cut through the middle.
 UI (FEEL): a "Lab" that is fun, deep and quick: opens from the main bar without covering the building (bottom sheet in portrait that can be half height, side panel in landscape/desktop), groups as tabs, search, slider with exact value entry, note line, marks for default and changed values, reset per value / group / all,
 presets as cards, own presets (save, rename, delete, up to 12), "Copy settings" = readable text of everything that differs from default (id = value lines) to clipboard and "Paste settings"; import/export with platform.js; undo; A/B switch between two complete sets;
 "bench" buttons run the same test again and show the measured numbers of this and the previous run side by side (from stats.lab), so changes can be judged; badge in the HUD while physics are not default. A value that needs a rebuild says so and offers "Rebuild and run".
## Materials
 init option mat: 'default' (today's game) | 'concrete' (plain, weaker, brittle, more powder) | 'steel' (steel columns and beams; some buildings full braced frames). Buildings designed for steel have mats:['steel'] or list what they support in BUILDINGS meta (missing = all three).
 UI: material choice next to the building in the switcher (three clear chips with one line of character each), remembered per building, shown in the HUD name plate; part of recordings.
## Steel members
 Steel columns and beams are ordinary chunks (box pieces about 1-1.4 m long, never shattered, only cut, torn or bent) plus braces, which are bars between two chunks without a body.
 built.steel = {members:[{id, kind:'col'|'beam'|'brace'|'plate', cids:[chunk ids in order along the member], a:[x,y,z], b:[x,y,z] rest end points of the axis, w, h (section size), up:[x,y,z]}]}
 New MAT id 12 STEEL (raw chunk faces of steel pieces; the renderer hides those boxes and draws the profile instead, or uses them as fallback).
 Events {e:'steelBend', id: member, i: joint index} joint turned into a plastic hinge; {e:'steelTear', id, i, p} torn or cut through there; braces: {e:'steelTear', id, i:0}.
 RENDER: H / box / angle profiles drawn as continuous skinned bars: every vertex is blended between the poses of the two nearest chunks of its member, so members bend and warp smoothly over the hinge; at a tear the ends separate with a ragged, stretched edge; red-oxide or grey paint, bolts and gusset plates at joints, heat glow from scorch 1..2, scale and flaking paint where bent. Load view colours by chunk util.
 FEEL: groaning, pinging, tearing metal sounds and sparks for these events; hits on steel clang.
## New buildings
 src/sim/steelworks.js (BUILDER): four or five buildings that live from steel: generators with the Kit API, appended to BUILDINGS/MAKE/PAL by buildings.js. Kit additions by LEAD: k.scol(x,z,y0,y1,w,o), k.beam([x0,y,z0],[x1,y,z1],{w,h}) axis aligned along x or z (y = top), k.brace([x,y,z],[x,y,z],{w}) any direction, ends snap to the nearest steel or concrete chunk; k.slab etc. as before.
