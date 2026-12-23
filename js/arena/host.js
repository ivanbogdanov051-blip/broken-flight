// IU Arena: what differs from an ordinary web page. The build puts this file in the place of ../host.js.
// Everything is kept in the storage that Arena provides, which belongs to one player in this game only.
export const iu = globalThis.IUArena;
const spare = new Map();                                    // opened outside Arena: nothing is kept, the game still works
const read = k => { try { return (iu ? iu.storage.getItem(k) : spare.get(k)) ?? null; } catch { return null; } };
const write = (k, v) => { if (iu) iu.storage.setItem(k, v); else spare.set(k, v); };
const parse = s => { try { const v = JSON.parse(s); return v && typeof v === 'object' && !Array.isArray(v) ? v : null; } catch { return null; } };
const num = (v, a, b, d) => typeof v === 'number' && v >= a && v <= b ? v : d, yes = (v, d) => typeof v === 'boolean' ? v : d, col = c => /^#[0-9a-f]{6}$/i.test(c) ? c : '#ffffff';

// Pilots are known by a call sign from these lists. Nobody can type a name, so nobody can type a rude one or their own.
export const FIRST = ['Swift', 'Brave', 'Lucky', 'Turbo', 'Cosmic', 'Happy', 'Sunny', 'Mighty', 'Clever', 'Silver', 'Golden', 'Rapid', 'Jolly', 'Wild', 'Calm', 'Bold', 'Sonic', 'Snowy', 'Stormy', 'Merry', 'Noble', 'Quick', 'Bright', 'Zippy'];
export const LAST = ['Falcon', 'Rocket', 'Comet', 'Otter', 'Panda', 'Robin', 'Tiger', 'Pilot', 'Meteor', 'Badger', 'Koala', 'Dragon', 'Puffin', 'Rabbit', 'Beetle', 'Dolphin', 'Walrus', 'Gecko', 'Wombat', 'Sparrow', 'Yeti', 'Kite', 'Moose', 'Lynx'];
export const names = new Set(FIRST.flatMap(a => LAST.map(b => `${a} ${b}`)));    // main.js adds the names of the bots
export const newSign = () => `${FIRST[Math.random() * FIRST.length | 0]} ${LAST[Math.random() * LAST.length | 0]}`;
export const pilot = s => { if (names.has(s)) return s; let h = 7; for (const c of String(s)) h = (h * 31 + c.codePointAt(0)) >>> 0; return `${FIRST[h % FIRST.length]} ${LAST[(h >>> 8) % LAST.length]}`; };   // the same call sign for everybody who sees it

// The world with your base, your chests and the coins is one entry. It is counted, so an old tab cannot overwrite a newer save.
const PROGRESS = 'progress.v1', LIMIT = 380e3;
export const saves = { n: 0, stale: false, failed: false, onStale: null };
const sent = s => JSON.stringify(s).length;                 // as long as it gets on its way to Arena
export const fit = (s, pid) => {                            // too much for one save: what others built goes first, my own things never
  const len = () => sent(JSON.stringify(s)); if (len() < LIMIT) return s;
  while (len() >= LIMIT && s.pl.some(a => a[7] !== pid)) { const own = s.pl.filter(a => a[7] === pid), rest = s.pl.filter(a => a[7] !== pid).sort((a, b) => b[9] - a[9]); s.pl = own.concat(rest.slice(0, Math.floor(rest.length * .7))); }
  if (len() >= LIMIT) s.tomb = s.tomb.slice(-300); if (len() >= LIMIT) s.br = []; return s;
};
const world = {
  get() { const o = parse(read(PROGRESS)); if (!o || o.v !== 1 || !o.w || typeof o.s !== 'string') return null; saves.n = num(o.n, 0, 1e12, 0); return JSON.stringify({ w: JSON.stringify(o.w), s: o.s }); },
  set(v) {
    const o = parse(read(PROGRESS)); if (o?.v === 1 && num(o.n, 0, 1e12, 0) > saves.n) { if (!saves.stale) { saves.stale = true; saves.onStale?.(); } return; }
    const { w, s } = JSON.parse(v), t = JSON.stringify({ v: 1, n: saves.n + 1, w: JSON.parse(w), s }); try { write(PROGRESS, t); saves.n++; saves.failed = false; } catch (e) { saves.failed = true; throw e; }
  },
};
// A phone and a computer keep settings of their own, so opening the game on one does not change the other.
const SETTINGS = matchMedia('(pointer: coarse)').matches ? 'settings-touch.v1' : 'settings.v1';
const GET = {
  world: world.get,
  settings: () => { const o = parse(read(SETTINGS)) || {}; return JSON.stringify({ quality: ['auto', 'low', 'medium', 'high'].includes(o.quality) ? o.quality : 'auto', volume: num(o.volume, 0, 1, .6), sens: num(o.sens, .2, 3, 1), touch: num(o.touch, .3, 2.5, 1), invert: yes(o.invert, false), shake: yes(o.shake, true), first: yes(o.first, false), full: yes(o.full, null) }); },
  profile: () => { const o = parse(read('profile.v1')) || {}; return JSON.stringify({ name: names.has(o.name) ? o.name : newSign(), color: col(o.color) }); },
};
const NAME = { settings: SETTINGS };
export const keep = {
  get: k => GET[k] ? GET[k]() : read(k + '.v1'),
  set: (k, v) => k === 'world' ? world.set(v) : write(NAME[k] || k + '.v1', v),
};
export const metronome = f => { setInterval(f, 50); };      // no workers in Arena. A hidden tab ticks slowly, and hands the job of referee on

// For the automatic check of IU Arena. It exists from the very beginning; an answer waits until the game has loaded.
export const probe = {};
const ask = async k => { while (!probe.ready?.()) await new Promise(r => setTimeout(r, 40)); return probe[k](); };
globalThis.IUArenaTest = Object.fromEntries(['state', 'save', 'progress', 'join', 'send', 'received'].map(k => [k, () => ask(k)]));
