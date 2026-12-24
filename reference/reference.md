# F-22A Raptor reference sheet

Variant: Lockheed Martin F-22A Raptor, production. YF-22 and EMD airframes excluded.

Axes: metres, +X forward, +Y up, +Z right wing, origin at the nose tip. All numbers live in `reference.json`; this page is the overview.

## Summary

| Item | Value | Confidence | Source |
|---|---|---|---|
| Length (m) | 18.92 | published | usaf-infosheet |
| Span (m) | 13.56 | published | usaf-infosheet |
| Height (m) | 5.08 | published | usaf-infosheet |
| Wing area (m2) | 78.04 | published | usaf-infosheet |
| Stabilator span (m) | 8.84 | published | usaf-infosheet |
| Main wheel track (m) | 3.23 | published | usaf-infosheet |
| Wheelbase (m) | 6.13 | measured | usaf-3view |
| Ground plane y (m) | -1.695 | measured | usaf-3view |
| Wing leading-edge sweep (deg) | 42 | published | vt-2005 |
| Wing trailing-edge sweep (deg) | -17 | published | vt-2005 |
| Wing anhedral (deg) | 3.25 | published | vt-2005 |
| Root twist (deg) | 0.5 | published | vt-2005 |
| Tip twist (deg) | -3.1 | published | vt-2005 |
| Root airfoil | NACA 64A-05.92 (5.92% thick) | published | aerospaceweb |
| Tip airfoil | NACA 64A-04.29 (4.29% thick) | published | aerospaceweb |
| Fin cant (deg) | 28 | measured | usaf-3view |
| Fin leading-edge sweep, in fin plane (deg) | 22.9 | measured | usaf-3view |
| Nose axle x (m) | -5.7 | measured | usaf-3view |
| Main axle x (m) | -11.83 | measured | usaf-3view |
| Main tyre diameter (m) | 0.93 | measured | usaf-3view |
| Nose tyre diameter (m) | 0.6 | measured | usaf-3view |
| Nozzle vectoring, pitch (+/- deg) | 20 | published | pw-f119 |

## How it was measured

- **Plan view:** photo a25, a near-orthographic belly shot. Length and span give the same scale to 0.2%. The USAF 3-view plan missed the 1% rule by a hair (1.1%), so it supplies details only, with separate X and Z scales.
- **Side view:** USAF 3-view, 33.76 px/m lengthwise. Vertical scale is fixed to the published 5.08 m height, which is 2.8% stretched against the lengthwise scale.
- **Front view:** USAF 3-view, scaled by span; the height then reads 5.06 m.
- **Typical error:** plan outline +/-0.04 m, side heights +/-0.05 m, upper and lower details +/-0.1 m.

## Rejected values

| Item | Used | Rejected | Why |
|---|---|---|---|
| overall height | 5.08 m (16 ft 8 in) | 5.00 m (16 ft 5 in): aerospaceweb and the caption on the USAF 3-view | USAF/Lockheed 2006 info sheet and current fact data give 16.67 ft; 3-view front view scaled by span gives 5.06 |
| wing area | 78.04 m2 (840 sq ft) | 78.0 m2 / 838 sq ft (aerospaceweb) | Operator value |
| aspect and taper ratio | 2.357 and 0.1685 (VT 2005) | 2.1 and 0.155 (VT 2009, 2011); span 42.5 ft (VT 2009) | b^2/S = 2.356; taper 0.1685 closes the 42/-17 trapezoid, 0.155 does not |
| wing root twist | 0.5 deg (VT 2005) | 5 deg (VT 2011) | The 2011 deck plots 5 deg; the 2005 deck lists 0.5. 5 deg is implausible against photos. Low certainty |
| fin cant | 28 deg measured | 27 deg (one web source) | Two independent measurements from the 3-view agree at 27.9 to 28.0 |
| intake outer lip station | x=-5.75 (photo a25) | x=-5.61 (3-view plan) | Photo is better calibrated; info-sheet render gives -5.73 |
| lower nozzle flap tip | x=-16.82 (a25; 3-view plan -16.86; info sheet -16.80) | x=-16.99 (3-view side) | Three against one |
| 3-view plan scale | Separate X (34.0 px/m) and Z (34.39 px/m) scales, used only for details | Single scale | Length and span disagree by 1.1%, just over the 1% rule. Outline therefore taken from photo a25 (0.2%). With split scales the drawing returns 41.8 deg sweep and matches a25 within about 0.1 m |
| 3-view side scale | 33.76 px/m lengthwise, 32.80 px/m vertical | 33.76 both ways (total height 4.94 m) | Vertical fixed to the published 5.08 m. Fuselage heights could be 3% too large if the extra height is really all in the gear |
| info-sheet render | Dimensions table and as cross-check | As outline source | CAD-style render has curved wing trailing edge and extended gear legs |
| YF-22 material | none used | File:YF-22_Lightning_II_"Rzuty"_outline_drawing.png; Commons categories Lockheed YF-22, Cockpit of YF-22, YF119 engine photos | Prototype: 48 deg sweep, different fins, canopy, intakes and nose |
| EMD aircraft | not used for measuring | F-22 91-4003 Museum.png; F-22 91-4002 over Edwards AFB.jpg | EMD airframes, not production |

