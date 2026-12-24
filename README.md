<p align="center">
  <img src="docs/images/banner.jpg" alt="F-22A Raptor on a runway at sunset, with the title: an aircraft built entirely from code" width="100%">
</p>

<p align="center">
  <b>An interactive F-22A Raptor for the browser. Every panel, tyre and flame is generated in code.</b><br>
  <a href="#take-off">Take-off</a> ·
  <a href="#things-to-do">Things to do</a> ·
  <a href="#hangar-tour">Hangar tour</a> ·
  <a href="#controls">Controls</a> ·
  <a href="#how-accurate-is-it">Accuracy</a> ·
  <a href="#under-the-skin">Under the skin</a>
</p>

<!-- LIVE DEMO: once the page is hosted somewhere public, add the link here, for example:
<p align="center"><a href="https://example.com"><b>Open the live viewer</b></a></p>
-->

---

## Flight card

| | |
|---|---|
| **Aircraft** | Lockheed Martin F-22A Raptor, production version, exterior and cockpit |
| **Model** | 567,810 triangles in 167 closed solid parts, no imported 3D models |
| **Built with** | Three.js 0.186.0 and WebGL, plain JavaScript modules, no build step |
| **Surroundings** | Studio, runway at any time of day, hangar, high altitude, rain at night |
| **Moving parts** | Landing gear, canopy, weapon bays, control surfaces, thrust vectoring, afterburner |
| **Take it with you** | [`review/f22a.glb`](review/f22a.glb), a 41 MB export for Blender and other 3D software |

<p align="center">
  <img src="docs/images/how-it-is-built.jpg" alt="The same aircraft shown as wireframe at the tail, plain clay in the middle and finished paint at the nose" width="100%">
</p>

## Take-off

The page needs a small local web server, because browsers don't load JavaScript modules straight from a folder. It also needs an internet connection the first time, to fetch Three.js.

```bash
git clone https://github.com/Mackenzie-18/f22-raptor.git
cd f22-raptor
perl tools/server.pl 8922
```

Then open **http://localhost:8922/index.html**.

On Windows, run this in Git Bash, which already includes Perl. Any other static server works too, for example `python -m http.server 8922`.

## Things to do

Open the **Experience** menu (or press <kbd>X</kbd>) and pick one:

| | |
|---|---|
| **Fly the controls** | Stick, throttle and rudder, or a ready-made roll, hard turn, loop, high angle of attack or fast pass. Vapour forms over the wings. |
| **Pilot's seat** | Look around the cockpit through a working head-up display. |
| **Guided tour** | Nine stops with moving parts, about two minutes. |
| **Photo mode** | Lens, focus, blur, exposure and picture format. |
| **Hands on** | Drag flaps and open doors directly on the aircraft. |

You can also click any part to see its name, pull the aircraft apart in the exploded view, or switch between paint, clay and wireframe.

## Hangar tour

<p align="center">
  <img src="docs/images/night-burner.jpg" alt="Afterburner lit on a wet ramp in rain at night, seen from behind" width="100%">
</p>

<table>
  <tr>
    <td width="50%"><img src="docs/images/hard-turn.jpg" alt="Hard turn at altitude with vapour over the wings"><br><sub><b>Hard turn.</b> Vapour over the wings, trails from the tips.</sub></td>
    <td width="50%"><img src="docs/images/night.jpg" alt="Front view in rain at night on a wet ramp"><br><sub><b>Rain at night.</b> Wet paint, puddles and floodlights.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/images/afterburner.jpg" alt="Close view of both nozzles with afterburner"><br><sub><b>Afterburner.</b> Shock diamonds and glowing nozzles.</sub></td>
    <td><img src="docs/images/cockpit.jpg" alt="Open canopy with pilot and ejection seat"><br><sub><b>Cockpit.</b> Open the canopy, or sit in the seat yourself.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/images/weapon-bays.jpg" alt="Open weapon bays seen from low at the side"><br><sub><b>Weapon bays.</b> Folding doors and the structure behind them.</sub></td>
    <td><img src="docs/images/exploded.jpg" alt="Exploded view of the aircraft in the studio"><br><sub><b>Exploded view.</b> See how the parts fit together.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/images/sunset.jpg" alt="Rear view on the runway at sunset with afterburner"><br><sub><b>Runway.</b> Move the slider from night through sunset to midday.</sub></td>
    <td><img src="docs/images/hangar.jpg" alt="The aircraft in a hangar"><br><sub><b>Hangar.</b> Calm light for looking at the details.</sub></td>
  </tr>
