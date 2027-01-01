// APEX TV — entry point. Wires renderer + scene + track + car + cockpit +
// network + HUD into one game loop.
import * as THREE from 'three';
import { Track } from './track.js';
import { Car, createCarMesh, disposeCarMesh } from './car.js';
import { Network } from './network.js';
import { Prediction } from './prediction.js';
import { PAUSE } from './wire.js';
import { opponentDetail } from './opponent-lod.js';
import { HUD } from './hud.js';
import { GameAudio } from './audio.js';
import { buildCockpit } from './cockpit.js';
import { chooseQuality, renderInterval } from './graphics.js';
import { cockpitPose } from './camera.js';

import { createRealismLoader, loadDriver, loadSky, loadTrees, assetState } from './realism.js';
import { surfaceStatus } from './surfaces.js';

import { FixedStep } from './race.js';
import { SnapshotBuffer } from './snapshots.js';
import { bindInput } from './input.js';
import { cleanName } from './protocol.js';
const MAX_KMH = 331;

// ---------------------------------------------------------------------------
// Renderer + scene
// ---------------------------------------------------------------------------
const canvas = document.getElementById('scene');
// Choose quality before constructing the full scene. Disable MSAA for
// software rendering; high quality still uses the original PBR pipeline.
const requestedQuality = new URLSearchParams(location.search).get('quality') || 'auto';
const contextOptions = { antialias: requestedQuality === 'high' || (requestedQuality !== 'low' && navigator.hardwareConcurrency > 4) };
const context = canvas.getContext('webgl2', contextOptions) ||
  canvas.getContext('webgl', contextOptions);
if (!context) throw new Error('WebGL is unavailable');
const gpuInfo = context.getExtension('WEBGL_debug_renderer_info');
const gpuName = gpuInfo ? context.getParameter(gpuInfo.UNMASKED_RENDERER_WEBGL) : '';
const quality = chooseQuality({
  requested: requestedQuality,
  renderer: gpuName || '', cores: navigator.hardwareConcurrency,
});
const lowPower = quality === 'low';
const renderer = new THREE.WebGLRenderer({ canvas, context });
const gl = renderer.getContext();
const maxPixelRatio = Math.min(devicePixelRatio, 1.5);
let renderScale = lowPower ? .35 : maxPixelRatio;
renderer.setPixelRatio(renderScale);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = !lowPower;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = !lowPower;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.9;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(
  65,
  innerWidth / innerHeight,
  0.1,
  lowPower ? 300 : 1500,
);

const track = new Track(lowPower);
scene.add(track.group);
if (location.hash === '#debug') {
  window.__scene = scene;
  window.__camera = camera;
  window.__captureFrame = () => { renderer.render(scene, camera); return canvas.toDataURL('image/png'); };
  window.__renderedPeerNames = [];
}
const { sun, sky } = track.addSky(scene, renderer);
track.addLights(scene, sun, lowPower);

// ---------------------------------------------------------------------------
// Local car (physics) + its world mesh (visible in chase cam)
// ---------------------------------------------------------------------------
let localColor = '#e10600';
let car = new Car(track, Math.floor(Math.random() * 6));
const localMesh = createCarMesh(localColor, lowPower);
scene.add(localMesh);
const realismLoader = createRealismLoader(renderer);
loadDriver(realismLoader, localMesh, lowPower);
loadSky(scene, renderer, lowPower, sky);
loadTrees(realismLoader, track, lowPower);
if (location.hash === '#debug') window.__realism = { assetState, surfaceStatus };

// ---------------------------------------------------------------------------
// Cockpit overlay — attached to the camera so it stays "in front of" the driver.
// Rough match to the reference: halo, steering wheel with a live display,
// side-mirror pods and a dark dashboard cowl.
// ---------------------------------------------------------------------------
const cockpit = new THREE.Group();
camera.add(cockpit);
scene.add(camera);

const { wheel, paint: cockpitPaint } = buildCockpit(cockpit, localColor, lowPower);

// Live display on the wheel (gear + speed), drawn to a canvas texture.
const dashCanvas = document.createElement('canvas');
dashCanvas.width = 256;
dashCanvas.height = 128;
const dctx = dashCanvas.getContext('2d');
const dashTex = new THREE.CanvasTexture(dashCanvas);
dashTex.colorSpace = THREE.SRGBColorSpace;
const display = new THREE.Mesh(
  new THREE.PlaneGeometry(0.235, 0.1175),
  new THREE.MeshBasicMaterial({ map: dashTex }),
);
display.position.set(0, 0.025, 0.048);
wheel.add(display);

