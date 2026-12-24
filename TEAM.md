# F-22A build contract (read fully before writing code)

Production F-22A Raptor, exterior only, public information. All geometry, textures and light come from code. Never import or trace
another 3D model. Hyperrealistic is the bar: judge your renders against the reference photos, not against "good for code".

## Fixed facts
- Three.js **r186** (`0.186.0`) from jsdelivr through the import map (`three`, `three/addons/`). WebGLRenderer only. No WebGPU, no TSL.
- Metres, **+X forward, +Y up, +Z right wing, origin at the nose tip**. The tail is at x = -18.92. Ground is at `ref.dimensions.groundY.value`.
  Skill examples that use +Z forward or a ground origin must be converted. Reuse their methods, never their vehicle shapes.
- `reference/reference.json` is frozen. Read dimensions from it (`ctx.ref`), never retype or silently change them. Every leaf is `{value, confidence, source}`.
  If a value is clearly wrong against the photos, say so in your report and override it in ONE commented constant in your module.
- Reference photos: paths in `reference.json -> photos` (scratch folder). Look at them. Often.
- Plain ES modules, no bundler, no Node, no Python on this machine. Relative imports only (`../lib/geo.js`). No network calls other than Three.js.

## Who owns which files (write only your own)
| Agent | Files |
|---|---|
| Lead | `src/lib/geo.js`, `src/assemble.js`, `harness.html`, `tools/`, `TEAM.md` |
| 2 Airframe | `src/parts/airframe.js` (+ `src/parts/airframe-*.js`) |
| 3 Mechanical | `src/parts/mechanical.js` (+ `mechanical-*.js`) |
| 4 Cockpit | `src/parts/cockpit.js` (+ `cockpit-*.js`) |
| 5 Surface | `src/surface/*.js`, `src/parts/surface.js` |
| 6 Viewer | `index.html`, `src/viewer/*.js` |
Need a change in a file you do not own? Put it in your report (or a small local wrapper), do not edit it. Never run git commands that write.
No downloads beyond Three.js and public reference photos.

## Module interface (called by `src/assemble.js`)
```js
export function makeBody(ctx)      // airframe only: returns the closed fuselage Mesh3 `body` (named 'fuselage')
export function cut(body, ctx)     // optional: cut your own openings into that shared shell (recess / open + strip + cap)
export function build(ctx, body)   // returns a THREE.Group of named meshes
```
`ctx = { ref, mat(slot), quality, shared, joints, log }`. `ctx.shared.rawBody` is a clone of the uncut skin (use it to make conforming patches).
Export extra helpers other modules need by putting functions on `ctx.shared` (documented in your file header).

**Because every opening is cut into one shared shell, the fuselage stays one closed manifold solid.** Doors are the exact skin that was removed.

### Openings: who cuts what
- Airframe: intake ducts and diverter gaps, nozzle bay ends, wing/tail root pockets, spine vents.
- Mechanical: nose gear bay, main gear bays, ventral weapon bays (2), side weapon bays (2), gun door, refuelling door, arrestor-hook door.
- Cockpit: the canopy/cockpit opening. Surface: small sensor-window recesses.
Openings must not touch each other: leave at least 25 mm of skin between them.

## Toolbox: `src/lib/geo.js` (read its comments; it is ~400 lines)
`monotone(knots)` ripple-free curve - `loftRings(rings,{creaseCols})` - `ringFromHalf` - `interpSections` - `resampleSpans` - `liftingSurface({surf,spans,chords,mask,round})`
(closed wings/flaps with notches, bevels and round hinge noses) - `naca64A(t)` - `revolve` - `tube` - `extrude` (bevelled prism) - `box` - `offsetPoly`, `sawtooth`, `mirrorPoly` -
`Mesh3`: `.recess(view, poly, {near,depth,bevel,floor:'flat'|'offset',slots})`, `.open`, `.strip`, `.cap`, `.capPoint`, `.embed`, `.mirrorZ`, `.merge`, `.smooth`, `.toObject(ctx,{name,pivot,label})` -
`doorFromPatch(cut,{gap,bevel,thickness})` - `VIEW.up/down/left/right/front/rear`, `cantedView(outDir)` - `auditTopology`.
Polygon coordinates: `[x,z]` for up/down views, `[x,y]` for left/right, `[z,y]` for front/rear. Use `near: p => p[2] > 0` style filters to pick the right piece of surface.
Raw THREE geometries are allowed for small parts if they pass the audit, but they need the `uv` convention below only for slot `skin`.
Mirror with `.mirrorZ()` (flips winding), never with negative scale.

## Texture coordinates
`Mesh3.toGeometry` writes atlas UVs from the rest-pose position in aircraft coordinates: one 19 m square atlas, mirrored left/right, u = -x/19,
v bands = upper plan |z| (0..6.8 m), lower plan |z| (6.8..13.6 m), side elevation (13.6 m + y + 2.1). So **model everything in place in aircraft coordinates**
and pass `pivot` to `toObject` for hinged parts. A triangle's `c` field (0 upper, 1 lower, 2 side) forces a chart; otherwise the face normal decides.

