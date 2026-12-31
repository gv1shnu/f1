import * as THREE from 'three';
import { seededRandom, surfaceMaps } from './surfaces.js';

const palette = [0xc92723, 0xf3efdf, 0x17364d, 0x22282d, 0xe98d26, 0x376c91, 0x49845c, 0x786054];
const skin = [0xe6bb98, 0xc48760, 0x8d5137, 0x593829, 0xf2cfaf];
const dummy = new THREE.Object3D();
const color = new THREE.Color();
const mat = new THREE.MeshStandardMaterial({ roughness: .92 });
const bodyGeo = new THREE.CylinderGeometry(.21, .15, .58, 7);
const headGeo = new THREE.SphereGeometry(.126, 9, 6);
const armGeo = new THREE.CylinderGeometry(.061, .052, .38, 6);
armGeo.translate(0, .19, 0);
const legGeo = new THREE.CylinderGeometry(.077, .065, .46, 6);
const lowBody = new THREE.BoxGeometry(.34,.55,.25);
const lowHead = new THREE.OctahedronGeometry(.135);
const lowArm = new THREE.BoxGeometry(.10,.38,.10).translate(0,.19,0);
const box = (w, h, d, material, x, y, z) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z); mesh.receiveShadow = true;
  return mesh;
};
function instance(mesh, i, x, y, z, scale, tint, angle = 0) {
  dummy.position.set(x, y, z); dummy.rotation.set(0, 0, angle);
  dummy.scale.setScalar(scale); dummy.updateMatrix();
  mesh.setMatrixAt(i, dummy.matrix);
  if (tint !== undefined) mesh.setColorAt(i, color.set(tint));
}
const concrete = new THREE.MeshStandardMaterial({ ...surfaceMaps('concrete', 2, 2), roughness: 1 });
const steel = new THREE.MeshStandardMaterial({ color: 0x65727b, metalness: .55, roughness: .46 });
const bench = new THREE.MeshStandardMaterial({ color: 0x43484c, roughness: .8 });

export class Grandstand {
  constructor(seed, rows = 8, columns = 36, lowPower = false) {
    this.lowPower = lowPower;
    const random = seededRandom(seed);
    this.group = new THREE.Group();
    this.fans = [];
    this.width = columns * .65 + 2;
    const depth = rows * .9, front = -depth / 2;
    const fans = [];
    const steps = new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1), concrete, rows);
    const benches = new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1), bench, rows);
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3(), scale = new THREE.Vector3(), rotation = new THREE.Quaternion();
    for (let row = 0; row < rows; row++) {
      const h = .8 + row * .48, z = front + row * .9;
      steps.setMatrixAt(row,matrix.compose(position.set(0,h/2,z),rotation,scale.set(this.width,h,.9)));
      benches.setMatrixAt(row,matrix.compose(position.set(0,h+.08,z+.25),rotation,scale.set(this.width-.3,.11,.38)));
      for (let col = 0; col < columns; col++) {
        if (col === Math.floor(columns / 2) || random() < .08) continue;
        fans.push({ x: (col - (columns - 1) / 2) * .65 + (random() - .5) * .14,
          y: h, z: z + (random() - .5) * .15, size: .85 + random() * .25,
          shirt: palette[Math.floor(random() * palette.length)], face: skin[Math.floor(random() * skin.length)],
          phase: random() * 6.28, cheer: random() < .7, side: random() > .5 ? 1 : -1 });
      }
    }
    steps.castShadow = true; steps.receiveShadow = true; benches.receiveShadow = true;
    this.group.add(steps, benches);
    const n = fans.length;
    const torso = new THREE.InstancedMesh(lowPower ? lowBody : bodyGeo, mat, n);
    const heads = new THREE.InstancedMesh(lowPower ? lowHead : headGeo, mat, n);
    const legs = new THREE.InstancedMesh(legGeo, mat, n * 2);
    this.legs = legs; this.heads = heads;
    this.arms = new THREE.InstancedMesh(lowPower ? lowArm : armGeo, mat, n * 2);
    this.arms.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    fans.forEach((f, i) => {
      instance(torso, i, f.x, f.y + .94 * f.size, f.z, f.size, f.shirt);
      instance(heads, i, f.x, f.y + 1.4 * f.size, f.z, f.size, f.face);
      for (let s = 0; s < 2; s++) {
        instance(legs, i * 2 + s, f.x + (s ? 1 : -1) * .12 * f.size,
          f.y + .35 * f.size, f.z, f.size, 0x303641);
        instance(this.arms, i * 2 + s, f.x + (s ? 1 : -1) * .21 * f.size,
          f.y + 1.1 * f.size, f.z, f.size, f.shirt, s ? -.65 : .65);
      }
    });
    this.fans = fans;
    for (const mesh of [torso, heads, legs, this.arms]) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      this.group.add(mesh);
    }
    // Arm poses change; reserve extra space for the raised poses.
    this.arms.boundingSphere.radius += .8;
    for (const s of [-1, 1]) {
      this.group.add(box(.12, rows * .48 + 2.1, .12, steel, s * (this.width / 2 - .4), rows * .24 + 1, depth / 2));
    }
    for (let col=0;!lowPower && col<5;col++) {
      const x=(col/4-.5)*(this.width-.8);
      this.group.add(box(.16,rows*.48+2.5,.16,steel,x,(rows*.48+2.5)/2,depth/2-.05));
      this.group.add(box(.12,.14,depth+.7,steel,x,rows*.48+2.34,0));
    }
    const roof = box(this.width + .5, .15, depth + .7, steel, 0, rows * .48 + 2.5, .1);
    roof.castShadow = true;
    this.group.add(roof);
    this.group.add(box(this.width, .09, .12, steel, 0, 1.2, front - .48));
  }
  setDetail(distance) {
    this.legs.visible = !this.lowPower && distance < 85;
    this.arms.visible = distance < (this.lowPower ? 65 : 140);
    this.heads.visible = distance < (this.lowPower ? 100 : 210);
  }
  update(time) {
    for (let i = 0; i < this.fans.length; i++) {
      const f = this.fans[i];
      for (let s = 0; s < 2; s++) {
        const side = s ? 1 : -1;
        const raised = f.cheer && (side === f.side || Math.sin(time * .85 + f.phase) > .55);
        const angle = raised ? -side * (.38 + .64 * Math.sin(time * 3.5 + f.phase)) : -side * 2.55;
        instance(this.arms, i * 2 + s, f.x + side * .21 * f.size,
          f.y + 1.1 * f.size, f.z, f.size, undefined, angle);
      }
    }
    this.arms.instanceMatrix.needsUpdate = true;
  }
}