function drawDash() {
  dctx.fillStyle = '#05070a';
  dctx.fillRect(0, 0, 256, 128);
  dctx.fillStyle = '#00e0a4';
  dctx.font = 'bold 64px monospace';
  dctx.textBaseline = 'middle';
  dctx.fillText(car.gear, 16, 64);
  dctx.textAlign = 'right';
  dctx.fillStyle = '#ffffff';
  dctx.font = 'bold 48px monospace';
  dctx.fillText(String(car.kmh), 240, 50);
  dctx.font = '18px monospace';
  dctx.fillStyle = '#8a94a0';
  dctx.fillText('KM/H', 240, 92);
  dctx.textAlign = 'left';
  // rev bar
  const ratio = Math.min(1, car.kmh / MAX_KMH);
  for (let i = 0; i < 12; i++) {
    dctx.fillStyle =
      i / 12 < ratio ? (i < 8 ? '#21d07a' : '#e10600') : '#20242c';
    dctx.fillRect(90 + i * 12, 100, 9, 18);
  }
  dashTex.needsUpdate = true;
}

// ---------------------------------------------------------------------------
// Camera modes
// ---------------------------------------------------------------------------
const CAM = ['cockpit', 'hood', 'chase'];
let camMode = 0;

function updateCamera() {
  const s = Math.sin(car.heading),
    c = Math.cos(car.heading);

  const mode = CAM[camMode];
  localMesh.userData.realCar?.hidden.forEach(o => o.visible = mode !== 'cockpit');

  if (mode === 'cockpit') {
    const vibration = Math.min(1, Math.abs(car.speed) / 92);
    const bump = Math.sin(performance.now() * .038) * .007 * vibration;
    const real = localMesh.userData.realCar;
    const pose = cockpitPose(car, real?.eye, bump);
    camera.position.set(pose.position.x, pose.position.y, pose.position.z);
    camera.lookAt(pose.target.x, pose.target.y, pose.target.z);
    camera.rotateZ(car.steer * .018 * vibration);
    cockpit.visible = !real;
    localMesh.visible = !!real;
  } else if (mode === 'hood') {
    camera.position.set(car.pos.x + s * 1.8, 0.85, car.pos.z + c * 1.8);
    camera.lookAt(car.pos.x + s * 30, 0.7, car.pos.z + c * 30);
    cockpit.visible = false;
    localMesh.visible = true;
  } else {
    // chase
    camera.position.set(car.pos.x - s * 8, 3.4, car.pos.z - c * 8);
    camera.lookAt(car.pos.x + s * 6, 1.2, car.pos.z + c * 6);
    cockpit.visible = false;
    localMesh.visible = true;
  }
}

// ---------------------------------------------------------------------------
// Input
// ---------------------------------------------------------------------------
const input = {
  throttle: false,
  brake: false,
  left: false,
  right: false,
  handbrake: false,
};
// ---------------------------------------------------------------------------
// Network + remote cars
// ---------------------------------------------------------------------------
const net = new Network();
const prediction = new Prediction(car, mask => net.sendInput(mask));
const hud = new HUD();
const audio = new GameAudio();
if(location.hash==='#debug') window.__audio=audio;

const drawnPeerNames = new Set();
const remotes = new Map(); // id -> { mesh, label, target:{x,z,h,s}, name, color, kmh, lap }

function makeLabel(text, color) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgba(5,7,11,0.7)';
  roundRect(ctx, 4, 12, 248, 40, 8);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.fillRect(14, 24, 16, 16);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 26px system-ui';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(text).slice(0, 14), 40, 34);
  const tex = new THREE.CanvasTexture(canvas);
  const spr = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, depthTest: false }),
  );
  spr.scale.set(4, 1, 1);
  spr.position.y = 2.4;
  spr.userData = { canvas, color };
  return spr;
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function addRemote(id, color, name, state) {
  if (remotes.has(id)) return;
  const mesh = new THREE.Group();
  const nearMesh = createCarMesh(color, lowPower);
  const farMesh = lowPower ? nearMesh : createCarMesh(color, true);
  mesh.add(nearMesh);
  if (farMesh !== nearMesh) { mesh.add(farMesh); farMesh.visible = false; }
  const label = makeLabel(name || `P${id}`, color);
  mesh.add(label);
  scene.add(mesh);
  const r = {
    mesh, nearMesh, farMesh, detail: 'near',
    label,
    name: name || `P${id}`,
    color,
    kmh: 0,
    lap: 1,
    buffer: new SnapshotBuffer(),
    progress: state?.progress || 0,
  };
  if (state) {
    mesh.position.set(state.x, 0, state.z);
    mesh.rotation.y = state.h;
    r.kmh = state.v || 0;
    r.lap = state.lap || 1;
  }
  mesh.visible = !!state;
  if (location.hash === '#debug') label.onBeforeRender = () => drawnPeerNames.add(r.name);
  remotes.set(id, r);
}

