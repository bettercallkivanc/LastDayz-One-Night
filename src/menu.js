// Main menu over the live 3D scene: ruins, fog, distant figures, ambient sound. Layout idea: HTML screen over the canvas, as in GDezGH/First-Gun-Game (MIT).
import * as THREE from 'three';
import { CAMP } from './config.js';
import { groundHeight } from './terrain.js';
import { A, startAudio } from './audio.js';
import './menu.css';

const $ = id => document.getElementById(id);

export function createMenu(){
  const title = $('title');
  title.className = 'title zm';
  title.innerHTML = `<div class="load"><div class="bar"><i id="bar"></i></div><span id="step" role="status">Hazırlanıyor</span></div>
    <nav class="zm-nav" aria-label="Ana menü"><h1>LASTZ<small>ONE NIGHT</small></h1>
    <button type="button" id="enter">OYUNA BAŞLA</button><button type="button" id="zm-survival">HAYATTA KALMA · ZOMBİ</button><button type="button" id="title-settings">AYARLAR</button><button type="button" id="zm-credits">CREDITS</button><button type="button" id="zm-exit">OYUNDAN ÇIK</button>
    <p id="zm-note" role="status"></p></nav>`;
  $('zm-survival').addEventListener('click', () => { location.href = './survival/index.html'; });
  $('zm-credits').addEventListener('click', () => { location.href = './credits.html'; });
  $('zm-exit').addEventListener('click', () => { window.close(); $('zm-note').textContent = 'Tarayıcı buna izin vermiyor, sekmeyi kapatabilirsin.'; });

  let world = null, played = false, groanAt = 5, last = 0;
  const set = new THREE.Group(), figures = [], vines = [];

  function groan(){
    const ac = A.ac; if(!ac || ac.state !== 'running') return;
    const o = ac.createOscillator(), f = ac.createBiquadFilter(), v = ac.createGain(), t = ac.currentTime;
    o.type = 'sawtooth'; o.frequency.setValueAtTime(70 + Math.random()*40, t); o.frequency.linearRampToValueAtTime(48, t + 1.6);
    f.type = 'lowpass'; f.frequency.value = 320; v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(0.07, t + 0.4); v.gain.linearRampToValueAtTime(0, t + 1.8);
    o.connect(f).connect(v).connect(ac.destination); o.start(t); o.stop(t + 1.9);
  }
  // browsers allow sound only after a touch or a key
  const wake = () => { if(!world) return; startAudio(); A.ac?.resume?.(); };
  title.addEventListener('pointerdown', wake); title.addEventListener('keydown', wake);

  function build(){
    const stone = new THREE.MeshStandardMaterial({ color: 0x4c4d48, roughness: 1 }), leaf = new THREE.MeshStandardMaterial({ color: 0x24351f, roughness: 1, side: THREE.DoubleSide }), dark = new THREE.MeshStandardMaterial({ color: 0x0c0e0d, roughness: 1 });
    const fx = Math.cos(2.2 + Math.PI), fz = Math.sin(2.2 + Math.PI);      // view direction of the menu camera
    const at = (ahead, side) => { const x = CAMP.x + fx*ahead - fz*side, z = CAMP.z + fz*ahead + fx*side; return new THREE.Vector3(x, groundHeight(x, z), z); };
    const box = (p, m, w, h, d, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = true; p.add(b); return b; };
    for(const [ahead, side, s] of [[13, 6, 1], [19, -1, 0.8], [22, 12, 1.2]]){       // broken house fronts
      const house = new THREE.Group(); house.position.copy(at(ahead, side)); house.rotation.y = Math.atan2(-fx, -fz); house.scale.setScalar(s);
      [[-2.2, 3.8], [-0.8, 1], [0.6, 3], [2.1, 2.2]].forEach(([x, h]) => box(house, stone, 0.8, h, 0.4, x, h/2, 0));
      box(house, stone, 2.4, 0.5, 0.4, -1.4, 2.9, 0).rotation.z = 0.05; box(house, dark, 5.2, 0.25, 0.5, 0, 0.12, 0);
      for(let i = 0; i < 14; i++){ const v = new THREE.Mesh(new THREE.PlaneGeometry(0.35, 0.5 + Math.random()), leaf); v.position.set((i % 2 ? -2.2 : 0.6) + Math.random()*0.7 - 0.35, 0.6 + Math.random()*2.4, 0.23); house.add(v); vines.push(v); }
      set.add(house);
    }
    for(let i = 0; i < 4; i++){
      const g = new THREE.Group(); box(g, dark, 0.45, 0.8, 0.25, 0, 1.15, 0); box(g, dark, 0.28, 0.3, 0.28, 0.05, 1.7, 0);
      const legs = [-0.12, 0.12].map(x => { const l = new THREE.Group(); l.position.set(x, 0.75, 0); box(l, dark, 0.15, 0.75, 0.15, 0, -0.37, 0); g.add(l); return l; });
      set.add(g); figures.push({ g, legs, ahead: 17 + i*4, side: i*5 - 6, k: i*2.1 });
    }
    set.userData.at = at; world.scene.add(set);
    world.cycle = false; world.clock24.hour = 22.5; world.weatherKey = 'fog'; world.snapWeather();
  }

  return {
    attach(w){ world = w; build(); },
    // called every frame while the menu is on screen
    frame(t){
      if(!world) return;
      const dt = Math.min(0.1, Math.max(0, t - last)); last = t;
      set.visible = true; world.avatar.model.visible = false;
      vines.forEach((v, i) => v.rotation.z = Math.sin(t*1.3 + i)*0.09);
      for(const f of figures){
        const side = f.side + Math.sin(t*0.08 + f.k)*4;
        f.g.position.copy(set.userData.at(f.ahead, side)); f.g.rotation.y = Math.cos(t*0.08 + f.k) > 0 ? 0.6 : -2.5;
        f.legs[0].rotation.x = Math.sin(t*2 + f.k)*0.3; f.legs[1].rotation.x = -f.legs[0].rotation.x;
      }
      if((groanAt -= dt) <= 0){ groanAt = 6 + Math.random()*9; groan(); }
    },
    hide(){ set.visible = false; if(!played){ played = true; } },
    back(){ $('enter').textContent = played ? 'DEVAM ET' : 'OYUNA BAŞLA'; },
  };
}
