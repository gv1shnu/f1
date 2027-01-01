# Browser Racer

![JavaScript](https://img.shields.io/badge/javascript-browser%20%2B%20server-F7DF1E)
![Three.js](https://img.shields.io/badge/three.js-3D-000000)
![Multiplayer](https://img.shields.io/badge/multiplayer-WebSockets-8250DF)
![Node.js](https://img.shields.io/badge/node.js-20%2B-5FA04E)
![Docker](https://img.shields.io/badge/docker-ready-2496ED)
![Tests](https://img.shields.io/badge/tests-Playwright-2EAD33)

A multiplayer browser racing game with one permanent circuit, driver-eye cockpit and alternate cameras, lap timing and engine audio. The circuit has procedural physically based materials, soft shadows and thousands of animated instanced spectators.

**Play it:** [vishnugandarapu.in/f1](https://www.vishnugandarapu.in/f1/) (the multiplayer server is on free hosting, so it can take a minute to wake; you can practise offline meanwhile)

![Cockpit view during a practice race](docs/browser-racer.png)

## Run locally

Install Node.js 20+ and run

```bash
npm ci
npm start
```

Open http://localhost:3000 and select **Enter the grid**. Open another tab to join the same room. Run `npm test` for unit tests and `npm run build` to build the client.

## Controls

| Key | Action |
| --- | --- |
| W / ↑ | Accelerate |
| S / ↓ | Brake or reverse |
| A / D or ← / → | Steer |
| Space | Handbrake |
| C | Cycle cameras |
| R | Return to track |
| M | Mute or unmute |

## How it works

Three.js renders the circuit and cars. Online, the browser sends sequenced keyboard controls, not coordinates. The Node server advances the shared 60 Hz physics in three fixed steps per 20 Hz network tick, tracks laps itself, and broadcasts compact binary room snapshots. The browser predicts its own driving and reconciles unacknowledged input against server snapshots; opponents are interpolated using a 100 ms buffer. Offline practice runs the same physics locally. Cross the start line and complete the checkpoints in order to record a lap.

## Graphics

The single circuit is unchanged for physics and lap timing. Its visuals use seeded procedural albedo, normal, roughness and micro-ambient-occlusion textures, environment reflections, a player-following directional shadow frustum, detailed rounded vehicle geometry, and tiered grandstands with independently animated spectators. Spectators are cosmetic, locally rendered and never use multiplayer slots. They are animated at 10 Hz near the car to limit CPU usage. The cockpit is the default camera; the other views remain available with C.

On software or constrained GPUs the game automatically selects economical rendering: simplified crowd and vehicle meshes, albedo-textured lighting, no real-time shadow pass, reduced resolution and frame submission frequency. The full PBR scene remains available on capable GPUs. Use `?quality=high` or `?quality=low` to override the selection. Both modes retain the same circuit, spectators, physics and 20 Hz multiplayer protocol; simulation and HUD/network updates are independent of rendering cadence.

The AO is texture-based, not screen-space or ray-traced ambient occlusion. Procedural meshes and materials are combined with freely licensed scanned surfaces and car/environment models (see CREDITS.md).

## Known limits

Rooms live in one server process. Online clients cannot submit car positions or lap times; this is not a full anti-cheat system (automated input, for example, is still possible). Car-to-car collisions and touch or gamepad controls are not implemented. Leaving the track or pausing the tab invalidates a timed lap. The v2 WebSocket endpoint is /ws?v=2; older clients must reload after the backend deploys. During a version mismatch, practice remains available offline while the client reconnects. Opponent geometry switches from detailed to economical at 95 m (75 m return threshold) and is culled beyond 260 m; network state and positional audio are independent of rendering.

The included Dockerfile and Render blueprint build the client before starting the server. Browser tests run with `npm run test:e2e` after installing Playwright browsers.

## Licence

Project code is MIT licensed. See [LICENSE](LICENSE) and [CREDITS.md](CREDITS.md) for library and audio licences. The engine recordings are CC0. This project has no affiliation with Formula 1, the FIA or F1 TV.

[Three-client race recording](recordings/three-client-race.mp4)

### Photographic race graphics

The browser loads local CC0 asphalt, concrete and terrain PBR maps, a
photographic HDR sky, a detailed open-wheel GLB and instanced pine meshes.
Credits and source links are in [CREDITS.md](CREDITS.md). The high-quality
cockpit camera is physically placed inside the model, with only the driver's
helmet hidden from their own view. Low mode uses a smaller car mesh and
simplified lighting; `?quality=high` forces the full renderer. In debug mode
(`#debug`), `window.__realism` reports asset loading and failures. One circuit
and the 8,503 animated spectators remain unchanged.

### Spatial racing audio

The Web Audio mix starts on the Enter Grid gesture. Engine pitch is driven by
gear-dependent RPM and a six-cylinder four-stroke firing model rather than a
single speed loop. Throttle, gear cuts, tyre scrub, kerbs, runoff and wind are
independent layers; four nearest cheering grandstands and six nearest opponents
are distance-panned, and peer engines include Doppler shift. Cockpit mode has
helmet-style filtering and a master compressor protects the mix. Press M to
mute. Audio assets are served locally; see [CREDITS.md](CREDITS.md).
