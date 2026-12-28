// Zombie navigation from the same static obstacles that physics.js uses: circle collision, sight lines and grid A*.
import { SEA_Y } from './config.js';
import { groundHeight } from './terrain.js';

const HALF = 160, N = HALF*2, BODY = 0.32, BUCKET = 4;

export function createNav({ obstacles = [], rocks = [], logs = [], walls = [] }){
  const circles = obstacles.map(o => ({ x: o.x, z: o.z, r: o.r, hides: !!o.tree || o.r > 1 }));
  for(const r of rocks) circles.push({ x: r.x, z: r.z, r: r.s*0.75, hides: r.s > 1.2 });
  for(const l of logs){                              // a log is a row of small circles
    const q = l.q, ax = 1 - 2*(q.y*q.y + q.z*q.z), az = 2*(q.x*q.z - q.w*q.y), len = Math.hypot(ax, az) || 1;
    for(let s = -l.len/2; s <= l.len/2; s += l.r*1.5) circles.push({ x: l.x + ax/len*s, z: l.z + az/len*s, r: l.r, hides: false });
  }
  const hash = new Map(), key = (i, j) => i*1000 + j;
  for(const c of circles){
    const R = c.r + BODY;
    for(let i = Math.floor((c.x - R)/BUCKET); i <= Math.floor((c.x + R)/BUCKET); i++)
      for(let j = Math.floor((c.z - R)/BUCKET); j <= Math.floor((c.z + R)/BUCKET); j++) (hash.get(key(i, j)) || hash.set(key(i, j), []).get(key(i, j))).push(c);
  }
  const near = (x, z) => hash.get(key(Math.floor(x/BUCKET), Math.floor(z/BUCKET))) || [];
  const blocked = (x, z) => groundHeight(x, z) < SEA_Y - 0.2 || near(x, z).some(c => (x - c.x)**2 + (z - c.z)**2 < (c.r + BODY)**2)
    || walls.some(b => (b.y0 ?? 0) < 4 && x > b.x0 - BODY && x < b.x1 + BODY && z > b.z0 - BODY && z < b.z1 + BODY);

  function march(ax, az, bx, bz, stop){
    const n = Math.ceil(Math.hypot(bx - ax, bz - az)/0.25);
    for(let i = 1; i < n; i++) if(stop(ax + (bx - ax)*i/n, az + (bz - az)*i/n)) return false;
    return true;
  }
  const sees = (ax, az, bx, bz) => march(ax, az, bx, bz, (x, z) => near(x, z).some(c => c.hides && (x - c.x)**2 + (z - c.z)**2 < c.r*c.r));
  const walkable = (ax, az, bx, bz) => march(ax, az, bx, bz, blocked);

  const grid = new Int8Array(N*N);                   // 0 unknown, 1 free, 2 blocked; filled when first asked
  const solid = k => (grid[k] ||= blocked(k%N - HALF + 0.5, Math.floor(k/N) - HALF + 0.5) ? 2 : 1) === 2;
  const cell = (x, z) => Math.max(0, Math.min(N-1, Math.floor(z + HALF)))*N + Math.max(0, Math.min(N-1, Math.floor(x + HALF)));

  // A* over 1 m cells; if the goal is not reached within the budget, head for the closest cell found
  function path(ax, az, bx, bz){
    const start = cell(ax, az), goal = cell(bx, bz), gx = goal%N, gz = Math.floor(goal/N);
    const h = k => Math.hypot(k%N - gx, Math.floor(k/N) - gz);
    const open = [[h(start), start]], cost = new Map([[start, 0]]), from = new Map();
    let best = start;
    const push = e => { let i = open.push(e) - 1; while(i && open[(i-1)>>1][0] > e[0]){ open[i] = open[(i-1)>>1]; i = (i-1)>>1; } open[i] = e; };
    const pop = () => { const top = open[0], e = open.pop(); if(open.length){ let i = 0, j; while((j = 2*i+1) < open.length){ if(j+1 < open.length && open[j+1][0] < open[j][0]) j++; if(open[j][0] >= e[0]) break; open[i] = open[j]; i = j; } open[i] = e; } return top; };
    for(let used = 0; open.length && used < 1500; used++){
      const k = pop()[1];
      if(h(k) < h(best)) best = k;
      if(k === goal) break;
      const x = k%N, z = Math.floor(k/N);
      for(let dz = -1; dz <= 1; dz++) for(let dx = -1; dx <= 1; dx++){
        const i = x + dx, j = z + dz, n = j*N + i;
        if((!dx && !dz) || i < 0 || j < 0 || i >= N || j >= N || solid(n) || (dx && dz && (solid(z*N + i) || solid(j*N + x)))) continue;
        const c = cost.get(k) + (dx && dz ? 1.414 : 1);
        if(c < (cost.get(n) ?? Infinity)){ cost.set(n, c); from.set(n, k); push([c + h(n), n]); }
      }
    }
    const out = [];
    for(let k = best; k !== start; k = from.get(k)) out.push({ x: k%N - HALF + 0.5, z: Math.floor(k/N) - HALF + 0.5 });
    return out.reverse();
  }
  return { blocked, sees, walkable, path };
}
