# Credits & Asset Attribution

APEX TV is built entirely from free / open-source software, original procedural assets, and
CC0 photographic textures and 3D models. No proprietary game assets are used. The reference screenshot
(F1-style cockpit at sunset) was used **only as visual inspiration** — nothing
from it is redistributed.

## Libraries

| Asset | Author | License | Use |
|-------|--------|---------|-----|
| [three.js](https://threejs.org) `0.160.0` | Ricardo Cabello (mrdoob) & contributors | [MIT](https://github.com/mrdoob/three.js/blob/dev/LICENSE) | 3D rendering |
| [three.js `Sky`](https://github.com/mrdoob/three.js/blob/dev/examples/jsm/objects/Sky.js) addon | three.js contributors (Preetham/Hosek-Wilkie sky model) | MIT | Procedural daylight sky |
| [ws](https://github.com/websockets/ws) `^8.18` | Einar Otto Stangvik & contributors | [MIT](https://github.com/websockets/ws/blob/master/LICENSE) | WebSocket server |

three.js is pinned in the dependency lockfile and bundled into the client at build time.

## Audio assets

| Asset | Source | License | Use |
|-------|--------|---------|-----|
| Engine recordings (`public/audio/engine.ogg` — "Ferrari Enzo", `engine_hi.ogg` — "Audi v10") | ["Car Engine Sounds" collection, Internet Archive](https://archive.org/details/car-engines) | [CC0 1.0 (Public Domain)](https://creativecommons.org/publicdomain/zero/1.0/) | Supporting engine texture layers (not genuine V6 recordings) |
| Original hybrid race-engine texture (`public/audio/hybrid-engine.mp3`) | Generated for this project with OpenAI Sound | Original synthesized effect, not an authentic F1 team recording | RPM-driven engine texture |
| Original grandstand cheer ambience (`public/audio/crowd.mp3`) | Generated for this project with OpenAI Sound | Original synthesized effect | Spatial crowd loops |
| Wind / speed ambience | Procedurally synthesised with the Web Audio API (`public/js/audio.js`) | MIT (this project) | Rises with car speed |

The engine recordings are blended with an original V6-inspired firing pulse
model and an original generated hybrid racing-engine texture. The sound engine
uses gear-dependent RPM, throttle, shift cuts, tyre scrub, kerb vibration,
runoff noise, wind and turbo whistle. The four nearest grandstands and six
nearest online opponents have independent distance attenuation and stereo pan;
opponents use an approximate Doppler effect. There is no copyrighted music or
licensed commercial-game audio. The car is arcade-physics-based, not a
manufacturer-verified engine simulation.

## Procedurally generated in-repo (no external files)

Everything below is generated in code at load time — see the noted source file:

- **Circuit / track ribbon, kerbs, start-finish line** — Catmull-Rom spline mesh (`public/js/track.js`)
- **F1 car models** — built from three.js primitives (`public/js/car.js`, `createCarMesh`)
- **Cockpit** (halo, steering wheel + live display, mirror pods, dash cowl) — primitives (`public/js/main.js`)
- **Daylight sky, fog & lighting** — three.js `Sky` shader + directional/hemisphere lights (`public/js/track.js`)
- **Grandstands, trees, ground** — primitives (`public/js/track.js`)
- **Kerb / checkerboard / wheel-display textures** — drawn to `<canvas>` at runtime

## Fonts

System UI fonts only (`system-ui`, `monospace`) — no bundled font files.

## Not affiliated

APEX TV is a fan/educational project. It is **not** affiliated with, endorsed
by, or connected to Formula 1, the FIA, F1 TV, or any team. "F1", "Formula 1"
and related marks belong to their respective owners. The in-game brand is the
fictional "APEX TV".

## Photographic and high-detail graphics assets (CC0)

The following freely redistributable assets are included locally under
`public/assets/realism/`. Credit is provided voluntarily; none requires a fee
or attribution. No models or textures from a commercial racing game are used.

| Asset | Source / creator | License | Local use |
|---|---|---|---|
| Asphalt Pit Lane | [Poly Haven](https://polyhaven.com/a/asphalt_pit_lane) | [CC0](https://polyhaven.com/license) | Scanned color, OpenGL normal and packed AO/roughness |
| Concrete Floor 01 | [Poly Haven](https://polyhaven.com/a/concrete_floor_01) | CC0 | Concrete runoff and stands |
| Aerial Grass Rock | [Poly Haven](https://polyhaven.com/a/aerial_grass_rock) | CC0 | Grass/earth color, normal and packed AO/roughness |
| Kloppenheim 03 Pure Sky | [Greg Zaal / Jarod Guest, Poly Haven](https://polyhaven.com/a/kloppenheim_03_puresky) | CC0 | 1K photographed HDR environment |
| Formula Car (v1, LOD0 / LOD1) | [Tevy](https://tevy.dev/models/formula-car) | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | Generic original open-wheel cockpit, tyres, steering and body |
| Scots Pine (v1, LOD2) | [Tevy](https://tevy.dev/models/scots-pine) | CC0 | Instanced vegetation |

The Poly Haven JPG maps were converted to WebP for browser bandwidth.
The Tevy GLBs use the Three.js packaged meshopt and Basis/KTX2 decoders.
The older procedural models and maps remain as fallbacks; spectators are
original instanced procedural geometry, not scans.
