import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export const MOBILE = matchMedia('(pointer:coarse)').matches || /Android|iPhone|iPad/i.test(navigator.userAgent);
export const Q = MOBILE
  ? { trees: 2300, grass: 5000, bushes: 700, shadow: 1024, pixel: 1.25, msaa: 0, alive: 10, view: 120, rays: 24, torchShadow: false, mirror: false, far: 55 }
  : { trees: 3800, grass: 14000, bushes: 1400, shadow: 2048, pixel: 1.5, msaa: 4, alive: 18, view: 170, rays: 48, torchShadow: true, mirror: true, far: 75 };

export const SUN_DIR = new THREE.Vector3(-0.55, 0.36, -0.75).normalize();
export const uTime = { value: 0 };

let seed = 20261228;
export const rnd = (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (seed / 2147483647) * (b - a); };

// ---------- value noise ----------
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
export function noise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(hash(ix, iy), hash(ix + 1, iy), u),
    THREE.MathUtils.lerp(hash(ix, iy + 1), hash(ix + 1, iy + 1), u), v);
}
export const BASE_R = 34, WORLD_R = 150;
export const OUTPOST = { x: 62, z: -70, r: 17 };
export const creekX = z => -52 + 9 * Math.sin(z * 0.045) + 4 * Math.sin(z * 0.12 + 1);
export const CREEK_Y = -0.45;
export const PUDDLES = [{ x: 5, z: -2, r: 2.2 }, { x: -9, z: 19, r: 2.8 }, { x: 16, z: 27, r: 1.8 }, { x: -21, z: -6, r: 2 }, { x: 6, z: 46, r: 2.4 }, { x: 33, z: -36, r: 2.6 }];
export function height(x, z) {
  let h = terrain(x, z);
  // the creek bed: a channel with soft banks
  const c = Math.abs(x - creekX(z)), k = THREE.MathUtils.smoothstep(c, 1.2, 9);
  h = THREE.MathUtils.lerp(-1.05 + noise(x * 0.6, z * 0.6) * 0.35, h, k);
  if (c < 9 && c > 3.6) h = Math.max(h, CREEK_Y + 0.04);
  for (const p of PUDDLES) { const d = Math.hypot(x - p.x, z - p.z); if (d < p.r) h -= 0.2 * (1 - THREE.MathUtils.smoothstep(d, p.r * 0.2, p.r)) * (0.6 + noise(x * 2, z * 2)); }
  return h;
}
function terrain(x, z) {
  const d = Math.hypot(x, z), o = Math.hypot(x - OUTPOST.x, z - OUTPOST.z);
  const flat = THREE.MathUtils.smoothstep(d, BASE_R, BASE_R + 30) * THREE.MathUtils.smoothstep(o, OUTPOST.r, OUTPOST.r + 18);
  const hills = (noise(x * 0.025, z * 0.025) - 0.5) * 7 + (noise(x * 0.09, z * 0.09) - 0.5) * 1.3;
  return hills * flat + Math.max(0, d - WORLD_R) * 0.35;
}

export const BRIDGE = { x: -53.2, z: -5.9, half: 7, wide: 1.7 };
export const PATHS = [[[0, 0], [-46, -5.9], [-61, -5.9], [-84, -10]], [[0, 0], [6, -60], [12, -82]], [[0, 0], [45, 16], [82, 29]], [[0, 34], [18, 47], [28, 53]]];
export const CABINS = [{ x: -90, z: -11, rot: Math.PI / 2 }, { x: 33, z: 59, rot: -2.5 }, { x: 14, z: -90, rot: 0.1 }];
export const SWAMP = { x: 86, z: 32, r: 17 };
export const deckY = x => -0.42 + 0.62 * (1 - THREE.MathUtils.smoothstep(Math.abs(x - BRIDGE.x), 3.2, BRIDGE.half));
/** what feet stand on: the ground, or the bridge deck over the creek */
export function floor(x, z) {
  const h = height(x, z);
  return Math.abs(z - BRIDGE.z) < BRIDGE.wide && Math.abs(x - BRIDGE.x) < BRIDGE.half ? Math.max(h, deckY(x)) : h;
}

export const manager = new THREE.LoadingManager();
export const gltfLoader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
export const texLoader = new THREE.TextureLoader(manager);

export function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// Height fog with a warm glow toward the sun. Patched into every material before it compiles.
export function installFog() {
  const s = SUN_DIR;
  THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vFogWorld;\n#endif';
  THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\n vFogWorld = (inverse(viewMatrix) * vec4(mvPosition.xyz, 1.0)).xyz;\n#endif';
  THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
    uniform vec3 fogColor; uniform float fogDensity; varying vec3 vFogWorld;
  #endif`;
  THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
    vec3 fogRay = vFogWorld - cameraPosition; float fogDist = length(fogRay);
    float low = 1.0 + 1.5 * exp(-max(vFogWorld.y, 0.0) * 0.32);
    float fogF = 1.0 - exp(-pow(fogDist * fogDensity * low, 1.35));
    float glow = pow(max(dot(fogRay / fogDist, vec3(${s.x.toFixed(4)}, ${s.y.toFixed(4)}, ${s.z.toFixed(4)})), 0.0), 5.0);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * (1.0 + vec3(0.85, 0.45, 0.12) * glow), clamp(fogF, 0.0, 1.0));
  #endif`;
}
