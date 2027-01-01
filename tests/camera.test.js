import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { eyeFromVisor, cockpitPose, FALLBACK_EYE, COCKPIT_PITCH } from '../public/js/camera.js';

// Verify the actual two shipped GLB models' normalized visor geometry bounds.
for (const lod of [0, 1]) {
  test(`LOD ${lod} has eye point inside helmet behind visor, below helmet crown`, () => {
    const glb = fs.readFileSync(new URL(`../public/assets/realism/formula-lod${lod}.glb`, import.meta.url));
    const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)));
    const body = json.nodes.find(n => n.name === 'body');
    function bounds(prefix) {
      const primitive = json.meshes[body.mesh].primitives.find(p => json.materials[p.material].name.startsWith(prefix));
      const accessor = json.accessors[primitive.attributes.POSITION];
      const points = [accessor.min, accessor.max].map(a => new THREE.Vector3(...a.map((v, i) => v / 32767 * body.scale[i] + body.translation[i])));
      return new THREE.Box3(...points);
    }
    const helmet = bounds('helmet'), visor = bounds('visor'), eye = eyeFromVisor(visor);
    assert.ok(helmet.containsPoint(new THREE.Vector3(eye.x, eye.y, eye.z)));
    assert.ok(eye.z < visor.min.z && eye.y < helmet.max.y);
    assert.ok(eye.y > .78 && eye.y < .86);
    assert.ok(eye.z > .32 && eye.z < .42);
  });
}
test('eye moves and rotates with the car, gaze stays on its forward axis', () => {
  for (const h of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const car = { pos: { x: 10, y: 0, z: -20 }, heading: h };
    const { position: p, target: t } = cockpitPose(car);
    assert.ok(Math.abs(p.y - FALLBACK_EYE.y) < 1e-9);
    assert.ok(Math.abs((p.x - 10) * Math.sin(h) + (p.z + 20) * Math.cos(h) - FALLBACK_EYE.z) < 1e-9);
    assert.ok(Math.abs((t.x - p.x) * Math.cos(h) - (t.z - p.z) * Math.sin(h)) < 1e-9);
    assert.ok(Math.abs(Math.atan2(t.y - p.y, Math.hypot(t.x - p.x, t.z - p.z)) - COCKPIT_PITCH) < 1e-9);
  }
  assert.equal(eyeFromVisor(new THREE.Box3()), FALLBACK_EYE);
});