let selfState = null;
net
  .on('ready', (id, color) => {
    localColor = color;
    localMesh.userData.bodyMaterial.color.set(color);
    localMesh.userData.realCar?.paint.forEach(m => m.color.set(color));
    cockpitPaint.color.set(color);
    selfState = null;
    prediction.reset();
    car.startSession();
    net.setName(playerName);
  })
  .on('status', (status) => {
    document.getElementById('connection').textContent = status;
    document.getElementById('connection').dataset.online = String(
      net.connected,
    );
  })
  .on('disconnect', () => {
    selfState = null;
    prediction.reset();
    car.startSession();
    hud.flash('CONNECTION LOST — RECONNECTING', 2500);
  })
  .on('selfState', (state) => {
    if (!state) return;
    if (selfState && state.lap > selfState.lap)
      hud.flash(state.lastLap === state.bestLap ? '⚡ FASTEST LAP' : 'LAP COMPLETE');
    selfState = state;
    prediction.reconcile(state);
  })
  .on('peerJoin', (id, color, name, state) => addRemote(id, color, name, state))
  .on('peerState', (id, state, time, tick, received) => {
    const r = remotes.get(id);
    if (!r) return;
    r.buffer.push(state, time, tick, received);
    r.mesh.visible = true;
    r.kmh = state.v;
    r.lap = state.lap;
    r.progress = state.progress;
  })
  .on('peerName', (id, name) => {
    const r = remotes.get(id);
    if (r) {
      r.name = name;
      refreshLabel(r);
    }
  })
  .on('peerLeave', (id) => {
    const r = remotes.get(id);
    if (!r) return;
    r.label.material.map.dispose();
    r.label.material.dispose();
    r.mesh.remove(r.label);
    disposeCarMesh(r.nearMesh);
    if (r.farMesh !== r.nearMesh) disposeCarMesh(r.farMesh);
    r.mesh.removeFromParent();
    audio.removePeer(id);
    remotes.delete(id);
  });
function refreshLabel(r) {
  const canvas = r.label.userData.canvas,
    ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 256, 64);
  ctx.fillStyle = 'rgba(5,7,11,0.7)';
  roundRect(ctx, 4, 12, 248, 40, 8);
  ctx.fill();
  ctx.fillStyle = r.color;
  ctx.fillRect(14, 24, 16, 16);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 26px system-ui';
  ctx.textBaseline = 'middle';
  ctx.fillText(r.name.slice(0, 14), 40, 34);
  r.label.material.map.needsUpdate = true;
}

// ---------------------------------------------------------------------------
// Game loop
// ---------------------------------------------------------------------------
let playerName = 'Driver';
let running = false;
let last = performance.now();
const fpsEl = document.getElementById('fps');
const offtrackEl = document.getElementById('offtrack');
let __fpsAccum = 0,
  __fpsFrames = 0;

const stepper = new FixedStep();
let lastHUD = 0,
  lastBoard = 0,
  dashKey = '';
