import * as THREE from 'three';
import { MOBILE, Q, uTime, rnd, height, creekX, CREEK_Y, installFog, canvasTexture, OUTPOST, WORLD_R, floor, SWAMP, CABINS } from './core.js';
import { buildWorld, createPost, collide, rayWorld } from './world.js';
import { createZombies } from './zombies.js';
import { createWeapon } from './weapon.js';
import { startAudio, pauseAudio, setRain, setVolume, sfx } from './audio.js';
import { TIMES, WEATHERS } from './sky.js';
import { initHudEdit } from './hudedit.js';
import { S, initSettings } from './settings.js';

const $ = id => document.getElementById(id);
installFog();

const renderer = new THREE.WebGLRenderer({ antialias: !MOBILE, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.45;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.autoClear = false;
$('view').append(renderer.domElement);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(68, 1, 0.1, 500);
camera.rotation.order = 'YXZ'; scene.add(camera);
const post = createPost(renderer, () => world);

let weapon, zombies, world, scale = 1, state = 'loading', baseFov = 68;
function resize() {
  const w = innerWidth, h = innerHeight, pr = Math.min(devicePixelRatio, Q.pixel * S.res) * scale;
  renderer.setPixelRatio(pr); renderer.setSize(w, h);
  post.resize(Math.round(w * pr), Math.round(h * pr));
  camera.aspect = w / h; baseFov = w < h ? 80 : 68; camera.fov = baseFov; camera.updateProjectionMatrix();
  if (weapon) { weapon.camera.aspect = w / h; weapon.camera.fov = w < h ? 68 : 55; weapon.camera.updateProjectionMatrix(); }
}
addEventListener('resize', resize);

// ---------- torch ----------
const torch = new THREE.SpotLight(0xfff2da, 90, 55, 0.42, 0.55, 1.4);
torch.position.set(0.25, -0.2, 0); torch.target.position.set(0, 0, -10); torch.castShadow = Q.torchShadow;
torch.shadow.mapSize.set(512, 512); torch.shadow.bias = -0.001;
const muzzle = new THREE.PointLight(0xffa445, 0, 18, 1.5); muzzle.position.set(0.2, -0.1, -1);
camera.add(torch, torch.target, muzzle);

// ---------- effects: tracers and particles ----------
const tracers = Array.from({ length: 8 }, () => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.018, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3.2, 1.2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  m.visible = false; scene.add(m); return { m, t: 0 };
});
const puffTex = canvasTexture(64, 64, c => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(1, '#fff0'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); });
const puffs = Array.from({ length: 48 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, transparent: true, depthWrite: false })); s.visible = false; scene.add(s); return { s, t: 0, v: new THREE.Vector3(), g: 0, size: 1 }; });
let ti = 0, pi = 0;
function puff(pos, color, n, size, speed, gravity) {
  for (let i = 0; i < n; i++) {
    const p = puffs[pi++ % puffs.length];
    p.s.position.copy(pos); p.s.material.color.set(color); p.s.visible = true; p.t = 0.55; p.g = gravity; p.size = size * rnd(0.6, 1.4);
    p.v.set(rnd(-1, 1), rnd(-0.3, 1.4), rnd(-1, 1)).multiplyScalar(speed);
  }
}
function effects(dt) {
  for (const t of tracers) if ((t.t -= dt) <= 0) t.m.visible = false;
  for (const p of puffs) {
    if (!p.s.visible) continue;
    if ((p.t -= dt) <= 0) { p.s.visible = false; continue; }
    p.v.y -= p.g * dt; p.s.position.addScaledVector(p.v, dt); p.s.scale.setScalar(p.size * (1.4 - p.t)); p.s.material.opacity = p.t * 1.6;
  }
  muzzle.intensity = weapon.flashT > 0 ? 45 : 0;
}
// drifting mist banks and falling needles
const mist = [], leaves = (() => {
  const g = new THREE.BufferGeometry(), a = new Float32Array(300 * 3);
  for (let i = 0; i < a.length; i += 3) { a[i] = rnd(-20, 20); a[i + 1] = rnd(0, 12); a[i + 2] = rnd(-20, 20); }
  g.setAttribute('position', new THREE.BufferAttribute(a, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xa08a52, size: 0.06, transparent: true, opacity: 0.85 })); p.frustumCulled = false; scene.add(p); return p;
})();
for (let i = 0; i < (MOBILE ? 14 : 30); i++) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, color: 0x8a9a96, transparent: true, opacity: 0, depthWrite: false }));
  s.scale.set(rnd(14, 28), rnd(2.5, 5), 1); s.userData = { x: rnd(-35, 35), z: rnd(-35, 35) }; scene.add(s); mist.push(s);
}
function atmosphere(dt) {
  for (const s of mist) {
    const u = s.userData; u.x += dt * 0.6;
    const x = u.x + Math.round((camera.position.x - u.x) / 70) * 70, z = u.z + Math.round((camera.position.z - u.z) / 70) * 70;
    s.position.set(x, height(x, z) + 1, z);
    const d = Math.hypot(x - camera.position.x, z - camera.position.z);
    s.material.opacity = 0.11 * THREE.MathUtils.smoothstep(d, 7, 16) * (1 - THREE.MathUtils.smoothstep(d, 26, 34));
  }
  const a = leaves.geometry.attributes.position;
  for (let i = 0; i < a.count; i++) {
    let x = a.getX(i) + Math.sin(uTime.value + i) * dt * 0.5 + dt * 0.4, y = a.getY(i) - dt * (0.3 + (i % 7) * 0.05), z = a.getZ(i) + Math.cos(uTime.value * 0.7 + i) * dt * 0.4;
    x += Math.round((camera.position.x - x) / 40) * 40; z += Math.round((camera.position.z - z) / 40) * 40;
    if (y < height(x, z)) y += 11;
    a.setXYZ(i, x, y, z);
  }
  a.needsUpdate = true;
}