</table>

## Controls

| Looking around | | Flying | |
|---|---|---|---|
| Drag | Turn the view | <kbd>W</kbd> <kbd>S</kbd> | Nose down, nose up |
| Scroll or pinch | Zoom to the pointer | <kbd>A</kbd> <kbd>D</kbd> | Roll left, roll right |
| Right-drag | Move the view | <kbd>Z</kbd> <kbd>X</kbd> | Rudder left, rudder right |
| <kbd>1</kbd> to <kbd>9</kbd> | Camera positions | <kbd>Shift</kbd> | More throttle |
| <kbd>Space</kbd> | Turntable | <kbd>C</kbd> | Less throttle |
| <kbd>F</kbd> | Flip the view over | <kbd>Esc</kbd> | Leave |

Press <kbd>?</kbd> in the viewer for the full list.

## How accurate is it?

The shape follows published figures and measurements taken from public drawings and photos. A test page measures the finished model against them:

| | Reference | Model | Difference |
|---|---|---|---|
| Length | 18.92 m | 18.920 m | 0.00 % |
| Wingspan | 13.56 m | 13.560 m | 0.00 % |
| Height | 5.08 m | 5.094 m | 0.27 % |
| Stabilator span | 8.84 m | 8.840 m | 0.00 % |
| Wing leading-edge sweep | 42° | 42.001° | 0.00° |
| Fin cant | 28° | 28.014° | 0.01° |
| Wing anhedral (droop) | 3.25° | 2.385° | **0.86° too flat** |

> [!NOTE]
> Not everything has a public source. Colours, rear body sections, nozzle details, weapon bay equipment, cockpit shapes and flight behaviour are **estimates**. The [reference sheet](reference/reference.md) marks every value as published, measured or estimated and links the sources.

### Speed

Frames per second with the view turning, measured in Chrome on one laptop on mains power:

| | Studio | Runway | Altitude | Hangar | Night rain |
|---|---|---|---|---|---|
| **NVIDIA RTX 5050 Laptop** | 60 | 59 | 60 | 58 | 60 |
| **Intel integrated** | 60 | 60 | 50–52 | 60 | 43–49 |

The viewer adjusts its quality by itself. On slower graphics it draws a smaller picture while things move and a sharp one as soon as they stop. It has not been tested on a real phone, in Safari or in Firefox yet.

## Under the skin

```mermaid
flowchart LR
  R["reference.json<br/>sizes and sources"] --> P["src/parts<br/>shapes"]
  P --> A["src/assemble.js<br/>puts the jet together"]
  S["src/surface<br/>paint and materials"] --> A
  A --> V["src/viewer<br/>camera, light, menus"]
  F["src/viewer/features<br/>flight, tour, photo, touch"] --> V
  V --> W(["index.html"])
  A --> G(["f22a.glb"])
```

| Folder | What's inside |
|---|---|
| [`src/parts`](src/parts) | Airframe, cockpit, landing gear, bays and nozzles |
| [`src/surface`](src/surface) | Paint, markings, wear, glass and the head-up display |
| [`src/viewer`](src/viewer) | Controls, surroundings, effects, sound and automatic quality |
| [`reference`](reference) | Measurements with their sources |
| [`tools`](tools) | Local server, measuring page, 3D export and test scripts |
| [`review`](review) | Review scores and the 3D export |

To check the dimensions yourself, start the server and open `http://localhost:8922/tools/measure.html`.

## Credits

- [Three.js](https://threejs.org), MIT licence
- Mesh checking code in [`vendor/geometry-quality-kit`](vendor/geometry-quality-kit) by Scott Sun, [MIT licence](vendor/geometry-quality-kit/LICENSE)
- Drawings and photos used as references are credited in the [reference sheet](reference/reference.md)
- Built with [Claude Code](https://claude.com/claude-code). The guides it used are listed in the [skills log](SKILLS_LOG.md)

<!-- LICENCE: no licence has been chosen for this project's own code yet. Add a LICENSE file and name it here before making the repository public. -->

This is an independent hobby project based on public information only. It is not affiliated with or endorsed by Lockheed Martin or the U.S. Air Force.
