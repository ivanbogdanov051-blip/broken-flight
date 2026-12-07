// 200 deterministic structures: 20 building styles x 10 variations each.
// Every client generates exactly the same city from the same seed, so only damage has to be synced.
import { rng, CELL, LOT, LOTS, HALF } from './g.js';
import { wallType, trapType, lootType, rareType, CHEST } from './catalog.js';

function builder(r) {
  const out = [], used = new Set();
  const put = (form, mat, x, l, z, rot) => {          // x/z in cells (may be .5), l = level
    const k = `${form === 'floor' || form === 'hatch' ? 'f' : form === 'ramp' || form === 'roof' ? 'v' : form === 'pillar' ? 'p' : 'e' + rot % 2}${x},${l},${z}`;
    if (used.has(k)) return; used.add(k);
    out.push({ t: wallType(form, mat), x: x * CELL, y: l * CELL, z: z * CELL, r: rot & 3 });
  };
  const b = {
    out, r, n: (a, c) => a + Math.floor(r() * (c - a + 1)), of: a => a[Math.floor(r() * a.length)],
    ex: (x, l, z, m, f = 'wall', rot = 0) => put(f, m, x + .5, l, z, rot),          // wall running along x
    ez: (x, l, z, m, f = 'wall', rot = 1) => put(f, m, x, l, z + .5, rot),          // wall running along z
    fl: (x, l, z, m, f = 'floor') => put(f, m, x + .5, l, z + .5, 0),
    ramp: (x, l, z, rot, m, f = 'ramp') => put(f, m, x + .5, l, z + .5, rot),
    post: (x, l, z, m) => put('pillar', m, x, l, z, 0),
    plate: (x0, z0, w, d, l, m, hole) => { for (let x = 0; x < w; x++) for (let z = 0; z < d; z++) if (!hole || !hole(x, z)) b.fl(x0 + x, l, z0 + z, m); },
    // perimeter of walls; form(side, i) chooses what each segment is
    ring: (x0, z0, w, d, l, m, form = () => 'wall') => {
      for (let i = 0; i < w; i++) { const a = form(0, i), c = form(2, i); a && b.ex(x0 + i, l, z0, m, a, 2); c && b.ex(x0 + i, l, z0 + d, m, c, 0); }
      for (let i = 0; i < d; i++) { const a = form(3, i), c = form(1, i); a && b.ez(x0, l, z0 + i, m, a, 3); c && b.ez(x0 + w, l, z0 + i, m, c, 1); }
    },
    posts: (x0, z0, w, d, l, m) => { for (const [x, z] of [[0, 0], [w, 0], [0, d], [w, d]]) b.post(x0 + x, l, z0 + z, m); },
    // pitched roof over w x d (d = 2)
    pitched: (x0, z0, w, l, m, gm) => {
      for (let i = 0; i < w; i++) { b.ramp(x0 + i, l, z0, 3, m, 'roof'); b.ramp(x0 + i, l, z0 + 1, 1, m, 'roof'); }
      for (const x of [x0, x0 + w]) { put('gable', gm, x, l, z0 + 1, 1); }
    },
    battl: (x0, z0, w, d, l, m) => b.ring(x0, z0, w, d, l, m, () => 'battlement'),
    trap: (g, x, l, z, tier = b.n(0, 2)) => out.push({ t: trapType(g, tier), x: x * CELL, y: l * CELL + (l ? .15 : 0), z: z * CELL, r: b.n(0, 3) }),
    chest: (x, l, z, rich = 0) => {
      const c = []; for (let i = 0, n = b.n(3, 6) + rich * 2; i < n; i++) c.push(r() < .12 + rich * .15 ? rareType(r) : lootType(r));
      out.push({ t: CHEST, x: x * CELL, y: l * CELL + (l ? .15 : 0), z: z * CELL, r: b.n(0, 3), c });
    },
  };
  b.door = (p = .5, wn = 'window') => { const s = b.n(0, 3); let done = false; return (side, i) => { if (side === s && !done) { done = true; return r() < .5 ? 'door' : 'doorway'; } return r() < p ? wn : 'wall'; }; };
  return b;
}

