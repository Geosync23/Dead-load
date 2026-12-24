> Superseded by the documents one level up. Kept as background: these were the interface agreements while the first six versions were built. "CONTRACT.md" is architecture.md here.

# Dead Load v5 - destructible neighbourhood, five new buildings
## Idea
Everything that touches the construction block can be destroyed: the houses across the back streets, filling station, diner/shop, stalls, and loose things in the streets
(parked cars, trees, lamps, hoardings, digger, site hut). Same physics as the target, coarser pieces. Asleep (one fixed collider set, no solving) until hit.

## src/shared/hood.js  (RENDER writes it FIRST, pure data, no three.js, deterministic, imported by the worker too)
 export const HOOD = { structures:[{id, kind:'house'|'canopy'|'shop'|'hut', box:[x0,y0,z0,x1,y1,z1] outer bounds of the BODY without cornices/awnings, floors:[y of each floor, first = ground, last = roof], brick:true|false,
     posts?:[[x,z,width]] for a canopy (roof slab from floors[last]-t), pane?:0..1 glazing share }],
   things:[{id, type:'car'|'van'|'tree'|'lamp'|'stall'|'fence'|'pump'|'hut'|'digger'|'sign'|'bench'|'box', p:[x,y,z] centre of its bounding box, s:[w,h,d] unrotated size, yaw, mass kg}] }
 Only what touches the block: first row of houses across the two back streets including the corner, everything on the two front corners and across the front streets within ~45 m of the plot edge, both sides of the four streets around the plot. About 8-14 structures, up to ~140 things.
 The city must be built from this data (same positions as today: the picture of the intact city must not change).
## Sim -> renderer (SIM)
 Each structure k becomes chunks (about 60-170 each, cells of 3-4 m: wall panels one storey high, floor plates, inner walls) appended to the normal chunk geometry behind the facade: walls are inset 0.15 m from box, inner faces plaster/brick, raw edges.
 built.hood = {structures:[{id, first, last}] chunk id ranges, things:[{id, slot}] body slots}
 Chunk cells are axis aligned; wall panels are cut at: storey heights, and along x / z at built.hood.cuts[k] = {x:[...], z:[...]} (sorted coordinates).
 Events: {e:'hood', id, on:true} structure woke up (first damage) ; {e:'thingBreak', id, p, v} thing destroyed (glass, tree crown burst, pump explosion comes as a normal blast) ; stats.hood = {hit: number of structures damaged, down: number largely destroyed, things: number of things knocked about}
## Renderer (RENDER)
 The intact neighbourhood looks exactly as today and costs no more. The facade geometry of every hood structure (walls, windows, cornices, awnings, fire escapes, roof furniture) is split at the cuts and storey heights
 and each part is attached to a chunk id (nearest chunk of that structure), drawn with the slot transform like decor (it follows chunk -> heir -> falls, gets hidden when its chunk is pulverised, keeps u offset). Before a structure wakes it may stay in the merged city mesh and be swapped at the event, with no visible change.
 Broken walls show thickness, floors, simple room colours (from chunk geometry), so a torn-open house looks like one. Windows of hit parts lose their glass and light. Things follow their body slot. Shadows for whatever moves. Load view: sleeping neighbours stay dark scenery, awake ones join the x-ray.
 No-cost path if setting 'hood' is 'scenery'.
## UI (FEEL)
 Setting "Neighbourhood: Destructible / Scenery only" (default Destructible, persisted, sent as init option hood:true|false via start). Result card line "Neighbours: untouched" / "2 houses hit, 1 lost, 9 cars" from stats.hood with a wry tone. FX and sounds for car crunch with alarm, tree, lamp, pump fire.
 New buildings in the switcher (silhouettes in elevations.js): 'spire' "The Spire" slender 26 floors, tallest ; 'loop' "The Loop" two towers bent into one ring, joined at foot and top ; 'logs' "Crosswise" long bars stacked crosswise like timber ; 'crooked' "Crooked Tom" visibly leaning, badly designed, one nudge from falling ; 'topheavy' "Top Heavy" upside-down pyramid. The list now has 16.
