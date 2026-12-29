import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { Q, floor, gltfLoader, rnd, WORLD_R } from './core.js';
import { collide, rayWorld } from './world.js';
import { sfx } from './audio.js';

const TYPES = {
  walker: { hp: 100, speed: 1.5, scale: 1.2, rate: 1.15, dmg: 11, lean: 0.04 },
  runner: { hp: 70, speed: 4.6, scale: 1.14, rate: 2.7, dmg: 8, lean: 0.27 },
  brute: { hp: 260, speed: 1.9, scale: 1.5, rate: 1.05, dmg: 24, lean: 0.12 },
  crawler: { hp: 60, speed: 2.5, scale: 1.1, rate: 2, dmg: 9, lean: 0, low: true },
  boss: { hp: 1500, speed: 2.3, scale: 2.4, rate: 0.95, dmg: 32, lean: 0.1 },
};
const fwd = new THREE.Vector3(), to = new THREE.Vector3(), eye = new THREE.Vector3(), v = new THREE.Vector3();

export async function createZombies(scene) {
  const gltf = await gltfLoader.loadAsync('assets/zombie_hazmat.glb');
  const clips = {};
  for (const c of gltf.animations) {
    const clip = c.clone();
    // the walk carries its own forward motion: keep the hips in place and move the model from code
    for (const t of clip.tracks) if (/Hips.*\.position$/.test(t.name)) for (let i = 3; i < t.values.length; i += 3) { t.values[i] = t.values[0]; t.values[i + 2] = t.values[2]; }
    clips[c.name.replace('Zombie_', '')] = clip;
  }
  gltf.scene.traverse(o => { if (o.isMesh) { o.material.metalness = 0.05; o.material.roughness = Math.max(0.65, o.material.roughness); o.material.color.setScalar(1.6); } });
  const list = [];

  function spawn(typeName, x, z, aware, tough = 1) {
    const type = TYPES[typeName];
    const root = new THREE.Group(), body = SkeletonUtils.clone(gltf.scene);
    root.add(body); root.scale.setScalar(type.scale); root.position.set(x, floor(x, z), z); root.rotation.y = rnd(0, 6.3);
    if (typeName === 'boss') body.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.color.set(0xff6a50); o.material.emissive.set(0x3a0500); } });
    if (type.low) body.position.set(0, 0.22, -0.95);
    const bones = {};
    body.traverse(o => {
      if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; }
      if (o.isBone) { const m = o.name.match(/mixamorig:?([A-Za-z]+?)(_\d+)?$/); if (m) bones[m[1]] = o; }
    });
    const mixer = new THREE.AnimationMixer(body), actions = {};
    for (const [n, c] of Object.entries(clips)) actions[n] = mixer.clipAction(c);
    const z_ = { kind: typeName, type, root, body, mixer, actions, bones, hp: type.hp * tough, state: aware ? 'chase' : 'idle', t: rnd(0, 3), cur: null, flinch: 0, cd: 0, voice: rnd(2, 9), yaw: root.rotation.y };
    play(z_, aware ? 'Walk_Root' : 'Idle');
    z_.cur.time = rnd(0, z_.cur.getClip().duration);
    scene.add(root); list.push(z_);
    return z_;
  }
  function play(z, name, rate = 1, once = false) {
    const a = z.actions[name];
    a.timeScale = rate;
    if (z.cur === a) return;
    a.reset(); a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity); a.clampWhenFinished = once;
    a.fadeIn(0.25).play(); z.cur?.fadeOut(0.25); z.cur = a;
  }
  function alert(z) {
    if (z.state !== 'idle' && z.state !== 'wander') return;
    z.state = 'alert'; z.t = z.type === TYPES.runner ? 0.7 : 1.4;
    play(z, 'EnemySpotted', 3);
  }
  const hear = (pos, radius) => { for (const z of list) if (z.hp > 0 && z.root.position.distanceTo(pos) < radius) alert(z); };

  function die(z, dir) {
    z.state = 'dead'; z.t = 0; z.mixer.timeScale = 0;
    z.fall = rnd() < 0.5 ? -1 : 1;
    fwd.set(0, 0, 1).applyQuaternion(z.root.quaternion);
    if (dir) z.fall = fwd.dot(dir) > 0 ? 1 : -1;               // fall along the bullet
    z.pose = Object.values(z.bones).map(b => [b, b.quaternion.clone()]);
    z.twist = rnd(-0.6, 0.6);
    sfx.groan(z.root.position.length() * 0.2 + 3, 0);
  }
  const bend = (b, x, y, zz, k) => { if (b) b.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(x * k, y * k, zz * k))); };
  const type_low = z => z.type.low;
  function fallDown(z, dt) {
    z.t += dt;
    const k = Math.min(1, z.t / 0.85), drop = k * k, buckle = Math.sin(Math.min(1, z.t / 0.5) * Math.PI / 2);
    for (const [b, q] of z.pose) b.quaternion.copy(q);
    const B = z.bones;
    bend(B.LeftUpLeg, -0.5, 0, 0.15, buckle); bend(B.RightUpLeg, -0.2, 0, -0.2, buckle);
    bend(B.LeftLeg, 1.1, 0, 0, buckle * (1 - drop * 0.6)); bend(B.RightLeg, 0.8, 0, 0, buckle * (1 - drop * 0.6));
    bend(B.Spine, -0.25 * z.fall, z.twist, 0, buckle); bend(B.Head, -0.5 * z.fall, z.twist, 0.3, drop);
    bend(B.LeftArm, -0.4, 0, -0.9, drop); bend(B.RightArm, -0.4, 0, 0.9, drop);
    z.body.rotation.x = type_low(z) ? 1.35 + 0.2 * drop : z.fall * 1.5 * drop + (k === 1 ? -z.fall * 0.07 * Math.max(0, Math.sin((z.t - 0.85) * 14)) * Math.max(0, 1 - (z.t - 0.85) * 4) : 0);
    z.body.position.y = z.type.low ? 0.22 - 0.1 * drop : 0.14 * drop;
    if (z.t > 14) z.root.position.y -= dt * 0.15;
    if (z.t > 18) { scene.remove(z.root); return false; }
    return true;
  }

  let frozen = 0;
  function update(dt, player, camera, onHit) {
    frozen = Math.max(0, frozen - dt);
    for (let i = list.length - 1; i >= 0; i--) {
      const z = list[i], p = z.root.position, type = z.type;
      if (z.state === 'dead') { if (!fallDown(z, dt)) list.splice(i, 1); continue; }
      if (frozen > 0) continue;
      to.set(player.pos.x - p.x, 0, player.pos.z - p.z);
      const dist = to.length(), want = Math.atan2(to.x, to.z);
      z.cd -= dt; z.t -= dt; z.flinch = Math.max(0, z.flinch - dt * 4);
      if ((z.voice -= dt) <= 0) {
        z.voice = rnd(5, 14);
        if (dist < 55) { camera.getWorldDirection(fwd); sfx.groan(dist, (fwd.x * to.z - fwd.z * to.x) / (dist || 1)); }
      }
      let speed = 0, heading = z.yaw;
      if (z.state === 'idle' || z.state === 'wander') {
        fwd.set(Math.sin(z.yaw), 0, Math.cos(z.yaw));
        // sight: a forward cone that trees and walls block; very close players are always noticed
        if (dist < 9) alert(z);
        else if (dist < (player.torch ? 45 : 32) && -(to.x * fwd.x + to.z * fwd.z) / dist < -0.45) {
          eye.set(p.x, p.y + 1.6, p.z); v.set(player.pos.x, player.pos.y + 1.5, player.pos.z).sub(eye);
          const L = v.length(); if (rayWorld(eye, v.divideScalar(L), L) >= L - 0.5) alert(z);
        }
        if (z.t <= 0) { z.state = z.state === 'idle' ? 'wander' : 'idle'; z.t = rnd(3, 9); z.goal = rnd(0, 6.3); play(z, z.state === 'idle' ? 'Idle' : 'Walk_Root', 0.6); }
        if (z.state === 'wander') { speed = 0.55; heading = z.goal; }
      } else if (z.state === 'alert') {
        heading = want;
        if (z.t <= 0) z.state = 'chase';
      } else if (z.state === 'chase') {
        play(z, 'Walk_Root', type.rate); speed = type.speed; heading = want;
        if (dist < 1.5 * type.scale) { z.state = 'attack'; z.t = 0.55; z.struck = false; z.cur = null; z.mixer.stopAllAction(); play(z, 'Skill', 2.6, true); }
      } else if (z.state === 'attack') {
        heading = want;
        if (!z.struck && z.t <= 0) { z.struck = true; if (dist < 1.9 * type.scale) onHit(type.dmg, p); z.t = 0.65; }
        else if (z.struck && z.t <= 0) { z.state = 'chase'; }
      }
      let turn = heading - z.yaw; turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      z.yaw += turn * Math.min(1, dt * 6); z.root.rotation.y = z.yaw;
      if (speed) {
        const k = speed * dt * (1 - z.flinch * 0.7);
        p.x += Math.sin(z.yaw) * k; p.z += Math.cos(z.yaw) * k;
        for (const o of list) {
          if (o === z || o.hp <= 0) continue;
          const dx = p.x - o.root.position.x, dz = p.z - o.root.position.z, d = Math.hypot(dx, dz);
          if (d < 0.9 && d > 0.001) { p.x += dx / d * (0.9 - d) * 0.5; p.z += dz / d * (0.9 - d) * 0.5; }
        }
        collide(p, 0.4);
      }
      p.y = floor(p.x, p.z);
      // run and attack are layered on the walk: lean in, lunge, and snap back when shot
      const attacking = z.state === 'attack';
      z.body.rotation.x = (type.low ? 1.35 : 0) + (z.state === 'chase' ? type.lean : attacking ? type.lean + 0.3 * Math.max(0, Math.sin((z.cur.time / 1.5) * Math.PI)) : 0) - z.flinch * 0.22;
      // animate distant zombies less often
      z.acc = (z.acc || 0) + dt;
      if (dist < 45 || z.acc > 0.066) { z.mixer.update(z.acc); z.acc = 0; }
      if (dist > WORLD_R * 1.5) { scene.remove(z.root); list.splice(i, 1); }
    }
  }

  /** nearest zombie hit by a ray: a sphere for the head and a capsule-like stack for the body */
  const ball = new THREE.Sphere(), ray = new THREE.Ray(), at = new THREE.Vector3();
  function shoot(origin, dir, max) {
    ray.set(origin, dir);
    let best = null;
    for (const z of list) {
      if (z.hp <= 0) continue;
      const s = z.type.scale, p = z.root.position, low = z.type.low;
      z.root.updateMatrixWorld(true);
      const test = (c, r, head) => {
        ball.set(c, r);
        if (ray.intersectSphere(ball, at)) { const d = at.distanceTo(origin); if (d < max && (!best || d < best.dist)) best = { z, dist: d, head, point: at.clone() }; }
      };
      if (z.bones.Head) { z.bones.Head.getWorldPosition(v); v.y += 0.08 * s; test(v, 0.17 * s, true); }
      if (low) for (const d of [-0.7, -0.3, 0.1, 0.45]) test(v.set(p.x + Math.sin(z.yaw) * d * s, p.y + 0.27 * s, p.z + Math.cos(z.yaw) * d * s), 0.25 * s, false);
      else for (const [h, r] of [[1.12, 0.27], [0.82, 0.24], [0.52, 0.2], [0.24, 0.18]]) test(v.set(p.x, p.y + h * s, p.z), r * s, false);
    }
    return best;
  }
  function damage(hit, dir, mul = 1) {
    const z = hit.z;
    z.hp -= (hit.head ? 110 : 34) * mul;
    z.flinch = 1;
    if (z.hp <= 0) { die(z, dir); return true; }
    alert(z); return false;
  }
  /** bomb power-up: everything dies, bosses are only hurt */
  function nuke() {
    let n = 0;
    for (const z of list) { if (z.hp <= 0) continue; z.hp -= z.type === TYPES.boss ? 700 : 1e9; if (z.hp <= 0) { die(z); n++; } }
    return n;
  }
  return { list, spawn, update, shoot, damage, hear, nuke, freeze(t) { frozen = t; }, get frozen() { return frozen; }, get alive() { return list.filter(z => z.hp > 0).length; }, max: Q.alive, clear() { frozen = 0; for (const z of list) scene.remove(z.root); list.length = 0; } };
}
