// Sky, time of day and weather. The atmosphere (Rayleigh colouring, Mie halo, lit cloud layers) is an original
// GLSL take on the approach of LucilleKarma/Realistic-Sky (MIT, a Terraria mod); none of its code or textures is used.
import * as THREE from 'three';
import { SUN_DIR, uTime } from './core.js';

export const skyU = {
  sunDir: { value: SUN_DIR }, sunCol: { value: new THREE.Color() }, zenith: { value: new THREE.Color() }, horizon: { value: new THREE.Color() },
  night: { value: 0 }, cover: { value: 0.5 }, uTime,
};
export const SKY_GLSL = `
  uniform vec3 sunDir, sunCol, zenith, horizon; uniform float night, cover, uTime;
  float sh(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
  float sn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(sh(i), sh(i+vec2(1,0)), f.x), mix(sh(i+vec2(0,1)), sh(i+vec2(1,1)), f.x), f.y); }
  float fbm(vec2 p){ float a = 0.5, s = 0.0; for(int i = 0; i < 4; i++){ s += a * sn(p); p = p * 2.13 + 7.1; a *= 0.5; } return s; }
  vec3 skyColor(vec3 r){
    float mu = max(dot(r, sunDir), 0.0), h = max(r.y, 0.0);
    // thicker air toward the horizon scatters the long wavelengths into the light around the sun
    float air = 1.0 / (h * 2.6 + 0.32);
    vec3 c = mix(horizon, zenith, pow(smoothstep(0.0, 0.85, h), 0.65));
    c += sunCol * vec3(0.55,0.34,0.2) * pow(mu, 4.0) * air * 0.35 * (1.0 + mu * mu);
    c += sunCol * pow(mu, 120.0) * 0.6;
    float disc = smoothstep(0.99925, 0.9996, dot(r, sunDir));
    c += disc * sunCol * mix(9.0, 1.6, night) * (1.0 - cover * 0.7);
    if(night > 0.01 && r.y > 0.0){
      vec3 cell = floor(r * 260.0);
      float star = step(0.9965, sh(cell.xy + cell.z * 17.3)) * (0.6 + 0.4 * sin(uTime * 2.0 + cell.x));
      c += vec3(star) * night * smoothstep(0.02, 0.3, r.y) * (1.0 - cover);
    }
    // two cloud decks: the second sample toward the sun gives lit edges and dark bellies
    vec2 p = r.xz / (h + 0.14);
    vec2 wind = vec2(uTime * 0.006, uTime * 0.002);
    for(int i = 0; i < 2; i++){
      float k = float(i);
      vec2 q = p * (1.1 + k * 1.3) + wind * (1.0 + k * 1.7) + k * 31.0;
      float d = smoothstep(0.78 - cover * 0.5, 0.95 - cover * 0.3, fbm(q));
      float lit = clamp(d - smoothstep(0.78 - cover * 0.5, 0.95 - cover * 0.3, fbm(q + sunDir.xz * 0.16)) + 0.35, 0.0, 1.0);
      vec3 cc = mix(horizon * 0.55, horizon * 1.1 + sunCol * (0.22 + 0.9 * pow(mu, 6.0)), lit);
      c = mix(c, cc, d * smoothstep(0.0, 0.16, r.y) * (0.9 - k * 0.35));
    }
    return mix(c, horizon, exp(-h * 14.0) * 0.8);
  }`;

const K = c => new THREE.Color(c);
const PRESETS = {
  day: { sun: K(0xffedd0), sunI: 3.2, zenith: K(0x2f6fb8), horizon: K(0xa8c4d6), hemi: K(0xbdd3e2), ground: K(0x3a3826), hemiI: 1.35, fog: K(0x6f8a86), fogD: 0.0062, env: 0.9, exp: 1.1, night: 0, rays: 0.55 },
  dusk: { sun: K(0xffa85a), sunI: 3.3, zenith: K(0x1f2e48), horizon: K(0x8a7568), hemi: K(0x93a9ba), ground: K(0x2c2718), hemiI: 1.2, fog: K(0x56605e), fogD: 0.012, env: 0.8, exp: 1.15, night: 0, rays: 0.75 },
  night: { sun: K(0x7f9ce0), sunI: 0.75, zenith: K(0x03060f), horizon: K(0x101a2b), hemi: K(0x40557e), ground: K(0x0b0d12), hemiI: 0.85, fog: K(0x0b121d), fogD: 0.017, env: 0.22, exp: 1.25, night: 1, rays: 0.12 },
};
export const TIMES = [['cycle', 'Döngü'], ['day', 'Gündüz'], ['dusk', 'Akşam'], ['night', 'Gece']];
export const WEATHERS = [['auto', 'Değişken'], ['clear', 'Açık'], ['rain', 'Yağmurlu']];