let frameIntervals = [];
const diagnostics = document.getElementById('diagnostics');
diagnostics.hidden = location.hash !== '#debug';
const clearInput = bindInput(window, {
  input,
  active: () => running && !document.hidden,
  camera: () => {
    camMode = (camMode + 1) % CAM.length;
    hud.flash(CAM[camMode].toUpperCase(), 700);
  },
  respawn: () => {
    if (net.connected) prediction.requestReset();
    else car.respawn();
    hud.flash('↺ BACK ON TRACK', 1000);
  },
  mute: () => hud.flash(audio.toggleMute() ? '🔇 MUTED' : '🔊 SOUND ON', 900),
});
document.addEventListener('visibilitychange', () => {
  clearInput();
  stepper.reset();
  last = performance.now();
  if (running) {
    if (net.connected) net.sendInput(PAUSE);
    else car.invalidateLap();
  }
  if (audio.ctx) {
    if (document.hidden) audio.ctx.suspend().catch(()=>{});
    else audio.resume();
  }
});
// Retrying on trusted input allows a browser to unlock audio after focus/autoplay restrictions.
addEventListener('pointerdown',()=>{if(running&&!audio.muted)audio.resume();});
addEventListener('keydown',()=>{if(running&&!audio.muted)audio.resume();});
addEventListener('pagehide', () => net.stop());
addEventListener('pageshow', (event) => {
  if (event.persisted && running) net.connect();
});
function updateGame() {
  const now = performance.now();
  const elapsed = Math.max(0, (now - last) / 1000);
  last = now;
  if (!running || document.hidden) return;
  try {
    if (elapsed > stepper.step * stepper.maxSteps && !net.connected) car.invalidateLap();
    stepper.advance(elapsed, (dt) => {
      const drive = net.connected ? prediction.step(input, dt) : car.update(dt, input);
      if (drive) offtrackEl.hidden = !drive.offTrack;
      if (drive?.respawned) hud.flash('↺ BACK ON TRACK', 1000);
    });
    // Interpolated network positions and physics-derived surface state drive audio
    // even if software rendering is throttled.
    try { audio.update({x:car.pos.x,z:car.pos.z,heading:car.heading,speed:car.speed,
      gear:car.gear,steer:car.steer,offset:car.surfaceOffset,throttle:input.throttle,
      brake:input.brake,handbrake:input.handbrake,mode:CAM[camMode]},
      ()=>[...remotes].flatMap(([id,r])=>{
        const p=r.buffer.sample(now);
        if(!p)return [];
        const speed=p.speed ?? p.v/3.6;
        return [{id,x:p.x,z:p.z,heading:p.h,speed,gear:speed<.3?'N':String(Math.min(8,1+Math.floor(p.v/42)))}];
      }),now); } catch (error) { audio.ready=false; console.warn('Audio disabled:',error); }
    if (now - lastHUD >= 50) {
      hud.update(car, MAX_KMH, net.connected ? selfState : null);
      lastHUD = now;
    }
    if (car.consumeNewLap() != null && !net.connected)
      hud.flash(
        car.lastLap === car.bestLap ? '⚡ FASTEST LAP' : 'LAP COMPLETE',
      );
    if (now - lastBoard >= 75) {
      const board = [
        {
          id: net.id || 0,
          name: playerName,
          color: localColor,
          lap: selfState?.lap || car.lap,
          progress: selfState?.progress ?? car.progress,
        },
      ];
      for (const [id, r] of remotes)
        board.push({
          id,
          name: r.name,
          color: r.color,
          lap: r.lap,
          progress: r.progress,
        });
      hud.updateLeaderboard(board, net.id || 0);
      lastBoard = now;
    }

  } catch (err) {
    console.error(err);
    running = false;
    clearInput();
    net.stop();
    document.getElementById('fatal').hidden = false;
  }
}
// Simulation/network clock remains responsive even when render cadence is
// intentionally reduced. The fixed-step accumulator preserves physics rates.
setInterval(updateGame, 1000 / 60);
let lastRender = -Infinity;
let contextLost = false;
canvas.addEventListener('webglcontextlost', event => {
  event.preventDefault();
  contextLost = true;
});
canvas.addEventListener('webglcontextrestored', () => { contextLost = false; lastRender = -Infinity; });

