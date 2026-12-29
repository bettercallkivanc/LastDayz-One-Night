// LasZ lobby: invisible buttons over public/lobby.jpg, live values, panels and the Battle Pass.
const $ = id => document.getElementById(id);
const KEY = 'lasz.profile.v1', W = 1173, H = 1341;
const LEVELS = 30, PER_PAGE = 5, XP_PER = 500, PREMIUM_COST = 200;
const fresh = () => ({ name: 'Osman', coins: 9750, gems: 275, xp: 0, premium: false, claimed: [], items: ['🧥|Uzun Palto', '🔫|Av Tüfeği'], mushrooms: 0, seconds: 0, games: 0, day: '' });
let P = fresh();
try { P = { ...P, ...JSON.parse(localStorage.getItem(KEY)) }; } catch { /* storage blocked */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(P)); } catch { /* storage blocked */ } };

const bpLevel = () => Math.min(LEVELS, Math.floor(P.xp / XP_PER));
const coin = n => ({ icon: '🪙', name: `${n} Altın`, coins: n }), gem = n => ({ icon: '💎', name: `${n} Elmas`, gems: n });
const item = (icon, name) => ({ icon, name, item: true });
const FREE = { 1: coin(250), 3: item('🔫', 'Altın Tabanca'), 5: item('🤠', 'Kovboy Şapkası'), 7: coin(500), 9: gem(25), 11: item('🎒', 'Sırt Çantası'), 13: coin(750), 15: item('🏹', 'Avcı Yayı'), 17: gem(30), 19: coin(1000), 21: item('🪓', 'Balta'), 23: gem(40), 25: item('🐎', 'Kara At'), 27: coin(1500), 30: item('🚙', 'Eski Kamyonet') };
const PREM = ['🧣|Kızıl Atkı', '🧤|Deri Eldiven', '🥾|Çamur Botu', '😷|Gaz Maskesi', '🔦|Fener', '🗡️|Av Bıçağı', '🧢|Kamuflaj Şapka', '🦺|Taktik Yelek', '🩹|İlk Yardım Seti', '🧨|Dinamit'];
const premium = l => l % 5 === 0 ? gem(20 + l) : l % 3 === 0 ? coin(l * 100) : (([icon, name]) => item(icon, name + (l > 10 ? ' ' + 'I'.repeat(Math.ceil(l / 10)) : '')))(PREM[(l - 1) % PREM.length].split('|'));
const reward = (row, l) => row === 'p' ? premium(l) : FREE[l];

let toastT = 0;
let toastEl;
function toast(s){ const t = toastEl; ($('lb-panel').open ? $('lb-panel') : $('title')).append(t); t.textContent = s; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2200); }