// ---------- player ----------
const player = { pos: new THREE.Vector3(0, 0, 6), vy: 0, yaw: 0, pitch: 0, health: 100, hunger: 100, stamina: 100, food: 2, torch: true, hurt: 0, grounded: true, kills: 0, max: 100, points: 0, perks: {}, boost: 0 };
const keys = {}, joy = { x: 0, y: 0 };
let firing = false, aiming = false, ads = 0, sprintToggle = false, lookDX = 0, lookDY = 0, stepT = 0, bob = 0;
function look(dx, dy, k) {
  k *= S.sense;
  player.yaw -= dx * k; player.pitch = THREE.MathUtils.clamp(player.pitch - dy * k, -1.35, 1.35);
  lookDX -= dx * k; lookDY -= dy * k;
}
function eat() {
  if (player.food <= 0) return toast('Yiyeceğin yok. İkmal sandığı bul.');
  if (player.hunger > 92 && player.health > player.max - 5) return toast('Tokluk zaten yüksek');
  player.food--; player.hunger = Math.min(100, player.hunger + 40); player.health = Math.min(player.max, player.health + 25); sfx.pickup(); toast('Konserve yedin');
}
function toggleTorch() { player.torch = !player.torch; torch.intensity = player.torch ? 90 : 0; sfx.empty(); }

// ---------- supplies ----------
const crateTex = canvasTexture(128, 128, c => {
  c.fillStyle = '#3f4a2c'; c.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 500; i++) { c.fillStyle = `hsla(75,25%,${rnd(10, 35)}%,.5)`; c.fillRect(rnd(0, 128), rnd(0, 128), rnd(2, 14), 2); }
  c.strokeStyle = '#1d2214'; c.lineWidth = 10; c.strokeRect(5, 5, 118, 118);
  c.fillStyle = '#d8d0a0'; c.font = 'bold 26px sans-serif'; c.textAlign = 'center'; c.fillText('İKMAL', 64, 62); c.font = 'bold 16px sans-serif'; c.fillText('5.45×39', 64, 88);
});
const crateMat = new THREE.MeshStandardMaterial({ map: crateTex, roughness: 0.8 });
const crates = [[8, -6], [OUTPOST.x + 2, OUTPOST.z + 2], [-36, -30], [30, 55], [-68, 48], [12, -85], [-90, -10], [85, 30], ...CABINS.map(c => [c.x, c.z])].map(([x, z]) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.55, 0.6), crateMat);
  m.position.set(x, height(x, z) + 0.28, z); m.rotation.y = rnd(0, 3); m.castShadow = m.receiveShadow = true; scene.add(m);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, color: 0x9dff8a, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }));
  glow.position.y = 0.55; glow.scale.setScalar(0.7); m.add(glow);
  return { m, taken: 0 };
});

// ---------- loot dropped by zombies ----------
const loot = [], lootGeo = new THREE.BoxGeometry(0.34, 0.2, 0.22);
const lootLabel = (text, color) => new THREE.MeshStandardMaterial({ roughness: 0.6, emissive: color, emissiveIntensity: 0.25, map: canvasTexture(64, 64, c => { c.fillStyle = color; c.fillRect(0, 0, 64, 64); c.strokeStyle = '#111'; c.lineWidth = 6; c.strokeRect(3, 3, 58, 58); c.fillStyle = '#111'; c.font = 'bold 18px sans-serif'; c.textAlign = 'center'; c.fillText(text, 32, 39); }) });
const LOOT = { ammo: lootLabel('MERMİ', '#b9962e'), food: lootLabel('GIDA', '#6d8f3a'), med: lootLabel('İLAÇ', '#c9c9c9') };
function dropLoot(p) {
  const r = rnd(); if (r > 0.6) return;
  const kind = r < 0.38 ? 'ammo' : r < 0.5 ? 'food' : 'med';
  const m = new THREE.Mesh(lootGeo, LOOT[kind]); m.position.set(p.x, height(p.x, p.z) + 0.25, p.z); m.castShadow = true; scene.add(m);
  loot.push({ m, kind, t: 45 });
}
function updateLoot(dt) {
  for (let i = loot.length - 1; i >= 0; i--) {
    const l = loot[i]; l.t -= dt; l.m.rotation.y += dt * 1.5;
    const near = Math.hypot(l.m.position.x - player.pos.x, l.m.position.z - player.pos.z) < 1.4;
    if (near) {
      if (l.kind === 'ammo') { weapon.reserve = Math.min(300, weapon.reserve + 30); toast('+30 mermi'); }
      else if (l.kind === 'food') { player.food++; toast('+1 konserve'); }
      else { player.health = Math.min(player.max, player.health + 30); toast('+30 sağlık'); }
      sfx.pickup();
    }
    if (near || l.t <= 0) { scene.remove(l.m); loot.splice(i, 1); }
  }
}

