# Skills log

Only skills that were really loaded with the Skill tool are listed. All 11 skills in the brief were available, each under a `name:name` prefix.
Parallel method used: **(b) parallel subagents**. No dynamic-workflow tool exists in this session.

| Skill | Agent | Phase | What it changed in the build |
|---|---|---|---|
| aircraft-reference-sheet | Lead, 1 Reference | 1 References | 1 % scale rule rejected the plan view of the USAF three-view (length and span disagreed by 1.1 %), so the plan outline was measured from a near-orthographic belly photo; confidence tag on every value; YF-22 images rejected |
| procedural-hard-surface-threejs | Lead | 2 Geometry | Order of work; one shared body shell with real recesses; mirrored winding instead of negative scale; one atlas for colour, roughness and normals |
| threejs-procedural-geometry | Lead | 2 Geometry | Shape-preserving monotone interpolation in `geo.js`; topology and coplanar/clash gates; per-part audit before any merging; its audit kit copied to `vendor/` |
| procedural-hard-surface-threejs | 2 Airframe, 3 Mechanical, 4 Cockpit, Geometry fixer | 2 Geometry | Blockout, primary, secondary order; every opening is a real recess; each moving part has its own pivot on the hinge line; left side is mirrored geometry with flipped winding |
| threejs-procedural-geometry | 2 Airframe | 2 Geometry | Aligned-column lofts, openings kept in one closed shell; its clash audit exposed sliver triangles the topology audit does not count |
| procedural-hard-surface-threejs | Geometry fixers 2, 3 and 4, Surface fixer 3 | 2 Geometry | Hinge lines moved onto the skin; nose doors, side bay doors and flat nozzle flaps rebuilt from measured edges; wheel wells given frames, stringers and pipes |
| threejs-procedural-geometry | Geometry fixers 2, 3 and 4, Surface fixer 3 | 2 Geometry | Intake gap rebuilt as one smooth channel; denser nose stations and keel columns; crossing tests over the full travel of each door; tyre contact flattening |
| threejs-procedural-geometry | 3 Mechanical, Geometry fixer | 2 Geometry | Load-flattened tyres, sweeps, bevels; topology and collision checks drove most fixes |
| threejs-procedural-geometry | 4 Cockpit | 2 Geometry | Lofted limbs and cushions, glass shell with real thickness, bevelled rims, named parts kept separate for audits |
| threejs-materials | 5 Surface, Surface fixers 1, 2 and 3 | 3 Surface | Premultiplied glass without a transmission pass; decals with polygonOffset and no depth write; one shared skin material |
| threejs-textures | 5 Surface, Surface fixers 1, 2 and 3 | 3 Surface | Only colour maps tagged sRGB; nearest filtering for line data, mipmaps and anisotropy for region and noise maps; flipY=false on exported maps |
| threejs-lighting | 6 Viewer, Viewer fixers 1 and 2 | 3 Lighting | Generated PMREM environments turned with `environmentRotation`; fitted shadow camera redrawn only when something moves; engine light in candela kept at 0 when off so no shader is rebuilt |
| threejs-interaction | 6 Viewer, Viewer fixers 1 and 2 | 4 Controls | One set of pointer events for mouse and touch; picking against an explicit part list; `setAnimationLoop` |
| threejs-performance | 6 Viewer, Viewer fixers 1 and 2 | 6 Speed | Static parts merged by material; whole-frame counters; capped pixel ratio; `compileAsync`; duplicate shader compile found and removed (98 programs down to 43) |
| model-visual-qa | 7 Reviewer, Reviewers 2, 3 and 4 | 6 Review | Ran the scoring loop; cameras solved from known points in the photos so renders and photos match; 25 ranked faults traced to a cause and file |
| threejs-visual-validation | 7 Reviewer, Reviewers 2, 3 and 4 | 6 Review | Single-sided clay and measured outline comparison at 74 stations (within about 3 cm) |
| threejs-temporal-stability | 7 Reviewer, Reviewers 2, 3 and 4 | 6 Review | 0.3 px sweep at 2, 10 and 27 m; showed the canopy joint is the worst flicker source |

Bundled scripts: `vendor/geometry-quality-kit/*.js` was opened in the Files pane before its first run. `threejs-visual-validation/scripts/measure.py` was not run: there is no Python on this machine.

## Part 2 (23-24 December): "make it even better"

| Skill | Agent | Phase | What it changed |
|---|---|---|---|
| threejs-interaction | Flight | Features | On-screen stick, throttle and keys that take over from orbiting only on their own controls |
| threejs-materials | Flight | Features | Vapour drawn as soft layers that respect depth and compile only on first use |
| threejs-temporal-stability | Flight | Features | Second-order motion and vapour noise tied to the aircraft; page returns to rest when level |
| threejs-lighting | Scene | Surroundings | Rain at night with floodlight masts, time of day on the runway, light at altitude |
| threejs-performance | Scene | Speed | Extra motion step with 2 samples, smaller mirror at night, paired speed runs |
| threejs-temporal-stability | Scene | Surroundings | Seams fade to their average below one pixel; flicker compared with round 4 |
| threejs-interaction | Interaction | Features | Hands-on parts, photo mode, tour, pilot's seat, menu and keyboard help |
| threejs-performance | Interaction | Speed | extremes() from 239 to 1.7 ms per frame; shaders prepared behind the veil |
| threejs-materials | Surface | Surface | Fine paint layer, nozzle metal, rain film, canopy glass, live HUD |
| threejs-textures | Surface | Surface | Woven pattern and saw-tooth edge removed at their source; one extra read on high only |
| procedural-hard-surface-threejs | Geometry | Geometry | Weapon bay structure, gear, cockpit controls, wingtip lights |
| threejs-procedural-geometry | Geometry | Geometry | Smooth intake duct; clearances and closed solids checked |
| model-visual-qa | Reviewer | Rounds 5 and 6 | Scored fixed views against the photos; found the blurred flame squares and the near-black intakes |
| threejs-visual-validation | Reviewer | Rounds 5 and 6 | Close, middle and far views, burner and night checks, near-black and white shares |
| threejs-temporal-stability | Reviewer | Rounds 5 and 6 | Flicker sweeps; the sunset rear view was worse than round 4 and was then fixed |
