// Front page: the picture lobby. It loads no 3D, so it opens at once on a phone.
import { createLobby } from './lobby.js';
import { layoutLandscape } from './lobby-land.js';

createLobby({ openSettings: () => { location.href = './credits.html'; }, ready: () => true });
document.getElementById('enter').addEventListener('click', () => { location.href = './survival/index.html'; });

// wide screen: full-screen layout; turning the phone rebuilds the page
const wide = matchMedia('(orientation: landscape)');
if(wide.matches) layoutLandscape();
wide.addEventListener('change', () => location.reload());
// browsers give full screen only after a touch
if(matchMedia('(pointer: coarse)').matches) addEventListener('click', e => {
  if(!document.fullscreenElement && !e.target.closest('#enter, a, [aria-label="Tam ekran"]')) document.documentElement.requestFullscreen?.()?.catch?.(() => {});
}, { once: true });