## Material slots (use only these names; ask via your report for more)
`skin` (painted grey, atlas) `bay` (white gloss bay paint) `gearWhite` `metalDark` `metalBare` `oleo` (chrome) `nozzleMetal` `nozzleInner` `duct` (intake duct paint) `fan`
`tyre` `rubber` `hose` `brass` `cockpitDark` `cockpitPanel` `seatFabric` `suit` `helmet` `visor` `webbing` `screen` `hudGlass` `glassCanopy` `glassSensor`
`lightRed` `lightGreen` `lightWhite` `lightStrip` `missile` `warnRed` `decal`

## Joints (the viewer drives these; names are fixed)
`ctx.joints[name] = { label, signed, default, set(t) }`; unsigned t is 0..1, signed t is -1..1. `set` must be cheap and exact at both ends.
`gear` (0 up and doors shut .. 1 down; default 1) - `bayMain` `baySide` (0 shut .. 1 open) - `canopy` (0..1) - `flaperonL/R` `aileronL/R` `leFlap` `stabL/R` `rudderL/R` (signed) -
`nozzlePitch` (signed, +-20 deg) - `nozzleOpen` (0..1 throat area) - `gunDoor` `refuelDoor` (0..1). `userData.explode=[dx,dy,dz]` (metres) on a mesh or group gives its exploded-view travel.
`userData.label` + `userData.info` (one factual sentence) make a part clickable in the viewer.

## Rules for geometry
- Silhouette first, then secondary forms, then detail. A small bevel on every visible manufactured edge. Openings are real recesses with depth and content.
- Solid parts: no open or non-manifold edges, no flipped faces, no coplanar overlapping faces (offset touching parts by >= 1.5 mm or sink them >= 3 mm), nothing floating.
- Moving parts must not collide at either end of their travel.
- Triangle budgets (whole aircraft): airframe 130k, mechanical 240k, cockpit 90k, surface 50k. Spend them where the camera goes.
- Name every mesh (`right-main-gear-oleo`, not `Mesh_12`). Right side = `right-...`, left = `left-...`.

## Test loop
The server runs on http://localhost:8922 (if it is down: `perl tools/server.pl &`). From the project folder in Bash:
```
tools/shoot.sh <your-agent-name> "parts=airframe&views=front,rear,side,top,belly,q1,q2,q3,q4&mode=clay&audit=1&out=<your-agent-name>"
tools/shoot.sh cockpit "parts=airframe,cockpit&views=x:-2,1.2,1.5:-4,.6,0:30&mode=clay&joints=canopy:1&out=cockpit"
```
It uses the real GPU, prints build log, errors, bounds and the audit, and saves `review/<out>-<view>.png`; look at them with the Read tool. `x:<camera>:<target>:<fov>` is a free camera
(several: `x:...,x:...`). `mode=clay|wire|normal|lit|back`, `joints=gear:0,bayMain:1`, `sect=x:-8` cuts the model open, `only=`/`hide=` filter by name, `list=1` prints bounds per mesh, `clash=1` runs the
collision/coplanar audit. Clay is single-sided on purpose: holes and flipped faces show up. Use w=1100&h=700 for quick looks to save tokens. Orthographic views cover 15 m (front/rear), 21 m (side), 26 m (top/belly) across the image width.
Look at your own renders critically beside the photos, at least three rounds, before you report.

## Report back (short, no code)
Skills actually loaded and what each one changed; what you built; audit results as printed; dimensions measured; what is estimated or still weak; requests for other files.

## Part 2 (23 Dec): "make it even better" - owners and agreements
| Agent | Files |
|---|---|
| Flight | `src/viewer/features/flight.js`, `vapour.js` |
| Scene | `src/viewer/environments.js`, `effects.js`, `occlusion.js`, `quality.js`, `lod.js`, `merge.js` |
| Interaction | `src/viewer/app.js`, `ui.js`, `overlays.js`, `controls.js`, `selftest.js`, `sound.js`, `index.html`, `features/photo.js`, `tour.js`, `touch.js` |
| Surface | `src/surface/*.js` |
| Geometry | `src/parts/*.js`, `src/lib/geo.js` |
| Lead | `src/viewer/features.js`, `src/assemble.js`, `tools/`, `TEAM.md`, `reference/` |

Feature files follow the contract at the top of `src/viewer/features.js`. Agreements between modules (call them with `?.`, the other side may not be ready yet):
- Scene gives the environment object `env.setAttitude(quaternion)` (turns sky, clouds, sun, light and reflections about the aircraft; identity = level),
  `env.setSpeed(k)` (0 = still, 1 = normal drift, up to 6 = fast), `env.setSun(k)` (runway, 0 = night, .5 = sunset, 1 = midday; `env.canSun` true where it works), and `env.spec.wet` (0..1).
- Surface gives the material set `setWet(k)` (rain film and drops on skin, glass and tyres) and `setHud({ on, pitch, roll, heading, throttle })` (radians; throttle 0..1).
- Interaction adds `mats` to the viewer object, calls `mats.set?.setWet?.(env.spec.wet ?? 0)` on every change of surroundings, and draws `controls` of the active feature.
- The viewer stays a viewer: every feature is off at the start, Escape leaves it, free orbit and zoom keep working, and a feature that is off costs nothing per frame.
