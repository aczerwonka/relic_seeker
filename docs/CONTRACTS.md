# RELIC SEEKER: contracts and working rules for parallel agents

Third-person 3D action-adventure (mid-2000s tomb-exploration feel, ORIGINAL heroine "Nina", a cartographer, original world) in Babylon.js 9 (`@babylonjs/core`), Vite 8, TypeScript 7 strict. 100% procedural assets, offline, no CDN. It must look like a *tech demo*: rich, believable, atmospheric. Players: PC and Edge on Xbox.

## Rules
- Types live in `src/core/contracts.ts`; implement them exactly, do not edit that file. If something is truly missing, export an extra optional thing from your own module.
- Touch only files you own (your brief lists them) plus your own `dev/<you>.html` + `dev/<you>.ts` harness and `dev/shoot-<you>.mjs`. No `npm install`, no git commands, never kill processes you did not start.
- Tree-shakable deep imports only: `import { Mesh } from '@babylonjs/core/Meshes/mesh'`. Remember side-effect imports where needed (e.g. `@babylonjs/core/Meshes/thinInstanceMesh`, `.../Rendering/depthRendererSceneComponent`, `.../Particles/particleSystemComponent`, `.../Lights/Shadows/shadowGeneratorSceneComponent`, `.../Materials/Textures/...`). Never import from the `@babylonjs/core` root.
- WebGL2 engine only. Shaders GLSL via `ShaderStore`/`Effect.ShadersStore` or a PBR `MaterialPluginBase`.
- `ctx.headless === true` (NullEngine in Node, no DOM): your factories must still return objects with correct geometry/API but skip canvas, textures, shaders, particles.
- Deterministic: seeded random (write a tiny mulberry32), no `Math.random()` for geometry/textures.
- No allocations per frame in `update` hot paths (reuse temp vectors). Freeze world matrices/materials when static.
- Budget at quality `balanced`: 60 fps at 1080p on Xbox Series S and mid PCs. `ultra`: go richer.
- Colours: sRGB values in canvas; `Color3` given to PBR is linear. Final image: ACES + bloom (threshold .85) + slight grading + vignette, exposure about 1.
- Lights in every PBR shader: 1 hemispheric, 1 directional sun (cascaded shadows), 4 (balanced) or 6 (ultra) pooled point lights; `maxSimultaneousLights = 8`. PBR point-light intensities: torch ≈ 40, brazier ≈ 90, great bowl ≈ 160.
- Zones: 1 Sunken Courtyard (golden hour, warm low sun, clear pool, waterfall), 2 Cascade Caverns (dark, wet, cold light shafts through roof cracks, torches), 3 Hall of Gears (huge round temple, oculus with sun shaft, gold, gears, mirrors), 4 Sun Sanctum (open arena above clouds, orange sunset, fire bowls, embers).
- UV convention for world geometry: metres / 4 (1 UV unit = 4 m).
- Code: concise, strict, comments only where they explain a reason. No TODOs or stubs left.

