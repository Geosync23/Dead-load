> Superseded by the documents one level up. Kept as background: these were the interface agreements while the first six versions were built. "CONTRACT.md" is architecture.md here.

# DEMOLITION PROTOTYPE - module contract
In-browser 3D building-demolition physics toy. Target: high-end Android phone, touch first, also desktop mouse. Portrait AND landscape.
Plain ES modules, no bundler, no TypeScript. `three` (r188) resolves through an importmap in index.html to ./vendor/three.module.js.
If you need a three addon copy it from node_modules/three/examples/jsm to vendor/addons/ and keep its imports resolvable ('three' bare import ok).
No network access at run time: every texture, sound, model is procedural. No external assets except Google Fonts css.
CSP: no eval, no remote fetch, no alert/confirm. Audio only starts after a gesture. localStorage only in try/catch.
Units: metres, kg, seconds. Y up. Ground is y=0. Building is centred on origin. Building plots fit within +-16 m in x/z, height up to ~65 m.
Game name: "Dead Load". Art direction: late golden-hour miniature diorama city block; warm low sun, long soft shadows, cool sky fill; pale
real concrete, teal-tinted glass, warm brick/plaster neighbours. Default camera isometric-ish (long lens perspective, fov ~22). NOT dark, NOT neon.
HUD: demolition contractor's kit - chalk-white panels, near-black ink, one accent signal red-orange #f0431e; condensed bold signage type.

## Threads
src/sim runs in a Worker (falls back to main thread). It is authoritative for physics, structure, raycasts. main.js interpolates snapshots.

## Core trick: rest space + body slots
All concrete vertices are in REST world space (as built). Each chunk belongs to a body *slot*. World position = q(slot)*rest + t(slot). Slot 0 is the static
standing structure = identity. The renderer keeps ONE big BufferGeometry (append-only, preallocated) and two float data textures:
 bodyTex  : 2 texels per slot : [qx,qy,qz,qw] [tx,ty,tz,0]
 chunkTex : 2 texels per chunk: [slot, util, damage, flag] [ux,uy,uz, scorch]
 flag: 1 = visible, 0 = gone, 2 = concrete hidden (it was split into newer chunks) but its attached decor stays and follows `slot`.
 util: structural utilisation 0..~1.5 (1 = failing). damage 0..1 (cracking). u = visual sag offset in metres, REST space, ADD to rest pos before the body transform.
MAX_SLOTS=2048, MAX_CHUNKS=12288, MAX_VERTS=600000 (src/sim/const.js exports these).

## Geometry batch `Geo` (initially and whenever chunks split at run time)
{ pos:Float32Array 3/vert, nrm:Int8Array 3/vert (normalised, *127), mat:Uint8Array 1/vert, cid:Uint16Array 1/vert, idx:Uint32Array }  idx is relative to the batch.
Flat-shaded faces; verts are not shared among faces. mat ids (src/sim/const.js MAT):
 0 RAW   fracture face: grey aggregate, stones, rough
 1 EXT   exterior facade paint/concrete (per-building tint)
 2 INT   interior plaster (warm white)
 3 FLOOR floor finish (timber/terrazzo/tile)
 4 ROOF  roof membrane/gravel
 5 CORE  exposed structural concrete (board-marked), columns/beams/slab soffit
 6 ACC   accent paint (per-building accent)
 decor (attached boxes; visible when flag>=1): 7 FRAME dark aluminium window frame/mullion, 8 RAIL painted metal railing, 9 WOOD door, 10 SIGN bright signage/awning
 11 BRICK brick facade
Texture procedurally in shader from REST position (triplanar) so patterns are continuous across cracks.

## `built` message (sim -> main, after init)
{ type:'built', info:{id,name,blurb,floors,height,footprint:[w,d],mass,palette:{ext,acc,int}(hex numbers), chunks}, geo:Geo, chunkCount,
  panes:[{id,cid,c:[12 floats: 4 corners, rest space, in loop order],n:[3]}],   // glass; follows chunk cid's transform
  props:[{id,type,slot,p:[3],yaw,s:[w,h,d],hue 0..1}],  // p = centre of box s, rest space. world = body(slot) * rest matrix
  floorsY:[y of each floor] , columns:[{p:[3],h,load}] }
prop types: desk chair sofa bed table shelf fridge plant tv bath cabinet | roof: tank (cylindrical water tank with legs) ac antenna vent solar dish
Prop breakup: event 'propBreak'.

## `frame` message (sim -> main, one per sim step)
{ type:'frame', n, time, slots:number (count in use), bodies:Float32Array(8*slots) [qx,qy,qz,qw,tx,ty,tz,active],
  chunks: Float32Array(8*chunkCount) or null when unchanged (same layout as chunkTex), geo: Geo or null (append), events:[...], stats }
stats {stepMs, bodies, awake, chunks, standing 0..1 (mass still attached to ground), topY, maxUtil, strain 0..1 (how close to failing overall), rubble}

