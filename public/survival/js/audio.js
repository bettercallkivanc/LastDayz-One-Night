// Sound: the reference game's shot, reload and zombie clips plus synthesised forest ambience.
let ac, master, noiseBuf, level, volume = 1;
const buf = {};
const ctx = () => ac;

export const setVolume = v => { volume = v; if (level) level.gain.value = v; };
export async function startAudio() {
  if (ac) { ac.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  ac = new AC(); ac.resume();
  master = ac.createDynamicsCompressor(); level = ac.createGain(); level.gain.value = volume; master.connect(level).connect(ac.destination);
  noiseBuf = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  wind(380, 0.16, 0.07); wind(1500, 0.035, 0.19);
  for (const n of ['shot', 'reload', 'zombie']) {
    try { buf[n] = await ac.decodeAudioData(await (await fetch(`assets/${n}.ogg`)).arrayBuffer()); }
    catch { /* this browser cannot read ogg: the synthesised versions below are used */ }
  }
}
let rainGain;
export function setRain(v) {
  if (!ac || !noiseBuf) return;
  if (!rainGain) {
    const s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    const f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1800;
    rainGain = ac.createGain(); rainGain.gain.value = 0; s.connect(f).connect(rainGain).connect(master); s.start();
  }
  rainGain.gain.value = v * 0.13;
}
export const pauseAudio = p => { if (ac) p ? ac.suspend() : ac.resume(); };

function out(gain, pan = 0, cutoff = 0) {
  const g = ac.createGain(); g.gain.value = gain;
  let node = g;
  if (cutoff) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff; node.connect(f); node = f; }
  if (ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); node.connect(p); node = p; }
  node.connect(master);
  return g;
}
function wind(freq, gain, rate) {
  const s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.6;
  const g = ac.createGain(); g.gain.value = gain;
  const lfo = ac.createOscillator(), depth = ac.createGain(); lfo.frequency.value = rate; depth.gain.value = gain * 0.7;
  lfo.connect(depth).connect(g.gain); lfo.start();
  s.connect(f).connect(g).connect(master); s.start();
}
function burst(freq, dur, gain, type = 'lowpass', pan = 0) {
  if (!ctx()) return;
  const s = ac.createBufferSource(); s.buffer = noiseBuf;
  const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq;
  const g = out(gain, pan); g.gain.setValueAtTime(gain, ac.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
  s.connect(f).connect(g); s.start(0, Math.random() * 2, dur);
}
function clip(name, gain, { pan = 0, rate = 1, cutoff = 0, offset = 0, dur } = {}) {
  if (!ac || !buf[name]) return false;
  const s = ac.createBufferSource(); s.buffer = buf[name]; s.playbackRate.value = rate;
  const g = out(gain, pan, cutoff); s.connect(g);
  if (dur) { g.gain.setValueAtTime(0.001, ac.currentTime); g.gain.linearRampToValueAtTime(gain, ac.currentTime + 0.15); g.gain.setValueAtTime(gain, ac.currentTime + dur - 0.3); g.gain.linearRampToValueAtTime(0.001, ac.currentTime + dur); }
  s.start(0, offset, dur);
  return true;
}
export const sfx = {
  shot() { if (!clip('shot', 0.5, { rate: 0.94 + Math.random() * 0.12 })) burst(2600, 0.16, 0.6); burst(180, 0.35, 0.5); },
  empty() { burst(3000, 0.04, 0.3, 'highpass'); },
  reload() { if (!clip('reload', 0.8)) { burst(2200, 0.08, 0.3, 'bandpass'); setTimeout(() => burst(1500, 0.1, 0.4, 'bandpass'), 900); } },
  step(run) { burst(run ? 900 : 650, 0.11, run ? 0.16 : 0.09); },
  splash() { burst(1400, 0.22, 0.22, 'bandpass'); },
  hit() { burst(700, 0.1, 0.35); },
  hurt() { burst(260, 0.25, 0.8); },
  pickup() { burst(3500, 0.12, 0.2, 'bandpass'); },
  groan(dist, pan) {
    const gain = Math.min(0.9, 5 / (4 + dist));
    const dur = 1.4 + Math.random() * 1.2, len = buf.zombie?.duration || 0;
    if (!clip('zombie', gain, { pan, rate: 0.8 + Math.random() * 0.35, cutoff: Math.max(500, 9000 - dist * 160), offset: Math.random() * Math.max(0, len - dur), dur: len ? Math.min(dur, len) : undefined })) burst(240, 0.8, gain * 0.6, 'bandpass', pan);
  },
  bird() {
    if (!ac) return;
    const o = ac.createOscillator(), g = out(0, Math.random() * 2 - 1), t = ac.currentTime, f = 500 + Math.random() * 300;
    for (let i = 0; i < 3; i++) { const s = t + i * 0.45; o.frequency.setValueAtTime(f, s); o.frequency.exponentialRampToValueAtTime(f * 0.7, s + 0.25); g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(0.03, s + 0.04); g.gain.linearRampToValueAtTime(0, s + 0.3); }
    o.connect(g); o.start(t); o.stop(t + 1.5);
  },
};
