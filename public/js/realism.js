// Free, locally served scanned assets and detailed models. See CREDITS.md.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { economyMaterial } from './graphics.js';
import { eyeFromVisor } from './camera.js';

const root = 'assets/realism/';
export const assetState = { car: false, trees: false, sky: false, failed: [] };
function failure(name, error) {
  assetState.failed.push(name);
  console.warn('Realism asset unavailable: ' + name, error);
}
export function createRealismLoader(renderer) {
  const ktx = new KTX2Loader().setTranscoderPath(root + 'basis/').detectSupport(renderer);
  return new GLTFLoader().setKTX2Loader(ktx).setMeshoptDecoder(MeshoptDecoder);
}
export async function loadSky(scene, renderer, lowPower, fallback) {
  try {
    const texture = await new RGBELoader().loadAsync(root + 'sky.hdr');
    texture.mapping = THREE.EquirectangularReflectionMapping;
    scene.background = texture;
    if (!lowPower) {
      const pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromEquirectangular(texture).texture;
      pmrem.dispose();
    }
    fallback?.removeFromParent();
    assetState.sky = true;
  } catch (error) { failure('sky', error); }
}
// Local car wrapper retains the original physics transform and fallback.
export async function loadDriver(loader, mesh, lowPower) {
  try {
    const { scene } = await loader.loadAsync(root + (lowPower ? 'formula-lod1.glb' : 'formula-lod0.glb'));
    const fallbackParts = [...mesh.children];
    const hidden = [], paint = [];
    let screen;
    const visorBounds = new THREE.Box3();
    scene.updateMatrixWorld(true);
    scene.traverse(o => {
      if (!o.isMesh) return;
      const name = o.material.name || '';
      if (name === 'display') screen = o;
      const bounds = new THREE.Box3().setFromObject(o);
      if (name.startsWith('visor')) visorBounds.union(bounds);
      if (name.startsWith('helmet') || name.startsWith('visor') ||
          (name === 'paint_accent_body' && bounds.max.x - bounds.min.x < .4)) hidden.push(o);
      if (name.startsWith('paint_primary')) {
        o.material = o.material.clone();
        paint.push(o.material);
        o.material.color.copy(mesh.userData.bodyMaterial.color);
      }
      o.castShadow = !lowPower;
      o.receiveShadow = !lowPower;
      if (lowPower) {
        const previous = o.material;
        o.material = economyMaterial(previous);
        if (paint.includes(previous)) paint[paint.indexOf(previous)] = o.material;
      }
    });
    const front = ['wheel_FL','wheel_FR'].map(n => scene.getObjectByName(n)).filter(Boolean);
    const steering = scene.getObjectByName('steering_wheel');
    mesh.userData.realCar = { scene, hidden, paint, front, steering, eye: eyeFromVisor(visorBounds), wheelYaw: front.map(w => w.rotation.y), steerZ: steering?.rotation.z || 0, screen };
    fallbackParts.forEach(o => o.visible = false);
    mesh.add(scene);
    assetState.car = true;
  } catch (error) { failure('car', error); }
}
export async function loadTrees(loader, track, lowPower) {
  try {
    const { scene } = await loader.loadAsync(root + 'pine.glb');
    scene.updateMatrixWorld(true);
    const dummy = new THREE.Object3D(), matrix = new THREE.Matrix4();
    const positions = lowPower ? track.treePositions.filter((_,i) => i % 6 === 0) : track.treePositions;
    const trees = new THREE.Group();
    scene.traverse(o => {
      if (!o.isMesh) return;
      const mat = lowPower ? economyMaterial(o.material) : o.material;
      const batch = new THREE.InstancedMesh(o.geometry, mat, positions.length);
      positions.forEach((p,i) => {
        dummy.position.set(p.x,0,p.z); dummy.rotation.y = p.angle;
        dummy.scale.setScalar(p.h / 20.9); dummy.updateMatrix();
        batch.setMatrixAt(i, matrix.multiplyMatrices(dummy.matrix, o.matrixWorld));
      });
      batch.computeBoundingSphere();
      batch.receiveShadow = !lowPower; batch.castShadow = !lowPower;
      trees.add(batch);
    });
    track.group.add(trees);
    track.fallbackTrees.forEach(o => o.visible = false);
    assetState.trees = true;
  } catch (error) { failure('trees', error); }
}
