> Superseded by the documents one level up. Kept as background: these were the interface agreements while the first six versions were built. "CONTRACT.md" is architecture.md here.

# Dead Load v2 - additions to CONTRACT.md (same ownership, same rules). Previous behaviour stays unless changed here.
Dev note: other people are editing at the same time. Never leave a file broken for more than a moment.

## 1. No more "model swap" (SIM + RENDER)
- chunkTex u (sag offset) is now PERMANENT: when a piece breaks off it keeps its u, colliders are baked with it. Renderer must keep adding u for every slot.
- util is now live for broken-off pieces too: they keep the colour they failed with, flash with real impact stress, and cool down over ~2 s.
  So in load view slot!=0 must use the SAME ramp and the SAME material treatment as standing pieces; only once util has cooled below ~0.12 fade smoothly to the
  muted pale blue. No attribute may change discontinuously because `slot` changed. Same for the beauty view: check shading, AO/interior darkening, damage, shadows, decor: nothing pops at the instant of detaching.
- scorch channel: 0..1 soot as before; 1..2 = HEAT (glowing: 1.2 dull red, 1.6 orange, 2 yellow-white; emissive, feeds bloom), used by the thermal lance.

## 2. Rebar (RENDER visual strands, SIM forces)
Events rebar / rebarSnap unchanged. src/render/rebar.js becomes a real strand simulation on the main thread: each live bar = 6-8 point Verlet/PBD strand, ends clamped
(position AND direction) to its two chunks, bending stiffness with PLASTIC yield (rest curvature follows when bent beyond yield, so bars stay kinked), stretch, small twist/curl,
gravity, ground collision, cheap wobble; a snapped bar becomes two strands that whip, stay bent, and go to sleep (zero cost). Budget ~300 awake strands, < 0.6 ms desktop. Ribs, rust, bright fracture tip.

## 3. C4 (SIM + FEEL + RENDER)
Every charge has group g 1..8. Commands:
 {c:'c4',o,d,size,g,spread,floors,every}   tap placement.
   spread: 'one' | 'mirror' (opposite face across the building) | 'quad' (4-way) | 'oct' (8-way) | 'corners' (4 corner supports of that floor) | 'row' (all supports in line along that face)
           | 'columns' (all supports of the floor) | 'core' (tapped core/column box: all its walls; nearest core if a column was tapped) | 'all' (columns + core)
   floors: 'this' | 'up' (this floor and all above) | 'low3' (lowest 3) | 'all' | 'alt' (every 2nd)          every optional int
 {c:'c4preview',o,d,...same}  -> event {e:'c4ghost',list:[{p,n}]} (rest space) without placing; {c:'c4preview'} with no ray clears -> empty list
 {c:'c4fill',size,g,mode:'corners'|'columns'|'core'|'all'|'max',floors}  no tap needed; 'max' = absurd quantity, up to 400 charges
 {c:'c4undo'} removes the last placement batch   {c:'c4clear', g?} all or only group g
 {c:'c4pick',o,d,action:'group'|'remove',g}  nearest charge to the ray within ~0.8 m (or 5% of distance)
 {c:'c4group',by:'floorsUp'|'floorsDown'|'left'|'front'|'inout'|'outin'|'one',n:2..8}  automatically regroup everything into n phases
 {c:'boom',delays:{1:0,2:1,3:2,...} SIM seconds, stagger}  stagger = gap between charges inside a group. Groups absent from delays are not fired. No delays = all groups at once.
Events: {e:'c4',id,cid,p,n,g,size} {e:'c4g',id,g} {e:'c4off',id} {e:'c4ghost',list} {e:'boomGroup',g} when a group starts firing
stats.c4 = {total, by:[_,n1..n8]}
UI shows phase times as felt time: multiply by the time scale before sending. Group colours (FEEL exports GROUP_COLORS from src/ui/groups.js, 8 distinct hues, readable; RENDER imports for charge LED/band):

## 4. New tools (SIM; FEEL ui/fx/audio; RENDER objects)
 quake   {c:'quake',on,amp 0..1,freq Hz 0.3..4,dir radians}   stats.quake={nat:Hz natural frequency of the current structure, res 0..1 how close to resonance, a: current ground offset metres [x,z]} | null.
         Slider for intensity and frequency with a visible sweet spot marker at nat. World/city should shake with `a` (renderer: world.setQuake([x,z])).
 winch   {c:'winch',o,d,power 0..1} hooks a steel cable where tapped -> event {e:'winchOn',p} ; {c:'winchTo',p:[3]} pull toward this world point while dragging; {c:'winchFree'} slack; {c:'winchOff'}
         stats.winch={a:[3] hook world, b:[3] pull point world, t:0..1 tension, held}|null. Renderer: world.setWinch(w|null): cable (sagging when slack, taut + vibrating), hook clamp, a winch truck/anchor at b on the ground if fitting.
 lance   {c:'lance',o,d,power} sent repeatedly (~20/s) while the finger is held: melts through concrete and steel; event {e:'lance',p,n} per hit for sparks/slag/glow.
 drop    {c:'drop',o,d,mass 0..1,height 5..60}  steel block released above the tapped point: event {e:'ball',id,slot,r,kind:'weight',density}; it is a CUBE of half-size r (own mesh: painted ballast block, hazard stripes, lifting eye). 
 pick    {c:'pick',o,d} -> {e:'pick',p,n,floor} | {e:'pick',p:null}   for camera focus.

## 5. Close-up camera (RENDER) and quiet HUD (FEEL)
 world.closeTo(p,n)  fly the camera to about 7 m from p, facing it (n flattened) at human-ish height, widening fov smoothly (22 -> ~48) so it feels like standing in the space; pivot = p. Works inside rooms and at any floor.
 world.zoom continues seamlessly between far iso and close-up (fov follows distance), min distance ~1.5 m, near plane adapts. Geometry between the camera and the pivot that blocks the view is cut away (dithered clip in the shader within a small cone/plane, building chunks, decor, glass, props).
 world.move(forward,right,up) metres, camera-relative flattened: moves pivot, damped. world.closeness 0..1. world.resetView() leaves. Texture detail must hold up at 2 m: aggregate, form lines, cracks, furniture.
 HUD: double tap = pick + closeTo at that place (any tool, must not misfire the tool). When close: floor up/down buttons, a small thumb-stick for walking, "Exit" button. One control collapses the whole HUD to a tiny strip: current tool bubble (tap = tool picker), and for C4 a compact detonate; all tools remain usable while collapsed. Collapse also happens automatically (peek) while the finger is dragging and during a collapse.

## 6. New buildings (SIM): twins, garage, cooling, gate, viaduct (FEEL: elevations.js silhouettes; switcher must scroll well with 11). New prop types: 'car' [1.8,1.45,4.2] (z length), 'planter' [1.6,.6,.6], 'lamp' [.4,3.2,.4].
 ids/names: twins "The Tandem" two 14-floor towers with a sky bridge; garage "Level Five" open parking decks; cooling "Number Two" hyperboloid cooling tower; gate "The Gate" hollow-square office arch; viaduct "Old Viaduct" elevated road on piers. Columns/core may be off-centre; footprints up to 32 x 24 m.