// ---------- power-ups ----------
const POWERS = { nuke: ['BOMBA', '#ff5a3c'], freeze: ['DONDUR', '#6fd6ff'], ammo: ['FULL MERMİ', '#ffd23c'], power: ['GÜÇ', '#c77bff'] };
const powers = [];
function dropPower(p) {
  const kind = Object.keys(POWERS)[Math.floor(rnd(0, 3.999))], [text, color] = POWERS[kind];
  const group = new THREE.Group(); group.position.set(p.x, floor(p.x, p.z) + 0.9, p.z);
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.28), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2.2) }));
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ depthWrite: false, fog: false, map: canvasTexture(256, 64, c => { c.font = '900 40px system-ui'; c.textAlign = 'center'; c.lineWidth = 8; c.strokeStyle = '#000b'; c.strokeText(text, 128, 46); c.fillStyle = color; c.fillText(text, 128, 46); }) }));
  label.position.y = 0.55; label.scale.set(1.6, 0.4, 1); group.add(gem, label); scene.add(group);
  powers.push({ group, gem, kind, t: 30 });
}
function takePower(kind) {
  if (kind === 'nuke') { const n = zombies.nuke(); player.kills += n; player.points += n * 60; player.hurt = 0.6; banner('BOMBA'); }
  else if (kind === 'freeze') { zombies.freeze(9); banner('ZOMBİLER DONDU'); }
  else if (kind === 'ammo') { weapon.reserve = 300; weapon.mag = weapon.size; banner('FULL MERMİ'); }
  else { player.boost = 15; banner('GÜÇ: 4× HASAR'); }
  sfx.pickup();
}
function updatePowers(dt) {
  player.boost = Math.max(0, player.boost - dt);
  if (player.boost > 0) weapon.mag = weapon.size;
  for (let i = powers.length - 1; i >= 0; i--) {
    const q = powers[i]; q.t -= dt; q.gem.rotation.y += dt * 2.5; q.group.visible = q.t > 6 || q.t % 0.4 > 0.15;
    const got = Math.hypot(q.group.position.x - player.pos.x, q.group.position.z - player.pos.z) < 1.5;
    if (got) takePower(q.kind);
    if (got || q.t <= 0) { scene.remove(q.group); powers.splice(i, 1); }
  }
}

// ---------- shop: points from hits and kills buy supplies and perks ----------
const SHOP = [
  ['ammo', 'Mermi (+90)', 500, () => { weapon.reserve = Math.min(300, weapon.reserve + 90); }],
  ['heal', 'Canı doldur', 400, () => { player.health = player.max; }],
  ['food', '2 konserve', 300, () => { player.food += 2; }],
  ['tank', 'Demir Beden: en fazla can 200', 2500, () => { player.max = 200; player.health = 200; }, true],
  ['hands', 'Hızlı El: şarjör %40 hızlı', 2000, () => {}, true],
  ['ap', 'Delici Mermi: 1,5× hasar', 3000, () => {}, true],
  ['legs', 'Koşucu: hızlı ve yorulmaz', 1800, () => {}, true],
];
function drawShop() {
  $('points-2').textContent = player.points;
  $('shop-list').replaceChildren(...SHOP.map(([id, name, cost, buy, perk]) => {
    const b = document.createElement('button'), owned = perk && player.perks[id];
    b.type = 'button'; b.textContent = owned ? `${name} ✓` : `${name} · ${cost} puan`; b.disabled = owned || player.points < cost;
    b.onclick = () => { player.points -= cost; if (perk) player.perks[id] = true; buy(); sfx.pickup(); drawShop(); };
    return b;
  }));
}
function openShop() {
  if (state !== 'playing') return;
  setState('shop'); drawShop(); $('shop').showModal();
}

