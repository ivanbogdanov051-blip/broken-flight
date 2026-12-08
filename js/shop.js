// The shop. Coins are part of the shared world (W.bank), so every browser knows what everyone can afford.
// Offers change every five minutes and are the same for everyone, because they follow from the time alone.
import { rng } from './g.js';
import { T, CHEST, BYNAME } from './catalog.js';

export const START = 60, MOST = 1e7, PERIOD = 300e3;
export const priceOf = t => Math.max(6, T[t].v * 4), worthOf = t => T[t].v;   // what you pay, what you get
const BASICS = [CHEST, ...['Plank Wall', 'Plank Floor', 'Plank Door Wall', 'Brick Wall', 'Steel Wall', 'Wooden Medkit', 'Stone Bomb'].map(n => BYNAME[n])];
const pool = r => T.filter(t => t.r === r && t.k !== 'chest').map(t => t.i), POOLS = [0, 1, 2, 3, 4].map(pool), MIX = [1, 1, 1, 1, 2, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4];
const made = new Map();
export const stock = (n = Math.floor(Date.now() / PERIOD)) => {
  let l = made.get(n); if (l) return l; const r = rng(n * 7919 + 13), seen = new Set(BASICS); r();
  for (const k of MIX) { let t; do { const p = r() < .72 ? POOLS[k].filter(i => T[i].k === 'item') : POOLS[k]; t = p[r() * p.length | 0]; } while (seen.has(t)); seen.add(t); } l = [...seen]; if (made.size > 8) made.clear(); made.set(n, l); return l;
};
export const onSale = t => { const n = Math.floor(Date.now() / PERIOD); return [n, n - 1, n + 1].some(k => stock(k).includes(t)); };   // clocks differ a little
