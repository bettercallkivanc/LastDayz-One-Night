// Front page: the picture lobby. It loads no 3D, so it opens at once on a phone.
import { createLobby } from './lobby.js';

createLobby({ openSettings: () => { location.href = './credits.html'; }, ready: () => true });
document.getElementById('enter').addEventListener('click', () => { location.href = './survival/index.html'; });
