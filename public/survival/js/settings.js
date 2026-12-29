// Settings: graphics, controls and sound. Saved on this device and applied while the game runs.
const KEY = 'lasz.settings.v2';
const $ = id => document.getElementById(id);
const PRESETS = {
  low: { res: 0.7, auto: true, shadows: false, fx: false, view: 0.7, grass: 0.35 },
  medium: { res: 1, auto: true, shadows: true, fx: true, view: 1, grass: 0.75 },
  high: { res: 1.25, auto: false, shadows: true, fx: true, view: 1.3, grass: 1 },
};
const DEFAULTS = { ...PRESETS.medium, bright: 1.15, sense: 1, volume: 1, vibrate: true, fps: false };
export const S = { ...DEFAULTS };
try { Object.assign(S, JSON.parse(localStorage.getItem(KEY))); } catch { /* first run or storage blocked */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* storage blocked */ } };

const ROWS = [
  ['Grafik'],
  ['preset', 'Kalite', [['low', 'Düşük'], ['medium', 'Orta'], ['high', 'Yüksek']]],
  ['res', 'Çözünürlük', [[0.7, 'Düşük'], [1, 'Normal'], [1.25, 'Keskin']]],
  ['auto', 'Akıcılık için otomatik düşür', [[true, 'Açık'], [false, 'Kapalı']]],
  ['shadows', 'Gölgeler', [[true, 'Açık'], [false, 'Kapalı']]],
  ['fx', 'Işık efektleri', [[true, 'Açık'], [false, 'Kapalı']]],
  ['view', 'Görüş mesafesi', [[0.7, 'Yakın'], [1, 'Normal'], [1.3, 'Uzak']]],
  ['grass', 'Çim yoğunluğu', [[0.35, 'Az'], [0.75, 'Orta'], [1, 'Sık']]],
  ['bright', 'Parlaklık', { min: 0.7, max: 1.8, step: 0.05 }],
  ['fps', 'FPS göster', [[true, 'Açık'], [false, 'Kapalı']]],
  ['Kontrol ve ses'],
  ['sense', 'Bakış hassasiyeti', { min: 0.4, max: 2.5, step: 0.1 }],
  ['volume', 'Ses', { min: 0, max: 1, step: 0.05 }],
  ['vibrate', 'Titreşim', [[true, 'Açık'], [false, 'Kapalı']]],
];

/** apply() is called after every change, with the game's own objects already in reach of the caller */
export function initSettings(apply) {
  const list = $('settings-list'), marks = [];
  const changed = () => { save(); apply(S); for (const m of marks) m(); };
  for (const [key, label, options] of ROWS) {
    if (!label) { const h = document.createElement('h3'); h.textContent = key; list.append(h); continue; }
    const row = document.createElement('div'); row.className = 'set'; const name = document.createElement('span'); name.textContent = label; row.append(name);
    const box = document.createElement('div'); row.append(box); list.append(row);
    if (Array.isArray(options)) {
      for (const [value, text] of options) {
        const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.dataset.key = key; b.dataset.value = value;
        b.onclick = () => { if (key === 'preset') Object.assign(S, PRESETS[value]); else S[key] = value; changed(); };
        marks.push(() => b.classList.toggle('on', key === 'preset' ? Object.entries(PRESETS[value]).every(([k, v]) => S[k] === v) : S[key] === value));
        box.append(b);
      }
    } else {
      const input = document.createElement('input'); Object.assign(input, { type: 'range', ...options }); input.setAttribute('aria-label', label);
      input.oninput = () => { S[key] = Number(input.value); changed(); };
      marks.push(() => { input.value = S[key]; }); box.append(input);
    }
  }
  $('settings-reset').onclick = () => { Object.assign(S, DEFAULTS); changed(); };
  for (const b of document.querySelectorAll('[data-open-settings]')) b.onclick = () => $('settings').showModal();
  changed();
}
