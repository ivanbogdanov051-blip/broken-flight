// Shared game state and small helpers. Every module hangs its public API on G.
export const G = {
  VERSION: 5,
  auth: true,            // am I the referee right now (or playing alone)?
  mobile: matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches || /Android|iPhone|iPad/i.test(navigator.userAgent),
  actors: new Map(),     // id -> Actor (me, remote players, bots)
  me: null,
  time: 0,               // seconds since boot
  playing: false,
  settings: { quality: 'auto', volume: 0.6, sens: 1, touch: 1, invert: false, shake: true, full: null, first: false },
};

export const CELL = 4;          // everything that is built sits on a 4 m grid
export const LOT = 40;          // one structure per 40 m lot
export const LOTS = 16;
export const HALF = LOT * LOTS / 2;   // map is 640 x 640 m
export const SLOTS = 20, CHEST_SLOTS = 30;

// Collision groups: membership in the high 16 bits, filter in the low 16.
const grp = (m, f) => ((m << 16) | f) >>> 0;
export const B_STATIC = 1, B_ACTOR = 2, B_ITEM = 4, B_LIMB = 8, B_DEBRIS = 16;
export const GR = {
  static: grp(B_STATIC, 0xffff),
  actor: grp(B_ACTOR, B_STATIC | B_ACTOR | B_ITEM),
  item: grp(B_ITEM, B_STATIC | B_ACTOR | B_ITEM | B_LIMB),
  limb: grp(B_LIMB, B_STATIC | B_ITEM),
  debris: grp(B_DEBRIS, B_STATIC | B_DEBRIS),
  qStatic: grp(0xffff, B_STATIC),
};

export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const rand = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
export const pick = a => a[Math.random() * a.length | 0];
export const hyp = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
export const dist = (a, b) => hyp(a.x - b.x, a.y - b.y, a.z - b.z);
export const r2 = v => Math.round(v * 100) / 100;
export const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
let idc = 0;
const sess = Math.random().toString(36).slice(2, 8);
export const newId = () => sess + (idc++).toString(36);

export function rng(seed) {       // mulberry32: identical on every machine
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function hash(str) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
export const store = {
  get(k, d) { try { const v = localStorage.getItem('bf_' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('bf_' + k, JSON.stringify(v)); return true; } catch { return false; } },
};
