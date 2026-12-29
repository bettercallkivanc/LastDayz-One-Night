// Move the HUD around with a finger. Places are saved on this device as fractions of the screen.
const KEY = 'lasz.hud.v1';
const IDS = ['left', 'nav', 'right', 'exit', 'more', 'stick', 't-fire', 't-reload', 't-light', 't-aim', 't-run', 't-jump', 't-eat', 't-shop'];
const $ = id => document.getElementById(id);
let saved = {};
try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* storage blocked */ }

function apply() {
  for (const id of IDS) { const p = saved[id]; $(id).style.translate = p ? `${p[0] * innerWidth}px ${p[1] * innerHeight}px` : ''; }
}
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* storage blocked */ } };

export function initHudEdit(setState) {
  apply(); addEventListener('resize', apply);
  $('hud-edit').onclick = () => setState('hudedit');
  $('hud-done').onclick = () => setState('paused');
  $('hud-reset').onclick = () => { saved = {}; store(); apply(); };
  let drag = null;
  // capture phase: while editing, the game must not see these touches
  addEventListener('pointerdown', e => {
    if (document.body.dataset.state !== 'hudedit' || e.target.closest('#editbar')) return;
    e.preventDefault(); e.stopPropagation();
    const el = IDS.map($).find(n => { const r = n.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; });
    if (!el) return;
    const p = saved[el.id] || [0, 0], r = el.getBoundingClientRect();
    drag = { id: el.id, x: e.clientX, y: e.clientY, p, r };
  }, true);
  addEventListener('pointermove', e => {
    if (!drag) return;
    // never let an element leave the screen
    const dx = Math.min(innerWidth - drag.r.right, Math.max(-drag.r.left, e.clientX - drag.x));
    const dy = Math.min(innerHeight - drag.r.bottom, Math.max(-drag.r.top, e.clientY - drag.y));
    saved[drag.id] = [drag.p[0] + dx / innerWidth, drag.p[1] + dy / innerHeight]; apply();
  }, true);
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => { if (drag) { drag = null; store(); } }, true);
  // a tap on ✕ or ••• while arranging them must not do anything
  addEventListener('click', e => { if (document.body.dataset.state === 'hudedit' && !e.target.closest('#editbar')) { e.preventDefault(); e.stopPropagation(); } }, true);
}
