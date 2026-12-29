import * as THREE from 'three';
import { gltfLoader, canvasTexture } from './core.js';
import { sfx } from './audio.js';

const MAG = 30, DELAY = 0.1;
export async function createWeapon(env) {
  const gltf = await gltfLoader.loadAsync('assets/fps_gun_person_view.glb');
  // the gun has its own scene and camera so it never clips into walls
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(55, 1, 0.01, 20);
  scene.environment = env; scene.environmentIntensity = 1.1;
  const hemi = new THREE.HemisphereLight(0xaab8c4, 0x39301f, 1.1), sun = new THREE.DirectionalLight(0xffc48a, 1.6), flashLight = new THREE.PointLight(0xffa040, 0, 4);
  sun.position.set(-1, 1.4, 0.4); flashLight.position.set(0.15, -0.1, -1.1);
  scene.add(hemi, sun, flashLight);
  const holder = new THREE.Group(), gun = gltf.scene;
  gun.scale.setScalar(0.8); gun.position.set(0.2, -0.5, -0.3); gun.rotation.y = Math.PI;
  gun.traverse(o => { o.frustumCulled = false; });
  holder.add(gun); scene.add(holder);
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({ blending: THREE.AdditiveBlending, depthTest: false, transparent: true, map: canvasTexture(128, 128, c => {
    c.translate(64, 64);
    for (let i = 0; i < 9; i++) { c.rotate(Math.PI * 2 / 9); c.fillStyle = '#ffb84a99'; c.beginPath(); c.moveTo(-7, 0); c.lineTo(0, -(34 + (i % 3) * 14)); c.lineTo(7, 0); c.fill(); }
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 34); g.addColorStop(0, '#fff'); g.addColorStop(0.4, '#ffd36a'); g.addColorStop(1, '#f700'); c.fillStyle = g; c.fillRect(-64, -64, 128, 128);
  }) }));
  flash.position.set(0.165, -0.15, -1.2); flash.visible = false; holder.add(flash);

  const mixer = new THREE.AnimationMixer(gun), A = {};
  for (const c of gltf.animations) A[c.name.replace('Rig|AK_', '')] = mixer.clipAction(c);
  let cur;
  function play(name, { once = false, fade = 0.15, rate = 1, restart = false } = {}) {
    const a = A[name];
    a.timeScale = rate;
    if (cur === a && !restart) return;
    a.reset(); a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity); a.clampWhenFinished = once; a.play();
    if (cur && cur !== a) { a.fadeIn(fade); cur.fadeOut(fade); }
    cur = a;
  }
  const w = { scene, camera, mag: MAG, reserve: 150, size: MAG, busy: 0, cool: 0, kick: 0, flashT: 0, reloading: false };
  let sway = 0, bobT = 0;
  w.draw = () => { play('Draw', { once: true, restart: true }); w.busy = 0.65; };
  w.reload = () => {
    if (w.reloading || w.busy > 0 || w.mag >= MAG || w.reserve <= 0) return;
    const name = w.mag === 0 ? 'Reload_full' : 'Reload';
    w.reloading = true; w.busy = A[name].getClip().duration;
    play(name, { once: true, restart: true, rate: w.haste || 1 }); sfx.reload(); w.busy /= w.haste || 1;
  };
  w.fire = () => {
    if (w.cool > 0 || w.busy > 0) return false;
    if (w.mag <= 0) { w.cool = 0.3; sfx.empty(); w.reload(); return false; }
    w.mag--; w.cool = DELAY; w.kick = Math.min(1.6, w.kick + 0.75); w.flashT = 0.05;
    flash.material.rotation = Math.random() * 6.3; flash.scale.setScalar(0.2 + Math.random() * 0.12);
    play('Shot', { once: true, restart: true, fade: 0, rate: 2.4 }); sfx.shot();
    return true;
  };
  w.update = (dt, moving, running, lookDX, lookDY, ads = 0) => {
    w.cool -= dt;
    if (w.busy > 0) {
      w.busy -= dt;
      if (w.busy <= 0 && w.reloading) { const n = Math.min(MAG - w.mag, w.reserve); w.mag += n; w.reserve -= n; w.reloading = false; }
    } else if (w.cool <= -0.05) play(running ? 'Run' : moving ? 'Walk' : 'Idle');
    mixer.update(dt);
    w.kick *= Math.exp(-dt * 13);
    sway += (THREE.MathUtils.clamp(lookDX * 0.6, -0.05, 0.05) - sway) * Math.min(1, dt * 10);
    bobT += dt * (running ? 13 : moving ? 8.5 : 2);
    const amp = running ? 0.018 : moving ? 0.01 : 0.003;
    holder.position.set((Math.cos(bobT * 0.5) * amp + sway) * (1 - ads * 0.8) - ads * 0.165, (Math.sin(bobT) * amp) * (1 - ads * 0.8) - w.kick * 0.008 + ads * 0.055, w.kick * 0.055 + ads * 0.06);
    holder.rotation.set(w.kick * 0.055 + THREE.MathUtils.clamp(lookDY * 0.4, -0.04, 0.04), sway * 0.6, (Math.random() - 0.5) * w.kick * 0.02);
    w.flashT -= dt; flash.visible = w.flashT > 0; flashLight.intensity = flash.visible ? 6 : 0;
  };
  w.reset = () => { w.mag = MAG; w.reserve = 150; w.reloading = false; w.busy = 0; w.draw(); };
  return w;
}