## Events  (p world space, arrays of 3)
{e:'impact',p,f 0..1,m:'concrete'|'prop'|'ball'}   {e:'dust',p,s 0..1 amount,v:[3]}   {e:'crack',p,f} bond failed   {e:'creak',p,f} structure under sustained overload
{e:'powder',p,s} concrete pulverised    {e:'glass',id,p,v:[3],imp:0..1}  pane id shattered  {e:'blast',p,r,k 0..1 strength}  explosion
{e:'hit',tool:'hammer'|'cut'|'c4',p,n,k}   {e:'miss'}   {e:'cut',pts:[[3],[3]..]} glowing cut line, REST space on static or world
{e:'c4',id,cid,p,n} charge stuck (p,n REST space of chunk cid)   {e:'c4off',id}
{e:'ball',id,slot,r,kind:'cannon'|'wreck',density}   {e:'ballGone',id}   {e:'propBreak',id,p,v}
{e:'rebar',id,ca,pa,da,cb,pb,db,r}  exposed bar bridging chunk ca (rest point pa, rest unit direction da pointing out of ca) and chunk cb (pb, db pointing out of cb)
{e:'rebarSnap',id}  bar broke: becomes two bent stubs (one on each chunk), length ~0.3-0.7
{e:'tips',list:[{id,p,h,why,score 0..1}]}   recommended columns to hit (rest space, floor-level centre p, height h)
{e:'down',standing}  building judged demolished    {e:'settled'}

## Commands (main -> sim) host.send({c:...})
{c:'init',building,seed,quality:'low'|'med'|'high'}
{c:'hammer',o,d,power 0..1}  (o,d = world ray)   {c:'c4',o,d,size 0..1}  {c:'boom',stagger seconds}  {c:'c4clear'}
{c:'cut',rays:[[o,d],[o,d]]} slice between two consecutive drag rays    {c:'cutTap',o,d} instantly severs the thing tapped
{c:'wreck',on:true,o,d,mass 0..1} show wrecking ball   {c:'wreckTo',p:[3]} drag target of the BALL (world; sim pulls it with a strong spring)  {c:'wreckFree'} finger released, ball swings on chain from its hook  {c:'wreck',on:false}
{c:'cannon',o,d,speed m/s,density kg/m3,radius}  {c:'clearBalls'}
{c:'time',scale}  {c:'tips'} {c:'quality',quality}
wrecking ball: chain hangs from a hook that sim positions; frame.stats.wreck = {hook:[3], ball:[3], r} or null.

## Renderer module  src/render/world.js  (OWNER: worker RENDER)
export async function createWorld(canvas,{quality}) -> world:
 world.three {scene,camera,renderer}
 world.load(built)            clears the previous building completely
 world.appendGeo(geo)
 world.setBodies(Float32Array 8/slot, slots)   already interpolated, called every render frame
 world.setChunks(Float32Array)
 world.event(ev)              renderer handles: glass (hide pane), rebar, rebarSnap, ball, ballGone, propBreak(hide), c4, c4off, tips, cut; ignores others
 world.setWreck(w|null)  crane hook, chain links, ball
 world.setLoadView(bool)      animated blend ~0.4s into the structural X-ray view
 world.setTips(bool)
 world.setQuality(q)  world.resize(w,h,dpr)  world.render(dt)
 world.shake(amount)  world.focus({height,footprint}) fits camera to the building, animated
 world.camera controls: world.orbit(dx,dy) world.pan(dx,dy) world.zoom(factor,cx,cy) (pixels)  world.resetView()
 world.ray(xNdc,yNdc) -> {o:[3],d:[3]}
 world.slotPoint(cid,p) -> world space point of a rest point on a chunk    world.paneInfo(id) -> {c:[12 world floats],n} for spawning shards
 world.city  static scenery group. world.sun, world.envTint for FX
## FX   src/fx/fx.js   (OWNER: worker FEEL)
export function createFX(world) -> { event(ev), update(dt), setQuality(q), clear() }  adds its own objects to world.three.scene
## Audio src/audio/audio.js (OWNER: worker FEEL)
export function createAudio() -> { unlock(), event(ev), update(dt,stats), setMuted(b), ui(name) }
## UI  src/ui/ui.js + index.html + src/ui/style.css (OWNER: worker FEEL)
export function createUI({world,send,audio,fx,buildings,onBuilding,onReset}) -> { update(stats,dt), event(ev), loading(progress 0..1|null,text) }
 owns pointer input on the canvas and all tool interaction; buildings=[{id,name,blurb,floors,height,tag}]
## main.js (OWNER: LEAD) glue, interpolation, sim host.   src/sim/** (OWNER: LEAD)
Dev server: node serve.mjs PORT.  Playwright+chromium preinstalled (require('playwright') / software GL is slow - judge look, not fps, there).