function loop(now) {
  requestAnimationFrame(loop);
  if (!running || document.hidden || contextLost || gl.isContextLost()) return;
  const moving = Math.abs(car.speed) > .1 || input.throttle || input.brake ||
    [...remotes.values()].some(r => r.kmh > 0);
  if (now - lastRender < renderInterval(quality, moving)) return;
  const elapsed = Number.isFinite(lastRender) ? Math.max(0, (now - lastRender) / 1000) : 0;
  lastRender = now;
  try {
    wheel.rotation.z = -car.steer * 1.6;
    localMesh.userData.frontWheels.forEach(
      (w) => (w.rotation.y = car.steer * 0.5),
    );
    const real = localMesh.userData.realCar;
    if (real) {
      if (real.screen && !real.screenBound) {
        // Map the existing physical steering-wheel LCD to the live gear/speed canvas.
        const screen = real.screen;
        const geometry = screen.geometry.clone();
        const pos = geometry.getAttribute('position');
        let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
        for(let i=0;i<pos.count;i++){
          const x=pos.getX(i),y=pos.getY(i);
          minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);
        }
        const uv = new Float32Array(pos.count*2);
        for(let i=0;i<pos.count;i++){
          uv[i*2]=1-(pos.getX(i)-minX)/Math.max(1e-6,maxX-minX);
          uv[i*2+1]=(pos.getY(i)-minY)/Math.max(1e-6,maxY-minY);
        }
        geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));
        screen.geometry=geometry;
        screen.material=new THREE.MeshBasicMaterial({map:dashTex, toneMapped:false});
        real.screenBound=true;
        drawDash();
      }
      real.front.forEach((w,i) => w.rotation.y = real.wheelYaw[i] + car.steer * .5);
      if (real.steering) real.steering.rotation.z = real.steerZ - car.steer * 1.6;
    }
    localMesh.position.set(car.pos.x, 0, car.pos.z);
    localMesh.rotation.y = car.heading;
    updateCamera();
    track.updateVisuals(now, car.pos);
    const key = `${car.gear}:${car.kmh}`;
    if ((cockpit.visible || camMode === 0 && localMesh.userData.realCar) && key !== dashKey) {
      drawDash();
      dashKey = key;
    }
    for (const r of remotes.values()) {
      const state = r.buffer.sample(now);
      if (!state) continue;
      r.mesh.position.set(state.x, 0, state.z);
      r.mesh.rotation.y = state.h;
      const distance = Math.hypot(state.x-car.pos.x,state.z-car.pos.z);
      r.detail = opponentDetail(distance,r.detail);
      r.mesh.visible = r.detail !== 'hidden';
      r.nearMesh.visible = r.detail === 'near' || r.farMesh === r.nearMesh;
      if(r.farMesh !== r.nearMesh) r.farMesh.visible = r.detail === 'far';
      r.label.visible = distance < 150;
      const shown = r.detail === 'far' ? r.farMesh : r.nearMesh;
      shown.userData.frontWheels.forEach(w => w.rotation.y = state.s * .5);
    }
    drawnPeerNames.clear();
    renderer.render(scene, camera);
    if (!diagnostics.hidden) window.__renderedPeerNames = [...drawnPeerNames];
    __fpsAccum += elapsed;
    __fpsFrames++;
    if (!diagnostics.hidden) frameIntervals.push(elapsed * 1000);
    if (__fpsAccum >= 1) {
      fpsEl.textContent = `${Math.round(__fpsFrames / __fpsAccum)} FPS`;
      if (!diagnostics.hidden) {
        const sorted = frameIntervals.slice().sort((a, b) => a - b);
        diagnostics.textContent = JSON.stringify({
          mode: CAM[camMode],
          frameMeanMs: (__fpsAccum * 1000) / __fpsFrames,
          frameP95Ms: sorted[Math.floor(sorted.length * 0.95)],
          calls: renderer.info.render.calls,
          geometries: renderer.info.memory.geometries,
          textures: renderer.info.memory.textures,
          remotes: remotes.size,
          opponentDetails: [...remotes.values()].reduce((n,r)=>(n[r.detail]=(n[r.detail]||0)+1,n),{}),
          authoritative: net.connected && prediction.ready,
          renderScale,
          quality,
          spectators: track.spectatorCount,
          grandstands: track.stands.length,
          x: car.pos.x,
          z: car.pos.z,
          heading: car.heading,
          eye: camMode === 0 ? localMesh.userData.realCar?.eye ?? null : null,
          camera: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
          connected: net.connected,
          audioReady: audio.ready,
        });
      }
      // Keep the physics independent of renderer resolution on slower GPUs.
      if (!lowPower && __fpsFrames / __fpsAccum < 25 && renderScale > .55) {
        renderScale = Math.max(.55, renderScale * .85);
        renderer.setPixelRatio(renderScale);
        renderer.setSize(innerWidth, innerHeight);
      }
      __fpsAccum = 0;
      __fpsFrames = 0;
      frameIntervals = [];
    }
  } catch (err) {
    console.error(err);
    running = false;
    clearInput();
    net.stop();
    document.getElementById('fatal').hidden = false;
  }
}
requestAnimationFrame(loop);

// ---------------------------------------------------------------------------
// Start screen wiring
// ---------------------------------------------------------------------------
const startEl = document.getElementById('start');
const startBtn = document.getElementById('startBtn');
const nameInput = document.getElementById('nameInput');
const loadState = document.getElementById('loadState');
loadState.textContent = 'Circuit ready. Enter to join a practice room.';
startBtn.disabled = false;

nameInput.value = `Driver${Math.floor(Math.random() * 900 + 100)}`;

startBtn.addEventListener('click', () => {
  if (running) return;
  playerName = cleanName(nameInput.value) || 'Driver';
  car.startSession();
  stepper.reset();
  document.activeElement?.blur();
  net.setName(playerName); // no-ops until the socket is open; 'ready' handler resends
  audio.init(track.stands).catch((err) => console.warn('Audio unavailable', err)); // needs a user gesture to start (autoplay policy)
  startEl.classList.add('hidden');
  document.getElementById('hud').classList.remove('hidden');
  running = true;
  net.connect();
  last = performance.now();
});
nameInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') startBtn.click();
});

// Menu clients do not occupy a room.

// ---------------------------------------------------------------------------
// Resize
// ---------------------------------------------------------------------------
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
