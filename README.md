# Browser Racer

![JavaScript](https://img.shields.io/badge/javascript-browser%20%2B%20server-F7DF1E)
![Three.js](https://img.shields.io/badge/three.js-3D-000000)
![Multiplayer](https://img.shields.io/badge/multiplayer-WebSockets-8250DF)
![Node.js](https://img.shields.io/badge/node.js-20%2B-5FA04E)
![Docker](https://img.shields.io/badge/docker-ready-2496ED)
![Tests](https://img.shields.io/badge/tests-Playwright-2EAD33)

A multiplayer browser racing game with a procedural circuit, cockpit and chase cameras, lap timing and engine audio.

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

Three.js renders the circuit and cars. The browser runs local physics, and the Node server validates state and sends room snapshots over WebSockets. Cross the start line and complete the checkpoints in order to record a lap.

## Known limits

Rooms live in one server process. Collisions, server-owned competitive physics and touch or gamepad controls are not implemented. Leaving the track or pausing the tab invalidates a timed lap.

The included Dockerfile and Render blueprint build the client before starting the server. Browser tests run with `npm run test:e2e` after installing Playwright browsers.

## Licence

Project code is MIT licensed. See [LICENSE](LICENSE) and [CREDITS.md](CREDITS.md) for library and audio licences. The engine recordings are CC0. This project has no affiliation with Formula 1, the FIA or F1 TV.

[Three-client race recording](recordings/three-client-race.mp4)