export function createSky(scene, renderer, lights) {
  const dome = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: SKY_GLSL + 'varying vec3 d; void main(){ gl_FragColor = vec4(skyColor(normalize(d)), 1.0); }',
  }));
  dome.frustumCulled = false; dome.renderOrder = -1;

  // rain: streaks in a box that travels with the camera
  const N = 1600, pos = new Float32Array(N * 6), end = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) {
    const x = Math.random() * 30, y = Math.random() * 16, z = Math.random() * 30;
    pos.set([x, y, z, x, y, z], i * 6); end[i * 2 + 1] = 1;
  }
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); rg.setAttribute('tip', new THREE.BufferAttribute(end, 1));
  const rainU = { uTime, amount: { value: 0 } };
  const rain = new THREE.LineSegments(rg, new THREE.ShaderMaterial({
    uniforms: rainU, transparent: true, depthWrite: false,
    vertexShader: `attribute float tip; uniform float uTime;
      void main(){ vec3 p = position; p.y -= uTime * 17.0 + tip * 0.55; p.x += p.y * 0.08;
        vec3 o = cameraPosition - vec3(15.0, 6.0, 15.0); p = o + mod(p - o, vec3(30.0, 16.0, 30.0));
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader: 'uniform float amount; void main(){ gl_FragColor = vec4(0.62, 0.68, 0.75, 0.3 * amount); }',
  }));
  rain.frustumCulled = false; scene.add(dome, rain);

  // one environment map per preset so reflections and ambient light agree with the sky
  const envs = {}, pm = new THREE.PMREMGenerator(renderer);
  const now = {}; for (const [k, v] of Object.entries(PRESETS.dusk)) now[k] = v.isColor ? v.clone() : v;
  const sky = { time: 'cycle', weather: 'auto', rain: 0, wet: 0, night: 0, rays: 0.7, env: null };
  let clock = 0, envKey = '';
  const CYCLE = [['day', 225], ['dusk', 45], ['night', 180], ['dusk', 70]];
  function phase() {
    if (sky.time !== 'cycle') return sky.time;
    let t = clock % CYCLE.reduce((a, c) => a + c[1], 0);
    for (const [k, d] of CYCLE) { if (t < d) return k; t -= d; }
    return 'dusk';
  }
  function apply(target, k) {
    for (const [key, v] of Object.entries(target)) { if (v.isColor) now[key].lerp(v, k); else now[key] += (v - now[key]) * k; }
    const r = sky.rain, grey = 1 - r * 0.45;
    skyU.sunCol.value.copy(now.sun).multiplyScalar((1 - now.night * 0.5) * (1 - r * 0.75));
    skyU.zenith.value.copy(now.zenith).multiplyScalar(grey); skyU.horizon.value.copy(now.horizon).multiplyScalar(grey);
    skyU.night.value = sky.night = now.night; skyU.cover.value = 0.42 + r * 0.5;
    lights.sun.color.copy(now.sun); lights.sun.intensity = now.sunI * (1 - r * 0.7);
    lights.hemi.color.copy(now.hemi); lights.hemi.groundColor.copy(now.ground); lights.hemi.intensity = now.hemiI * (1 - r * 0.15);
    scene.fog.color.copy(now.fog).multiplyScalar(1 - r * 0.2); scene.fog.density = now.fogD * (1 + r * 0.35);
    scene.environmentIntensity = now.env; renderer.toneMappingExposure = now.exp * (renderer.bright ?? 1);
    sky.rays = now.rays * (1 - r * 0.9);
  }
  function bake(key) {
    if (!envs[key]) {
      // bake with the preset's own colours, then restore what is on screen
      const keep = {}; for (const [k, v] of Object.entries(now)) keep[k] = v.isColor ? v.clone() : v;
      apply(PRESETS[key], 1);
      const s = new THREE.Scene(); s.add(dome.clone());
      envs[key] = pm.fromScene(s, 0.02, 1, 500).texture;
      apply(keep, 1);
    }
    scene.environment = sky.env = envs[key]; envKey = key;
  }
  bake('dusk');
  // the clock follows what the sky shows
  sky.clockText = () => {
    let h = { day: 11, dusk: 18.5, night: 23.5 }[sky.time];
    if (sky.time === 'cycle') h = (18 + (clock % 520) / 520 * 24) % 24;
    return String(Math.floor(h)).padStart(2, '0') + ':' + String(Math.floor(h % 1 * 60)).padStart(2, '0');
  };
  sky.update = (dt, camera) => {
    clock += dt;
    const cyc = clock % 240;
    const wantRain = sky.weather === 'rain' ? 1 : sky.weather === 'clear' ? 0 : (cyc > 150 && cyc < 215 ? 0.75 : 0);
    sky.rain += THREE.MathUtils.clamp(wantRain - sky.rain, -dt / 6, dt / 6);
    sky.wet = THREE.MathUtils.clamp(sky.wet + (sky.rain > 0.2 ? dt / 12 : -dt / 45), 0, 1);
    const key = phase();
    apply(PRESETS[key], Math.min(1, dt / 8));
    if (key !== envKey) bake(key);
    rainU.amount.value = sky.rain; rain.visible = sky.rain > 0.02;
    dome.position.copy(camera.position);
  };
  sky.set = (kind, value) => { sky[kind] = value; apply(PRESETS[phase()], 1); bake(phase()); if (kind === 'weather') sky.rain = value === 'rain' ? 1 : 0; };
  return sky;
}
