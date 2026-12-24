> Superseded by the documents one level up. Kept as background: these were the interface agreements while the first six versions were built. "CONTRACT.md" is architecture.md here.

# Dead Load v3 - additions (same ownership and rules as architecture.md / architecture-v2.md)
Feedback on v2: keep the finish an even colour (done in chunkMaterial: do not reintroduce tint from damage, util, loose or soot).
New: a giant, oversized bucket appears on one tap, tips over and releases a wave. Leftover water fills the gaps in the building and rubble; its volume is conserved.

## Commands
 {c:'wave',o,d,size 0..1}  one tap: bucket drops in on the camera side of the site, about 25-30 m from the tapped point, and pours towards it. Ignored (event miss) while a bucket is already there.
 {c:'waterClear'}          drains everything.
## Events
 {e:'bucketIn',p,r,h}  lands with a thud ; {e:'bucketTip',p} starts to pour (~1.1 s later) ; {e:'bucketOut',p} vanishes
 {e:'splash',p,s 0..1,v}  strong water hits (max ~6 per step): spray, mist, sound
## stats.water = null | {total, bucket, moving, pooled, drained, rate 0..1 (how violently it is moving, for audio)}  cubic metres; bucket+moving+pooled+drained = total
## Renderer
 world.setWater(w|null, t)  every frame, t = blend 0..1 between snapshots. w = {
   n, a:Float32Array(n*4) previous xyz+foam, b:Float32Array(n*4) current xyz+foam (same index = same particle; draw mix(a,b,t)), r: particle radius in m (about .3-.45),
   N:128, size:128 (metres; cell (i,j) centre = (i+.5-64, j+.5-64), row major j*N+i), sheet: Float32Array(N*N*4) = [surface height y, depth m, foam 0..1, speed m/s], sheetId (changes when sheet changed),
   bucket: null | {p:[x,y,z] centre of the base when upright, yaw (pour direction = [sin yaw,0,cos yaw]), tilt radians (0 upright, about 1.75 poured out; it rotates about the front bottom edge: p + pourdir*r), r top radius, h height, fill 0..1, k 0..1 appear/vanish scale} }
 Moving water = particles (up to ~7000), calm water = the sheet (standing flood around the rubble, through the ground floor and the streets). They must read as ONE liquid:
 screen-space fluid at reduced resolution (depth + thickness splats, include the sheet surface in the same buffers, smoothing, normals, refraction of the scene behind, absorption by thickness, sun glint, sky reflection, foam),
 hidden correctly by buildings, close-up camera inside flooded rooms must work, load view gets a simple translucent style. Cost only when water exists; must hold on a phone GPU (half or third resolution, few passes, cheap low-quality path).
 Bucket: hugely oversized galvanised/painted bucket with handle, rim, rivets, stylish, water surface inside following fill. Real shadow.
## UI (FEEL)
 11th tool 'wave' (icon: tipping bucket), slider Size (says cubic metres: 400 + 2200*size^1.3), one-tap use, 'Drain' button when water exists, small readout of water (moving / standing). Sounds: bucket landing (huge hollow metal clang), pour/roar that follows stats.water.rate, splashes, dripping, calm lapping. Spray/mist FX on splash.
