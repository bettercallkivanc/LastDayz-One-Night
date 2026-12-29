import * as THREE from 'three';
import { Q, SUN_DIR, uTime, rnd, noise, height, creekX, BASE_R, WORLD_R, OUTPOST, BRIDGE, PATHS, CABINS, SWAMP, deckY, gltfLoader, texLoader, canvasTexture } from './core.js';
import { createSky } from './sky.js';
import { createWater } from './water.js';

// ---------- colliders: circles (trees, rocks) in a grid, rotated boxes (walls, cars) in a list ----------
const MOBILE_Q = !Q.torchShadow;
const CELL = 8, grid = new Map();
export const boxes = [];
function addCircle(x, z, r, h = 20) {
  const k = Math.floor(x / CELL) + ',' + Math.floor(z / CELL);
  (grid.get(k) || grid.set(k, []).get(k)).push({ x, z, r, top: height(x, z) + h });
}
function addBox(x, z, hw, hd, rot, h) { boxes.push({ x, z, hw, hd, c: Math.cos(rot), s: Math.sin(rot), top: height(x, z) + h }); }
export function circlesNear(x, z, out = []) {
  out.length = 0;
  const i = Math.floor(x / CELL), j = Math.floor(z / CELL);
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const l = grid.get((i + a) + ',' + (j + b)); if (l) out.push(...l); }
  return out;
}
const near = [];
export function collide(p, r) {
  for (const c of circlesNear(p.x, p.z, near)) {
    const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), m = r + c.r;
    if (d < m && d > 1e-4) { p.x = c.x + dx / d * m; p.z = c.z + dz / d * m; }
  }
  for (const b of boxes) {
    const dx = p.x - b.x, dz = p.z - b.z;
    let u = dx * b.c - dz * b.s, v = dx * b.s + dz * b.c;
    const eu = b.hw + r - Math.abs(u), ev = b.hd + r - Math.abs(v);
    if (eu > 0 && ev > 0) {
      if (eu < ev) u += u < 0 ? -eu : eu; else v += v < 0 ? -ev : ev;
      p.x = b.x + u * b.c + v * b.s; p.z = b.z - u * b.s + v * b.c;
    }
  }
  const d = Math.hypot(p.x, p.z);
  if (d > WORLD_R) { p.x *= WORLD_R / d; p.z *= WORLD_R / d; }
}
/** distance along a ray to the first solid thing (ground, tree, wall), or max */
export function rayWorld(o, dir, max) {
  const p = new THREE.Vector3();
  for (let t = 0.6; t < max; t += 0.35) {
    p.copy(o).addScaledVector(dir, t);
    if (p.y < height(p.x, p.z)) return t;
    for (const c of circlesNear(p.x, p.z, near)) if (p.y < c.top && (p.x - c.x) ** 2 + (p.z - c.z) ** 2 < c.r * c.r) return t;
    for (const b of boxes) {
      const dx = p.x - b.x, dz = p.z - b.z;
      if (p.y < b.top && Math.abs(dx * b.c - dz * b.s) < b.hw && Math.abs(dx * b.s + dz * b.c) < b.hd) return t;
    }
  }
  return max;
}

