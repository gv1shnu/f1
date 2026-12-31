import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { surfaceMaps, seededRandom } from '../public/js/surfaces.js';
import { Grandstand } from '../public/js/crowd.js';
import { Track } from '../public/js/track.js';
import { buildCockpit } from '../public/js/cockpit.js';

test('procedural PBR materials are reusable, finite and use correct color spaces', () => {
  const maps = surfaceMaps('asphalt', 4, 3);
  assert.equal(surfaceMaps('asphalt', 4, 3), maps);
  for (const key of ['map','normalMap','roughnessMap','aoMap']) {
    const tex = maps[key];
    assert.equal(tex.image.data.length, 256 * 256 * 4);
    assert.equal(tex.colorSpace, key === 'map' ? THREE.SRGBColorSpace : THREE.NoColorSpace);
    assert.equal(tex.wrapS, THREE.RepeatWrapping);
    assert.equal(tex.generateMipmaps, true);
  }
  const random = seededRandom(123), same = seededRandom(123);
  assert.deepEqual(Array.from({length:20},random),Array.from({length:20},same));
});
test('grandstand instancing and cheering animation are deterministic and bounded', () => {
  const stand = new Grandstand(42);
  assert.ok(stand.fans.length > 200 && stand.fans.length <= 288);
  assert.equal(stand.arms.count, stand.fans.length * 2);
  stand.update(0);
  const first = stand.arms.instanceMatrix.array.slice();
  stand.update(1);
  assert.ok(stand.arms.instanceMatrix.array.every(Number.isFinite));
  assert.ok(first.some((v,i) => v !== stand.arms.instanceMatrix.array[i]));
  stand.update(0);
  assert.deepEqual(stand.arms.instanceMatrix.array, first);
});
test('one circuit has thousands of spectators clear of the driving surface', () => {
  const old = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => ({fillRect(){}}) }) };
  try {
    const track = new Track();
    assert.ok(track.spectatorCount > 5000);
    assert.ok(track.stands.length > 20);
    for (const stand of track.stands) {
      assert.ok(track.nearest(stand.group.position).distance >= 23.5);
    }
    const parent = new THREE.Group();
    const {wheel,paint} = buildCockpit(parent, '#a02222');
    assert.equal(wheel.parent,parent);
    assert.ok(paint.isMeshPhysicalMaterial);
    assert.ok(parent.children.length > 15);
  } finally {
    globalThis.document = old;
  }
});
