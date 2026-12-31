import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { surfaceMaps } from './surfaces.js';
import { applyEconomyMaterials, economyMaterial } from './graphics.js';

export const carbonMaterial = () => new THREE.MeshStandardMaterial({
  ...surfaceMaps('carbon', 3, 3), roughness: .87, metalness: .28,
  normalScale: new THREE.Vector2(.26, .26),
});
function mesh(parent, geometry, material, x,y,z) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x,y,z); m.receiveShadow = true; parent.add(m); return m;
}
function makeTube(parent, points, radius, material, lowPower) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  return mesh(parent, new THREE.TubeGeometry(curve, lowPower ? 20 : 64, radius, lowPower ? 6 : 12, false), material,0,0,0);
}


// Combine static pieces sharing the same material; keep the wheel as a
// separate transform so the driver's steering animation is unchanged.
function batchStatic(parent) {
  const groups = new Map();
  for (const object of parent.children) {
    if (!object.isMesh) continue;
    if (!groups.has(object.material)) groups.set(object.material, []);
    groups.get(object.material).push(object);
  }
  for (const [material, objects] of groups) {
    if (objects.length < 2) continue;
    const chunks = objects.map(object => {
      object.updateMatrix();
      const geometry = object.geometry.index ? object.geometry.toNonIndexed() : object.geometry.clone();
      geometry.applyMatrix4(object.matrix);
      return geometry;
    });
    const merged = mergeGeometries(chunks);
    chunks.forEach(g => g.dispose());
    if (!merged) continue;
    const combined = new THREE.Mesh(merged,material);
    combined.receiveShadow = true;
    for (const object of objects) {
      parent.remove(object);
      object.geometry.dispose();
    }
    parent.add(combined);
  }
}

// Original driver-eye geometry in camera space. No broadcast-camera offset.
export function buildCockpit(parent, paintColor, lowPower = false) {
  const rounded = (w,h,d,r=.05) => new RoundedBoxGeometry(w,h,d,lowPower ? 1 : 4,r);
  const tube = (parent, points, radius, material) => makeTube(parent,points,radius,material,lowPower);
  const carbon = carbonMaterial();
  const rubber = new THREE.MeshStandardMaterial({ ...surfaceMaps('rubber', 2,2),
    roughness: 1, normalScale: new THREE.Vector2(.26,.26) });
  const paint = new THREE.MeshPhysicalMaterial({ color: paintColor, metalness: .23,
    roughness: .26, clearcoat: 1, clearcoatRoughness: .17 });
  const metal = new THREE.MeshStandardMaterial({color: 0x939da5,metalness:.85,roughness:.35});
  const black = new THREE.MeshStandardMaterial({color:0x101115,roughness:.82});
  // Sculpted tapered nose, inner cockpit walls and realistic exposed front tires.
  const nose = mesh(parent, rounded(.52,.30,1.8,.14), paint, 0,-.73,-2.18);
  nose.rotation.x = -.065;
  mesh(parent, rounded(.94,.17,.76,.075), carbon,0,-.63,-1.17);
  for (const side of [-1,1]) {
    const tub = mesh(parent, rounded(.30,.25,1.85,.10), paint, side*.55,-.73,-1.1);
    tub.rotation.y = side*.11;
    mesh(parent, rounded(.17,.13,1.12,.06), carbon,side*.38,-.58,-1.23);
    const tyre = mesh(parent,new THREE.CylinderGeometry(.36,.36,.31,lowPower ? 16 : 48,lowPower ? 1 : 4),rubber,side*.92,-.69,-2.25);
    tyre.rotation.z = Math.PI/2;
    const hub = mesh(parent,new THREE.CylinderGeometry(.215,.215,.32,lowPower ? 16 : 40),black,side*.92,-.69,-2.25);
    hub.rotation.z = Math.PI/2;
    tube(parent,[[side*.18,-.68,-1.65],[side*.48,-.65,-1.98],[side*.85,-.66,-2.24]],.035,carbon);
    tube(parent,[[side*.20,-.78,-2.45],[side*.55,-.76,-2.24],[side*.86,-.72,-2.24]],.035,carbon);
    tube(parent,[[side*.44,-.53,-1.0],[side*.71,-.23,-1.25],[side*.83,-.22,-1.32]],.025,carbon);
    mesh(parent,rounded(.29,.135,.11,.045),carbon,side*.86,-.18,-1.31);
    mesh(parent,rounded(.235,.086,.012,.02),metal,side*.86,-.18,-1.25);
  }
  mesh(parent,rounded(1.76,.06,.31,.025),carbon,0,-.93,-2.94);
  // Titanium halo, with carbon shell: side rails sweep outward and join a center pillar.
  tube(parent,[[-.56,-.39,-.48],[-.63,.06,-.80],[-.47,.42,-1.05],
    [0,.46,-1.29],[.47,.42,-1.05],[.63,.06,-.80],[.56,-.39,-.48]],.041,carbon);
  tube(parent,[[0,.46,-1.29],[0,.21,-1.41],[0,-.15,-1.43],[0,-.60,-1.5]],.026,carbon);
  const wheel = new THREE.Group();
  wheel.position.set(0,-.40,-.77); wheel.rotation.x = -.35;
  parent.add(wheel);
  mesh(wheel,rounded(.40,.23,.085,.055),carbon,0,0,0);
  for (const side of [-1,1]) {
    tube(wheel,[[side*.13,.11,0],[side*.24,.105,.01],[side*.255,.01,.015],
      [side*.22,-.115,.01],[side*.135,-.12,0]],.032,rubber);
    for (let i=0;i<3;i++) {
      const button = new THREE.MeshStandardMaterial({ color: [0xd12b31,0xe7b733,0x2883bc][(i+(side+1)/2)%3],roughness:.55 });
      const m = mesh(wheel,new THREE.CylinderGeometry(.016,.016,.013,16),button,side*.158,.065-i*.055,.052);
      m.rotation.x = Math.PI/2;
    }
    const paddle = mesh(wheel,rounded(.12,.09,.018,.008),metal,side*.16,-.01,-.06);
    paddle.rotation.z = side*.14;
  }
  for (let i=0;i<5;i++) {
    const m = mesh(wheel,new THREE.CylinderGeometry(.018,.018,.018,12),metal,(i-2)*.055,-.075,.053);
    m.rotation.x = Math.PI/2;
  }
  batchStatic(parent);
  batchStatic(wheel);
  if (lowPower) applyEconomyMaterials(parent);
  return { wheel, paint: lowPower ? economyMaterial(paint) : paint };
}
