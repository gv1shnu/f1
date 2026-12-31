// Circuit + environment builder.
// Builds a closed-loop F1-style track from a Catmull-Rom spline, generates the
// road ribbon, kerbs, grass, grandstands and a sunset sky to match the
// cockpit-at-dusk reference shot.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { seededRandom, surfaceMaps } from './surfaces.js';
import { Grandstand } from './crowd.js';
import { applyEconomyMaterials } from './graphics.js';

import { Circuit, TRACK_HALF_WIDTH } from './circuit.js';
export { TRACK_HALF_WIDTH } from './circuit.js';
const KERB_WIDTH = 1.4;
export class Track extends Circuit {
  constructor(lowPower = false) {
    super();
    this.lowPower = lowPower;
    this.group = new THREE.Group();
    this.stands = [];
    this.spectatorCount = 0;
    this.lastCrowdUpdate = -Infinity;
    this._buildRoad();
    this._buildKerbs();
    this._buildScenery();
    this._buildGridDetails();
    if (lowPower) applyEconomyMaterials(this.group);
  }

  // ---- Geometry ------------------------------------------------------------
  _ribbon(halfWidth, y, uRepeat) {
    // Build a flat ribbon following the centreline at a given half-width.
    const n = this.samples;
    const positions = [];
    const uvs = [];
    const indices = [];
    const up = new THREE.Vector3(0, 1, 0);
    const side = new THREE.Vector3();

    for (let i = 0; i <= n; i++) {
      const p = this.centerline[i];
      const t = this.tangents[i];
      side.crossVectors(t, up).normalize().multiplyScalar(halfWidth);
      positions.push(p.x - side.x, y, p.z - side.z);
      positions.push(p.x + side.x, y, p.z + side.z);
      const v = (i / n) * uRepeat;
      uvs.push(0, v, 1, v);
    }
    for (let i = 0; i < n; i++) {
      const a = i * 2, b = i * 2 + 1, c = i * 2 + 2, d = i * 2 + 3;
      indices.push(a, b, d, a, d, c);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  _buildRoad() {
    const geo = this._ribbon(TRACK_HALF_WIDTH, 0.02, this.length / 12);
    const mat = new THREE.MeshStandardMaterial({
      ...surfaceMaps('asphalt', 8, 6), color: 0xb8b8b8, roughness: 0.98, metalness: 0.0,
      side: THREE.DoubleSide, envMapIntensity: .12,
      normalScale: new THREE.Vector2(.24, .24),
    });
    const road = new THREE.Mesh(geo, mat);
    road.receiveShadow = true;
    this.group.add(road);

    // Centre + edge lane lines (thin bright ribbons).
    const lineMat = new THREE.MeshStandardMaterial({ color: 0xdfe4ea, roughness: .84 });
    const lEdge = new THREE.Mesh(this._edgeStripe(TRACK_HALF_WIDTH - 0.25, .22), lineMat);
    const rEdge = new THREE.Mesh(this._edgeStripe(-(TRACK_HALF_WIDTH - 0.25), .22), lineMat);
    lEdge.position.y = rEdge.position.y = 0.035;
    this.group.add(lEdge, rEdge);

    // Darkened rubber racing line and shoulder runoff, distinct from road grain.
    const rubber = new THREE.MeshStandardMaterial({ color: 0x353434, transparent: true,
      opacity: .19, depthWrite: false, roughness: .94 });
    const line = new THREE.Mesh(this._edgeStripe(0, 2.5), rubber);
    line.position.y = .025;
    line.receiveShadow = true;
    this.group.add(line);
    for (const side of [-1, 1]) {
      const runoff = new THREE.Mesh(this._sideRibbon(side * (TRACK_HALF_WIDTH + 2.5), 5, .009),
        new THREE.MeshStandardMaterial({ ...surfaceMaps('concrete', 2, 2), color: 0xd5d0c6, roughness: 1 }));
      runoff.receiveShadow = true;
      this.group.add(runoff);
    }
    // Start/finish line — checkerboard band near sample 0.
    this._buildStartLine();
  }

  _edgeStripe(offset, width) {
    const n = this.samples;
    const positions = [], indices = [];
    const up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3();
    for (let i = 0; i <= n; i++) {
      const p = this.centerline[i], t = this.tangents[i];
      side.crossVectors(t, up).normalize();
      const o1 = offset - width / 2, o2 = offset + width / 2;
      positions.push(p.x + side.x * o1, 0, p.z + side.z * o1);
      positions.push(p.x + side.x * o2, 0, p.z + side.z * o2);
    }
    for (let i = 0; i < n; i++) {
      const a = i * 2, b = i * 2 + 1, c = i * 2 + 2, d = i * 2 + 3;
      indices.push(a, b, d, a, d, c);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  _buildKerbs() {
    // Red/white kerbs just outside the racing surface.
    const canvas = document.createElement('canvas');
    canvas.width = 64; canvas.height = 8;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#d21b1b'; ctx.fillRect(0, 0, 64, 8);
    ctx.fillStyle = '#f2f2f2'; ctx.fillRect(0, 0, 32, 8);
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1, 1);
    const maps = surfaceMaps('concrete', 2, 1);
    const mat = new THREE.MeshStandardMaterial({ ...maps, map: tex, roughness: .78, normalScale: new THREE.Vector2(.22,.22) });

    for (const dir of [1, -1]) {
      const geo = this._sideRibbon(dir * (TRACK_HALF_WIDTH + KERB_WIDTH / 2), KERB_WIDTH, 0.05);
      const kerb = new THREE.Mesh(geo, mat.clone());
      kerb.material.map = tex;
      this.group.add(kerb);
    }
  }

  _sideRibbon(offset, width, y) {
    const n = this.samples;
    const positions = [], uvs = [], indices = [];
    const up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3();
    for (let i = 0; i <= n; i++) {
      const p = this.centerline[i], t = this.tangents[i];
      side.crossVectors(t, up).normalize();
      const o1 = offset - width / 2, o2 = offset + width / 2;
      positions.push(p.x + side.x * o1, y, p.z + side.z * o1);
      positions.push(p.x + side.x * o2, y, p.z + side.z * o2);
      const u = (i / n) * (this.length / 6);
      uvs.push(u, 0, u, 1);
    }
    for (let i = 0; i < n; i++) {
      const a = i * 2, b = i * 2 + 1, c = i * 2 + 2, d = i * 2 + 3;
      indices.push(a, b, d, a, d, c);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  _buildStartLine() {
    const canvas = document.createElement('canvas');
    canvas.width = 64; canvas.height = 64;
    const ctx = canvas.getContext('2d');
    const s = 8;
    for (let y = 0; y < 64; y += s) {
      for (let x = 0; x < 64; x += s) {
        ctx.fillStyle = ((x / s + y / s) % 2 === 0) ? '#f5f5f5' : '#12141a';
        ctx.fillRect(x, y, s, s);
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    const p = this.centerline[3], t = this.tangents[3];
    const geo = new THREE.PlaneGeometry(TRACK_HALF_WIDTH * 2, 3);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = Math.atan2(t.x, t.z);
    mesh.position.set(p.x, 0.04, p.z);
    this.group.add(mesh);
  }

  _buildScenery() {
    // Textured ground, trackside guard rails and populated grandstands.
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(2000, 2000),
      new THREE.MeshStandardMaterial({ ...surfaceMaps('grass', 140, 140), roughness: 1,
        normalScale: new THREE.Vector2(.4,.4) })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.25;
    ground.receiveShadow = true;
    this.group.add(ground);

    const barrierMat = new THREE.MeshStandardMaterial({ color: 0x8e989d, roughness: .5, metalness: .65 });
    const posts = [];
    const offset = TRACK_HALF_WIDTH + 5.5;
    for (const dir of [-1, 1]) {
      for (const y of [.4, .85]) {
        const rail = new THREE.Mesh(this._sideRibbon(dir * offset, .16, y), barrierMat);
        // Cross-section is a thin top surface with a vertical face beneath.
        rail.material = barrierMat;
        rail.receiveShadow = true;
        this.group.add(rail);
        const verts = [], indices = [];
        for (let i = 0; i <= this.samples; i++) {
          const p = this.centerline[i], t = this.tangents[i];
          const x = p.x - t.z * dir * offset, z = p.z + t.x * dir * offset;
          verts.push(x, y - .23, z, x, y, z);
          if (i < this.samples) {
            const a = i * 2;
            indices.push(a, a + 1, a + 3, a, a + 3, a + 2);
          }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
        g.setIndex(indices); g.computeVertexNormals();
        const face = new THREE.Mesh(g, new THREE.MeshStandardMaterial({
          color: 0x9ba4a6, metalness: .6, roughness: .55, side: THREE.DoubleSide }));
        face.receiveShadow = true; this.group.add(face);
      }
      for (let i = 0; i < this.samples; i += 8) {
        const p = this.centerline[i], t = this.tangents[i];
        const x = p.x - t.z * dir * offset, z = p.z + t.x * dir * offset;
        if (this._distToTrack(x, z) >= TRACK_HALF_WIDTH + 1) posts.push([x, z]);
      }
    }
    const postMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(.12, 1, .12), barrierMat, posts.length);
    const matrix = new THREE.Matrix4();
    posts.forEach(([x,z],i) => postMesh.setMatrixAt(i, matrix.makeTranslation(x,.5,z)));
    postMesh.instanceMatrix.needsUpdate = true; postMesh.receiveShadow = true;
    this.group.add(postMesh);
    // Catch fencing: woven mesh alpha texture and regularly spaced steel uprights.
    const fenceCanvas = document.createElement('canvas');
    fenceCanvas.width = fenceCanvas.height = 128;
    const fc = fenceCanvas.getContext('2d');
    fc.clearRect?.(0,0,128,128);
    fc.strokeStyle = '#7c8790'; fc.lineWidth = this.lowPower ? 1.2 : 2;
    for (let c = -128; c <= 256; c += 16) {
      fc.beginPath?.(); fc.moveTo?.(c,0); fc.lineTo?.(c+128,128); fc.stroke?.();
      fc.beginPath?.(); fc.moveTo?.(c,0); fc.lineTo?.(c-128,128); fc.stroke?.();
    }
    const fenceTex = new THREE.CanvasTexture(fenceCanvas);
    fenceTex.wrapS = fenceTex.wrapT = THREE.RepeatWrapping;
    fenceTex.colorSpace = THREE.SRGBColorSpace; fenceTex.anisotropy = 4;
    const fenceMat = new THREE.MeshStandardMaterial({map:fenceTex, side:THREE.DoubleSide,
      alphaTest:.45, roughness:.65, metalness:.25});
    const fencePosts = [];
    for (const dir of [-1,1]) {
      const vertices=[], uvs=[], indices=[];
      for(let i=0;i<=this.samples;i++){
        const p=this.centerline[i],t=this.tangents[i],d=dir*(offset+.28);
        const x=p.x-t.z*d,z=p.z+t.x*d;
        vertices.push(x,.85,z,x,3.1,z);
        uvs.push(i/this.samples*this.length/2,0,i/this.samples*this.length/2,1);
        if(i<this.samples){const a=i*2;indices.push(a,a+1,a+3,a,a+3,a+2);}
        if(i%9===0 && this._distToTrack(x,z)>TRACK_HALF_WIDTH+1)fencePosts.push([x,z]);
      }
      const geo=new THREE.BufferGeometry();
      geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
      geo.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
      geo.setIndex(indices);geo.computeVertexNormals();
      this.group.add(new THREE.Mesh(geo,fenceMat));
    }
    const fp=new THREE.InstancedMesh(new THREE.CylinderGeometry(.055,.055,3.1,6),barrierMat,fencePosts.length);
    fencePosts.forEach(([x,z],i)=>fp.setMatrixAt(i,matrix.makeTranslation(x,1.55,z)));
    this.group.add(fp);


    const positions = [];
    const rand = seededRandom(9431);
    // Keep every stand clear of the entire circuit, not just its nearest bend.
    for (let i = 0; i < this.samples; i += 85) for (const dir of [-1, 1]) {
      const p = this.centerline[i], t = this.tangents[i];
      const d = TRACK_HALF_WIDTH + 17;
      const sx = p.x - t.z * d * dir, sz = p.z + t.x * d * dir;
      if (positions.some(([x,z]) => Math.hypot(sx-x,sz-z) < 32)) continue;
      // Conservative clearance for the full footprint, including its roof.
      if (this._distToTrack(sx, sz) < TRACK_HALF_WIDTH + 15) continue;
      const stand = new Grandstand(Math.floor(rand() * 1e9), 8, 36, this.lowPower);
      stand.group.position.set(sx, 0, sz);
      // Its open front (-Z) faces the track.
      stand.group.rotation.y = Math.atan2(sx-p.x, sz-p.z);
      if (!this.lowPower) stand.update(0);
      this.group.add(stand.group);
      this.stands.push(stand);
      this.spectatorCount += stand.fans.length;
      positions.push([sx,sz]);
    }
    // Distant tree ring for depth.
    const treeMat = new THREE.MeshStandardMaterial({ color: 0x1f3d24, roughness: 1 });
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x3b2a1a, roughness: 1 });
    const trees = [];
    for (let a = 0; a < Math.PI * 2; a += .14) {
      const r = 360 + rand() * 120, cx = 120 + Math.cos(a) * r, cz = -30 + Math.sin(a) * r;
      trees.push({x:cx,z:cz,h:9 + rand() * 8,r:2.5 + rand() * 1.5,angle:rand()*6.28});
    }
    // Natural irregular groves beyond the spectator stands, not a uniform cone ring.
    for (let i = 0; i < this.samples; i += 23) {
      const p = this.centerline[i], t = this.tangents[i];
      for (const side of [-1,1]) {
        const d = 40 + rand()*45;
        const x = p.x - t.z*d*side, z = p.z + t.x*d*side;
        if (this._distToTrack(x,z) < TRACK_HALF_WIDTH+27 || positions.some(([a,b]) => Math.hypot(x-a,z-b)<15)) continue;
        trees.push({x,z,h:9+rand()*10,r:3,angle:rand()*6.28});
      }
    }
    this.treePositions = trees;
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(.4,.6,1,8), trunkMat, trees.length);
    const crowns = new THREE.InstancedMesh(new THREE.ConeGeometry(1,1,7), treeMat, trees.length);
    const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), scale = new THREE.Vector3();
    trees.forEach((tree,i) => {
      trunks.setMatrixAt(i,matrix.compose(pos.set(tree.x,tree.h*.2,tree.z),quat,scale.set(1,tree.h*.4,1)));
      crowns.setMatrixAt(i,matrix.compose(pos.set(tree.x,tree.h*.6,tree.z),quat,scale.set(tree.r,tree.h,tree.r)));
    });
    this.group.add(trunks,crowns);
    this.fallbackTrees = [trunks,crowns];
  }

  _buildGridDetails() {
    const white = new THREE.MeshStandardMaterial({ color: 0xe8e7e3, roughness: .82 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x343b40, roughness: .56, metalness: .45 });
    const gate = new THREE.Group();
    const p = this.centerline[3], t = this.tangents[3];
    gate.position.set(p.x, 0, p.z);
    gate.rotation.y = Math.atan2(t.x, t.z);
    const addBox = (parent,w,h,d,x,y,z,material) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);
      m.position.set(x,y,z); m.castShadow = true; m.receiveShadow = true; parent.add(m);
      return m;
    };
    for (const side of [-1,1]) addBox(gate,.55,6.5,.65,side*16,3.25,0,dark);
    addBox(gate,32.55,.5,.6,0,6.5,0,dark);
    const panel = document.createElement('canvas');
    panel.width = 1024; panel.height = 128;
    const ctx = panel.getContext('2d');
    ctx.fillStyle='#1c2024';ctx.fillRect(0,0,1024,128);
    ctx.fillStyle='#fff';ctx.font='bold 64px sans-serif';
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText?.('APEX  /  GRAND PRIX',512,64);
    const tex = new THREE.CanvasTexture(panel);
    tex.colorSpace=THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(12,1.5),new THREE.MeshStandardMaterial({map:tex,roughness:.82,side:THREE.DoubleSide}));
    sign.position.set(0,6.3,-.32);
    sign.rotation.y = Math.PI; gate.add(sign);
    for(let i=0;i<5;i++) {
      const housing = addBox(gate,.34,.52,.28,(i-2)*.48,5.35,-.15,dark);
      const light = new THREE.Mesh(new THREE.CircleGeometry(.105,24),new THREE.MeshBasicMaterial({color:0x441513,side:THREE.DoubleSide}));
      light.position.z=-.145;housing.add(light);
    }
    this.group.add(gate);
    // Grid box outlines align with the existing physical start poses.
    const marks = new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1),white,48);
    const poseObject = new THREE.Object3D(), stripe = new THREE.Object3D();
    const matrix = new THREE.Matrix4();
    stripe.rotation.x = -Math.PI/2;
    let index = 0;
    for(let slot=0;slot<16;slot++) {
      const pose=this.startPose(slot);
      poseObject.position.set(pose.position.x,.048,pose.position.z);
      poseObject.rotation.y=pose.heading;poseObject.updateMatrix();
      for (const [w,l,x,z] of [[2.4,.12,0,2.3],[.12,4.6,-1.2,0],[.12,4.6,1.2,0]]) {
        stripe.scale.set(w,l,1);
        stripe.position.set(x,0,z);stripe.updateMatrix();
        marks.setMatrixAt(index++,matrix.multiplyMatrices(poseObject.matrix,stripe.matrix));
      }
    }
    this.group.add(marks);
  }

  // ---- Sunset sky + lighting ----------------------------------------------
  addSky(scene, renderer) {

    // High sun for full daylight.
    const sun = new THREE.Vector3();
    const elevation = 42;    // degrees above horizon
    const azimuth = 150;
    const phi = THREE.MathUtils.degToRad(90 - elevation);
    const theta = THREE.MathUtils.degToRad(azimuth);
    sun.setFromSphericalCoords(1, phi, theta);
    scene.fog = new THREE.FogExp2(0xcfe0ef, 0.0009);
    if (this.lowPower) {
      scene.background = new THREE.Color(0xb4d0eb);
      return { sky: null, sun };
    }
    const sky = new Sky();
    sky.scale.setScalar(4500);
    scene.add(sky);
    const u = sky.material.uniforms;
    u.turbidity.value = 4;
    u.rayleigh.value = 1.1;
    u.mieCoefficient.value = .005;
    u.mieDirectionalG.value = .8;
    u.sunPosition.value.copy(sun);
    return { sky, sun };
  }

  addLights(scene, sun, lowPower = false) {
    const hemi = new THREE.HemisphereLight(0xbfd6ff, 0x77745f, 0.65);
    scene.add(hemi);

    const dir = new THREE.DirectionalLight(0xfff4e2, 3.0);
    dir.position.copy(sun).multiplyScalar(110);
    dir.castShadow = !lowPower;
    dir.shadow.mapSize.set(lowPower ? 512 : 2048, lowPower ? 512 : 2048);
    const d = 58;
    dir.shadow.camera.left = -d; dir.shadow.camera.right = d;
    dir.shadow.camera.top = d; dir.shadow.camera.bottom = -d;
    dir.shadow.camera.near = 1;
    dir.shadow.camera.far = 220;
    dir.shadow.bias = -0.00015;
    dir.shadow.normalBias = .035;
    dir.shadow.radius = 3;
    this.sunDirection = sun.clone();
    scene.add(dir, dir.target);
    this.sunLight = dir;

    const amb = new THREE.AmbientLight(0xffffff, 0.15);
    scene.add(amb);
  }

  updateVisuals(now, position) {
    // Track the player with a local shadow frustum. Snap to shadow texels to
    // prevent visible crawling as the car moves.
    const step = 116 / this.sunLight.shadow.mapSize.x;
    const target = this.sunLight.target.position;
    target.set(Math.round(position.x / step) * step, 0, Math.round(position.z / step) * step);
    this.sunLight.position.copy(this.sunDirection).multiplyScalar(110).add(target);
    if (now - this.lastCrowdUpdate < (this.lowPower ? 350 : 100)) return;
    this.lastCrowdUpdate = now;
    for (const stand of this.stands) {
      const distance = stand.group.position.distanceTo(position);
      stand.group.visible = !this.lowPower || distance < 110;
      stand.setDetail(distance);
      if (stand.group.visible && distance < (this.lowPower ? 50 : 140))
        stand.update(now / 1000);
    }
  }

  // Nearest distance (metres) from an arbitrary point to the centreline.
  _distToTrack(x, z) {
    let best = Infinity;
    for (let i = 0; i <= this.samples; i += 3) {
      const p = this.centerline[i];
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  }

}