// ---------- shared wind ----------
function sway(mat, amp, byHeight) {
  mat.onBeforeCompile = sh => {
    sh.uniforms.uTime = uTime;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float ph = instanceMatrix[3].x * 0.13 + instanceMatrix[3].z * 0.17;
      #else
        float ph = 0.0;
      #endif
      float w = ${byHeight};
      float gust = 0.65 + 0.35 * sin(uTime * 0.37 + ph * 0.3);
      transformed.x += sin(uTime * 1.3 + ph + position.y * 3.0) * ${amp.toFixed(4)} * w * gust;
      transformed.z += cos(uTime * 1.1 + ph * 1.7 + position.x * 4.0) * ${(amp * 0.6).toFixed(4)} * w * gust;`);
  };
  mat.customProgramCacheKey = () => 'sway' + amp + byHeight;
  return mat;
}

/** instanced copies split into square tiles: off-screen tiles are frustum culled, far ones swap to a light mesh or hide */
function tiled(scene, geo, mat, items, tile, { cast = false, receive = true, far } = {}) {
  const tiles = new Map(), out = [];
  for (const it of items) { const k = Math.floor(it.x / tile) + ',' + Math.floor(it.z / tile); (tiles.get(k) || tiles.set(k, []).get(k)).push(it); }
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
  for (const list of tiles.values()) {
    const make = (g, shadow) => {
      const mesh = new THREE.InstancedMesh(g, mat, list.length);
      list.forEach((it, i) => {
        mesh.setMatrixAt(i, m.compose(p.set(it.x, it.y, it.z), q.setFromAxisAngle(up, it.rot), s.set(it.sx, it.sy, it.sx)));
        mesh.setColorAt(i, col.setScalar(it.tone ?? 1));
      });
      mesh.castShadow = shadow; mesh.receiveShadow = receive; mesh.computeBoundingSphere(); scene.add(mesh); return mesh;
    };
    const near = make(geo, cast), low = far ? make(far, false) : null;
    out.push({ near, low, c: near.boundingSphere.center, r: near.boundingSphere.radius });
  }
  return out;
}

function conifer(tiers = 15, n = 5) {
  const pos = [], uv = [], nor = [], idx = [];
  for (let t = 0; t < tiers; t++) {
    const k = t / (tiers - 1), y = 0.24 + k * 0.74, len = 0.2 * (1 - k * 0.82) + 0.025;
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2 + t * 2.4 + rnd(-0.25, 0.25), dx = Math.cos(a), dz = Math.sin(a), w = len * (n < 5 ? 0.7 : 0.42), l = len * rnd(0.8, 1.2);
      const b = pos.length / 3, droop = l * rnd(0.22, 0.5);
      pos.push(-dz * w * 0.3, y + 0.012, dx * w * 0.3, dz * w * 0.3, y + 0.012, -dx * w * 0.3,
        dx * l + dz * w, y - droop, dz * l - dx * w, dx * l - dz * w, y - droop, dz * l + dx * w);
      uv.push(0, 0.35, 0, 0.65, 1, 1, 1, 0);
      for (let j = 0; j < 4; j++) nor.push(dx * 0.5, 0.85, dz * 0.5);
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}
const needleTex = () => canvasTexture(256, 128, (c) => {
  const R = (a, b) => rnd(a, b);
  c.strokeStyle = '#3a2a18'; c.lineWidth = 5; c.beginPath(); c.moveTo(0, 64); c.lineTo(235, 64); c.stroke();
  for (let i = 0; i < 1500; i++) {
    const x = R(4, 240), spread = 8 + 52 * Math.sin(Math.min(1, x / 256 + 0.08) * Math.PI), y = 64 + R(-spread, spread) * 0.8;
    c.strokeStyle = `hsl(${R(95, 130)},${R(22, 38)}%,${R(12, 30)}%)`; c.lineWidth = R(1.5, 3);
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + R(8, 20), y + (y - 64) * 0.25 + R(-5, 5)); c.stroke();
  }
});
const barkTex = () => canvasTexture(128, 256, (c, w, h) => {
  c.fillStyle = '#35271c'; c.fillRect(0, 0, w, h);
  for (let i = 0; i < 900; i++) { c.fillStyle = `hsl(25,${rnd(14, 30)}%,${rnd(8, 30)}%)`; c.fillRect(rnd(0, w), rnd(0, h), rnd(2, 6), rnd(8, 36)); }
});

function clear(x, z) {
  return !CABINS.some(c => Math.hypot(x - c.x, z - c.z) < 9) && Math.hypot(x - SWAMP.x, z - SWAMP.z) > SWAMP.r * 0.7 && Math.abs(x - creekX(z)) > 5.2 && Math.hypot(x, z) > BASE_R + 3 && Math.hypot(x - OUTPOST.x, z - OUTPOST.z) > OUTPOST.r + 2;
}
export const roadX = z => 9 * Math.sin(z * 0.04);
const nearSegment = (x, z, [ax, az], [bx, bz]) => {
  const t = THREE.MathUtils.clamp(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2), 0, 1);
  return Math.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t);
};
const onRoad = (x, z) => {
  if (PATHS.some(line => line.some((p, i) => i && nearSegment(x, z, line[i - 1], p) < 2.1))) return true;
  if (z > BASE_R - 4 && Math.abs(x - roadX(z) + roadX(BASE_R)) < 4.5) return true;
  const t = THREE.MathUtils.clamp((x * OUTPOST.x + z * OUTPOST.z) / (OUTPOST.x ** 2 + OUTPOST.z ** 2), 0, 1);
  return Math.hypot(x - OUTPOST.x * t, z - OUTPOST.z * t) < 3.5;
};

async function buildGround(scene) {
  const wet = { value: 0 };
  const [grass, dirt, dnorm] = await Promise.all(['grass.jpg', 'dirt_color.jpg', 'dirt_normal.jpg'].map(f => texLoader.loadAsync('assets/' + f)));
  for (const t of [grass, dirt, dnorm]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.repeat.set(110, 110); }
  grass.colorSpace = dirt.colorSpace = THREE.SRGBColorSpace;
  const geo = new THREE.PlaneGeometry(440, 440, 300, 300).rotateX(-Math.PI / 2);
  const p = geo.attributes.position, mix = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    p.setY(i, height(x, z));
    const patch = THREE.MathUtils.smoothstep(noise(x * 0.07 + 9, z * 0.07), 0.52, 0.72);
    const base = 1 - THREE.MathUtils.smoothstep(Math.hypot(x, z), BASE_R - 6, BASE_R + 4);
    mix[i] = Math.max(patch * 0.85, base * 0.85, onRoad(x, z) ? 1 : 0, 1 - THREE.MathUtils.smoothstep(Math.abs(x - creekX(z)), 3.5, 6));
  }
  geo.setAttribute('dirtMix', new THREE.BufferAttribute(mix, 1));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ map: grass, normalMap: dnorm, roughness: 0.95 });
  mat.onBeforeCompile = sh => {
    sh.uniforms.dirtMap = { value: dirt }; sh.uniforms.wet = wet;
    sh.vertexShader = 'attribute float dirtMix; varying float vDirt;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vDirt = dirtMix;');
    sh.fragmentShader = 'uniform sampler2D dirtMap; uniform float wet; varying float vDirt;\n' + sh.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.32, wet * (0.35 + 0.65 * vDirt));').replace('#include <map_fragment>', `
      vec3 g = texture2D(map, vMapUv).rgb * vec3(0.55, 0.62, 0.45);
      vec3 d = texture2D(dirtMap, vMapUv).rgb * 0.75;
      diffuseColor.rgb *= mix(g, d, smoothstep(0.1, 0.9, vDirt)) * (1.0 - wet * 0.35);`);
  };
  const ground = new THREE.Mesh(geo, mat); ground.receiveShadow = true; scene.add(ground);
  return wet;
}

function buildTrees(scene) {
  const trees = [];
  for (let tries = 0; trees.length < Q.trees && tries < 60000; tries++) {
    const r = Math.sqrt(rnd()) * (WORLD_R + 45), a = rnd(0, Math.PI * 2), x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (!clear(x, z) || onRoad(x, z) || noise(x * 0.055, z * 0.055) < rnd(0.15, 0.55)) continue;
    const h = rnd(14, 31), y = height(x, z) - 0.2;
    trees.push({ x, y, z, rot: rnd(0, 6.3), sx: h * rnd(0.85, 1.1), sy: h, tone: rnd(0.65, 1.1) });
    addCircle(x, z, h * 0.017 + 0.08);
  }
  const trunk = new THREE.CylinderGeometry(0.004, 0.019, 1, 7, 1, true).translate(0, 0.5, 0);
  tiled(scene, trunk, new THREE.MeshStandardMaterial({ map: barkTex(), roughness: 1 }), trees, 34, { cast: true });
  const tex = needleTex();
  const leaf = sway(new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.9, color: 0xb9c8b0 }), 0.006, 'uv.x');
  const tiles = tiled(scene, conifer(), leaf, trees, 34, { cast: true, receive: false, far: conifer(7, 4) });
  return pos => { for (const t of tiles) { const near = Math.hypot(t.c.x - pos.x, t.c.z - pos.z) - t.r * 0.6 < Q.far; t.near.visible = near; t.low.visible = !near; } };
}

const meshOf = async url => {
  const g = await gltfLoader.loadAsync(url); g.scene.updateMatrixWorld(true);
  let m; g.scene.traverse(o => { if (o.isMesh && !m) m = o; });
  const geo = m.geometry.clone().applyMatrix4(m.matrixWorld);
  geo.computeBoundingBox(); const b = geo.boundingBox, c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3());
  geo.translate(-c.x, -b.min.y, -c.z);
  return { geo, mat: m.material, size: s };
};
function scatter(count, rMax, min, max, filter = () => true) {
  const out = [];
  for (let tries = 0; out.length < count && tries < count * 8; tries++) {
    const r = Math.sqrt(rnd()) * rMax, a = rnd(0, 6.283), x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (!filter(x, z) || onRoad(x, z)) continue;
    const s = rnd(min, max);
    out.push({ x, y: height(x, z) - 0.05, z, rot: rnd(0, 6.3), s, tone: rnd(0.6, 1) });
  }
  return out;
}
async function buildPlants(scene) {
  const [b1, b3, r1, r2, r3, tuft, f1, f2, f3] = await Promise.all(['bush_1', 'bush_3', 'rock1', 'rock2', 'rock3', 'grass', 'flower_white', 'flower_blue', 'flower_yellow'].map(n => meshOf(`assets/${n}.glb`)));
  const hide = [];
  for (const [b, n, lo, hi] of [[b1, Q.bushes * 0.6, 0.6, 1.7], [b3, Q.bushes * 0.4, 0.5, 1.3]]) {
    const k = 1 / b.size.y;
    b.mat.color?.multiplyScalar(0.55);
    hide.push(...tiled(scene, b.geo, sway(b.mat, 0.03 * b.size.y, `position.y * ${k.toFixed(4)}`), scatter(n, WORLD_R, lo, hi, (x, z) => clear(x, z) && noise(x * 0.08 + 40, z * 0.08) > 0.45).map(i => ({ ...i, sx: i.s * k, sy: i.s * k })), 30));
  }
  for (const rk of [r1, r2, r3]) {
    const k = 1 / Math.max(rk.size.x, rk.size.z);
    const items = scatter(70, WORLD_R, 0.5, 3, clear).map(i => ({ ...i, sx: i.s * k, sy: i.s * k }));
    for (const i of items) if (i.s > 1.2) addCircle(i.x, i.z, i.s * 0.4, i.s * k * rk.size.y);
    tiled(scene, rk.geo, rk.mat, items, 60, { cast: true });
    const stones = [];
    for (let i = 0; i < 90; i++) { const z = rnd(-150, 150), x = creekX(z) + (rnd() < 0.5 ? -1 : 1) * rnd(1.4, 4.2), s = rnd(0.2, 0.9) * k; stones.push({ x, y: height(x, z) - 0.08, z, rot: rnd(0, 6.3), sx: s, sy: s, tone: rnd(0.5, 0.8) }); }
    hide.push(...tiled(scene, rk.geo, rk.mat, stones, 40));
  }
  // flowers grow in patches
  for (const fl of [f1, f2, f3]) {
    const k = 0.45 / fl.size.y, items = [];
    for (let c = 0; c < 26; c++) {
      const a = rnd(0, 6.3), r = rnd(BASE_R, 115), cx = Math.cos(a) * r, cz = Math.sin(a) * r;
      for (let i = 0; i < 9; i++) { const x = cx + rnd(-2.2, 2.2), z = cz + rnd(-2.2, 2.2), s = rnd(0.6, 1.3) * k; if (clear(x, z) && !onRoad(x, z)) items.push({ x, y: height(x, z) - 0.02, z, rot: rnd(0, 6.3), sx: s, sy: s }); }
    }
    hide.push(...tiled(scene, fl.geo, fl.mat, items, 30));
  }
  // grass tufts and ferns around the player: a toroidal patch that wraps as the player walks
  const SPAN = 56, k = 0.5 / tuft.size.y;
  const mat = sway(new THREE.MeshStandardMaterial({ map: tuft.mat.map, alphaTest: 0.35, side: THREE.DoubleSide, color: 0x8d9a74, roughness: 1 }), 0.08 * tuft.size.y, `position.y * ${(1 / tuft.size.y).toFixed(4)}`);
  const mesh = new THREE.InstancedMesh(tuft.geo, mat, Q.grass); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.name = 'grass'; scene.add(mesh);
  const seeds = Array.from({ length: Q.grass }, () => ({ x: rnd(0, SPAN), z: rnd(0, SPAN), s: rnd(0.5, 1.5), rot: rnd(0, 6.3) }));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  let lx = 1e9, lz = 1e9;
  return ({ x: px, z: pz }) => {
    for (const t of hide) t.near.visible = Math.hypot(t.c.x - px, t.c.z - pz) - t.r < Q.far;
    if (Math.hypot(px - lx, pz - lz) < 3) return; lx = px; lz = pz;
    seeds.forEach((e, i) => {
      const x = e.x + Math.round((px - e.x) / SPAN) * SPAN, z = e.z + Math.round((pz - e.z) / SPAN) * SPAN;
      const d = Math.hypot(x - px, z - pz), base = Math.abs(x - creekX(z)) < 4.3 || Math.hypot(x, z) < BASE_R - 2 || Math.hypot(x - OUTPOST.x, z - OUTPOST.z) < OUTPOST.r - 3;
      const sc = (base || onRoad(x, z)) ? 0 : e.s * k * (1 - THREE.MathUtils.smoothstep(d, SPAN * 0.36, SPAN * 0.5));
      mesh.setMatrixAt(i, m.compose(p.set(x, height(x, z) - 0.03, z), q.setFromAxisAngle(up, e.rot), s.setScalar(sc)));
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
}

// ---------- the abandoned military base, built from the reference game's map models ----------
async function buildBase(scene) {
  const map = await gltfLoader.loadAsync('assets/map.glb'); map.scene.updateMatrixWorld(true);
  const meshes = []; map.scene.traverse(o => o.isMesh && meshes.push(o));
  /** cut the triangles of some materials inside a region of the original map into a new object standing on the origin */
  function prop(names, region) {
    const group = new THREE.Group(), box = new THREE.Box3();
    for (const m of meshes) {
      if (!names.some(n => m.material.name.startsWith(n))) continue;
      const src = m.geometry, p = src.attributes.position, index = src.index, keep = [], v = new THREE.Vector3();
      for (let t = 0; t < index.count; t += 3) {
        let x = 0, z = 0;
        for (let k = 0; k < 3; k++) { v.fromBufferAttribute(p, index.getX(t + k)).applyMatrix4(m.matrixWorld); x += v.x / 3; z += v.z / 3; }
        if (!region || (x > region[0] && x < region[1] && z > region[2] && z < region[3])) keep.push(index.getX(t), index.getX(t + 1), index.getX(t + 2));
      }
      if (!keep.length) continue;
      const g = new THREE.BufferGeometry();
      for (const [name, a] of Object.entries(src.attributes)) {
        const arr = new Float32Array(keep.length * a.itemSize);
        keep.forEach((vi, i) => { for (let c = 0; c < a.itemSize; c++) arr[i * a.itemSize + c] = a.getComponent(vi, c); });
        g.setAttribute(name, new THREE.BufferAttribute(arr, a.itemSize));
      }
      g.applyMatrix4(m.matrixWorld); g.computeBoundingBox(); box.union(g.boundingBox);
      m.material.side = THREE.DoubleSide;
      const mesh = new THREE.Mesh(g, m.material); mesh.castShadow = mesh.receiveShadow = true; group.add(mesh);
    }
    const c = box.getCenter(new THREE.Vector3());
    for (const mesh of group.children) mesh.geometry.translate(-c.x, -box.min.y, -c.z);
    return { group, size: box.getSize(new THREE.Vector3()) };
  }
  function put(pr, x, z, scale, rot = 0, solid = true) {
    const o = pr.group.clone(); o.position.set(x, height(x, z), z); o.scale.setScalar(scale); o.rotation.y = rot; scene.add(o);
    if (solid) addBox(x, z, pr.size.x * scale / 2, pr.size.z * scale / 2, rot, pr.size.y * scale);
    return o;
  }
  const fence = prop(['initialShadingGroup'], [-13, 38, -431, -423]);
  const lamp = prop(['Collada'], [0, 7, -462, -454]);
  const wreck = prop(['Material.001']);
  const police = prop(['prototipos', 'UCB', 'GENERIC', 'RB1c'], [-14, 1, 26, 40]);
  const tower = prop(['lambert']);
  const box = prop(['Material_2']);
  const slab = prop(['Material_8'], [-7, 9, -473, -457]);

  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { slab.group.traverse(o => { if (o.isMesh) o.material.color.setScalar(0.42); });
    const o = put(slab, i * 9.6, j * 9.6, 0.6, 0, false); o.position.y = 0.01 - slab.size.y * 0.6; }
  // perimeter fence with gaps to get in and out
  const fs = 0.27, len = fence.size.x * fs;
  for (let i = 0; i < 16; i++) {
    if (i % 4 === 0 || i === 9) continue;
    const a = i / 16 * Math.PI * 2 + Math.PI / 2, x = Math.cos(a) * (BASE_R - 3), z = Math.sin(a) * (BASE_R - 3);
    put(fence, x, z, Math.min(fs, 12 / len * fs), -a + Math.PI / 2);
  }
  put(tower, -18, -17, 0.27, 0.5, false); addBox(-18, -17, 2.4, 2.4, 0.5, 6);
  put(tower, OUTPOST.x + 7, OUTPOST.z - 6, 0.22, -0.8, false); addBox(OUTPOST.x + 7, OUTPOST.z - 6, 2, 2, -0.8, 5);
  put(wreck, 11, 17, 0.55, 2.4); put(police, -12, 12, 0.5, 0.7); put(wreck, OUTPOST.x - 6, OUTPOST.z + 7, 0.55, -0.4);
  put(police, 2, 52, 0.5, 1.9); put(wreck, -3, 95, 0.55, 0.3);
  const lamps = [], glow = canvasTexture(64, 64, c => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff6d8'); g.addColorStop(0.25, '#ffc97888'); g.addColorStop(1, '#0000'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); });
  for (const [x, z, r] of [[-15, 3, 0], [15, -5, Math.PI], [3, 24, Math.PI / 2], [-4, -25, -Math.PI / 2]]) {
    const o = put(lamp, x, z, 0.62, r, false); addBox(x, z, 0.25, 0.25, 0, 5);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, color: 0xffd89a }));
    const head = new THREE.Vector3(lamp.size.x * 0.3, lamp.size.y * 0.91, 0).applyMatrix4((o.updateMatrixWorld(), o.matrixWorld));
    sprite.position.copy(head); sprite.scale.setScalar(3); sprite.visible = false; scene.add(sprite);
    const light = new THREE.PointLight(0xffc27a, 0, 26, 1.6); light.position.copy(head).y -= 0.4; scene.add(light);
    lamps.push({ sprite, light });
  }
  const panel = put(box, 17, 8, 0.42, -Math.PI / 2);

  // the original map's sandbags and brick wall
  const bags = prop(['sandbag.002'], [-16, 4, 16, 26]), bags2 = prop(['sandbag2'], [18, 30, 18, 30]), brick = prop(['wall.001'], [30, 40, -450, -430]);
  for (const [x, z, r] of [[-7, 19, 0], [9, -13, 0.3], [-17, 1, Math.PI / 2]]) put(bags, x, z, 0.55, r);
  if (bags2.group.children.length) put(bags2, 14, 22, 0.35, 0.6);
  for (const [x, z, r] of [[24, -14, 0.25], [-24, 13, -0.2], [OUTPOST.x - 9, OUTPOST.z - 4, 0.1]]) put(brick, x, z, 0.4, r);

  // ruined barracks: broken concrete walls with door and window gaps, using the map's concrete texture
  let concrete; slab.group.traverse(o => { if (o.isMesh && o.material.map) concrete = o.material.map; });
  const wallMat = new THREE.MeshStandardMaterial({ map: concrete, color: 0xc8c8ba, roughness: 0.95 });
  const rust = new THREE.MeshStandardMaterial({ map: canvasTexture(128, 128, (c) => { for (let x = 0; x < 128; x += 8) { c.fillStyle = x % 16 ? '#4a3526' : '#6b4a31'; c.fillRect(x, 0, 8, 128); } for (let i = 0; i < 260; i++) { c.fillStyle = `hsla(22,60%,${rnd(10, 35)}%,.6)`; c.fillRect(rnd(0, 128), rnd(0, 128), rnd(2, 9), rnd(2, 9)); } }), roughness: 0.7, metalness: 0.35 });
  function wall(x, z, rot, w) {
    // jagged top edge
    const shape = new THREE.Shape(); shape.moveTo(-w / 2, 0);
    for (let i = 0; i <= 6; i++) shape.lineTo(-w / 2 + w * i / 6, rnd(1.7, 3.5));
    shape.lineTo(w / 2, 0);
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.35, bevelEnabled: false }).translate(0, 0, -0.175);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.18, uv.getY(i) * 0.18);
    const m = new THREE.Mesh(g, wallMat); m.position.set(x, height(x, z), z); m.rotation.y = rot; m.castShadow = m.receiveShadow = true; scene.add(m);
    addBox(x, z, w / 2, 0.2, rot, 3);
    for (let i = 0; i < 6; i++) { const d = new THREE.Mesh(new THREE.DodecahedronGeometry(rnd(0.12, 0.4)), wallMat); d.position.set(x + rnd(-w / 2, w / 2), height(x, z) + 0.08, z + rnd(-1, 1)); d.rotation.set(rnd(0, 6), rnd(0, 6), 0); d.castShadow = true; scene.add(d); }
  }
  function ruin(cx, cz, rot) {
    const c = Math.cos(rot), s = Math.sin(rot), w = (u, v, r, l) => wall(cx + u * c + v * s, cz - u * s + v * c, rot + r, l);
    w(-3.6, -4, 0, 3.8); w(3.6, -4, 0, 3.8); w(-3, 4, 0, 5); w(4.2, 4, 0, 2.6); w(-5.5, 0, Math.PI / 2, 8); w(5.5, -2, Math.PI / 2, 4);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.08, 8.4), rust); roof.position.set(cx - 2.6 * c, height(cx, cz) + 3.1, cz + 2.6 * s); roof.rotation.set(0, rot, 0.12, 'YXZ'); roof.castShadow = roof.receiveShadow = true; scene.add(roof);
  }
  ruin(14, -18, -0.3); ruin(-20, 12, 1.4); ruin(OUTPOST.x, OUTPOST.z, 0.7);
  return { lamps, panel, towerPos: new THREE.Vector3(-18, 0, -13.5) };
}

export async function buildWorld(scene, renderer, step) {
  scene.fog = new THREE.FogExp2(0x56605e, 0.012);
  const hemi = new THREE.HemisphereLight(0x93a9ba, 0x2c2718, 1.2);
  const sun = new THREE.DirectionalLight(0xffa85a, 3.3);
  sun.castShadow = true; sun.shadow.mapSize.set(Q.shadow, Q.shadow); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.05;
  Object.assign(sun.shadow.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 1, far: 160 });
  scene.add(hemi, sun, sun.target);
  const sky = createSky(scene, renderer, { sun, hemi });
  step('Arazi'); const wet = await buildGround(scene);
  step('Askerî üs'); const base = await buildBase(scene);
  step('Orman'); const treeLod = buildTrees(scene);
  step('Bitki örtüsü'); const plants = await buildPlants(scene);
  step('Mekânlar'); const places = buildPlaces(scene);
  const water = createWater(scene, renderer);
  function update(pos, dt, camera) {
    sky.update(dt, camera); wet.value = sky.wet;
    const x = Math.round(pos.x / 2) * 2, z = Math.round(pos.z / 2) * 2;
    sun.target.position.set(x, 0, z); sun.position.copy(SUN_DIR).multiplyScalar(80).add(sun.target.position);
    treeLod(pos); plants(pos); places(pos);
  }
  return { ...base, update, sky, water };
}

// ---------- places to visit: bridge, abandoned cabins, swamp, and the forest floor ----------
function buildPlaces(scene) {
  const planks = canvasTexture(128, 128, c => {
    for (let i = 0; i < 8; i++) { c.fillStyle = `hsl(28,${rnd(18, 30)}%,${rnd(18, 30)}%)`; c.fillRect(0, i * 16, 128, 15); c.fillStyle = '#1b120b'; c.fillRect(0, i * 16 + 15, 128, 1); }
    for (let i = 0; i < 500; i++) { c.fillStyle = `rgba(20,12,6,${rnd(0.1, 0.5)})`; c.fillRect(rnd(0, 128), rnd(0, 128), rnd(4, 18), 1); }
  });
  const wood = new THREE.MeshStandardMaterial({ map: planks, roughness: 0.95 });
  const dark = new THREE.MeshStandardMaterial({ map: barkTex(), roughness: 1 });
  const unit = new THREE.BoxGeometry(1, 1, 1);
  function box(x, y, z, w, h, d, mat, ry = 0, rz = 0) {
    const m = new THREE.Mesh(unit, mat); m.position.set(x, y, z); m.scale.set(w, h, d); m.rotation.set(0, ry, rz, 'YXZ');
    m.castShadow = m.receiveShadow = true; scene.add(m); return m;
  }
  // bridge
  for (let x = -BRIDGE.half; x < BRIDGE.half; x += 0.42) box(BRIDGE.x + x, deckY(BRIDGE.x + x) - 0.06, BRIDGE.z, 0.38, 0.12, BRIDGE.wide * 2, wood, rnd(-0.02, 0.02));
  for (const side of [-1, 1]) for (let x = -6; x <= 6; x += 2) {
    const y = deckY(BRIDGE.x + x);
    box(BRIDGE.x + x, y + 0.45, BRIDGE.z + side * BRIDGE.wide, 0.14, 1.1, 0.14, dark);
    if (x < 6) box(BRIDGE.x + x + 1, (y + deckY(BRIDGE.x + x + 2)) / 2 + 0.92, BRIDGE.z + side * BRIDGE.wide, 2.05, 0.1, 0.12, dark, 0, Math.atan2(deckY(BRIDGE.x + x + 2) - y, 2));
  }
  for (const side of [-1, 1]) addBox(BRIDGE.x, BRIDGE.z + side * (BRIDGE.wide + 0.1), 6, 0.08, 0, 1.2);
  // cabins: a door to the camp side, a window gap, a pitched roof and a lantern
  const lantern = canvasTexture(64, 64, c => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#ffe7b0'); g.addColorStop(0.3, '#ff9c3a99'); g.addColorStop(1, '#0000'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); });
  for (const cab of CABINS) {
    const c = Math.cos(cab.rot), s = Math.sin(cab.rot), y = height(cab.x, cab.z);
    const at = (u, v) => [cab.x + u * c + v * s, cab.z - u * s + v * c];
    const wall = (u, v, w, d, h = 2.7, base = 0) => { const [x, z] = at(u, v); box(x, y + base + h / 2, z, w, h, d, wood, cab.rot); if (!base) addBox(x, z, w / 2, d / 2, cab.rot, h); };
    wall(0, -3, 7, 0.22); wall(-3.5, 0, 0.22, 6); wall(3.5, -1.9, 0.22, 2.2); wall(3.5, 1.9, 0.22, 2.2); wall(-2.3, 3, 2.4, 0.22); wall(2.3, 3, 2.4, 0.22); wall(0, 3, 2.2, 0.22, 0.6, 2.1);
    for (const side of [-1, 1]) { const [x, z] = at(side * 1.9, 0); box(x, y + 3.35, z, 4.5, 0.14, 7, dark, cab.rot, -side * 0.38); }
    box(cab.x, y + 0.03, cab.z, 7, 0.06, 6, wood, cab.rot);
    const [lx, lz] = at(1.4, 3.3);
    const l = new THREE.Sprite(new THREE.SpriteMaterial({ map: lantern, blending: THREE.AdditiveBlending, depthWrite: false, color: 0xffc070 }));
    l.position.set(lx, y + 2.15, lz); l.scale.setScalar(1.5); scene.add(l);
  }
  // swamp: black water, dead trunks
  const bog = new THREE.MeshStandardMaterial({ color: 0x141a10, roughness: 0.08, metalness: 0.35, transparent: true, opacity: 0.88 });
  for (let i = 0; i < 26; i++) {
    const a = rnd(0, 6.3), r = Math.sqrt(rnd()) * SWAMP.r, x = SWAMP.x + Math.cos(a) * r, z = SWAMP.z + Math.sin(a) * r;
    const m = new THREE.Mesh(new THREE.CircleGeometry(rnd(1.2, 3.6), 18).rotateX(-Math.PI / 2), bog); m.position.set(x, height(x, z) + 0.06 + i * 0.001, z); m.receiveShadow = true; scene.add(m);
  }
  const snag = new THREE.CylinderGeometry(0.05, 0.2, 1, 6).translate(0, 0.5, 0);
  for (let i = 0; i < 34; i++) {
    const a = rnd(0, 6.3), r = rnd(3, SWAMP.r), x = SWAMP.x + Math.cos(a) * r, z = SWAMP.z + Math.sin(a) * r, h = rnd(3, 9);
    const m = new THREE.Mesh(snag, dark); m.position.set(x, height(x, z) - 0.2, z); m.scale.set(1.2, h, 1.2); m.rotation.set(rnd(-0.18, 0.18), 0, rnd(-0.18, 0.18)); m.castShadow = true; scene.add(m);
    for (let k = 0; k < 2; k++) { const b = new THREE.Mesh(snag, dark); b.position.copy(m.position); b.position.y += h * rnd(0.45, 0.8); b.scale.set(0.35, rnd(0.7, 1.8), 0.35); b.rotation.set(rnd(-1, 1), 0, rnd(0.6, 1.3) * (k ? 1 : -1)); scene.add(b); }
    addCircle(x, z, 0.3);
  }
  // forest floor: fallen logs, stumps, mushrooms, ferns
  const items = (n, make) => { const out = []; for (let t = 0; out.length < n && t < n * 10; t++) { const r = Math.sqrt(rnd()) * WORLD_R, a = rnd(0, 6.3), x = Math.cos(a) * r, z = Math.sin(a) * r; if (clear(x, z) && !onRoad(x, z)) out.push({ x, z, y: height(x, z), rot: rnd(0, 6.3), ...make(x, z) }); } return out; };
  const log = new THREE.CylinderGeometry(0.3, 0.36, 1, 9).rotateZ(Math.PI / 2).translate(0, 0.24, 0);
  const logs = items(MOBILE_Q ? 70 : 140, () => ({ sx: rnd(2.5, 6), sy: rnd(0.7, 1.2), tone: rnd(0.6, 1) }));
  const logMesh = new THREE.InstancedMesh(log, dark, logs.length), mm = new THREE.Matrix4(), qq = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  logs.forEach((l, i) => {
    logMesh.setMatrixAt(i, mm.compose(new THREE.Vector3(l.x, l.y, l.z), qq.setFromAxisAngle(up, l.rot), new THREE.Vector3(l.sx, l.sy, l.sy)));
    for (let k = -0.4; k <= 0.41; k += 0.2) addCircle(l.x + Math.cos(l.rot) * l.sx * k, l.z - Math.sin(l.rot) * l.sx * k, 0.3, 0.55);
  });
  logMesh.castShadow = logMesh.receiveShadow = true; logMesh.computeBoundingSphere(); scene.add(logMesh);
  const tiles = [];
  const stump = new THREE.CylinderGeometry(0.3, 0.46, 0.6, 9).translate(0, 0.25, 0);
  const stumps = items(160, () => { const s = rnd(0.6, 1.3); return { sx: s, sy: s }; });
  tiles.push(...tiled(scene, stump, dark, stumps, 40));
  for (const t of stumps) addCircle(t.x, t.z, 0.35 * t.sx, 0.6);
  const cap = new THREE.SphereGeometry(0.11, 8, 5, 0, 6.3, 0, Math.PI / 2).translate(0, 0.12, 0);
  const shroom = [];
  for (const c of items(60, () => ({}))) for (let i = 0; i < 6; i++) { const x = c.x + rnd(-0.8, 0.8), z = c.z + rnd(-0.8, 0.8), s = rnd(0.5, 1.4); shroom.push({ x, z, y: height(x, z) - 0.02, rot: 0, sx: s, sy: s }); }
  tiles.push(...tiled(scene, cap, new THREE.MeshStandardMaterial({ color: 0xc86a3a, emissive: 0x3a1204, roughness: 0.6 }), shroom, 30, { receive: false }));
  const leaf = canvasTexture(64, 128, c => {
    c.strokeStyle = '#4d6b2c'; c.lineWidth = 3; c.beginPath(); c.moveTo(32, 128); c.lineTo(32, 6); c.stroke();
    for (let y = 14; y < 118; y += 9) for (const d of [-1, 1]) { c.fillStyle = `hsl(${rnd(85, 110)},${rnd(35, 50)}%,${rnd(20, 34)}%)`; c.beginPath(); const w = 6 + 24 * Math.sin((y / 128) * Math.PI); c.moveTo(32, y + 6); c.quadraticCurveTo(32 + d * w * 0.6, y - 8, 32 + d * w, y); c.quadraticCurveTo(32 + d * w * 0.5, y + 8, 32, y + 8); c.fill(); }
  });
  const frond = new THREE.PlaneGeometry(0.5, 1, 1, 4).translate(0, 0.5, 0);
  { const q = frond.attributes.position; for (let i = 0; i < q.count; i++) { const t = q.getY(i); q.setZ(i, t * 0.85); q.setY(i, t * 0.85 - t * t * 0.45); } frond.computeVertexNormals(); }
  const fronds = [];
  for (const c of items(MOBILE_Q ? 260 : 520, () => ({ s: rnd(0.6, 1.3) }))) for (let i = 0; i < 5; i++) fronds.push({ ...c, rot: c.rot + i * 1.26, sx: c.s, sy: c.s, tone: rnd(0.7, 1) });
  const fern = sway(new THREE.MeshStandardMaterial({ map: leaf, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 1 }), 0.05, 'uv.y');
  tiles.push(...tiled(scene, frond, fern, fronds, 30));
  return ({ x, z }) => { for (const t of tiles) t.near.visible = Math.hypot(t.c.x - x, t.c.z - z) - t.r < Q.far; };
}

// ---------- HDR target, sun shafts, final grade ----------
export function createPost(renderer, world) {
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: Q.msaa, depthTexture: new THREE.DepthTexture() });
  const rays = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
  const bloomA = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }), bloomB = bloomA.clone();
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), qs = new THREE.Scene(); qs.add(quad);
  const vs = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  const rayMat = new THREE.ShaderMaterial({
    uniforms: { tColor: { value: rt.texture }, tDepth: { value: rt.depthTexture }, sun: { value: new THREE.Vector2() }, amount: { value: 0 }, aspect: { value: 1 } },
    vertexShader: vs, depthTest: false, depthWrite: false,
    fragmentShader: `uniform sampler2D tColor, tDepth; uniform vec2 sun; uniform float amount, aspect; varying vec2 vUv;
      void main(){ vec2 step_ = (sun - vUv) / float(${Q.rays}); vec2 uv = vUv + step_ * fract(sin(dot(vUv, vec2(12.9898,78.233))) * 43758.5453);
        vec3 sum = vec3(0.0); float w = 1.0;
        for(int i = 0; i < ${Q.rays}; i++){ uv += step_;
          if(texture2D(tDepth, uv).x > 0.99999){ vec2 q = (uv - sun) * vec2(aspect, 1.0); sum += min(texture2D(tColor, uv).rgb, vec3(3.0)) * exp(-dot(q,q) * 9.0) * w; }
          w *= ${Math.pow(0.35, 1 / Q.rays).toFixed(5)}; }
        gl_FragColor = vec4(sum * amount * 1.5 / float(${Q.rays}), 1.0); }`,
  });
  const blur = new THREE.ShaderMaterial({
    uniforms: { tColor: { value: null }, dir: { value: new THREE.Vector2() }, cut: { value: 0 } },
    vertexShader: vs, depthTest: false, depthWrite: false,
    fragmentShader: `uniform sampler2D tColor; uniform vec2 dir; uniform float cut; varying vec2 vUv;
      vec3 pick(vec2 uv){ vec3 c = min(texture2D(tColor, uv).rgb, vec3(6.0)); float l = max(c.r, max(c.g, c.b)); return c * mix(1.0, smoothstep(0.85, 2.0, l), cut); }
      void main(){ vec3 s = pick(vUv) * 0.227;
        s += (pick(vUv + dir * 1.385) + pick(vUv - dir * 1.385)) * 0.316;
        s += (pick(vUv + dir * 3.231) + pick(vUv - dir * 3.231)) * 0.070;
        gl_FragColor = vec4(s, 1.0); }`,
  });
  const final = new THREE.ShaderMaterial({
    uniforms: { tColor: { value: rt.texture }, tRays: { value: rays.texture }, tBloom: { value: bloomA.texture }, texel: { value: new THREE.Vector2() }, uTime, hurt: { value: 0 }, fx: { value: 1 } },
    vertexShader: vs, depthTest: false, depthWrite: false,
    fragmentShader: `uniform sampler2D tColor, tRays, tBloom; uniform vec2 texel; uniform float uTime, hurt, fx; varying vec2 vUv;
      void main(){ vec3 c = texture2D(tColor, vUv).rgb;
        vec3 around = (texture2D(tColor, vUv + vec2(texel.x, 0.0)).rgb + texture2D(tColor, vUv - vec2(texel.x, 0.0)).rgb + texture2D(tColor, vUv + vec2(0.0, texel.y)).rgb + texture2D(tColor, vUv - vec2(0.0, texel.y)).rgb) * 0.25;
        c = max(c + clamp(c - around, -0.15, 0.15) * 0.6 * fx, 0.0);
        c += texture2D(tRays, vUv).rgb * vec3(1.0, 0.82, 0.58) + texture2D(tBloom, vUv).rgb * 0.5 * fx;
        float l = dot(c, vec3(0.299,0.587,0.114)); c = mix(vec3(l), c, 0.88 - hurt * 0.6);
        c = max(mix(vec3(0.18), c, 1.08), 0.0);
        c *= mix(vec3(0.9,1.02,1.06), vec3(1.08,1.0,0.9), smoothstep(0.05, 0.9, l));
        vec2 v = vUv - 0.5; c *= 1.0 - dot(v,v) * 0.85;
        c = mix(c, vec3(0.25,0.0,0.0), hurt * smoothstep(0.05, 0.45, dot(v,v)));
        c *= 1.0 + (fract(sin(dot(vUv + fract(uTime), vec2(12.9898,78.233))) * 43758.5453) - 0.5) * 0.07;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const v = new THREE.Vector3(), f = new THREE.Vector3();
  return {
    hurt: final.uniforms.hurt,
    fx: true,
    resize(w, h) { world()?.water.resize(w, h); rt.setSize(w, h); rays.setSize(w >> 2, h >> 2); bloomA.setSize(w >> 2, h >> 2); bloomB.setSize(w >> 2, h >> 2); final.uniforms.texel.value.set(1 / w, 1 / h); rayMat.uniforms.aspect.value = w / h; },
    render(scene, camera) {
      world().water.render(rt, camera, world().sky);
      camera.getWorldDirection(f);
      const facing = f.dot(SUN_DIR);
      v.copy(SUN_DIR).multiplyScalar(100).add(camera.position).project(camera);
      rayMat.uniforms.sun.value.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5);
      rayMat.uniforms.amount.value = THREE.MathUtils.smoothstep(facing, 0.1, 0.65) * world().sky.rays;
      quad.material = rayMat; renderer.setRenderTarget(rays); renderer.render(qs, cam);
      final.uniforms.fx.value = this.fx ? 1 : 0;
      if (this.fx) {
      quad.material = blur;
      blur.uniforms.tColor.value = rt.texture; blur.uniforms.cut.value = 1; blur.uniforms.dir.value.set(1.5 / bloomB.width, 0); renderer.setRenderTarget(bloomB); renderer.render(qs, cam);
      blur.uniforms.tColor.value = bloomB.texture; blur.uniforms.cut.value = 0; blur.uniforms.dir.value.set(0, 1.5 / bloomB.height); renderer.setRenderTarget(bloomA); renderer.render(qs, cam);
      }
      quad.material = final; renderer.setRenderTarget(null); renderer.clear(); renderer.render(qs, cam);
    },
  };
}