## Every estimated value

- **dimensions:** `noseTyreWidth`
- **surfaces:** `htail.pivotX`, `htail.pivotZ`, `htail.thicknessRatio`, `intake.diverterGap`, `intake.ductDepth`, `intake.lipThickness`, `leadingEdgeFlap.maxDeflectionDeg`, `nozzle.centreY`, `nozzle.exitHeight`, `nozzle.flapHingeX`, `nozzle.lowerFlapY`, `nozzle.upperFlapY`, `spineTopNoCanopy`, `vtail.thicknessRatio`, `wing.blend`
- **sections:** `S13-engine-bay-fin-LE`, `S14-wing-TE-root`, `S15-nozzle-start`, `S16-nozzle-flap-corners`, `S17-nozzle-end`
- **details:** `nose-gear-lights`, `aar56-side`, `cni-wing-le`, `aperture-wing-root`, `aperture-wingtip`, `anti-collision-upper`, `anti-collision-lower`, `walkway-shoulder`, `walkway-wing-root`
- **colours:** `bayInterior`, `camoDark`, `camoLight`, `canopyTint`, `edgeTreatment`, `formationLight`, `gearWhite`, `heatPanel`, `markings`, `nozzleBand`, `nozzleMetal`, `radome`, `tyre`, `wheelHub`
- **Parts of entries marked measured:** the curve between measured points in sections S01 to S12; the top line aft of x=-13.3; the last three belly points; the bulge curve of the tail boom; and what several vents and windows are for (APU exhaust, spine exhaust, starboard hexagonal vent, AN/AAR-56 windows, louvres). Their places are measured, their functions are not confirmed.

## Gaps

- www.af.mil, the Joint Base Langley-Eustis fact sheet PDF and globalsecurity.org refused access (403).
- No published wheelbase, tyre size or fin sweep could be opened. Those are measured.
- No legend was found for the numbered antenna photo (a10).

## Added in the second part (December 23-24): all estimated

No source gives sizes or positions for these. They were judged from the photos listed below and are marked as estimates:

- Structure and equipment in the weapon bays: the photos show what kind of parts are there, not what they are. Nothing here stands for a real system.
- Fins of the side-bay missiles, height of the spine fairing, port on the nose, pin hole in the arrestor hook.
- Shapes of stick and throttle, layout of the instrument panel, size of the head-up display, the symbols on it.
- Flight behaviour in "Fly the controls": turn rates, angles and speeds are chosen to look plausible, not taken from performance data.
- Vapour, flames, rain, night lighting and sound: made to resemble photos, not computed from physics.

Left out because no clear source was found: antenna blades, drain holes, the boarding step, more static ports, the side actuators of the nozzles, hinge knuckles.

## Sources