export function createLobby({ openSettings, ready }){
  const stage = $('lb-stage'), panel = $('lb-panel');
  toastEl = $('lb-toast');
  document.documentElement.style.setProperty('--lobby', `url("${stage.querySelector('img').src}")`);
  const place = (el, x, y, w, h) => { Object.assign(el.style, { left: x / W * 100 + '%', top: y / H * 100 + '%', width: w / W * 100 + '%', height: h / H * 100 + '%' }); stage.append(el); return el; };
  const hot = (label, x, y, w, h, run, id) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'lb-hot'; b.setAttribute('aria-label', label);
    if(id) b.id = id; if(run) b.addEventListener('click', run); return place(b, x, y, w, h);
  };
  const label = (cls, x, y, w, h) => { const d = document.createElement('div'); d.className = 'lb-val ' + cls; return place(d, x, y, w, h); };

  const vName = label('name', 392, 38, 180, 90), vCoin = label('money', 698, 50, 76, 32), vGem = label('money', 876, 50, 58, 32);
  const vEvent = label('time', 990, 238, 90, 28), vSide = label('time gold', 42, 626, 86, 24), vReward = label('reward', 122, 710, 196, 30);
  function refresh(){
    vName.innerHTML = ''; const b = document.createElement('b'), s = document.createElement('span'), i = document.createElement('i');
    b.textContent = P.name; s.textContent = 'Sv. ' + (14 + Math.floor(P.xp / 1000)); i.style.setProperty('--k', (P.xp % 1000) / 1000 || 0.05); vName.append(b, s, i);
    vCoin.textContent = P.coins.toLocaleString('tr-TR'); vGem.textContent = P.gems.toLocaleString('tr-TR');
    const next = Object.keys(FREE).map(Number).find(l => !P.claimed.includes('f' + l)) || LEVELS;
    vReward.textContent = `${next}. Seviye Ödülü`;
    const left = Math.max(0, new Date('2027-01-04T12:00:00+03:00') - Date.now()), d = Math.floor(left / 864e5), h = Math.floor(left % 864e5 / 36e5);
    vEvent.textContent = vSide.textContent = left ? `${d}g ${h}sa` : 'Bitti';
  }
  const gain = xp => { const a = bpLevel(); P.xp += xp; save(); refresh(); if(bpLevel() > a) toast(`Battle Pass seviye ${bpLevel()}!`); };

  // ---------- panels ----------
  function open(title, body, cls = ''){
    panel.className = 'lb-panel ' + cls;
    panel.innerHTML = `<header><h2>${title}</h2><button type="button" class="lb-x" aria-label="Kapat">✕</button></header><div class="lb-body">${body}</div>`;
    panel.append(toastEl);
    panel.querySelector('.lb-x').onclick = () => panel.close();
    if(!panel.open) panel.showModal();
    return panel.querySelector('.lb-body');
  }
  const rows = list => list.map(([a, b]) => `<p class="lb-row"><span>${a}</span><b>${b}</b></p>`).join('');
  const soon = what => () => toast(what + ' yakında');

  let page = 0, sel = ['p', 1];
  function pass(){
    const lv = bpLevel(), from = page * PER_PAGE + 1, ls = Array.from({ length: PER_PAGE }, (_, i) => from + i);
    const cell = (row, l) => {
      const r = reward(row, l); if(!r) return '<div class="bp-cell empty"></div>';
      const got = P.claimed.includes(row + l), can = !got && l <= lv && (row === 'f' || P.premium);
      return `<button type="button" class="bp-cell ${row} ${got ? 'got' : ''} ${can ? 'can' : ''} ${sel[0] === row && sel[1] === l ? 'sel' : ''}" data-r="${row}" data-l="${l}" aria-label="${l}. seviye ${r.name}"><em>${r.icon}</em>${got ? '<u>✓</u>' : can ? '<u class="new">!</u>' : l > lv ? '<u class="lock">🔒</u>' : ''}</button>`;
    };
    const r = reward(...sel) || premium(sel[1]), got = P.claimed.includes(sel.join('')), locked = sel[1] > lv, need = sel[0] === 'p' && !P.premium;
    const body = open('BATTLE PASS', `
      <div class="bp-head"><small>Sezon 1 · Son Gün Batımı</small><strong>SEVİYE ${lv}</strong>
        <div class="bp-bar"><i style="width:${lv >= LEVELS ? 100 : (P.xp % XP_PER) / XP_PER * 100}%"></i></div>
        <small>${lv >= LEVELS ? 'En yüksek seviye!' : `${P.xp % XP_PER} / ${XP_PER} XP · mantar +150, oyunda her dakika +50`}</small></div>
      <div class="bp-grid">
        <span></span>${ls.map(l => `<div class="bp-num ${l <= lv ? 'on' : ''}">${l}</div>`).join('')}
        <span class="bp-tag">⚔</span>${ls.map(l => cell('f', l)).join('')}
        <span class="bp-tag gold">♛</span>${ls.map(l => cell('p', l)).join('')}
      </div>
      <div class="bp-nav"><button type="button" data-p="-1" ${page ? '' : 'disabled'}>◀</button><span>${from}-${from + PER_PAGE - 1} / ${LEVELS}</span><button type="button" data-p="1" ${page < LEVELS / PER_PAGE - 1 ? '' : 'disabled'}>▶</button></div>
      <div class="bp-view"><em>${r.icon}</em><div><b>${r.name}</b><small>${sel[1]}. seviye · ${sel[0] === 'p' ? 'Premium' : 'Ücretsiz'}</small></div>
        <button type="button" class="lb-btn" id="bp-claim" ${got || locked || need ? 'disabled' : ''}>${got ? 'Alındı' : locked ? 'Kilitli' : need ? 'Premium gerekli' : 'Ödülü Al'}</button></div>
      ${P.premium ? '<div class="bp-owned">✓ PREMIUM SAHİBİSİN</div>' : `<button type="button" class="lb-btn gold" id="bp-buy">Premium Aç · 💎 ${PREMIUM_COST}</button>`}`, 'bp');
    body.onclick = e => {
      const b = e.target.closest('button'); if(!b) return;
      if(b.dataset.r) sel = [b.dataset.r, +b.dataset.l];
      else if(b.dataset.p){ page += +b.dataset.p; sel = ['p', page * PER_PAGE + 1]; }
      else if(b.id === 'bp-buy'){ if(P.gems < PREMIUM_COST) return toast('Yeterli elmas yok'); P.gems -= PREMIUM_COST; P.premium = true; }
      else if(b.id === 'bp-claim'){ P.claimed.push(sel.join('')); P.coins += r.coins || 0; P.gems += r.gems || 0; if(r.item) P.items.push(r.icon + '|' + r.name); toast(r.name + ' alındı'); }
      else return;
      save(); refresh(); pass();
    };
  }

  const inventory = (title, filter) => () => open(title, rows(P.items.map(s => s.split('|')).filter(([i]) => filter(i)).map(([i, n]) => [i + ' ' + n, '✓'])) || '<p>Henüz boş.</p>');
  const weapons = i => ['🔫', '🏹', '🪓', '🗡️', '🧨'].includes(i);
  const stats = () => open('İstatistik', rows([['Oynanan oyun', P.games], ['Süre', Math.floor(P.seconds / 60) + ' dk'], ['Toplanan mantar', P.mushrooms], ['Battle Pass XP', P.xp], ['Seçili isim', P.name]]));
  const quests = title => () => open(title, rows([['🍄 3 mantar topla', `${Math.min(3, P.mushrooms)}/3`], ['🍄 12 mantar topla', `${Math.min(12, P.mushrooms)}/12`], ['⏱ 10 dakika oyna', `${Math.min(10, Math.floor(P.seconds / 60))}/10`], ['🎮 5 oyun başlat', `${Math.min(5, P.games)}/5`]]));
  function daily(){
    const today = new Date().toLocaleDateString('sv'), done = P.day === today;
    const body = open('Günlük Ödül', `<p>🪙 250 Altın ve +200 XP</p><button type="button" class="lb-btn" ${done ? 'disabled' : ''}>${done ? 'Bugün alındı' : 'Al'}</button>`);
    body.querySelector('button').onclick = () => { if(P.day === today) return; P.day = today; P.coins += 250; gain(200); daily(); };
  }
  function profile(){
    const body = open('Profil', '<input id="lb-name" maxlength="12" aria-label="Oyuncu adı"><button type="button" class="lb-btn">Kaydet</button>');
    const i = body.querySelector('input'); i.value = P.name;
    body.querySelector('button').onclick = () => { P.name = i.value.trim() || P.name; save(); refresh(); panel.close(); };
  }
  const full = () => { if(document.fullscreenElement) document.exitFullscreen?.(); else document.documentElement.requestFullscreen?.()?.catch?.(() => {}); };
  const event = () => open('Yılbaşı Etkinliği', `<p>Kalan süre: ${vEvent.textContent}</p><p>Bu hafta oynayarak XP kazan, Battle Pass ödüllerini topla.</p>`);

  hot('Profil', 285, 25, 290, 108, profile);
  hot('Altın ekle', 655, 45, 155, 42, soon('Mağaza')); hot('Elmas ekle', 832, 45, 142, 42, soon('Mağaza'));
  hot('İstatistik', 1003, 38, 48, 50, stats); hot('Ayarlar', 1058, 38, 48, 50, openSettings); hot('Bildirimler', 1112, 38, 48, 50, () => toast('Yeni bildirim yok'));
  hot('Yılbaşı Etkinliği', 802, 137, 350, 141, event);
  hot('Günlük Ödül', 30, 210, 110, 125, daily); hot('Görevler', 30, 340, 110, 105, quests('Görevler')); hot('Başarımlar', 30, 450, 110, 95, quests('Başarımlar')); hot('Etkinlikler', 30, 550, 110, 108, event);
  hot('Battle Pass', 27, 695, 300, 154, pass);
  hot('Oyuna Başla', 665, 700, 470, 165, null, 'enter');
  hot('Çok Oyunculu', 402, 916, 255, 176, soon('Çok oyunculu mod')); hot('Hayatta Kalma', 660, 916, 245, 176, () => { location.href = './survival/index.html'; }); hot('Özel Oyun: dünyanı ayarla', 904, 916, 243, 176, () => { location.href = './orman.html'; });
  hot('Ana Sayfa', 100, 1145, 218, 85, () => panel.close()); hot('Envanter', 322, 1145, 192, 85, inventory('Envanter', () => true)); hot('Silahlar', 518, 1145, 190, 85, inventory('Silahlar', weapons)); hot('İstatistik', 712, 1145, 190, 85, stats); hot('Arkadaşlar', 906, 1145, 185, 85, soon('Arkadaşlar'));
  hot('Sohbet', 40, 1265, 460, 50, soon('Sohbet')); hot('Tam ekran', 1092, 1262, 58, 56, full);
  // hidden hook so the pause-menu code can still open the settings from the lobby
  const s = document.createElement('button'); s.id = 'title-settings'; s.hidden = true; stage.append(s);

  const enter = $('enter');
  enter.addEventListener('click', () => { if(ready()){ P.games++; save(); } });
  new MutationObserver(() => $('title').classList.toggle('ready', !enter.disabled)).observe(enter, { attributes: true });
  addEventListener('lasz:mushroom', () => { P.mushrooms++; gain(150); });
  setInterval(() => {
    if(!$('title').classList.contains('gone') || document.hidden || document.querySelector('dialog[open]')) return;
    P.seconds++; if(P.seconds % 60 === 0) gain(50); else if(P.seconds % 10 === 0) save();
  }, 1000);
  $('title').addEventListener('transitionend', refresh);
  refresh();
}
