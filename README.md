# Browser Racer

[![Game checks](https://github.com/gv1shnu/f1/actions/workflows/checks.yml/badge.svg?branch=main)](https://github.com/gv1shnu/f1/actions/workflows/checks.yml)
[![GitHub Pages](https://github.com/gv1shnu/f1/actions/workflows/pages.yml/badge.svg?branch=main)](https://github.com/gv1shnu/f1/actions/workflows/pages.yml)
![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933)
![Three.js](https://img.shields.io/badge/Three.js-WebGL-000000)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

A first-person, open-wheel multiplayer racing game built for the web. Drive one permanent circuit from the driver's actual eye position, with detailed car geometry, physically based materials, positional racing sounds and thousands of cheering spectators.

**[Play in your browser](https://www.vishnugandarapu.in/f1/)** · [High-quality mode](https://www.vishnugandarapu.in/f1/?quality=high) · [Asset credits](CREDITS.md)

![Actual gameplay from the deployed Browser Racer website](docs/gameplay-preview.gif)

*Gameplay captured from the running website in high-quality mode. GIF playback is silent; the game includes spatial audio. This 1280 × 720 GIF uses ten selected native-resolution gameplay frames in a five-second condensed loop; its playback rate is not an in-game hardware-GPU performance benchmark.*

## Features

- One permanent circuit with lap tracking, ordered checkpoints, practice and multiplayer.
- Physically positioned driver-eye cockpit camera (approximately 82 cm above the road), plus hood and chase views.
- Detailed open-wheel GLB model, photographic HDR sky and CC0 surface textures, procedural albedo, normal, roughness and texture ambient occlusion, soft directional shadows and environment reflections.
- 8,503 locally rendered animated spectators across 33 grandstands, with distance-aware animation.
- Layered hybrid engine audio, RPM and gear changes, tyre scrub, kerbs, wind, crowd ambience and Doppler-shifted opponent engines.
- Server-authoritative multiplayer physics, compact binary snapshots, local input prediction, reconciliation, remote-car interpolation and distance-based rendering.
- Automatic quality selection and offline practice during connection interruptions.

## Play locally

Requires Node.js 20 or later.

```sh
npm ci
npm start
```

Open [http://localhost:3000](http://localhost:3000). Select **Enter the grid**, then open another tab to join the same room. The server runs locally with no external multiplayer service required.

| Controls | Action |
| --- | --- |
| W / ↑ | Accelerate |
| S / ↓ | Brake or reverse |
| A / D or ← / → | Steer |
| Space | Handbrake |
| C | Cycle cockpit, hood and chase views |
| R | Return to the track |
| M | Mute / unmute |

The public frontend is on GitHub Pages and the WebSocket service is on Render's free plan. The service can take time to wake; offline practice is available meanwhile.

## Multiplayer architecture

```mermaid
flowchart LR
  A["Browser: input + local prediction"] -->|"Sequenced keyboard controls"| B["Node.js / WebSocket server"]
  B --> C["60 Hz authoritative physics + lap tracker"]
  C -->|"20 Hz compact binary snapshots"| A
  C -->|"Room snapshots"| D["Other drivers: 100 ms interpolation"]
```

- Default capacity: 16 drivers per room; separate rooms isolate players on the same circuit.
- The server accepts controls, not client-supplied coordinates or lap times. It advances shared physics in three fixed steps per network tick.
- Version 2 protocol: `/ws?v=2`. Binary snapshots are independently decodable, and clients replay unacknowledged inputs after server updates.
- Opponent detail switches to economical geometry at 95 m and back to detailed geometry below 75 m. Vehicles beyond 260 m are culled visually; network state and proximity audio remain independent.
- Reconnection, heartbeat, input validation, rate limiting and slow-client disconnection are built in.

### Multiplayer benchmark

Short local socket load tests (15 seconds for 16 players, 20 seconds for 64; four rooms of 16). Application-level outbound payload rates exclude transport overhead.

| Metric | 16 clients | 64 clients |
| --- | ---: | ---: |
| Previous JSON snapshot bandwidth | 6.6 Mbps | 26.7 Mbps |
| Binary authoritative snapshot bandwidth | 2.2 Mbps | 8.8 Mbps |
| New snapshot delivery P95 (localhost) | 3 ms | 5 ms |
| New peak server RSS | 62.2 MiB | 70.8 MiB |
| Dropped snapshots / socket errors | 0 / 0 | 0 / 0 |

The 64-client test reduced outbound payload bandwidth by approximately 67%. A separate production two-client smoke test verified that server-computed movement was received by both clients. Local results do not guarantee production capacity or client GPU performance.

## Graphics & audio

The default cockpit camera is positioned just behind the modeled visor. The local helmet is hidden from the driver's own view; the halo, suspension, tyres and steering display remain visible. Set `?quality=high` for full PBR and shadows, or `?quality=low` for economical rendering on constrained devices. Resolution can adapt to frame rate. The AO is texture-based, not ray traced.

Web Audio starts after the Enter Grid interaction. Engine pitch follows gear-dependent RPM and six-cylinder firing, supplemented with local recorded and synthesized sound layers. Up to four nearest cheering stands and six nearest opponents are spatialized; helmet filtering and a master compressor shape the mix. Press M to mute.

## Development & testing

```sh
npm run build
npm test
npx playwright install
npm run test:e2e
npm run test:soak
```

The test suite covers physics, lap tracking, server-authoritative control validation, binary snapshots, prediction, reconnect, camera placement, LOD, sound and resource lifecycle. GitHub Actions runs tests and a socket soak plus Chromium, Firefox and WebKit browser tests.

Deployments: [GitHub Pages workflow](.github/workflows/pages.yml) builds the web client; [Render blueprint](render.yaml) and [Dockerfile](Dockerfile) build and run the Node service. All game assets are served locally with the application.

## Known limitations

- The driving model is arcade physics, not an engineering-grade racing simulator.
- Car-to-car collisions, gamepad and touch controls are not yet implemented.
- Server authority prevents fabricated vehicle state and lap claims, but is not comprehensive anti-cheat.
- Rooms run in a single server process. Free hosting can cold-start; maximum sustained production capacity and full-room hardware-GPU performance are not established.
- Older clients must reload after a protocol upgrade. Offline practice stays available while reconnecting.

## Licensing

The project code is [MIT](LICENSE). See [CREDITS.md](CREDITS.md) for third-party asset, model, texture and audio provenance and attribution. This is an independent, original racing game and is not affiliated with Formula 1, the FIA, or F1 TV.