- `usaf-infosheet`: [F-22 Raptor info (USAF/Lockheed Martin sheet F06-17367)](https://commons.wikimedia.org/wiki/File:F22_Raptor_info.jpg), Public domain
- `usaf-3view`: [Lockheed Martin F-22A Raptor 3-view line drawing (U.S. Air Force)](https://commons.wikimedia.org/wiki/File:Lockheed_Martin_F-22A_Raptor_3-view_line_drawing.jpg), Public domain
- `vt-2005`: [Virginia Tech AOE student study F22S05.pdf](https://archive.aoe.vt.edu/mason/Mason_f/F22S05.pdf), not stated
- `vt-2011`: [Virginia Tech AOE student study F22Spr11.pdf](https://archive.aoe.vt.edu/mason/Mason_f/F22Spr11.pdf), not stated
- `vt-2009`: [Virginia Tech AOE student study F22Spr09.pdf](https://archive.aoe.vt.edu/mason/Mason_f/F22Spr09.pdf), not stated
- `aerospaceweb`: [Aerospaceweb F-22](https://aerospaceweb.org/aircraft/fighter/f22/), not stated
- `wikipedia`: [Lockheed Martin F-22 Raptor](https://en.wikipedia.org/wiki/Lockheed_Martin_F-22_Raptor), CC BY-SA 4.0
- `pw-f119`: [Pratt & Whitney F119 product page](https://www.rtx.com/prattwhitney/products/military-engines/f119), not stated
- `finescale-colours`: [FineScale Modeler forum, F-22 colours](https://forum.finescale.com/t/correct-colors-for-an-f-22-raptor/191900), not stated
- `photo-antennas-a10`: [File:F-22 antennas 3.jpg](https://commons.wikimedia.org/wiki/File:F-22_antennas_3.jpg), Public domain
- `photo-b23`: [File:F-22 Raptor - 091201-F-3140L-924.jpg](https://commons.wikimedia.org/wiki/File:F-22_Raptor_-_091201-F-3140L-924.jpg), Public domain
- `photo-bay-a11`: [File:F-22 Raptor Internal Weapons Bay.jpg](https://commons.wikimedia.org/wiki/File:F-22_Raptor_Internal_Weapons_Bay.jpg), CC BY-SA 3.0
- `photo-belly-a02`: [File:F22 Raptor underside (4811699982).jpg](https://commons.wikimedia.org/wiki/File:F22_Raptor_underside_%284811699982%29.jpg), CC BY-SA 2.0
- `photo-belly-a25`: [File:F-22 Final Approach 4.jpg](https://commons.wikimedia.org/wiki/File:F-22_Final_Approach_4.jpg), CC0
- `photo-front-a08`: [File:F-22 stealth features - front.jpg](https://commons.wikimedia.org/wiki/File:F-22_stealth_features_-_front.jpg), Public domain
- `photo-front-b05`: [File:Lockheed-Martin F-22A-30-LM Raptor 05-099 BelowNose Dawn SNF 04April2014 (14399772149).jpg](https://commons.wikimedia.org/wiki/File:Lockheed-Martin_F-22A-30-LM_Raptor_05-099_BelowNose_Dawn_SNF_04April2014_%2814399772149%29.jpg), CC BY 2.0
- `photo-nosegear-c14`: [File:Japanese - American Friendship Festival 2024, Yokota Air Base F-22 Raptor e.jpg](https://commons.wikimedia.org/wiki/File:Japanese_-_American_Friendship_Festival_2024,_Yokota_Air_Base_F-22_Raptor_e.jpg), CC BY 4.0
- `photo-nozzle-a07`: [File:F-22 thrust vectoring nozzles at SIAF-2022.jpg](https://commons.wikimedia.org/wiki/File:F-22_thrust_vectoring_nozzles_at_SIAF-2022.jpg), CC BY-SA 3.0
- `photo-rear-a05`: [File:F-22 Raptor (rear view) performs an aerial maneuver (26618040432).jpg](https://commons.wikimedia.org/wiki/File:F-22_Raptor_%28rear_view%29_performs_an_aerial_maneuver_%2826618040432%29.jpg), Public domain
- `photo-rear34-c10`: [File:Lockheed Martin F-22A Raptor 15 (28309401925).jpg](https://commons.wikimedia.org/wiki/File:Lockheed_Martin_F-22A_Raptor_15_%2828309401925%29.jpg), CC BY 2.0
- `photo-side-a30`: [File:F-22 Raptor taxis, Nellis AFB - 070903-F-6911G-024.jpg](https://commons.wikimedia.org/wiki/File:F-22_Raptor_taxis,_Nellis_AFB_-_070903-F-6911G-024.jpg), Public domain
- `photo-top-c04`: [File:Lockheed Martin F-22 Raptor (19890384089).jpg](https://commons.wikimedia.org/wiki/File:Lockheed_Martin_F-22_Raptor_%2819890384089%29.jpg), CC BY 2.0
- `photo-top-c16`: [File:2017 911th Air Lift Wing Open House - Wings Over Pittsburgh Lockheed Martin F-22 Raptor (26205876438).jpg](https://commons.wikimedia.org/wiki/File:2017_911th_Air_Lift_Wing_Open_House_-_Wings_Over_Pittsburgh_Lockheed_Martin_F-22_Raptor_%2826205876438%29.jpg), CC BY 2.0
