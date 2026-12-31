// Hardware-dependent rendering policy. Simulation, sockets, and race state
// must never depend on the selected graphics quality.
import * as THREE from 'three';

export function chooseQuality({ requested = 'auto', renderer = '', cores = 0 } = {}) {
  if (requested === 'high' || requested === 'low') return requested;
  if (/swiftshader|llvmpipe|softpipe|swrast|software|lavapipe|basic render|virtualbox/i.test(renderer))
    return 'low';
  // Some browsers hide renderer information for privacy. Avoid assuming
  // hardware acceleration when the actual GPU is unknown on a small machine.
  if (!renderer || /^(webkit|mozilla|angle|webgl|mesa)$/i.test(renderer) || (cores > 0 && cores <= 4))
    return 'low';
  return 'high';
}

// Keep authored colors and albedo maps, but remove expensive per-pixel PBR,
// environment lookups, and shadow sampling on constrained devices.
const cheapMaterials = new WeakMap();
export function economyMaterial(material) {
  if (!material?.isMeshStandardMaterial) return material;
  let cheap = cheapMaterials.get(material);
  if (!cheap) {
    cheap = new THREE.MeshLambertMaterial({
      color: material.color, map: material.map, opacity: material.opacity,
      transparent: material.transparent, depthWrite: material.depthWrite,
      depthTest: material.depthTest, side: material.side, alphaTest: material.alphaTest,
      fog: material.fog, vertexColors: material.vertexColors,
    });
    cheapMaterials.set(material, cheap);
  } else cheap.color.copy(material.color);
  return cheap;
}
export function applyEconomyMaterials(root) {
  root.traverse(object => {
    if (!object.isMesh) return;
    object.material = Array.isArray(object.material)
      ? object.material.map(economyMaterial) : economyMaterial(object.material);
    object.castShadow = false;
    object.receiveShadow = false;
  });
}

// Limit the number of expensive software-rendered frames submitted to the
// browser compositor, leaving time for input/networking even at a standstill.
export function renderInterval(quality, moving) {
  return quality === 'low' ? (moving ? 83 : 200) : 0;
}