// ---------- missions and waves ----------
const game = { wave: 0, queue: 0, spawnT: 0, breakT: 0, mission: 0, hold: 0, crates: 0, won: false, ambient: 8, bird: 5 };
const panelPos = () => world.panel.position;
const MISSIONS = [
  { text: () => 'Elektrik panosunu onar', at: panelPos },
  { text: () => `Dalgayı temizle (${zombies.alive + game.queue} zombi)` },
  { text: () => `İkmal sandığı topla ${game.crates}/3`, at: () => crates.filter(c => !c.taken).sort((a, b) => a.m.position.distanceTo(player.pos) - b.m.position.distanceTo(player.pos))[0]?.m.position },
  { text: () => 'Kulenin dibinden yardım çağır', at: () => world.towerPos },
  { text: () => `Kurtarma için 5. dalgayı atlat (dalga ${game.wave})` },
  { text: () => 'Kurtarıldın! Sonsuz mod: hayatta kal' },
];
function nextMission(n) { game.mission = n; toast('Görev: ' + MISSIONS[n].text()); }
function startWave() {
  game.wave++; game.spawnT = 0; game.marked = false;
  game.kind = game.wave % 10 === 0 ? 'boss' : game.wave % 5 === 0 ? 'crawl' : 'normal';
  game.queue = game.kind === 'boss' ? 7 + game.wave / 2 : game.kind === 'crawl' ? 8 + game.wave * 2 : 4 + game.wave * 3;
  game.boss = game.kind === 'boss';
  banner(game.kind === 'boss' ? `DALGA ${game.wave} · BOSS` : game.kind === 'crawl' ? `DALGA ${game.wave} · SÜRÜNENLER` : `DALGA ${game.wave}`);
}
function spawnOne(aware = true, minD = 32, maxD = 70) {
  for (let i = 0; i < 20; i++) {
    const a = rnd(0, 6.283), d = rnd(minD, maxD), x = player.pos.x + Math.cos(a) * d, z = player.pos.z + Math.sin(a) * d;
    if (Math.hypot(x, z) > WORLD_R - 5) continue;
    const tough = 1 + Math.max(0, game.wave - 1) * 0.08;
    if (game.boss) { game.boss = false; zombies.spawn('boss', SWAMP.x - 4, SWAMP.z, true, 1 + (game.wave / 10 - 1) * 0.6); toast('Boss bataklıktan geliyor'); return true; }
    const r = rnd();
    const type = game.kind === 'crawl' && r < 0.85 ? 'crawler' : game.wave > 2 && r < 0.1 ? 'brute' : r < Math.min(0.4, 0.08 + game.wave * 0.07) ? 'runner' : 'walker';
    zombies.spawn(type, x, z, aware, tough);
    return true;
  }
  return false;
}
function director(dt) {
  if (game.queue > 0 && zombies.alive < zombies.max && (game.spawnT -= dt) <= 0) { if (spawnOne()) game.queue--; game.spawnT = 0.9; }
  if (game.mission >= 1 && game.wave > 0 && game.queue === 0 && zombies.alive === 0) {
    if (game.breakT === 0) {
      game.breakT = 14; toast('Dalga temizlendi. Hazırlan.');
      if (game.mission === 1) nextMission(2);
      if (game.mission === 4 && game.wave >= 5) { nextMission(5); game.won = true; banner('KURTARILDIN'); }
    }
    if ((game.breakT -= dt) <= 0) { game.breakT = 0; startWave(); }
  }
  if (!game.marked && game.wave > 0 && game.queue === 0 && zombies.alive > 0 && zombies.alive <= 5) { game.marked = true; toast('Son zombiler radarda işaretlendi'); }
  if ((game.ambient -= dt) <= 0) { game.ambient = rnd(7, 16); sfx.groan(rnd(35, 70), rnd(-1, 1)); }
  if ((game.bird -= dt) <= 0) { game.bird = rnd(9, 25); sfx.bird(); }
}
function interact(dt) {
  let prompt = '';
  for (const c of crates) {
    if (c.taken && (c.taken -= dt) <= 0) { c.taken = 0; c.m.visible = true; }
    if (c.m.visible && c.m.position.distanceTo(player.pos) < 1.8) {
      c.m.visible = false; c.taken = 90; weapon.reserve = Math.min(300, weapon.reserve + 60); player.food++; game.crates++; sfx.pickup(); toast('+60 mermi, +1 konserve');
      if (game.mission === 2 && game.crates >= 3) nextMission(3);
    }
  }
  const at = game.mission === 0 ? panelPos() : game.mission === 3 ? world.towerPos : null;
  if (at && Math.hypot(at.x - player.pos.x, at.z - player.pos.z) < (game.mission === 0 ? 2.6 : 4)) {
    const holding = keys.KeyE || keys.use;
    game.hold = holding ? game.hold + dt : 0;
    prompt = game.mission === 0 ? 'Panoyu onar (E basılı tut)' : 'Telsizle çağrı yap (E basılı tut)';
    if (game.hold > 3) {
      game.hold = 0;
      if (game.mission === 0) { for (const l of world.lamps) { l.sprite.visible = true; l.light.intensity = 60; } banner('ELEKTRİK GELDİ'); zombies.hear(player.pos, 80); nextMission(1); if (!game.wave) startWave(); }
      else { nextMission(4); toast('“Kurtarma yolda. Dayan!”'); }
    }
  } else game.hold = 0;
  $('prompt').textContent = prompt; $('prompt').style.setProperty('--k', game.hold / 3);
  $('t-use').hidden = !prompt;
}

// ---------- combat ----------
const dir = new THREE.Vector3(), origin = new THREE.Vector3(), end = new THREE.Vector3();
function fire() {
  if (!weapon.fire()) return;
  camera.getWorldPosition(origin); camera.getWorldDirection(dir);
  const spread = (0.006 + weapon.kick * 0.012) * (aiming ? 0.3 : 1);
  dir.x += rnd(-spread, spread); dir.y += rnd(-spread, spread); dir.z += rnd(-spread, spread); dir.normalize();
  const wall = rayWorld(origin, dir, 110), hit = zombies.shoot(origin, dir, wall);
  end.copy(origin).addScaledVector(dir, hit ? hit.dist : wall);
  if (hit) {
    puff(hit.point, 0x5a0d0a, hit.head ? 7 : 4, 0.16, 1.2, 7);
    const killed = zombies.damage(hit, dir, (player.perks.ap ? 1.5 : 1) * (player.boost > 0 ? 4 : 1)); sfx.hit(); player.points += 10;
    $('hit').className = killed ? 'on kill' : 'on'; clearTimeout(fire.t); fire.t = setTimeout(() => { $('hit').className = ''; }, 120);
    if (killed) {
      player.kills++; player.points += hit.head ? 100 : 60; killFeed(hit.z.kind, hit.head, hit.head ? 100 : 60); dropLoot(hit.z.root.position);
      if (hit.z.type.hp > 1000) { player.points += 1000; dropPower(hit.z.root.position); } else if (rnd() < 0.07) dropPower(hit.z.root.position); if (hit.head) toast('Kafadan vuruş'); }
  } else if (wall < 110) puff(end, 0x8a7a60, 3, 0.2, 0.8, 2);
  const t = tracers[ti++ % tracers.length], from = new THREE.Vector3(0.17, -0.16, -1.2).applyMatrix4(camera.matrixWorld);
  t.m.position.lerpVectors(from, end, 0.5); t.m.scale.z = from.distanceTo(end); t.m.lookAt(end); t.m.visible = true; t.t = 0.045;
  player.pitch = Math.min(1.35, player.pitch + 0.008); player.yaw += rnd(-0.004, 0.004);
  zombies.hear(player.pos, 60);
}
/** red arc pointing at whoever hit you */
function showDamage(p) {
  const dx = p.x - player.pos.x, dz = p.z - player.pos.z, s = Math.sin(player.yaw), c = Math.cos(player.yaw);
  const el = $('dmgdir'); el.style.transform = `rotate(${Math.atan2(dx * c - dz * s, -(dx * s + dz * c))}rad)`;
  el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
}
const NAMES_Z = { walker: 'Yürüyen', runner: 'Koşucu', brute: 'İri', crawler: 'Sürünen', boss: 'BOSS' };
function killFeed(kind, head, points) {
  const row = document.createElement('div'); row.textContent = `AK-74M ${head ? '◎' : '▸'} ${NAMES_Z[kind]}  +${points}`; if (head) row.className = 'head';
  $('feed').prepend(row); while ($('feed').children.length > 4) $('feed').lastChild.remove();
  setTimeout(() => row.remove(), 3500);
}
function onHit(dmg, from) { if (from) showDamage(from); player.health -= dmg; player.hurt = 1; sfx.hurt(); if (S.vibrate) navigator.vibrate?.(60); }