const SOFT = ['Wood', 'Plank', 'Bamboo', 'Brick'], HARD = ['Brick', 'Stone', 'Concrete'], RICH = ['Marble', 'Steel', 'Obsidian', 'Gold', 'Neon'];
const STYLES = [
  ['House', b => { const m = b.of(SOFT), w = b.n(2, 3); b.ring(0, 0, w, 2, 0, m, b.door()); b.pitched(0, 0, w, 1, b.of(['Wood', 'Brick', 'Rusted Iron']), m); b.chest(.6, 0, .6); }],
  ['Manor', b => { const m = b.of(HARD); b.ring(0, 0, 3, 2, 0, m, b.door()); b.plate(0, 0, 3, 2, 1, 'Plank', (x, z) => x === 2 && z === 0); b.ramp(2, 0, 0, 0, 'Plank'); b.ring(0, 0, 3, 2, 1, m, () => b.r() < .6 ? 'window' : 'wall'); b.pitched(0, 0, 3, 2, 'Wood', m); b.chest(.5, 1, 1.4, 1); b.trap('banana', 1.5, 0, 1); }],
  ['Barn', b => { const w = b.n(3, 5); b.ring(0, 0, w, 2, 0, 'Wood', (s, i) => s & 1 ? 'arch' : i % 2 ? 'window' : 'wall'); b.pitched(0, 0, w, 1, 'Rusted Iron', 'Wood'); b.chest(w / 2, 0, .4); b.trap('glue', 1, 0, 1); }],
  ['Tower', b => { const m = b.of(HARD), h = b.n(5, 10); for (let l = 0; l < h; l++) { b.ring(0, 0, 2, 2, l, m, l ? () => b.r() < .3 ? 'slit' : 'wall' : b.door(0)); if (l % 2 === 0 && l) b.plate(0, 0, 2, 2, l, 'Plank', x => x === 1 && b.r() < .5); } b.plate(0, 0, 2, 2, h, m); b.battl(0, 0, 2, 2, h, m); b.chest(1, h, 1, 1); b.trap('turret', .4, h, .4); }],
  ['Skyscraper', b => { const g = b.of(['Glass', 'Glass', 'Concrete', 'Steel']), f = b.of(['Concrete', 'Steel']), w = b.n(2, 3), d = b.n(2, 3), h = b.n(9, 15); for (let l = 0; l < h; l++) { b.ring(0, 0, w, d, l, l % 4 ? g : f, l ? () => 'wall' : b.door(0)); b.posts(0, 0, w, d, l, f); if (l % 3 === 0 && l) b.plate(0, 0, w, d, l, f); } b.plate(0, 0, w, d, h, f); b.ring(0, 0, w, d, h, f, () => 'half'); b.chest(1, h, 1, 2); b.trap('launch', .4, h, .4, 2); }],
  ['Keep', b => { const m = b.of(['Stone', 'Stone', 'Obsidian']), n = 5; b.ring(1, 1, n - 2, n - 2, 0, m, (s, i) => s === 0 && i === 1 ? 'arch' : 'slit'); b.ring(1, 1, n - 2, n - 2, 1, m, () => 'battlement'); for (const [x, z] of [[0, 0], [n - 1, 0], [0, n - 1], [n - 1, n - 1]]) { for (let l = 0; l < 3; l++) b.ring(x, z, 1, 1, l, m); b.fl(x, 3, z, m); b.battl(x, z, 1, 1, 3, m); } b.chest(2.5, 0, 2.5, 2); b.trap('spikes', 2.5, 0, 1.5); b.trap('turret', .5, 3, .5); }],
  ['Watchtower', b => { const m = b.of(SOFT), h = b.n(3, 6); for (let l = 0; l < h; l++) b.posts(0, 0, 1, 1, l, m); b.plate(-1, -1, 3, 3, h, 'Plank'); b.ring(-1, -1, 3, 3, h, m, () => 'half'); b.posts(0, 0, 1, 1, h, m); b.plate(0, 0, 1, 1, h + 1, m); b.chest(.5, h, .5); }],
  ['Chapel', b => { const m = b.of(['Stone', 'Marble', 'Brick']); b.ring(1, 0, 3, 2, 0, m, (s, i) => s === 1 ? (i ? 'wall' : 'doorway') : s === 3 ? null : i % 2 ? 'window' : 'wall'); b.ring(1, 0, 3, 2, 1, m, s => s === 3 ? null : 'window'); b.pitched(1, 0, 3, 2, 'Wood', m); for (let l = 0; l < b.n(4, 6); l++) b.ring(0, 0, 1, 2, l, m, () => l > 2 ? 'arch' : 'wall'); b.chest(1.5, 0, 1, 1); }],
  ['Bunker', b => { const m = b.of(['Concrete', 'Steel', 'Rusted Iron']), w = b.n(3, 4); b.ring(0, 0, w, 3, 0, m, (s, i) => s === 0 && i === 1 ? 'door' : 'slit'); b.ring(1, 1, w - 2, 1, 0, 'Steel', (s, i) => s === 2 && !i ? 'door' : 'wall'); b.plate(0, 0, w, 3, 1, m); b.chest(1.5, 0, 1.5, 2); b.trap('tesla', .5, 0, 2.5); b.trap('mine', 1.5, 0, .5); b.trap('laser', 2.6, 0, .5); }],
  ['Pyramid', b => { const m = b.of(['Stone', 'Brick', 'Gold']), n = 6; for (let l = 0; l < 3; l++) { const s = n - l * 2; for (let i = 1; i < s - 1; i++) { if (!(l === 0 && i === 2)) b.ramp(l + i, l, l, 3, m); b.ramp(l + i, l, l + s - 1, 1, m); b.ramp(l, l, l + i, 0, m); b.ramp(l + s - 1, l, l + i, 2, m); } if (l) b.ring(l, l, s, s, l - 1, m, () => b.r() < .12 ? 'doorway' : 'wall'); } b.fl(2, 3, 2, m); b.fl(3, 3, 3, m); b.fl(2, 3, 3, m); b.fl(3, 3, 2, m); b.chest(3, 0, 3, 2); b.trap('flamer', 2.4, 0, 2.4); b.trap('spikes', 3.6, 0, 2.4); }],
  ['Skybridge', b => { const m = b.of(HARD), h = b.n(2, 4), n = 6; for (const x of [0, n - 1]) { for (let l = 0; l < h; l++) b.ring(x, 0, 1, 1, l, m, () => b.r() < .3 ? 'arch' : 'wall'); } for (let i = 0; i < n; i++) { b.fl(i, h, 0, m); b.ex(i, h, 0, m, 'half'); b.ex(i, h, 1, m, 'half'); } for (let l = 0; l < h; l++) { b.post(3, l, 0, m); b.post(3, l, 1, m); } b.chest(2.5, h, .5); b.trap('fan', 4.5, h, .5); }],
  ['Gate', b => { const m = b.of(['Marble', 'Neon', 'Stone', 'Gold']), h = b.n(3, 6); for (let l = 0; l < h; l++) { b.ring(0, 0, 1, 1, l, m); b.ring(4, 0, 1, 1, l, m); } b.plate(0, 0, 5, 1, h, m); for (let i = 0; i < 5; i++) { b.ex(i, h, 0, m, 'arch'); b.ex(i, h, 1, m, 'arch'); } b.plate(0, 0, 5, 1, h + 1, m); b.chest(2.5, h, .5, 1); b.trap('launch', 2.5, 0, .5, 1); }],
  ['Maze', b => { const m = b.of(['Brick', 'Bamboo', 'Concrete', 'Neon']), n = 6; b.ring(0, 0, n, n, 0, m, (s, i) => i === (s * 2 + 1) % n ? null : 'wall'); for (let x = 0; x < n; x++) for (let z = 0; z < n; z++) { if (z && b.r() < .42) b.ex(x, 0, z, m); if (x && b.r() < .42) b.ez(x, 0, z, m); } b.chest(3.5, 0, 3.5, 2); for (const g of ['spikes', 'glove', 'saw', 'banana', 'glue']) b.trap(g, b.n(0, 5) + .5, 0, b.n(0, 5) + .5); }],
  ['Parking Deck', b => { const h = b.n(2, 4); for (let l = 0; l < h; l++) { for (const x of [0, 2, 4]) for (const z of [0, 3]) b.post(x, l, z, 'Concrete'); b.plate(0, 0, 4, 3, l + 1, 'Concrete', (x, z) => z === 1 && x === (l % 2 ? 1 : 2)); b.ramp(l % 2 ? 1 : 2, l, 1, l % 2 ? 2 : 0, 'Concrete'); b.ring(0, 0, 4, 3, l + 1, 'Concrete', () => 'half'); } b.chest(.5, h, .5); b.trap('tramp', 3.5, h, 2.5); b.trap('slick', 1.5, 0, .5); }],
  ['Warehouse', b => { const m = b.of(['Rusted Iron', 'Steel', 'Brick']), w = b.n(4, 6); for (let l = 0; l < 2; l++) b.ring(0, 0, w, 3, l, m, (s, i) => !l && s & 1 && i === 1 ? 'arch' : l && i % 2 ? 'window' : 'wall'); b.plate(0, 0, w, 3, 2, 'Rusted Iron'); b.chest(1, 0, .5, 1); b.chest(w - 1, 0, 2.5); b.trap('saw', w / 2, 0, 1.5); }],
  ['Arena', b => { const m = b.of(['Concrete', 'Marble', 'Stone']), n = 6; b.ring(0, 0, n, n, 0, m, (s, i) => i === 2 ? 'arch' : 'wall'); b.ring(0, 0, n, n, 1, m, () => 'arch'); b.ring(0, 0, n, n, 2, m, () => 'battlement'); for (let i = 1; i < n - 1; i++) if (i !== 2) { b.ramp(i, 0, 0, 1, m); b.ramp(i, 0, n - 1, 3, m); } b.chest(3, 0, 3, 1); b.trap('vortex', 2, 0, 3); b.trap('glove', 4, 0, 3); }],
  ['Pagoda', b => { const m = b.of(['Wood', 'Bamboo', 'Neon']), h = b.n(3, 5); for (let l = 0; l < h; l++) { const big = l < h - 1; if (big) b.plate(0, 0, 4, 4, l + 1, b.of(['Brick', 'Wood']), (x, z) => x === 1 && z === 1); else b.plate(1, 1, 2, 2, l + 1, 'Wood'); b.ring(1, 1, 2, 2, l, m, l ? () => 'window' : b.door(.8)); if (l) b.ring(0, 0, 4, 4, l, m, (s, i) => i === 1 ? 'half' : null); } b.chest(2.5, h - 1, 2.5, 1); b.trap('tramp', 3.5, 1, 3.5); }],
  ['Temple', b => { const m = b.of(['Marble', 'Marble', 'Stone', 'Gold']), w = b.n(4, 6); for (let x = 0; x <= w; x++) { b.post(x, 0, 0, m); b.post(x, 0, 2, m); b.post(x, 1, 0, m); b.post(x, 1, 2, m); } b.plate(0, 0, w, 2, 2, m); b.pitched(0, 0, w, 2, m, m); b.chest(w / 2, 0, 1, 2); b.trap('laser', w / 2 - 1, 0, 1); b.trap('flamer', w / 2 + 1, 0, 1); }],
  ['Factory', b => { const m = b.of(['Brick', 'Rusted Iron']), w = 4; b.ring(0, 0, w, 3, 0, m, b.door(.4)); b.ring(0, 0, w, 3, 1, m, () => 'window'); b.plate(0, 0, w, 3, 2, 'Concrete'); for (const x of [0, 2]) for (let l = 2; l < b.n(5, 8); l++) b.ring(x, 1, 1, 1, l, 'Brick'); b.chest(3.5, 2, 2.5, 1); b.trap('fan', .5, 2, .5); b.trap('tesla', 2, 0, 1.5); b.trap('saw', 1, 0, .6); }],
  ['Apartments', b => { const m = b.of(['Plank', 'Concrete', 'Brick', 'Marble']), w = b.n(3, 4), h = b.n(3, 6); for (let l = 0; l < h; l++) { b.ring(0, 0, w, 2, l, m, l ? () => b.r() < .65 ? 'window' : 'wall' : b.door(.5)); if (l) { b.plate(0, 0, w, 2, l, 'Plank', (x, z) => x === l % 2 && !z); b.ramp(l % 2, l - 1, 0, l % 2 ? 0 : 2, 'Plank'); for (let i = 0; i < w; i += 2) { b.fl(i, l, 2, 'Concrete'); b.ex(i, l, 3, 'Steel', 'half'); } } } b.plate(0, 0, w, 2, h, 'Concrete'); b.ring(0, 0, w, 2, h, 'Concrete', () => 'half'); b.chest(1, h, 1); b.chest(w - .6, 0, 1.5); }],
];
export const COUNT = STYLES.length * 10;

