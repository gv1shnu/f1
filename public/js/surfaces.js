// Procedural fallback and photo-scanned PBR textures; assets are served locally.
import * as THREE from 'three';

export function seededRandom(seed = 1) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
const cache = new Map();
const photoImages = new Map();
export const surfaceStatus = { loaded: 0, failed: 0 };
function photoTexture(kind, suffix, fallback) {
  if (typeof window === 'undefined' || !['asphalt','concrete','grass'].includes(kind)) return fallback;
  const canvas = document.createElement('canvas');
  canvas.width = fallback.image.width; canvas.height = fallback.image.height;
  const ctx = canvas.getContext('2d');
  ctx.putImageData(new ImageData(new Uint8ClampedArray(fallback.image.data), canvas.width, canvas.height), 0, 0);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = fallback.colorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.copy(fallback.repeat); t.anisotropy = fallback.anisotropy;
  const key = kind + '-' + suffix;
  if (!photoImages.has(key)) photoImages.set(key, new Promise(resolve => {
    const image = new Image();
    image.onload = () => { surfaceStatus.loaded++; resolve(image); };
    image.onerror = () => { surfaceStatus.failed++; resolve(null); };
    image.src = 'assets/realism/' + key + '.webp';
  }));
  photoImages.get(key).then(image => {
    if (image) { t.image = image; t.needsUpdate = true; }
  });
  fallback.dispose();
  return t;
}
const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));

export function surfaceMaps(kind, repeatX = 1, repeatY = 1) {
  const key = [kind, repeatX, repeatY].join(':');
  if (cache.has(key)) return cache.get(key);
  const size = 256;
  const rng = seededRandom(19283 + kind.length * 93);
  const noise = Float32Array.from({ length: size * size }, () => rng());
  const coarse = Float32Array.from({ length: 32 * 32 }, () => rng());
  const at = (x, y) => noise[((y + size) % size) * size + ((x + size) % size)];
  const blob = (x, y) => {
    const u = x / 8, v = y / 8;
    const i = Math.floor(u), j = Math.floor(v);
    let a = u - i, b = v - j;
    a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b);
    const c = (dx, dy) => coarse[((j + dy) % 32) * 32 + ((i + dx) % 32)];
    return THREE.MathUtils.lerp(THREE.MathUtils.lerp(c(0, 0), c(1, 0), a),
      THREE.MathUtils.lerp(c(0, 1), c(1, 1), a), b);
  };
  const height = new Float32Array(size * size);
  const albedo = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(albedo.length), normal = new Uint8Array(albedo.length);
  const ao = new Uint8Array(albedo.length);
  const rgba = (buf, i, r, g, b) => {
    buf[i] = clamp(r); buf[i + 1] = clamp(g); buf[i + 2] = clamp(b); buf[i + 3] = 255;
  };
  const colors = {
    asphalt: [76, 77, 79], grass: [91, 119, 57], concrete: [158, 153, 144],
    carbon: [44, 46, 48], rubber: [45, 43, 42], paint: [225, 225, 225]
  };
  const base = colors[kind] || colors.concrete;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, n = at(x, y), b = blob(x, y);
    let h = n * .65 + b * .35, shade = (n - .5) * 20 + (b - .5) * 32;
    let r = 210 + 32 * n;
    if (kind === 'asphalt') shade = (n - .5) * 16 + (b - .5) * 12;
    if (kind === 'carbon') {
      const weave = Math.sin((x + y) * Math.PI / 4) * Math.sin((x - y) * Math.PI / 4);
      h = .5 + weave * .17 + n * .04;
      shade = weave * 12 + (n - .5) * 7; r = 110 + weave * 25;
    } else if (kind === 'rubber') {
      h = .5 + (n - .5) * .14 + Math.sin(y * Math.PI / 8) * .035;
      shade = (n - .5) * 14; r = 195 + b * 35;
    } else if (kind === 'paint') {
      h = .5 + n * .08; shade = (n - .5) * 8; r = 65 + b * 40;
    } else if (kind === 'grass') {
      shade *= 1.65; r = 225 + n * 25;
    }
    height[i] = h;
    rgba(albedo, i * 4, ...base.map((v) => v + shade));
    rgba(rough, i * 4, r, r, r);
    const cavity = 255 - (1 - h) * (kind === 'carbon' ? 38 : 58);
    rgba(ao, i * 4, cavity, cavity, cavity);
  }
  const hp = (x, y) => height[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (hp(x - 1, y) - hp(x + 1, y)) * .9;
    const dy = (hp(x, y - 1) - hp(x, y + 1)) * .9;
    const len = Math.hypot(dx, dy, 1);
    rgba(normal, (y * size + x) * 4, 127.5 + 127.5 * dx / len,
      127.5 + 127.5 * dy / len, 127.5 + 127.5 / len);
  }
  const texture = (data, color = false) => {
    const t = new THREE.DataTexture(data, size, size);
    t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeatX, repeatY);
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  };
  const result = { map: photoTexture(kind, 'color', texture(albedo, true)),
    normalMap: photoTexture(kind, 'normal', texture(normal)),
    roughnessMap: photoTexture(kind, 'arm', texture(rough)),
    aoMap: photoTexture(kind, 'arm', texture(ao)), aoMapIntensity: .85 };
  // All maps use the same UV set, including the baked micro-occlusion map.
  result.aoMap.channel = 0;
  cache.set(key, result);
  return result;
}