function movePlayer(dt) {
  let x = joy.x + (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0), y = joy.y + (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
  const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
  const moving = l > 0.15;
  const running = moving && y > 0.4 && (keys.ShiftLeft || keys.ShiftRight || sprintToggle) && player.stamina > 1 && !firing && !aiming;
  player.stamina = THREE.MathUtils.clamp(player.stamina + (running ? (player.perks.legs ? -4 : -18) : 12) * dt, 0, 100);
  const wading = floor(player.pos.x, player.pos.z) < CREEK_Y - 0.1 && Math.abs(player.pos.x - creekX(player.pos.z)) < 5;
  const sp = (aiming ? 0.6 : 1) * (wading ? 0.65 : 1) * (running ? 6.4 : 3.6) * (player.perks.legs ? 1.18 : 1) * (player.hunger <= 0 ? 0.7 : 1) * dt, s = Math.sin(player.yaw), c = Math.cos(player.yaw);
  player.pos.x += (x * c - y * s) * sp; player.pos.z += (-x * s - y * c) * sp;
  collide(player.pos, 0.45);
  const ground = floor(player.pos.x, player.pos.z);
  if (keys.Space && player.grounded) { player.vy = 4.6; player.grounded = false; }
  if (!player.grounded) { player.vy -= 13 * dt; player.pos.y += player.vy * dt; if (player.pos.y <= ground) { player.pos.y = ground; player.grounded = true; sfx.step(true); } }
  else player.pos.y = ground;
  if (moving && player.grounded) { bob += dt * (running ? 13 : 8.5); if ((stepT += dt) > (running ? 0.3 : 0.46)) { stepT = 0; if (wading) { sfx.splash(); puff(end.set(player.pos.x, CREEK_Y, player.pos.z), 0xbfd0d6, 3, 0.18, 0.9, 8); } else sfx.step(running); } }
  player.hunger = Math.max(0, player.hunger - dt * (running ? 0.32 : 0.18));
  if (player.hunger <= 0) player.health -= dt * 1.2;
  else if (player.hunger > 60 && player.health < player.max && player.hurt < 0.01) player.health = Math.min(player.max, player.health + dt * 0.8);
  player.hurt = Math.max(0, player.hurt - dt * 1.3);
  camera.position.set(player.pos.x, player.pos.y + 1.68 + (moving && player.grounded ? Math.sin(bob) * (running ? 0.07 : 0.035) : Math.sin(uTime.value * 1.6) * 0.006), player.pos.z);
  camera.rotation.set(player.pitch + weapon.kick * 0.012, player.yaw, player.hurt * 0.03 * Math.sin(uTime.value * 30));
  return { moving, running };
}

// ---------- HUD ----------
let toastT, bannerT;
function toast(s) { $('toast').textContent = s; $('toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('on'), 2600); }
function banner(s) { $('banner').textContent = s; $('banner').classList.add('on'); clearTimeout(bannerT); bannerT = setTimeout(() => $('banner').classList.remove('on'), 2400); }
const radar = $('radar').getContext('2d'), compass = $('compass').getContext('2d');
let hudT = 0;
const NAMES = { 0: 'K', 45: 'KD', 90: 'D', 135: 'GD', 180: 'G', 225: 'GB', 270: 'B', 315: 'KB' };
function hud(dt) {
  if ((hudT -= dt) > 0) return; hudT = 0.06;
  for (const k of ['health', 'hunger', 'stamina']) $(k).style.setProperty('--v', Math.max(0, player[k]) / (k === 'health' ? player.max : 100));
  $('hp').textContent = Math.max(0, Math.round(player.health)); $('hg').textContent = Math.round(player.hunger);
  $('stamina').hidden = player.stamina > 99;
  $('mag').textContent = weapon.mag; $('reserve').textContent = weapon.reserve; $('clipbar').style.setProperty('--v', weapon.mag / weapon.size);
  $('ammostate').textContent = weapon.reloading ? 'Şarjör değiştiriliyor' : weapon.mag === 0 && !weapon.reserve ? 'Mermi bitti' : '';
  $('food').textContent = player.food;
  $('points').textContent = player.points + (player.boost > 0 ? ` · GÜÇ ${Math.ceil(player.boost)}` : '') + (zombies.frozen > 0 ? ` · BUZ ${Math.ceil(zombies.frozen)}` : '');
  $('wave').textContent = `DALGA ${game.wave} · KALAN ${zombies.alive + game.queue} · ☠ ${player.kills}`;
  $('mission').textContent = MISSIONS[game.mission].text();
  const heading = ((-player.yaw * 180 / Math.PI) % 360 + 360) % 360;
  $('coords').textContent = `X ${Math.round(player.pos.x)} · Z ${Math.round(player.pos.z)}`;
  const t = world.sky.clockText(); $('clock').textContent = `${world.sky.night > 0.5 ? '☾' : '☀'} ${t}`;
  $('camp').textContent = `KAMP ${Math.round(Math.hypot(player.pos.x, player.pos.z))} m`;
  // radar: turns with the player
  const R = 132, RANGE = 45, s = Math.sin(player.yaw), c = Math.cos(player.yaw), target = MISSIONS[game.mission].at?.();
  radar.clearRect(0, 0, 264, 264);
  const bg = radar.createRadialGradient(R, R, 0, R, R, 126); bg.addColorStop(0, '#1d5a2c'); bg.addColorStop(1, '#07200f');
  radar.fillStyle = bg; radar.beginPath(); radar.arc(R, R, 126, 0, 7); radar.fill();
  radar.fillStyle = '#5dff8a2e'; radar.beginPath(); radar.moveTo(R, R); radar.arc(R, R, 124, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55); radar.fill();
  radar.strokeStyle = '#8affa838'; radar.lineWidth = 2;
  for (const r of [42, 84]) { radar.beginPath(); radar.arc(R, R, r, 0, 7); radar.stroke(); }
  radar.beginPath(); radar.moveTo(R, 8); radar.lineTo(R, 256); radar.moveTo(8, R); radar.lineTo(256, R); radar.stroke();
  radar.strokeStyle = '#c9ccd0'; radar.lineWidth = 8; radar.beginPath(); radar.arc(R, R, 127, 0, 7); radar.stroke();
  radar.font = '800 25px system-ui'; radar.textAlign = 'center'; radar.textBaseline = 'middle';
  for (const [name, a] of [['K', 0], ['D', 90], ['G', 180], ['B', 270]]) {
    const r = (a - heading) * Math.PI / 180; radar.fillStyle = name === 'K' ? '#ff4a40' : '#fff'; radar.fillText(name, R + Math.sin(r) * 103, R - Math.cos(r) * 103);
  }
  const dot = (x, z, color, size, edge) => {
    const dx = x - player.pos.x, dz = z - player.pos.z;
    let u = (dx * c - dz * s) / RANGE * 118, v = (dx * s + dz * c) / RANGE * 118;
    const d = Math.hypot(u, v); if (d > 114) { if (!edge) return; u *= 114 / d; v *= 114 / d; }
    radar.fillStyle = color; radar.beginPath(); radar.arc(R + u, R + v, size, 0, 7); radar.fill();
  };
  for (const k of crates) if (k.m.visible) dot(k.m.position.x, k.m.position.z, '#8fe36a', 5);
  for (const l of loot) dot(l.m.position.x, l.m.position.z, '#6ad0ff', 4);
  for (const z of zombies.list) if (z.hp > 0) dot(z.root.position.x, z.root.position.z, z.state === 'idle' || z.state === 'wander' ? '#d8b23c' : '#ff3a30', game.marked ? 9 : 7, game.marked);
  for (const q of powers) dot(q.group.position.x, q.group.position.z, '#e79bff', 8, true);
  if (target) dot(target.x, target.z, '#ffd23c', 9, true);
  radar.fillStyle = '#fff'; radar.beginPath(); radar.moveTo(R, R - 15); radar.lineTo(R + 11, R + 12); radar.lineTo(R, R + 6); radar.lineTo(R - 11, R + 12); radar.fill();
  // compass tape
  const W = 900, PX = 6;
  compass.clearRect(0, 0, W, 78); compass.textAlign = 'center'; compass.textBaseline = 'middle';
  for (let a = Math.floor((heading - 75) / 5) * 5; a <= heading + 75; a += 5) {
    const x = W / 2 + (a - heading) * PX, n = ((a % 360) + 360) % 360, major = n % 45 === 0;
    compass.globalAlpha = 1 - Math.pow(Math.abs(x - W / 2) / (W / 2), 4);
    compass.fillStyle = '#fff';
    compass.fillRect(x - (major ? 2 : 1), major ? 48 : n % 15 === 0 ? 56 : 64, major ? 4 : 2, major ? 28 : n % 15 === 0 ? 18 : 8);
    if (major) { compass.font = '800 30px system-ui'; compass.fillText(NAMES[n], x, 27); }
    else if (n % 15 === 0) { compass.font = '600 17px system-ui'; compass.fillStyle = '#b8bcc2'; compass.fillText(n, x, 34); }
  }
  compass.globalAlpha = 1; compass.fillStyle = '#ffd23c'; compass.fillRect(W / 2 - 2, 2, 4, 14);
  if (target) {
    const bearing = Math.atan2(target.x - player.pos.x, -(target.z - player.pos.z)) * 180 / Math.PI;
    const off = ((bearing - heading + 900) % 360) - 180, x = THREE.MathUtils.clamp(W / 2 + off * PX, 14, W - 14);
    compass.beginPath(); compass.moveTo(x, 16); compass.lineTo(x - 11, 2); compass.lineTo(x + 11, 2); compass.fill();
  }
}

// ---------- states ----------
function setState(s) {
  state = s;
  document.body.dataset.state = s;
  pauseAudio(s === 'paused');
  if (s !== 'playing') { aiming = false; $('t-aim').classList.remove('on'); firing = false; keys.use = false; joy.x = joy.y = 0; for (const k in keys) keys[k] = false; if (document.pointerLockElement) document.exitPointerLock(); }
}
function lock() { if (!MOBILE && state === 'playing') try { renderer.domElement.requestPointerLock()?.catch?.(() => {}); } catch { /* drag to look still works */ } }
function play() {
  startAudio();
  if (state === 'dead') restart();
  setState('playing'); lock();
  if (MOBILE && !document.fullscreenElement) document.documentElement.requestFullscreen?.()?.then?.(() => screen.orientation?.lock?.('landscape')?.catch?.(() => {}))?.catch?.(() => {});
}
function restart() {
  zombies.clear(); weapon.reset(); for (const l of loot) scene.remove(l.m); loot.length = 0;
  for (const q of powers) scene.remove(q.group); powers.length = 0;
  Object.assign(player, { max: 100, points: 0, perks: {}, boost: 0 });
  Object.assign(player, { vy: 0, yaw: 0, pitch: 0, health: 100, hunger: 100, stamina: 100, food: 2, hurt: 0, kills: 0 }); player.pos.set(0, 0, 6);
  Object.assign(game, { wave: 0, queue: 0, breakT: 0, mission: 0, hold: 0, crates: 0, won: false });
  for (const c of crates) { c.taken = 0; c.m.visible = true; }
  for (const l of world.lamps) { l.sprite.visible = false; l.light.intensity = 0; }
  seedZombies();
}
function seedZombies() {
  for (const [x, z] of [[-34, -52], [44, -40], [OUTPOST.x - 5, OUTPOST.z + 3], [OUTPOST.x + 4, OUTPOST.z + 8], [-60, 14], [6, 70]]) zombies.spawn('walker', x, z, false);
}
function die() {
  setState('dead');
  // share progress with the LasZ lobby's Battle Pass
  try { const P = JSON.parse(localStorage.getItem('lasz.profile.v1')); if (P) { P.xp += player.kills * 20; localStorage.setItem('lasz.profile.v1', JSON.stringify(P)); } } catch { /* storage blocked */ }
  $('dead-info').textContent = `${game.wave}. dalga · ${player.kills} zombi · +${player.kills * 20} XP`;
}

// ---------- input ----------
addEventListener('keydown', e => {
  keys[e.code] = true;
  if (state !== 'playing') return;
  if (e.code === 'Space') e.preventDefault();
  if (e.repeat) return;
  if (e.code === 'KeyR') weapon.reload();
  if (e.code === 'KeyF') toggleTorch();
  if (e.code === 'KeyQ') eat();
  if (e.code === 'KeyB') openShop();
  if (e.code === 'Escape') setState('paused');
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('mousedown', e => {
  if (MOBILE || state !== 'playing' || e.target.closest('button,a')) return;
  if (e.button === 2) { aiming = true; return; }
  if (e.button !== 0) return;
  firing = true; if (!document.pointerLockElement) lock();
});
addEventListener('mouseup', e => { if (e.button === 2) aiming = false; else firing = false; });
addEventListener('mousemove', e => { if (state === 'playing' && (document.pointerLockElement || firing) && !MOBILE && Math.abs(e.movementX) < 300) look(e.movementX, e.movementY, 0.0022); });
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && state === 'playing' && !MOBILE) setState('paused'); });
document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'playing') setState('paused'); });
addEventListener('contextmenu', e => e.preventDefault());

