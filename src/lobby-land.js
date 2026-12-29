// Landscape lobby: the same picture cut into its panels and laid out edge to edge over the scene with the character.
const W = 1173, H = 1341;
// name, rectangle in the picture, place on a 1920x886 screen (anchored to the nearest corner), scale
const PARTS = [
  ['profile', [0, 0, 570, 133], { left: 0, top: 0 }, 1],
  ['money', [635, 30, 535, 75], { right: 14, top: 20 }, 1],
  ['event', [800, 136, 353, 143], { right: 20, top: 118 }, 1],
  ['side', [27, 205, 116, 456], { left: 20, top: 145 }, 1],
  ['reward', [25, 693, 303, 157], { left: 150, top: 440 }, 1],
  ['stats', [27, 898, 347, 182], { left: 20, bottom: 104 }, 0.9],
  ['play', [660, 645, 513, 218], { right: 10, bottom: 278 }, 1],
  ['modes', [396, 913, 755, 184], { right: 20, bottom: 100 }, 0.95],
  ['nav', [93, 1140, 1000, 94], { centre: true, bottom: 8 }, 0.92],
  ['chat', [38, 1262, 464, 55], { left: 20, bottom: 24 }, 0.88],
  ['full', [1092, 1262, 58, 56], { right: 18, bottom: 22 }, 1],
];
const u = n => `calc(${n} * var(--u))`;

export function layoutLandscape(){
  const stage = document.getElementById('lb-stage'), title = document.getElementById('title');
  // measure every button in picture coordinates before any of them moves
  const items = [...stage.children].filter(el => el.style.left).map(el => ({ el, px: parseFloat(el.style.left) / 100 * W, py: parseFloat(el.style.top) / 100 * H, pw: parseFloat(el.style.width) / 100 * W, ph: parseFloat(el.style.height) / 100 * H }));
  title.classList.add('lb-land');
  for(const [name, [x, y, w, h], at, s] of PARTS){
    const part = document.createElement('div'); part.className = 'lb-part ' + name;
    Object.assign(part.style, { width: u(w * s), height: u(h * s), backgroundSize: `${u(W * s)} ${u(H * s)}`, backgroundPosition: `${u(-x * s)} ${u(-y * s)}` });
    for(const side of ['left', 'right', 'top', 'bottom']) if(side in at) part.style[side] = `max(${u(at[side])}, env(safe-area-inset-${side}))`;
    if(at.centre){ part.style.left = '50%'; part.style.transform = 'translateX(-50%)'; }
    part.style.setProperty('--px', u(s));
    for(const { el, px, py, pw, ph } of items){
      const cx = px + pw / 2, cy = py + ph / 2;
      if(cx < x || cx > x + w || cy < y || cy > y + h) continue;
      Object.assign(el.style, { left: (px - x) / w * 100 + '%', top: (py - y) / h * 100 + '%', width: pw / w * 100 + '%', height: ph / h * 100 + '%' });
      part.append(el);
    }
    title.append(part);
  }
  const credits = stage.querySelector('.lb-credits');
  if(credits) title.append(credits);
  stage.hidden = true;
}
