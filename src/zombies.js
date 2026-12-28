// Survival layer: first-person rifle, zombies that see and hear, night fog. No external assets.
import * as THREE from 'three';
import { SEA_Y } from './config.js';
import { groundHeight } from './terrain.js';
import { A } from './audio.js';
import { createNav } from './nav.js';

const HEAR = { run: 18, walk: 9, crouch: 3, shot: 40 }, SIGHT = 22, CONE = Math.cos(1.05), MAG = 12, COUNT = 8;

export function createZombies(world){
  const { scene, camera, player, input, ui, root } = world;
  const nav = createNav(world);
  const skin = new THREE.MeshStandardMaterial({ color: 0x6f8262, roughness: 0.9 }), cloth = new THREE.MeshStandardMaterial({ color: 0x33302b, roughness: 1 });
  const eye = new THREE.MeshBasicMaterial({ color: 0xff3b20 }), metal = new THREE.MeshStandardMaterial({ color: 0x25272a, roughness: 0.45, metalness: 0.7 });
  const box = (parent, mat, w, h, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
  const limb = (g, mat, w, h, x, y) => { const p = new THREE.Group(); p.position.set(x, y, 0); box(p, mat, w, h, w, 0, -h/2, 0); g.add(p); return p; };

  const gun = new THREE.Group(); box(gun, metal, 0.05, 0.07, 0.45, 0, 0, 0); box(gun, metal, 0.045, 0.14, 0.07, 0, -0.09, 0.12);
  const flash = new THREE.PointLight(0xffc070, 0, 14); flash.position.z = -0.3; gun.add(flash);
  gun.position.set(0.17, -0.15, -0.4); camera.add(gun); scene.add(camera);

  const list = Array.from({ length: COUNT }, () => {
    const g = new THREE.Group();
    box(g, cloth, 0.5, 0.65, 0.28, 0, 1.15, 0); box(g, skin, 0.3, 0.32, 0.3, 0, 1.66, 0);
    box(g, eye, 0.05, 0.03, 0.01, -0.07, 1.7, 0.155); box(g, eye, 0.05, 0.03, 0.01, 0.07, 1.7, 0.155);
    const parts = [limb(g, cloth, 0.18, 0.82, -0.13, 0.82), limb(g, cloth, 0.18, 0.82, 0.13, 0.82), limb(g, skin, 0.13, 0.65, -0.33, 1.42), limb(g, skin, 0.13, 0.65, 0.33, 1.42)];
    scene.add(g); return { g, parts };
  });

  const hud = document.createElement('div');
  hud.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:2;color:#fff;font:600 16px system-ui;text-shadow:0 1px 3px #000;display:none';
  hud.innerHTML = '<span style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%)">+</span><span style="position:absolute;left:50%;top:12%;transform:translateX(-50%)"></span>';
  const info = hud.lastChild;
  const button = (text, bottom, run) => { const b = document.createElement('button'); b.textContent = text; b.style.cssText = `position:absolute;right:16px;bottom:${bottom}px;width:72px;height:56px;border-radius:12px;border:1px solid #fff6;background:#0009;color:#fff;pointer-events:auto`; b.addEventListener('pointerdown', e => { e.preventDefault(); run(); }); if(matchMedia('(pointer:coarse)').matches) hud.append(b); };
  root.append(hud);

  let hp = 100, ammo = MAG, reload = 0, cool = 0, kills = 0, noise = 0, started = false, step = 0;
  const dir = new THREE.Vector3(), to = new THREE.Vector3();

  function spawn(z){
    let x = player.x, p = player.z;
    for(let i = 0; i < 40; i++){ const a = Math.random()*6.283, r = 26 + Math.random()*20; x = player.x + Math.cos(a)*r; p = player.z + Math.sin(a)*r; if(groundHeight(x, p) > SEA_Y + 0.3 && !nav.blocked(x, p)) break; }
    Object.assign(z, { hp: 3, dead: 0, atk: 1, mem: 0, tx: x, tz: p, wait: 0, think: Math.random()*0.2, path: [], face: Math.random()*6.283 });
    z.g.position.set(x, groundHeight(x, p), p); z.g.rotation.set(0, z.face, 0); z.g.visible = true;
  }
  function bang(){
    const ac = A.ac; if(!ac) return;
    const n = ac.createBuffer(1, ac.sampleRate*0.18, ac.sampleRate), d = n.getChannelData(0);
    for(let i = 0; i < d.length; i++) d[i] = (Math.random()*2 - 1)*Math.exp(-i/(d.length*0.18));
    const s = ac.createBufferSource(), v = ac.createGain(); v.gain.value = 0.35; s.buffer = n; s.connect(v).connect(ac.destination); s.start();
  }
  const reloadGun = () => { if(!reload && ammo < MAG) reload = 1.4; };
  function shoot(){
    if(!world.entered || world.frozen || player.carrying || cool > 0 || reload) return;
    if(!ammo) return reloadGun();
    ammo--; cool = 0.28; noise = HEAR.shot; flash.intensity = 30; gun.position.z = -0.33; bang();
    camera.getWorldDirection(dir);
    let best = null, bestT = 60, head = false;
    for(const z of list){
      if(z.dead) continue;
      for(const [h, r] of [[1.68, 0.22], [1.15, 0.38], [0.6, 0.3]]){
        to.copy(z.g.position); to.y += h; to.sub(camera.position);
        const t = to.dot(dir);
        if(t > 0 && t < bestT && to.lengthSq() - t*t < r*r && nav.sees(camera.position.x, camera.position.z, z.g.position.x, z.g.position.z)){ best = z; bestT = t; head = h > 1.5; }
      }
    }
    if(!best) return;
    best.hp -= head ? 3 : 1; best.mem = 8; best.tx = player.x; best.tz = player.z;
    if(best.hp <= 0){ best.dead = 6; kills++; }
  }
  input.on('throw', shoot);
  addEventListener('keydown', e => { if(e.code === 'KeyR' && world.entered) reloadGun(); });
  button('ATEŞ', 190, shoot); button('DOLDUR', 260, reloadGun);

  function begin(){
    started = true; player.firstPerson = true;
    world.cycle = false; world.clock24.hour = 22.5; world.weatherKey = 'fog'; world.snapWeather?.();
    list.forEach(spawn);
    ui.toast('Prolog: Kamp. Gece çöktü, sessiz ol ve hayatta kal.');
  }

  function update(dt){
    hud.style.display = world.entered ? 'block' : 'none'; gun.visible = world.entered && player.firstPerson;
    if(!world.entered) return;
    if(!started) begin();
    cool = Math.max(0, cool - dt); flash.intensity *= Math.exp(-dt*25); gun.position.z += (-0.4 - gun.position.z)*Math.min(1, dt*12);
    if(reload && (reload -= dt) <= 0){ reload = 0; ammo = MAG; }
    gun.rotation.x = reload ? -0.7 : 0;
    const loud = player.speed < 0.3 ? 0 : player.crouching ? HEAR.crouch : player.sprinting ? HEAR.run : HEAR.walk;
    const hear = Math.max(loud, noise); noise = 0;
    step += dt;
    for(const z of list){
      const g = z.g;
      if(z.dead){ z.dead -= dt; g.rotation.x = Math.max(-1.55, g.rotation.x - dt*4); if(z.dead <= 0){ z.dead = 0; spawn(z); } continue; }
      const dx = player.x - g.position.x, dz = player.z - g.position.z, d = Math.hypot(dx, dz) || 1;
      // senses and routing run a few times a second, less often far away
      if((z.think -= dt) <= 0){
        const every = d > 40 ? 0.7 : d > 20 ? 0.3 : 0.12;
        z.think = every;
        const seen = d < SIGHT*(player.crouching ? 0.55 : 1) && (d < 1.5 || (dx*Math.sin(z.face) + dz*Math.cos(z.face))/d > CONE) && nav.sees(g.position.x, g.position.z, player.x, player.z);
        if(seen){ z.mem = 8; z.tx = player.x; z.tz = player.z; }
        if(!z.mem && (z.wait -= every) <= 0){ z.wait = 3 + Math.random()*5; z.tx = g.position.x + Math.random()*12 - 6; z.tz = g.position.z + Math.random()*12 - 6; }
        if(nav.walkable(g.position.x, g.position.z, z.tx, z.tz)) z.path = [{ x: z.tx, z: z.tz }];
        else if((z.repath = (z.repath || 0) - every) <= 0 || !z.path.length){ z.repath = 0.8; z.path = nav.path(g.position.x, g.position.z, z.tx, z.tz); }
      }
      if(d < hear){ z.mem = 8; z.tx = player.x; z.tz = player.z; z.think = Math.min(z.think, 0.05); z.repath = 0; }
      const before = z.mem; z.mem = Math.max(0, z.mem - dt);
      // reached the last known spot: look around there
      if(before && Math.hypot(z.tx - g.position.x, z.tz - g.position.z) < 1.2 && d > 2){ z.face += dt*2; }
      let wp = z.path[0];
      while(wp && Math.hypot(wp.x - g.position.x, wp.z - g.position.z) < 0.4){ z.path.shift(); wp = z.path[0]; }
      const mx = wp ? wp.x - g.position.x : 0, mz = wp ? wp.z - g.position.z : 0, m = Math.hypot(mx, mz);
      const speed = m > 0.05 && d > 0.9 ? (z.mem ? 2.3 : 0.6) : 0;
      let vx = speed ? mx/m*speed : 0, vz = speed ? mz/m*speed : 0;
      for(const o of list){                       // keep apart from each other and the player
        if(o === z || o.dead) continue;
        const ox = g.position.x - o.g.position.x, oz = g.position.z - o.g.position.z, q = ox*ox + oz*oz;
        if(q < 0.64 && q > 1e-6){ const l = Math.sqrt(q), f = (0.8 - l)*3/l; vx += ox*f; vz += oz*f; }
      }
      if(d < 0.7){ vx -= dx/d*1.5; vz -= dz/d*1.5; }
      if(vx || vz){
        const px = g.position.x, pz = g.position.z, nx = px + vx*dt, nz = pz + vz*dt;
        if(!nav.blocked(nx, nz)) g.position.set(nx, groundHeight(nx, nz), nz);
        else if(!nav.blocked(nx, pz)) g.position.set(nx, groundHeight(nx, pz), pz);
        else if(!nav.blocked(px, nz)) g.position.set(px, groundHeight(px, nz), nz);
        else z.path = [];
        if(speed) z.face = Math.atan2(mx, mz);
      }
      g.rotation.y = z.face;
      const swing = Math.sin(step*(z.mem ? 7 : 3))*(speed ? 0.6 : 0.05);
      z.parts[0].rotation.x = swing; z.parts[1].rotation.x = -swing;
      z.parts[2].rotation.x = (z.mem ? -1.45 : -0.2) + swing*0.3; z.parts[3].rotation.x = (z.mem ? -1.45 : -0.2) - swing*0.3;
      z.atk -= dt;
      if(d < 1.15 && z.atk <= 0 && nav.sees(g.position.x, g.position.z, player.x, player.z)){ z.atk = 1.2; hp -= 12; }
    }
    if(hp <= 0){ ui.toast(`Öldün. ${kills} zombi indirdin.`); world.respawn(); hp = 100; ammo = MAG; reload = 0; kills = 0; list.forEach(spawn); }
    info.textContent = `Can ${hp}  •  Mermi ${reload ? '...' : ammo}/${MAG}  •  Leş ${kills}`;
  }
  return { update, shoot, list, nav, stats: () => ({ hp, ammo, kills }) };
}