const touches = new Map();
$('touch').addEventListener('pointerdown', e => {
  if (state !== 'playing') return;
  e.preventDefault();
  const b = e.target.closest('button'), id = b?.id;
  if (id === 't-reload') return weapon.reload();
  if (id === 't-aim') { aiming = !aiming; b.classList.toggle('on', aiming); return; }
  if (id === 't-light') return toggleTorch();
  if (id === 't-eat') return eat();
  if (id === 't-shop') return openShop();
  if (id === 't-run') { sprintToggle = !sprintToggle; b.classList.toggle('on', sprintToggle); return; }
  if (id === 't-jump') { keys.Space = true; setTimeout(() => { keys.Space = false; }, 120); return; }
  const role = id === 't-fire' ? 'fire' : id === 't-use' ? 'use' : e.clientX < innerWidth * 0.42 ? 'move' : 'look';
  if (role === 'fire') firing = true;
  if (role === 'use') keys.use = true;
  // the stick has a fixed home; touches elsewhere on the left use their own starting point
  const r = $('stick').getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, onStick = Math.hypot(e.clientX - cx, e.clientY - cy) < r.width * 0.8;
  touches.set(e.pointerId, { role, x: e.clientX, y: e.clientY, ox: role === 'move' && onStick ? cx : e.clientX, oy: role === 'move' && onStick ? cy : e.clientY });
  try { $('touch').setPointerCapture(e.pointerId); } catch { /* synthetic event */ }
});
$('touch').addEventListener('pointermove', e => {
  const t = touches.get(e.pointerId); if (!t) return;
  const dx = e.clientX - t.x, dy = e.clientY - t.y; t.x = e.clientX; t.y = e.clientY;
  if (t.role === 'look' || t.role === 'fire') look(dx, dy, 0.0055);
  if (t.role === 'move') {
    let x = (e.clientX - t.ox) / 55, y = (e.clientY - t.oy) / 55; const l = Math.max(1, Math.hypot(x, y)); x /= l; y /= l;
    joy.x = x; joy.y = -y; $('stick').firstElementChild.style.transform = `translate(${x * 40}px,${y * 40}px)`;
  }
});
function release(e) {
  const t = touches.get(e.pointerId); if (!t) return; touches.delete(e.pointerId);
  if (t.role === 'fire') firing = false;
  if (t.role === 'use') keys.use = false;
  if (t.role === 'move') { joy.x = joy.y = 0; $('stick').firstElementChild.style.transform = ''; }
}
$('touch').addEventListener('pointerup', release); $('touch').addEventListener('pointercancel', release);
for (const [id, kind, list] of [['opt-time', 'time', TIMES], ['opt-weather', 'weather', WEATHERS]]) for (const [value, label] of list) {
  for (const box of [$(id), $(id + '-2')]) {
    const b = document.createElement('button'); b.textContent = label; b.dataset.kind = kind; b.dataset.value = value;
    b.onclick = () => { world.sky.set(kind, value); document.querySelectorAll(`[data-kind=${kind}]`).forEach(o => o.classList.toggle('on', o.dataset.value === value)); if (state === 'paused') { tick(0.001); draw(); } };
    b.classList.toggle('on', value === list[0][0]); box.append(b);
  }
}
$('start').onclick = play; $('resume').onclick = play; $('again').onclick = play;
$('pause').onclick = $('more').onclick = () => setState('paused');
$('shop').addEventListener('close', () => { if (state === 'shop') { setState('playing'); lock(); } });
initHudEdit(setState);
$('credits-btn').onclick = () => $('credits').showModal();