## Looking at your work (mandatory for visual modules)
This box is a weak 4-core mini-PC shared by several agents. A *real* GPU works headless in Chromium:
`chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] })` from `@playwright/test`.
Start your own vite on your own port (`npx vite --port <port> --strictPort --host 127.0.0.1`, in the background; stop it when done), open `dev/<you>.html`, take PNGs into `dev/shots/`, and Read them. Iterate until it looks genuinely good: judge like an art director (silhouette, material readability, scale, lighting), not "it renders". Use one browser at a time, viewport 960x540, stop the render loop after the shot, and keep each script well under a minute. Also assert zero console errors / shader compile warnings.
Type check: `npx tsc --noEmit 2>&1 | grep <your files>` (other agents' files may be temporarily broken).
Final report to the lead: exported API with exact signatures incl. extras, caveats, ≤ 40 lines.

## Props API (`src/assets/PropsBuilder.ts`, helpers in `src/assets/Geometry.ts`)
`export class Props { constructor(ctx: Ctx, mats: MaterialLibrary) ... }`, every factory below is a method. `PropPart = { root: TransformNode; meshes: Mesh[] }`; interactive ones add setters. No physics here: the level code adds colliders from the documented dimensions, so visuals must match the stated dimensions within ~5 cm on walkable tops and climbable edges. Every mesh gets normals, UVs (metres/4) and vertex colours (baked fake AO: darker near the bottom/crevices, slight per-block tint). Static meshes keep plain materials from `mats.get()` so the level code can merge them by material (same vertex attributes everywhere: position, normal, uv, color).

Static:
- `block(w,h,d,{mat,seed?,bevel?,wear?,moss?})`: Mesh, origin at centre. Chamfered worn edges, chips, subtle displacement on faces, top stays flat.
- `column({height,radius,mat,broken?,seed?})`: origin bottom centre, fluted drum shaft, plinth, capital; `broken` gives a jagged-looking but walkable flat top at exactly `height` (no capital).
- `arch({span,height,depth,thickness,mat,seed?})`: origin bottom centre, passage along z, voussoirs with keystone.
- `rock({w,h,d,mat,seed,flatTop?})`: origin centre; flatTop gives a walkable top at +h/2.
- `cliff({width,height,depth,mat,seed})`: big natural wall facing -Z, origin bottom centre, back side closed enough to cast shadows.
- `caveShell({width,depth,height,seed,holes:{x,z,r}[],doors:{side:'n'|'s'|'e'|'w',at,width,height}[]})`: inward-facing cave walls + vaulted ceiling + stalactites, origin at floor centre, no floor. Holes in the roof really open (sun shines through and shadows must work: ceiling must cast shadows). Local relief stays outside the width×depth box up to 3 m height.
- `tunnel({width,height,length,mat,seed})`: along z, origin at start floor centre, inside faces, no floor.
- `rotunda({radius,wallHeight,domeHeight,oculus,seed,doors:{angle,width,height}[]})`: zone 3 shell: pilasters, relief frieze, gold trims, coffered dome with an open oculus, dome also blocks sun from outside (shadow caster). Angle 0 = +Z, clockwise from above.
- `vines({width,length,count,seed})`: hanging from y=0 down, facing -Z, leafy, gently swaying (vertex shader or none).
- `foliage({width,depth,count,seed,kind:'grass'|'fern'|'mixed'})`: thin instances, origin centre at ground.
- `rubble({width,depth,count,seed,mat})`, `chain({length})` (hangs from y=0), `stalactite({length,radius,seed})`.
- `statue({height,mat,seed})`: monumental original guardian (e.g. seated or standing hooded figure holding a sun disc), readable silhouette, faces -Z.
- `sunRelief({radius,mat})`: big carved sun disc, faces -Z.
- `altar({width,height,depth})`, `pedestal({height,radius})`.
Interactive (all return PropPart plus):
- `lever()`: ~1.2 m high base+arm, faces -Z; `setT(0..1)`.
- `counterweight({size})`: stone weight with chain up from its top.
- `gate({width,height,thickness})`: two huge relief stone doors with a golden sun split down the middle; `setOpen(0..1)` slides them sideways apart; origin bottom centre.
- `bars({width,height})`: `setOpen(t)` sinks into the floor. `cage({radius,height})` circular, same setter.
- `brazier({size})`: bronze bowl on tripod, `fireY` number. `greatBowl({size})`, `fireY`.
- `drawbridge({width,length})`: origin at hinge, lies along +Z at t=1 with top at y=0, upright at t=0; `setT`; with chains.
- `plankBridge({width,length})`: same convention (falls from upright to flat), wood.
- `crystalTarget({color,size})`: glowing crystal in an iron clamp, `setBroken(b)`. `shieldTarget({radius})`: round bronze shooting target with sun boss, faces -Z, `setBroken(b)`.
- `plate({size})`: floor pressure plate with gold rim, top at y=.08, `setT(1)` pressed flush.
- `pushBlock({size})`: carved stone cube with bronze corners, origin centre.
- `mirror()`: pedestal + rotating polished disc in golden frame, beam height 1.6 m, `head: TransformNode` (its local +Z is the mirror normal).
- `emitter()`: wall-mounted golden sun lens, faces +Z, beam leaves at the origin; `setOn(b)`.
- `altarCrystal()`: central pedestal with floating crystal at 1.6 m; `setCharge(0..1)`, `update(dt)`.
- `gear({radius,thickness,teeth,mat})`: axis Y, top at +thickness/2, walkable flat top, spokes/engraving but no see-through holes.
- `collapseTile({size})`: cracked stone tile thickness .4, top at y=0.
- `blade({length})`: pivot at origin, hangs down -Y, swings about local Z axis, crescent steel blade 1.6 m wide at the end, iron shaft.
- `relic()`: the Golden Sun Relic (~.5 m), `update(dt)`. `artifact(i: 0..4)`: ~.35 m golden treasures: 0 chalice, 1 mask, 2 scarab, 3 idol, 4 crown; `update(dt)` slow spin + bob.
- `checkpoint()`: small sun-stone pillar lamp, `setLit(b)`.

## Stages 5 to 8 (built in parallel)
| zone | file | z range | exported entry | id of the first checkpoint (lamp `null`) | secrets (index) |
|---|---|---|---|---|---|
| 5 canyon pyramid | `Zone5_JungleTemple.ts` | 400–570 | `AZTEC` | `aztec` | 5 6 7 |
| 6 heart of the pyramid | `Zone6_PyramidHeart.ts` | 590–812 | `HEART` | `heart` | 8 9 |
| 7 avenue of sphinxes | `Zone7_SphinxAvenue.ts` | 830–1050 | `DESERT` | `desert` | 10 11 |
| 8 tomb of the pharaoh | `Zone8_PharaohTomb.ts` | 1070–1290 | `TOMB`, `CROWN` (altar of the finale, she stands 1.7 m south of it) | `tomb` | 12 13 |

- The zone is a pure function of z (`ZONE_LIMITS`), so everything of a stage, also what lies far to the side, stays inside its z range. Each of these stages is an island: nothing of another stage is drawn. The way on is `g.travel(zone)` from an `act` (fades out, saves, places her at the entry). Zone 5 ends with `world.summit` (the session then cuts to 6), zone 8 with `world.crown` (victory).
- Falling 11 m below the last firm ground is a setback, so pits need at least 12 m of depth with solid walls or a hazard water/`g.setback`.
- Never leave a softlock: every fall ends in a setback or at a place with a way back, every opened passage and solved puzzle is in `world.persist` (key prefix `z6-`, `z7-`, `z8-`), moving things are pure functions of `world.time` or reset themselves.
- Puzzle logic goes into its own file without engine imports, like `PuzzleSystem.ts`; `load` survives missing or broken data.
- Passages opened one after another: `Door` in `src/world/Mechanics.ts` (also `platform`, `spikes`); collapsing slabs, vines, lifts, blades and turning beams see `LevelKit`, zones 4 and 5. Show what a switch did with `g.cutscene`.
- Movement limits (README): jump 1.4 m up and about 4 m far, with sprint 5.5 m, ledge grab up to 3.3 m above the feet, passages at least 1.15 m wide and 2 m high (1.35 m when crouched). Plan comfortable jumps of 2.6 to 3.4 m, demanding ones up to 4 m.
- Enemies: `k.den({ key, kind, y, area, wake, spots, hint?, name? })` on flat, firm ground inside a room; a `name` shows the bar of a boss. Kinds: wolf, puma, bear, jaguar, jackal, scorpion, mummy, sentinel. Leave 8 × 8 m or more for a pack, 12 × 12 for a sentinel. Medkits near fights, checkpoints before every hard part.
- The bot walks the whole stage in `tests/unit/route<N>.ts`; `npx vitest run --dir tests/unit zone<N>` builds only that stage (seconds).
- Budget of a stage: not more geometry and draw calls than zone 2 or 5 (`ZONES=67 URL0=http://127.0.0.1:<port>/ node dev/zone-cost.mjs mini`). Large closed-off parts go into `k.cell(...)`.

### Working next to the others
- One vite per agent without reloads: `npx vite --config dev/still.vite.mjs --port <port> --strictPort`. Pictures: `PORT=<port> ZONES=<n> node dev/shoot.mjs name:x,y,z,yaw,pitch[,options]`.
- Everything that opens a browser runs under the shared lock: `flock /tmp/relic-gpu.lock <command>`. Vitest: only your own files, at most one run at a time, never the whole suite (the lead runs it).

### Egypt props (`src/assets/props/egypt.ts`, `new EgyptProps(g.ctx.scene, g.mats)`)
Origin bottom centre unless stated, front towards -z, visuals within 5 cm of the stated size on walkable tops and edges.
- `obelisk({height,seed})` base 0.11 height wide, gold tip. `sphinx({length,seed})` lies along z, head at -z; width .36, back .38 length high (flat, walkable from z = -.1 to +.4 length), head up to .62 length. `lotusColumn({height,radius,seed,broken?})` abacus 2.6 radius wide.
- `pylon({width,height,depth,gate:{width,height},seed})` two battered towers with a free passage along z, lintel up to .8 height. `glyphWall({w,h,d,seed,faces?})` origin at the CENTRE.
- `anubis({height,seed})` standing guard, footprint .3 × .34 height. `pharaoh({height,seed})` seated, footprint .42 × .6 height.
- `sarcophagus({length,seed})` + `setOpen(t)` slides the lid towards +x; .42 length wide, lies along z. `stoneDoor({width,height,seed})` + `setOpen(t)` rises into the wall above, .5 m thick. Fits `Door`.
- `dial({radius,sign})` round turning seal, origin at the CENTRE, `setTurn(angle)`, `setLit(b)`; signs 0 eye, 1 ankh, 2 scarab, 3 sun, 4 feather, 5 water.
- `spikes({width,depth})` + `setT(t)`: floor plate with holes, top at y = 0, spikes 1.1 m. `canopic({height,kind:0..3})` jars: human, jackal, falcon, baboon.
- `barque({length})` boat of the sun, origin at the TOP of its flat deck 2.4 m wide. `slab({w,h,d,seed})` carved platform, origin at the centre of its TOP.
- `scales({height})` + `setTilt(-1..1)`. `pots({count,radius,seed})`, `treasure({size,seed})` heap of gold, `farPyramid({base,height,seed})` scenery.
- Materials: `'sand'` (dunes, use `k.terrain`), `'glyphs'` (painted hieroglyphs).
- Extras: `fallenObelisk({length,seed})` lies along z, tip at -z, broken in two; flat walkable upper side at y = .085 length, .085 length wide at the foot, about .06 at the tip (the last tenth is the golden point, do not walk there). `brokenHead({size,seed})` colossal head on its cheek, about size wide, .75 size high above the ground, rubble around it.
- `starCeiling({w,d,seed})` origin at the centre of its UNDERSIDE, w along x, d along z, .24 thick, dark blue with golden stars. `wingedLintel({width,height,depth,seed})` origin at the centre of its UNDERSIDE, winged sun on both faces, the cavetto on top overhangs about .12 height on every side.
- `wallPainting({w,h,seed})` figures in profile, origin at the bottom centre of its BACK, .1 thick, faces -z. `sandDrift({width,height,depth,seed})` the wall stands at z = 0, the sand runs out to -z.
- Notes: `glyphWall` takes `plain: true` (no painted dado and frieze). `scales().pans` are the two nodes that carry the pans. `barque`: stems reach about 1.5 m beyond both ends, the stern curls back over the deck about 3 m up, steering oars at +z; eyes and hull hang 1.5 m below the deck. `sarcophagus`: head at +z, body top at .34 length, the open lid leans at the +x side and needs about .45 length from the axis. `pylon`: flag masts reach about 1.25 height, the cornices stand out up to .55 m in front of depth / 2.