// Which lots get a structure; the rest stay open for building (bots settle in some of them).
export const lots = (() => {
  const r = rng(90210), all = [];
  for (let i = 0; i < LOTS; i++) for (let j = 0; j < LOTS; j++) all.push([i, j]);
  for (let i = all.length - 1; i > 0; i--) { const k = Math.floor(r() * (i + 1)); [all[i], all[k]] = [all[k], all[i]]; }
  return all.map(([i, j]) => ({ x: -HALF + i * LOT, z: -HALF + j * LOT }));
})();
export const freeLots = lots.slice(COUNT);

export function genStructure(s) {
  const r = rng(7001 + s * 977), [name, fn] = STYLES[s % STYLES.length], b = builder(r), lot = lots[s];
  fn(b);
  b.trap(b.of(['launch', 'tramp', 'fan', 'spikes', 'saw', 'glove', 'banana', 'mine', 'slick', 'glue', 'flamer']), b.n(0, 2) + .5, 0, -.75, b.n(0, 4));   // something silly by the front door
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, top = 0;
  for (const p of b.out) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); top = Math.max(top, p.y + CELL); }
  // centre in the lot, kept on the grid
  const ox = lot.x + Math.round((LOT / 2 - (x0 + x1) / 2) / CELL) * CELL, oz = lot.z + Math.round((LOT / 2 - (z0 + z1) / 2) / CELL) * CELL;
  b.out.forEach((p, i) => { p.x += ox; p.z += oz; p.id = s * 1000 + i; p.s = s; });
  return { s, name: `${name} ${Math.floor(s / STYLES.length) + 1}`, x: ox + (x0 + x1) / 2, z: oz + (z0 + z1) / 2, w: x1 - x0 + 4, d: z1 - z0 + 4, top, pieces: b.out };
}