// ---------- settings ----------
const FAR = Q.far;
function applySettings() {
  renderer.bright = S.bright; post.fx = S.fx; Q.far = FAR * S.view; setVolume(S.volume);
  for (const o of scene.children) {
    if (o.isDirectionalLight) o.castShadow = S.shadows;
    if (o.name === 'grass') { o.userData.full ??= o.count; o.count = Math.round(o.userData.full * S.grass); }
  }
  torch.castShadow = S.shadows && Q.torchShadow;
  $('fps').hidden = !S.fps;
  if (!S.auto) scale = 1;
  resize();
  if (state === 'paused') { tick(0.001); draw(); }
}
let frames = 0, fpsFrom = performance.now();

// ---------- loop ----------
let last = performance.now(), slow = 0, fast = 0, menuT = 0;
function tick(dt) {
  uTime.value += dt;
  if (state === 'playing') {
    const m = movePlayer(dt);
    if (firing) fire();
    ads += ((aiming && !weapon.reloading ? 1 : 0) - ads) * Math.min(1, dt * 12);
    camera.fov = baseFov - ads * 24; camera.updateProjectionMatrix();
    weapon.update(dt, m.moving, m.running, lookDX, lookDY, ads); lookDX = lookDY = 0;
    director(dt); interact(dt); updateLoot(dt); updatePowers(dt);
    weapon.haste = player.perks.hands ? 1.66 : 1;
    zombies.update(dt, player, camera, onHit);
    effects(dt); hud(dt);
    if (player.health <= 0) die();
  } else if (state === 'menu') {
    menuT += dt;
    camera.position.set(Math.sin(menuT * 0.05) * 9, 3.2, 20 + Math.cos(menuT * 0.07) * 3); camera.rotation.set(0.04, 0.55 + Math.sin(menuT * 0.04) * 0.25, 0);
    zombies.update(dt, { pos: camera.position.clone().setY(-100), torch: false }, camera, () => {});
  } else if (state === 'dead') { camera.position.y = Math.max(height(player.pos.x, player.pos.z) + 0.3, camera.position.y - dt * 1.5); camera.rotation.z = Math.min(0.5, camera.rotation.z + dt * 0.6); zombies.update(dt, player, camera, () => {}); }
  atmosphere(dt);
  camera.updateMatrixWorld();
  world.update(camera.position, dt, camera);
  setRain(world.sky.rain);
  post.hurt.value = Math.max(player.hurt, player.health < 30 ? 0.35 : 0);
}
function draw() {
  post.render(scene, camera);
  if (state === 'playing') { renderer.clearDepth(); renderer.render(weapon.scene, weapon.camera); }
}
function frame(now) {
  requestAnimationFrame(frame);
  const raw = (now - last) / 1000; last = now;
  if (state === 'paused' || state === 'shop' || state === 'hudedit' || document.hidden) return;
  tick(Math.min(raw, 0.05)); draw();
  if (++frames && now - fpsFrom > 500) { $('fps').textContent = `${Math.round(frames * 1000 / (now - fpsFrom))} FPS`; frames = 0; fpsFrom = now; }
  // dynamic resolution keeps weak phones smooth
  if (raw > 1 / 36) { slow += raw; fast = 0; } else if (raw < 1 / 55) { fast += raw; slow = 0; }
  if (!S.auto) return;
  if (slow > 2 && scale > 0.55) { scale -= 0.15; slow = 0; resize(); }
  if (fast > 6 && scale < 1) { scale += 0.15; fast = 0; resize(); }
}

async function boot() {
  const step = s => { $('loadtext').textContent = s + ' yükleniyor…'; };
  try {
    resize();
    world = await buildWorld(scene, renderer, step);
    step('Silah'); weapon = await createWeapon(scene.environment);
    step('Zombiler'); zombies = await createZombies(scene);
    resize(); seedZombies(); weapon.draw(); initSettings(applySettings);
    setState('menu');
    requestAnimationFrame(frame);
    if (new URLSearchParams(location.search).has('test')) window.__t = { S, scene, renderer, takePower, dropPower, openShop, powers, player, game, zombies, weapon, world, camera, play, fire, spawnOne, draw, tick, setState, startWave, get state() { return state; } };
  } catch (err) {
    console.error(err); $('loadtext').textContent = 'Yüklenemedi: ' + err.message + ' — sayfayı yenile.';
  }
}
boot();
