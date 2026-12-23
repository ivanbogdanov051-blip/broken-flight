// Multiplayer over PeerJS. There is no server and nobody owns the world: every player is connected to every other
// player and keeps a full copy. Someone has to decide ties ("who grabbed it first?") and move the bots, so one browser
// acts as referee. That job is handed on every few minutes, passes on within seconds when the referee leaves, and
// everyone checks the referee's decisions (guard.js). A majority can throw anybody out, the referee included.
import { Peer } from '../lib/peer.js';
import { ed25519 } from '../lib/noble.js';
import { pilot } from './host.js';
import { G, hash, rand, hyp, store, clamp, r2, newId, CHEST_SLOTS } from './g.js';
import { T } from './catalog.js';
import { packP } from './world.js';
import { makeActor, dropActor } from './actor.js';
import { clock, budget, has, lose, KIT } from './guard.js';
import { specOf } from './moves.js';
import { priceOf, worthOf, onSale } from './shop.js';

const params = new URLSearchParams(location.search), NS = 'broken-flight-v2-' + (params.get('room') || 'world').replace(/[^\w-]/g, '').slice(0, 20) + '-', SEATS = 16, W = G.world, F = G.guard;
const rid = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2, '0')).join(''), bytes = h => Uint8Array.from(h.match(/../g) || [], x => parseInt(x, 16)), hex = b => Array.from(b, x => x.toString(16).padStart(2, '0')).join(''), utf = s => new TextEncoder().encode(s);

// Who you are is a key pair kept in this browser. Others only ever see the public half, so nobody can pose as you.
let key = store.get('key', null); if (!/^[0-9a-f]{64}$/.test(key)) store.set('key', key = rid(32));
const pub = hex(ed25519.getPublicKey(bytes(key))), old = store.get('token', null);
const N = G.net = { state: 'connecting', text: 'Looking for players…', room: 0, peers: new Map(), pid: 'p' + pub.slice(0, 16), oldPid: old && 'p' + hash(old), term: 1, termAt: clock(), syncedAt: clock(), wid: rid(6), wb: Date.now(), turn: 300 };
N.sid = rid(4); N.id = N.ref = N.pid + '.' + N.sid; N.seal = s => hash(`sealed|${key}|${s.length}|${s}`);
const links = new Map(), refused = new Map(), banned = new Map(), leftAt = new Map(), votes = new Map(), badWorld = new Map(), known = new Map(), heat = new Map(), absent = new Map();
const ROOM = Peer.room;                                     // only in IU Arena: the room knows who is there, so nobody has to try seats
let peer = null, gen = 0, retry = 0, lastLink = -9, want = null;

const cleanName = s => pilot((typeof s === 'string' ? s : '').replace(/[\u0000-\u001f\u007f​-‏‪-‮]/g, '').trim().slice(0, 16) || 'Pilot');
const cleanHow = s => String(s || 'gravity').replace(/[\u0000-\u001f​-‏‪-‮]/g, '').slice(0, 60);
const cleanCol = c => /^#[0-9a-f]{6}$/i.test(c) ? c : '#ffffff', cleanWorn = l => Array.isArray(l) ? l.filter((t, i) => T[t]?.wear && l.findIndex(u => T[u]?.wear?.slot === T[t].wear.slot) === i).slice(0, 6) : [], cleanInv = l => Array.isArray(l) ? l.filter(i => T[i]).slice(0, 60) : [];
N.cleanName = cleanName;
const info = a => [a.id, a.pid, a.name, a.color, a.kind === 'bot' ? 1 : 0, a.worn, a.inv || [], a.idle ? 1 : 0, a.life || 0];

// ---------- sending ----------
const raw = (q, m) => { try { if (q.c.open) q.c.send(typeof m === 'string' ? m : JSON.stringify(m)); } catch { /* closing */ } };
const mates = () => [...N.peers.values()].filter(q => q.wid === N.wid);
const toMates = m => { const s = JSON.stringify(m); for (const q of mates()) raw(q, s); };
N.cast = (m, except) => { if (!G.auth || !N.peers.size) return; const s = JSON.stringify(m); for (const q of N.peers.values()) if (q.sync && q.id !== except) raw(q, s); };
N.rule = m => { G.onMsg(m); N.cast(m); };                   // a decision: every copy of the world applies the same thing
N.toHost = (m, a = G.me) => { if (G.auth) { if (a) H(m, a); } else { const q = N.peers.get(N.ref); if (q) raw(q, m); } };
const tell = (a, m) => { if (a === G.me) G.onMsg(m); else { const q = N.peers.get(a.id); if (q) raw(q, m); } };
N.notify = (pid, s, snd) => { for (const a of G.actors.values()) if (a.pid === pid && a.kind !== 'bot') tell(a, { k: 'note', s, snd }); };
N.online = () => { let n = 0; for (const a of G.actors.values()) if (a.kind !== 'bot' && !a.idle) n++; return n; };
const setState = (s, text) => { N.state = s; N.text = text; G.ui?.net(); };

// ---------- requests, judged by the referee. `a` is the actor asking; the referee's own player goes through here too ----------
const num = v => typeof v === 'number' && isFinite(v), xyz = m => num(m.x) && num(m.y) && num(m.z);
const ASK = new Set(['take', 'place', 'reclaim', 'pdmg', 'cput', 'cget', 'pick', 'door', 'use', 'inf', 'spawn', 'its', 'hit', 'boom', 'tfx', 'chat', 'kill', 'sync', 'atk', 'home', 'sell', 'buy', 'tpa', 'tpy']);
function H(m, a) {
  const p = m.id !== undefined ? W.pieces.get(m.id) : null, down = a.idle || (a.dead && !a.sim); a.inv = a.inv || [];
  switch (m.k) {
    case 'take': { const it = W.items.get(m.id); if (down || !it || a.inv.length >= 20 || !F.near(a, it, 7)) return; N.rule({ k: 'got', a: a.id, id: it.id, t: it.t }); break; }
    case 'place': { const back = []; for (const q of (Array.isArray(m.l) ? m.l : []).slice(0, 20)) { if (!q || !T[q.t] || !has(a, q.t)) continue; if (down || !xyz(q) || !F.near(a, q, 36) || !W.hostPlace({ ...q }, a.pid, a.name, a)) back.push(q.t); } if (back.length) tell(a, { k: 'back', l: back }); break; }
    case 'reclaim': if (p && p.o === a.pid && !p.c?.length && a.inv.length < 20 && !down && F.near(a, p, 12)) { N.rule({ k: 'rem', id: p.id, a: a.id, t: p.t }); if (T[p.t].k === 'wall') W.support(p); if (T[p.t].k === 'wall' || T[p.t].b) W.settle(p); } break;
    case 'pdmg': { if (!p) return; const d = down ? 0 : F.wall(a, p, clamp(+m.d || 0, 0, 1e5)); if (d > 0) W.hostHurt(p, d, Array.isArray(m.v) ? [0, 1, 2].map(i => clamp(+m.v[i] || 0, -2, 2)) : null, a.pid); if (m.dead && W.pieces.has(p.id)) tell(a, { k: 'fixp', id: p.id, p: p.nat ? 0 : packP(p), hp: p.hp }); break; }
    case 'cput': if (!has(a, m.t)) return; if (p?.c && p.c.length < CHEST_SLOTS && !down && F.near(a, p, 9)) N.rule({ k: 'cmv', id: p.id, a: a.id, t: m.t, d: 1 }); else tell(a, { k: 'back', l: [m.t], s: 'The chest is full' }); break;
    case 'cget': if (!p?.c || !p.c.includes(m.t) || down || a.inv.length >= 20 || !F.near(a, p, 9)) return; if (!F.lock(a, p)) { if (budget(a, 'jam', .4, 1)) tell(a, { k: 'note', s: 'The lock jammed. Try again' }); return; }
      N.rule({ k: 'cmv', id: p.id, a: a.id, t: m.t, d: -1 }); if (p.o && p.o !== a.pid && !(p.warn > G.time)) { p.warn = G.time + 8; N.notify(p.o, `${a.name} is stealing from your chest!`, 'alarm'); } break;
    case 'pick': if (p?.o && p.o !== a.pid && !down && F.near(a, p, 7)) { a.pickId = p.id; a.pickAt = clock(); if (!(p.warn2 > G.time)) { p.warn2 = G.time + 8; N.notify(p.o, `${a.name} is picking the lock on your chest!`, 'alarm'); } } break;
    case 'door': if (p && (!p.o || p.o === a.pid) && !down && F.near(a, p, 9) && budget(a, 'door', 4, 6)) N.rule({ k: 'door', id: p.id, op: p.op ? 0 : 1 }); break;
    case 'use': if (has(a, m.t) && (T[m.t].heal || T[m.t].rush || T[m.t].mt?.frail) && !down) N.rule({ k: 'use', a: a.id, t: m.t }); break;
    case 'inf': if (!budget(a, 'inf', 3, 12)) return; if (!a.sim) { a.name = cleanName(m.n); a.color = cleanCol(m.c); } a.worn = cleanWorn(m.w).filter(t => has(a, t)); a.refit(); a.drawTag(); N.cast({ k: 'inf', a: info(a) }); break;
    case 'spawn': { const n = +m.n | 0; if (!a.sim && (n <= (a.life || 0) || n > (a.life || 0) + 50 || !(a.idle || (a.fallen === a.life && clock() - a.deadAt > 1.4)))) return; const first = a.idle !== false; if (!a.sim && m.name) a.name = cleanName(m.name); N.rule({ k: 'born', a: a.id, n, kit: W.chestsOf(a.pid).length ? 0 : 1 }); if (first) N.rule({ k: 'sys', s: `${a.name} joined` }); break; }
    case 'its': {                                           // dropping or throwing: only what they really carry
      const yes = [], no = [], l = a.inv.slice();
      for (const s of (Array.isArray(m.l) ? m.l : []).slice(0, 60)) {
        if (!Array.isArray(s) || typeof s[0] !== 'string' || s[0].length > 24) continue; const i = l.indexOf(s[1]), o = { x: +s[2], y: +s[3], z: +s[4] }, v = hyp(+s[5], +s[6], +s[7]);
        if (i < 0 || a.idle || !s.slice(2, 8).every(num) || (!a.sim && (W.items.has(s[0]) || v > 85 + F.speed(a) * 1.2))) { no.push(s[0]); continue; }
        if (!a.sim && !F.near(a, o, 6)) { const q = a.ok || a.pos; no.push(s[0]); s[0] = newId(); s[2] = r2(q.x); s[3] = r2(Math.max(.6, q.y)); s[4] = r2(q.z); s[5] = s[6] = s[7] = s[8] = 0; }   // too far from where we last saw them: it falls there
        l.splice(i, 1); s[8] = s[8] ? a.id : 0; if (s[8] && !a.sim) { a.thrown = (a.thrown || []).filter(q => clock() - q.at < 6).slice(-7); a.thrown.push({ t: s[1], id: s[0], at: clock() }); } yes.push(s.slice(0, 10));
      }
      if (yes.length) N.rule({ k: 'its', a: a.id, l: yes }); for (const id of no) if (a.sim) W.unspawn(id); else if (!W.items.has(id)) tell(a, { k: 'itx', id }); break;
    }
    case 'hit': { const to = G.actors.get(m.to), d = to && !to.idle && !down ? F.hit(a, to, m) : 0; if (d > 0) N.rule({ k: 'hit', to: to.id, by: a.id, w: m.w, t: T[m.t] ? m.t : -1, d: Math.round(d), i: Array.isArray(m.i) ? [0, 1, 2].map(i => clamp(+m.i[i] || 0, -60, 60)) : [0, 0, 0], r: clamp(+m.r || 0, 0, 2.5) }); break; }
    case 'boom': {                                          // only a real bomb or a real mine explodes, with its own strength
      if (!xyz(m) || a.idle) return; const b = { k: 'boom', x: r2(m.x), y: r2(m.y), z: r2(m.z), by: a.id, src: a.id };
      if (p) { const t = T[p.t]; if (t.g !== 'mine' || !F.near(a, p, 5)) return; N.rule({ ...b, x: p.x, y: p.y + .2, z: p.z, by: 0, r: 4.5 + t.tier * .8, d: t.tdmg, how: `${p.on ? p.on + "'s" : 'a'} ${t.name}` }); if (W.pieces.has(p.id)) W.hostHurt(p, 1e5, [0, 1, 0], null); return; }
      const it = W.items.get(m.it), t = it && T[it.t]; if (!t?.boom || it.by !== a.id || G.time - it.born > 6 || hyp(it.x - m.x, it.y - m.y, it.z - m.z) > 26) return; W.unspawn(it.id); N.cast({ k: 'itx', id: it.id }); N.rule({ ...b, ty: it.t, r: t.boom, d: t.dmg, how: `an exploding ${t.name}` }); break;
    }
    case 'atk': {                                           // a special attack: they need the item, and the last one must have cooled down
      const worn = m.w ? 1 : 0, s = m.t === -1 && !worn ? specOf(null) : has(a, m.t) && (!worn || a.worn.includes(m.t)) && specOf(T[m.t]); if (!s || down || !Array.isArray(m.d) || m.d.length !== 3 || !m.d.every(num) || Math.abs(hyp(...m.d) - 1) > .1) return;
      if (!a.sim && !F.rested(a, m.t, worn)) return; const e = { k: 'atk', a: a.id, t: m.t, w: worn, d: m.d.map(r2) }; N.cast(e, a.id); if (!a.sim) G.onMsg(e); break;
    }
    case 'home': {                                          // back to their own chest, but not out of a fight or with stolen loot
      if (!p?.c || p.o !== a.pid || down || !budget(a, 'home', .3, 2)) return; const w = G.combat.homeWait(a); if (w.s > (a.sim ? 0 : 1)) return tell(a, { k: 'note', s: w.why }); N.rule({ k: 'home', a: a.id, id: p.id }); break;
    }
    case 'sell': {                                          // like going home: not in a fight, and not with loot that was just stolen
      if (!has(a, m.t)) return; const w = G.combat.homeWait(a).s; if (down || w > (a.sim ? 0 : 1) || !budget(a, 'shop', 8, 40)) return tell(a, { k: 'back', l: [m.t], s: 'The shop is closed to you right now' }); N.rule({ k: 'sell', a: a.id, t: m.t }); break;
    }
    case 'buy': {
      if (!T[m.t] || down) return; const no = s => tell(a, { k: 'note', s }), w = G.combat.homeWait(a).s; if (w > (a.sim ? 0 : 1) || !budget(a, 'shop', 8, 40)) return no('The shop is closed to you right now'); if (!onSale(m.t)) return no('That is sold out'); if (a.inv.length >= 20) return no('Your 20 slots are full'); if (W.coins(a.pid) < priceOf(m.t)) return no('You do not have enough coins'); N.rule({ k: 'buy', a: a.id, t: m.t }); break;
    }
    case 'tpa': {                                           // may I teleport to them? Only they can say yes
      const b = typeof m.to === 'string' && G.actors.get(m.to), no = s => tell(a, { k: 'note', s }); if (!b || b === a || b.idle || down || !budget(a, 'tpa', .12, 3)) return; if (b.dead) return no(`${b.name} is not alive right now`);
      const w = G.combat.homeWait(a); if (w.s > (a.sim ? 0 : 1)) return no(w.why); a.tpq = { to: b.id, t: clock() };
      if (b.kind === 'bot') { const yes = Math.random() < .7; setTimeout(() => { if (G.auth && G.actors.get(b.id) === b && !b.dead) H({ k: 'tpy', from: a.id, y: yes ? 1 : 0 }, b); }, rand(1200, 3000)); } else tell(b, { k: 'tpq', from: a.id, n: a.name }); break;
    }
    case 'tpy': {                                           // their answer
      const r = typeof m.from === 'string' && G.actors.get(m.from); if (!r?.tpq || r.tpq.to !== a.id || clock() - r.tpq.t > 25) return; r.tpq = null; if (!m.y) return tell(r, { k: 'note', s: `${a.name} said no` });
      if (a.dead || a.idle || r.dead || r.idle) return; const w = G.combat.homeWait(r); if (w.s > (r.sim ? 0 : 1)) return tell(r, { k: 'note', s: w.why }); N.rule({ k: 'tpgo', a: r.id, to: a.id }); break;
    }
    case 'tfx': if (p && T[p.t].k === 'trap' && xyz(m) && budget(a, 'tfx', 12, 20)) { const e = { k: 'tfx', id: p.id, x: m.x, y: m.y, z: m.z }; N.cast(e, a.id); if (!a.sim) G.onMsg(e); } break;
    case 'chat': { const s = String(m.s || '').slice(0, 120); if (s && budget(a, 'chat', .8, 4)) N.rule({ k: 'chat', id: a.id, s }); break; }
    case 'kill': if (budget(a, 'kill', .6, 2)) N.rule({ k: 'kill', id: a.id, by: G.actors.has(m.by) ? m.by : 0, how: cleanHow(m.how) }); break;
    case 'sync': { const q = N.peers.get(a.id); if (q && budget(q, 'sync', .05, 2)) sendWorld(q); break; }
  }
}
N.H = H;

// ---------- decisions every copy applies. `inv` is the shared ledger of who carries what ----------
G.onMsg = m => {
  const p = m.id !== undefined ? W.pieces.get(m.id) : null, a = typeof m.a === 'string' ? G.actors.get(m.a) : null, mine = a && a === G.me; if (a && !a.inv) a.inv = [];
  switch (m.k) {
    case 'S': for (const s of m.l) { const b = G.actors.get(s[0]); if (b && !b.sim && (b.kind === 'bot' || (!N.peers.has(b.id) && F.move(b, s)))) b.unpack(s); } break;
    case 'ip': W.applyPoses(m.l); break;
    case 'got': W.unspawn(m.id); if (a && T[m.t]) { a.inv.push(m.t); if (mine) G.player.receive([m.t]); } break;
    case 'its': if (a) for (const s of m.l) lose(a, s[1]); W.unpackItems(m.l, m.rest); break;
    case 'itx': W.unspawn(m.id); break;
    case 'use': if (a && T[m.t]) { lose(a, m.t); if (!a.sim && (T[m.t].heal || T[m.t].rush)) G.combat.eat(a, m.t); if (!a.sim) a.exp = Math.min(100, (a.exp ?? 100) + (T[m.t]?.heal || 0)); } break;
    case 'born': if (a) { a.inv = m.kit ? KIT.slice() : []; if (!a.sim) { F.born(a, m.n); a.worn = []; a.refit(); } a.idle = false; if (mine) N.bornLife = m.n; G.ui.net(); } break;
    case 'php': if (p) { p.hp = m.hp; W.redraw(p); } break;
    case 'brk': if (m.th && G.actors.has(m.th)) G.combat.stole(G.actors.get(m.th)); if (p) W.shatter(p, m.v); W.forget(m.id); break;
    case 'col': W.collapse(m.ids); for (const i of m.ids) W.forget(i); break;
    case 'add': { const q = W.unpackP(m.p); if (a) lose(a, m.p[1]); if (q && W.add(q)) G.fx?.built(q); break; }
    case 'rem': if (p) W.remove(p); W.forget(m.id); if (a && T[m.t]) { a.inv.push(m.t); if (mine) G.player.receive([m.t]); } break;
    case 'fixp': W.fix(m); break;
    case 'mv': if (p) W.moveFree(p, m.y); break;
    case 'door': if (p) { W.setDoor(p, m.op); p.m = Date.now(); } break;
    case 'cmv': if (p?.c && a && T[m.t]) { p.m = Date.now(); if (p.nat) p.touched = 1; if (m.d > 0) { lose(a, m.t); p.c.push(m.t); } else { const i = p.c.indexOf(m.t); if (i >= 0) p.c.splice(i, 1); a.inv.push(m.t); if (mine) G.player.receive([m.t]); } if (m.d < 0 && p.o && p.o !== a.pid) G.combat.stole(a); G.ui.chestChanged(p); } break;
    case 'atk': if (a && !a.sim && Array.isArray(m.d) && m.d.every(num) && specOf(T[m.t]) && (!m.w || T[m.t]?.wear)) { F.special(a, m.t, m.w); G.combat.play(a, m.t, { x: m.d[0], y: m.d[1], z: m.d[2] }, m.w); } break;
    case 'sell': if (a && T[m.t]) { lose(a, m.t); W.setCoins(a.pid, W.coins(a.pid) + worthOf(m.t)); if (mine) G.ui.sold(m.t); } break;
    case 'buy': if (a && T[m.t]) { W.setCoins(a.pid, W.coins(a.pid) - priceOf(m.t)); a.inv.push(m.t); if (mine) { G.player.receive([m.t]); G.sfx('coin'); } } break;
    case 'bank': if (typeof m.p === 'string' && num(m.c) && num(m.m)) W.setCoins(m.p, m.c, m.m); break;
    case 'home': if (a && p?.c) { a.homeAt = clock(); G.combat.warpFx(a.pos); if (mine) G.player.arrive(p); else if (!a.sim) a.homeTo = { x: p.x, z: p.z, t: clock() + 4 }; } break;
    case 'tpq': G.tpa.asked(m); break;
    case 'tpgo': { const b = G.actors.get(m.to); if (a && b) { a.homeAt = clock(); G.combat.warpFx(a.pos); if (mine) G.player.goTo(b); else if (!a.sim) a.homeTo = { x: b.pos.x, z: b.pos.z, t: clock() + 4, r: 40 }; if (b === G.me) G.ui.toast(`${a.name} teleported to you`); } break; }
    case 'cset': if (p?.c) { p.c = cleanInv(m.c).slice(0, CHEST_SLOTS); p.m = Date.now(); G.ui.chestChanged(p); } break;
    case 'regen': W.regen(m.s); break;
    case 'boom': if (xyz(m) && (G.auth || m.src !== N.id)) G.combat.boom(m); break;
    case 'hit': { const b = G.actors.get(m.to); G.combat.fought(b, G.actors.get(m.by)); if (b?.sim) G.combat.take(b, m); else if (b && b.kind !== 'bot') F.struck(b, m); const o = G.actors.get(m.by); if (o && !o.sim) o.exp = Math.min(100, (o.exp ?? 100) + m.d * ((T[m.t]?.mt?.leech || 0) + (o.mods.leech || 0))); break; }
    case 'tfx': if (p && T[p.t].k === 'trap') G.combat.trapFx(p, m); break;
    case 'chat': { const b = G.actors.get(m.id); if (b) { b.speak(String(m.s)); G.ui.chat(b.name, String(m.s), b.color); } break; }
    case 'kill': G.ui.feed(m); break;
    case 'back': if (Array.isArray(m.l)) { G.player.receive(m.l.filter(t => T[t]).slice(0, 20)); G.ui.toast(m.s ? String(m.s).slice(0, 80) : 'That spot is blocked'); } break;
    case 'note': G.ui.toast(String(m.s).slice(0, 120), m.snd === 'alarm'); if (m.snd) G.sfx(m.snd); break;
    case 'drop': G.ui.toast('Supply drop incoming! Follow the orange marker'); G.sfx('drop'); G.drop = { x: m.x, z: m.z, t: G.time + 60 }; break;
    case 'inf': addInfo(m.a); break;
    case 'bye': if (m.id !== N.id) dropActor(m.id); G.ui.net(); break;
    case 'sys': G.ui.chat('', String(m.s).slice(0, 160)); break;
    case 'dg': digest(m); break;
  }
};
const EVENTS = new Set(['S', 'ip', 'got', 'its', 'itx', 'use', 'born', 'php', 'brk', 'col', 'add', 'rem', 'fixp', 'mv', 'door', 'cmv', 'cset', 'regen', 'boom', 'hit', 'tfx', 'chat', 'kill', 'back', 'note', 'drop', 'inf', 'bye', 'sys', 'dg', 'atk', 'home', 'sell', 'buy', 'bank', 'tpq', 'tpgo']);
function addInfo(i, full) {
  if (!Array.isArray(i) || typeof i[0] !== 'string') return; let a = G.actors.get(i[0]); if (i[0] === N.id) { if (a && full) a.inv = cleanInv(i[6]); return; }
  if (!a) { a = makeActor({ id: i[0], pid: String(i[1]), name: cleanName(i[2]), color: cleanCol(i[3]), kind: i[4] ? 'bot' : 'net', worn: cleanWorn(i[5]), inv: cleanInv(i[6]) }); if (!i[4]) { F.born(a, +i[8] || 0); a.idle = a.dead = !!i[7]; } if (a.idle) a.teleport(0, -60, 0); }
  else { a.name = cleanName(i[2]); a.color = cleanCol(i[3]); a.worn = cleanWorn(i[5]); a.refit(); a.drawTag(); } G.ui.net();
}

// ---------- periodic sync ----------
let tS = 0, tI = 0, tG = 0, tH = 0, tD = 0, tP = 0, off = 0, offs = '', dgBad = 0;
const sum = () => { let n = 0, c = 0, b = 0, i = 0, l = 0, $ = 0; for (const e of W.bank.values()) $ += e[0]; for (const p of W.pieces.values()) if (!p.nat) { n++; c += p.c?.length || 0; } for (const s of W.structs) b += s.missing.size; for (const id of W.items.keys()) { i++; l = (l + id.charCodeAt(id.length - 1) * 31 + id.charCodeAt(id.length - 2)) | 0; } return [n, c, b, i, l, $]; };
const digest = m => { const s = sum(); if (s.every((v, i) => v === m.s[i])) dgBad = 0; else if (++dgBad > 1) { dgBad = 0; N.resyncs = (N.resyncs || 0) + 1; N.toHost({ k: 'sync' }); } };   // my copy drifted: ask for a fresh one
N.tick = dt => {
  tS += dt; tI += dt; tG += dt; tH += dt; tD += dt;
  if (tS > 1 / 16) {
    tS = 0; if (G.me && N.peers.size) toMates({ k: 'st', s: G.me.pack() });
    if (G.auth && N.peers.size) {
      const all = [...G.actors.values()], bots = all.filter(a => a.kind === 'bot').map(a => a.pack()), s = JSON.stringify({ k: 'S', l: bots });
      for (const q of N.peers.values()) if (q.sync) { const far = all.filter(a => a.kind === 'net' && !a.idle && a.id !== q.id && q.ln && !q.ln.has(a.id) && clock() - q.since > 8); raw(q, far.length ? { k: 'S', l: [...bots, ...far.map(a => a.pack())] } : s); }   // pass on players this one has no direct line to
    }
  }
  if (tI > .12) { tI = 0; if (G.auth) { const l = W.poses(); if (l.length) N.cast({ k: 'ip', l }); } }
  if (tD > 8) { tD = 0; if (G.auth && N.peers.size) N.cast({ k: 'dg', s: sum() }); }
  if (tG > .5) { F.tick(tG); tG = 0; govern(); } if (tH > 1) { tH = 0; beat(); pockets(); }
};
function pockets() {                                        // my pockets must match what everyone agreed I carry
  const a = G.me; if (!a) return; if (!G.auth && !a.dead && N.bornLife !== a.life) N.toHost({ k: 'spawn', n: a.life }); if (!a.inv || a.dead) { off = 0; return; } const o = (x, y) => x - y;
  const s = G.player.types().sort(o).join(), l = [...a.inv].sort(o).join(), k = s + '|' + l; if (s === l) { off = 0; return; } if (k !== offs) { offs = k; off = 0; return; } if (++off > 2) { off = 0; G.player.setInv(a.inv); }
}
N.sendInfo = () => { const a = G.me; if (a) N.toHost({ k: 'inf', n: a.name, c: a.color, w: a.worn }); };
N.botJoined = a => N.cast({ k: 'inf', a: info(a) }); N.left = id => N.cast({ k: 'bye', id });
N.say = s => { s = s.trim().slice(0, 120); if (s && G.me) N.toHost({ k: 'chat', s }); };

// ---------- who is the referee? ----------
const rank = (o, term) => `${o.cls ? 1 : 0}${o.hid ? 1 : 0}${hash(term + o.id)}`, byRank = term => (a, b) => rank(a, term) < rank(b, term) ? -1 : 1;     // computers before phones, visible tabs before hidden ones, then by lot
const self = () => ({ id: N.id, cls: G.mobile ? 1 : 0, hid: document.hidden ? 1 : 0 }), burden = o => (o.cls ? 2 : 0) + (o.hid ? 1 : 0);
const beat = () => { if (!N.peers.size) return; const { cls, hid } = self(), s = JSON.stringify({ k: 'hb', w: N.wid, b: N.wb, r: N.ref, n: N.term, cls, hid, pl: [peer?.id, ...mates().map(q => q.pe)].filter(Boolean), ln: [...N.peers.keys()] }); for (const q of N.peers.values()) raw(q, s); };
const gone = () => { if (N.ref === N.id) return false; const q = N.peers.get(N.ref); return !q || clock() - q.rx > 4.5; };
function seat(id, term) {
  const was = G.auth; N.ref = id; N.term = term; N.termAt = clock(); N.lost = 0; dgBad = 0; G.auth = id === N.id;
  for (const a of G.actors.values()) if (a.kind === 'bot') { a.setSim(G.auth); if (G.auth && !was) { a.mode = null; a.foe = null; a.worn = a.worn.filter(t => has(a, t)); } }
  for (const q of N.peers.values()) { q.sync = G.auth && q.wid === N.wid; if (q.wid === N.wid && q.id === id) q.ref = id; }
  if (G.auth) toMates({ k: 'seat', n: term }); else { const q = N.peers.get(id), b = q?.buf; if (b) { q.buf = null; for (const m of b) event(q, m); } } for (const q of N.peers.values()) if (q.id !== id) q.buf = null; beat();
}
const claim = q => { if (q.claim > N.term && q.wid === N.wid && q.id !== N.ref && gone()) seat(q.id, q.claim); };
function alone() { N.wid = rid(6); N.wb = Date.now(); for (const a of [...G.actors.values()]) if (a.kind === 'net') dropActor(a.id); seat(N.id, 1); }
function govern() {
  meet(); const t = clock(); for (const q of [...links.values()]) if (t - q.rx > (q.ok ? 20 : ROOM ? 4 : 14)) drop(q); for (const q of N.peers.values()) claim(q); const team = mates();
  // Two groups met: the smaller one moves in with the bigger one, and a newer world gives way to an older one.
  if (!want && t - lastLink > 1) {
    const g = new Map(); for (const q of N.peers.values()) if (q.wid && q.wid !== N.wid && !(badWorld.get(q.wid) > t)) { const e = g.get(q.wid) || { n: 0, b: q.wb, w: q.wid, ref: q.ref }; e.n++; g.set(q.wid, e); }
    const me = { n: team.length + 1, b: N.wb, w: N.wid }, over = (a, b) => a.n - b.n || b.b - a.b || (a.w < b.w ? 1 : -1);
    for (const e of g.values()) { const r = N.peers.get(e.ref); if (over(e, me) > 0 && r?.wid === e.w && t - r.rx < 3) { want = { w: e.w, ref: e.ref, t, q: r }; raw(r, { k: 'join', n: G.profile.name, c: G.profile.color, worn: G.me?.worn || [], inv: G.player?.types?.() || [], on: !!(G.me && !G.me.dead), life: G.me?.life || 0, save: W.snapshot(false) }); break; } }
  }
  if (want && t - want.t > 15) { badWorld.set(want.w, t + 30); want = null; }
  if (gone()) {                                             // the referee left: the next in line takes over
    N.lost = N.lost || t; const l = [self(), ...team.filter(q => q.id !== N.ref && t - q.rx < 4)].sort(byRank(N.term)), i = l.findIndex(o => o.id === N.id); if (t - N.lost >= i * 1.6) seat(N.id, N.term + 1);
  } else N.lost = 0;
  if (!G.auth) return;
  const by = new Map([[N.id, 1]]); for (const q of team) by.set(q.ref, (by.get(q.ref) || 0) + 1);    // two referees in one world: the one with fewer followers stands down and moves back in
  if (t - N.termAt > 4) for (const [id, n] of by) { const q = id !== N.id && N.peers.get(id), mine = by.get(N.id); if (q && q.wid === N.wid && q.ref === id && (n > mine || (n === mine && (q.term < N.term || (q.term === N.term && id < N.id))))) return alone(); }
  for (const a of [...G.actors.values()]) if (a.kind === 'net') { if (N.peers.has(a.id)) a.missT = 0; else { a.missT = a.missT || t; if (t - a.missT > 4) depart(a); } }
  const me = self(), next = team.filter(q => q.sync && q.ref === N.id && t - q.rx < 2 && t - q.since > 6).sort(byRank(N.term + 1))[0];
  if (next && ((t - N.termAt > N.turn && burden(next) <= burden(me)) || (burden(next) < burden(me) && t - N.termAt > 3))) { toMates({ k: 'pass', to: next.id, n: N.term + 1 }); return seat(next.id, N.term + 1); }
  if ((tP += .5) > 12) {                                    // look for people we are not connected to
    tP = 0; if (ROOM) return; const lo = Math.min(...[peer?.id, ...team.map(q => q.pe)].map(slotOf)); for (let i = 0; i < Math.min(lo, 4); i++) dial(NS + N.room + '-' + i); if (!team.length) { let n = 3; for (const [id, at] of [...known]) if (t - at > 600) known.delete(id); else if (n-- > 0) { known.delete(id); known.set(id, at); dial(id); } }
  }
}
function meet() {                                          // IU Arena: a line to everybody in the room. One of two calls, so that nobody needs more lines than allowed; if that does not work, the other one
  if (!ROOM || !peer?.open) return; const here = new Set(ROOM.others().map(i => NS + i)); for (const q of [...links.values()]) if (here.has(q.pe)) q.gone = 0; else { q.gone = q.gone || clock(); if (clock() - q.gone > 1) drop(q); }   // who left the room does not come back on the same line
  for (const id of here) if (links.has(id)) absent.delete(id); else { const t = absent.get(id) ?? clock(); absent.set(id, t); if (clock() - t > (peer.id > id ? .3 : 7)) { absent.set(id, clock()); dial(id); } }
}
function depart(a) {                                        // whatever was not in a chest falls to the floor
  leftAt.set(a.pid, clock()); const p = a.pos, name = a.name, shown = !a.idle;
  if (a.inv?.length && !a.dead && shown) N.rule({ k: 'its', a: a.id, l: a.inv.map(t => [newId(), t, r2(p.x + rand(-1, 1)), r2(p.y + rand(.3, 1.4)), r2(p.z + rand(-1, 1)), r2(rand(-4, 4)), r2(rand(2, 6)), r2(rand(-4, 4)), 0, 0]) });
  N.rule({ k: 'bye', id: a.id }); if (shown) N.rule({ k: 'sys', s: `${name} left` });
}

// ---------- moving in ----------
const sendWorld = q => { q.sync = true; raw(q, { k: 'world', w: W.snapshot(true), a: [...G.actors.values()].map(info), S: [...G.actors.values()].map(a => a.pack()), wid: N.wid, wb: N.wb, n: N.term }); };
function welcome(q, m) {                                    // referee: someone wants in
  if (!G.auth || !budget(q, 'join', .05, 2)) return; F.newcomer(); toMates({ k: 'new' }); try { W.merge(m.save, q.pid); } catch (e) { console.warn('could not merge a newcomer\'s world', e); }
  let a = G.actors.get(q.id); const fresh = !a;
  if (fresh) {
    a = makeActor({ id: q.id, pid: q.pid, name: cleanName(m.n), color: cleanCol(m.c), kind: 'net', inv: [] }); F.born(a, clamp(+m.life | 0, 0, 1e6)); a.idle = a.dead = !m.on; if (!m.on) a.teleport(0, -60, 0);
    if (m.on && clock() - (leftAt.get(q.pid) ?? -1e9) > 900) a.inv = cleanInv(m.inv).slice(0, 20).filter(t => T[t].r < 2 || KIT.includes(t));   // rare things found while alone stay behind, or they could be made up
  }
  a.worn = cleanWorn(m.worn).filter(t => has(a, t)); a.refit(); q.wid = N.wid; q.ref = N.id; q.term = N.term; N.cast({ k: 'inf', a: info(a) }, q.id); sendWorld(q); if (fresh && m.on) N.rule({ k: 'sys', s: `${a.name} joined` }); G.ui.net();
}
function settle(q, m) {                                     // newcomer: switch to the shared world
  const again = q.id === N.ref && m.wid === N.wid; if (!again && !(want && q.id === want.ref)) return; want = null; G.combat.proj.length = G.combat.shots.length = G.combat.zones.length = 0; for (const a of [...G.actors.values()]) if (a !== G.me) dropActor(a.id);
  G.auth = false; W.restore(m.w); const me = G.me, i = m.a.find(i => i[0] === N.id), there = me && !me.dead && i && !i[7] && i[8] === me.life; for (const i of m.a) addInfo(i, there); for (const s of m.S) { const a = G.actors.get(s[0]); if (a && a !== me && !a.idle) a.unpack(s); }
  N.wid = m.wid; N.wb = m.wb; N.syncedAt = clock(); q.wid = m.wid; W.viewDirty = true; seat(q.id, m.n); if (again) return;
  N.bornLife = there ? me.life : -1; if (there) { const n = G.player.types().length; G.player.setInv(me.inv); if (G.player.types().length < n) G.ui.toast('Rare things you found while alone stayed behind'); } setState('online', 'Online'); if (me) { if (!there && !me.dead) N.toHost({ k: 'spawn', n: me.life, name: me.name }); N.sendInfo(); }
}

// ---------- keeping it fair: strikes, votes, bans ----------
N.strike = (who, n, why) => {
  const pid = who?.pid; if (!pid || who.kind === 'bot' || pid === N.pid) return; const t = clock(), h = heat.get(pid) || { v: 0, t }; h.v = Math.max(0, h.v - (t - h.t) / 6) + n; h.t = t; heat.set(pid, h); (N.log = N.log || []).push(why); if (N.log.length > 50) N.log.shift();
  if (h.v > 11 && !(h.flag > t - 60)) { h.flag = t; toMates({ k: 'flag', p: pid }); vote(N.pid, pid); }
};
function vote(from, pid) {                                  // more than half of the others must agree
  if (pid === N.pid) return; const t = clock(), v = votes.get(pid) || new Map(); v.set(from, t); votes.set(pid, v); const jury = new Set([N.pid, ...mates().filter(q => t - q.since > 30).map(q => q.pid)]); jury.delete(pid);
  let n = 0; for (const [p, at] of v) if (jury.has(p) && t - at < 300) n++; if (n * 2 <= jury.size) return;
  votes.delete(pid); banned.set(pid, t + 1800); let name = ''; for (const a of G.actors.values()) if (a.pid === pid) name = a.name; for (const q of [...N.peers.values()]) if (q.pid === pid) { raw(q, { k: 'no' }); drop(q); } G.ui.chat('', `${name || 'A player'} was removed for cheating`);
}

// ---------- lines between players ----------
const slotOf = id => +(String(id).match(/-(\d+)$/)?.[1] ?? 99);
function drop(q) { if (q.shut) return; q.shut = true; if (want?.q === q) want = null;   // the question went down with the line: ask again on the next one
  if (links.get(q.pe) === q) links.delete(q.pe); if (q.id && N.peers.get(q.id) === q) { N.peers.delete(q.id); G.ui.net(); } setTimeout(() => { try { q.c.close(); } catch { /* closed */ } }, 80); }
function dial(id) { if (!peer?.open || id === peer.id || links.has(id) || refused.get(id) > clock() || !String(id).startsWith(NS)) return; try { const c = peer.connect(id, { reliable: true, serialization: 'binary' }); if (c) wire(c, true); } catch { /* broker is away */ } }
function wire(c, out) {
  const g = gen, q = { c, pe: c.peer, out, rx: clock(), since: clock(), nonce: rid(12) }; if (!out && links.size > SEATS * 2) return c.close(); if (!links.get(q.pe)?.ok) links.set(q.pe, q);
  c.on('open', () => { if (g === gen) { q.rx = clock(); raw(q, { k: 'hi', v: G.VERSION, pub, sid: N.sid, x: q.nonce }); } });
  c.on('data', d => { if (g === gen && !q.shut) try { data(q, d); } catch (e) { console.warn('bad message', e); } }); c.on('close', () => drop(q)); c.on('error', () => drop(q));
}
function data(q, d) {
  if (typeof d !== 'string' || d.length > 6e6 || !budget(q, 'msg', 250, 1500)) { if (q.ok) N.strike(q, .1, 'flooding'); return; } const m = JSON.parse(d); if (!m || typeof m !== 'object') return; q.rx = clock();
  if (m.k === 'no') { refused.set(q.pe, clock() + 600); return drop(q); }
  if (m.k === 'hi') {
    if (q.pub || !/^[0-9a-f]{64}$/.test(m.pub) || !/^[0-9a-f]{8}$/.test(m.sid)) return; if (m.v !== G.VERSION) { if (m.v > G.VERSION) G.ui.toast('A newer version is out. Reload the page to play with the others'); return drop(q); }
    q.pub = m.pub; q.pid = 'p' + m.pub.slice(0, 16); q.nid = q.pid + '.' + m.sid; if (banned.get(q.pid) > clock()) { raw(q, { k: 'no' }); return drop(q); } if (q.nid === N.id) return drop(q); raw(q, { k: 'sig', s: hex(ed25519.sign(utf(`bf2|${m.x}|${peer.id}|${q.pe}`), bytes(key))) }); return;
  }
  if (m.k === 'sig') {                                      // proof that they hold the key they claim
    if (q.ok || !q.pub) return; let ok = false; try { ok = ed25519.verify(bytes(m.s), utf(`bf2|${q.nonce}|${q.pe}|${peer.id}`), bytes(q.pub)); } catch { /* malformed */ } if (!ok) return drop(q);
    const o = N.peers.get(q.nid); if (o && clock() - o.rx < 3 && o.out !== q.out && (o.out ? peer.id : o.pe) > (q.out ? peer.id : q.pe)) return drop(q);   // we called each other at once: keep one line
    q.ok = true; q.id = q.nid; if (o) { for (const k of ['wid', 'wb', 'ref', 'term', 'sync', 'cls', 'hid', 'ln', 'claim']) q[k] = o[k]; drop(o); } N.peers.set(q.id, q); links.set(q.pe, q); known.set(q.pe, clock()); lastLink = clock(); beat(); return;
  }
  if (!q.ok) return;
  switch (m.k) {
    case 'hb': q.wid = String(m.w).slice(0, 20); q.wb = +m.b || 0; q.ref = String(m.r); q.term = +m.n || 0; q.cls = m.cls ? 1 : 0; q.hid = m.hid ? 1 : 0; q.ln = new Set(Array.isArray(m.ln) ? m.ln.slice(0, 40) : []); known.set(q.pe, clock());
      for (const id of (Array.isArray(m.pl) ? m.pl : []).slice(0, SEATS)) if (typeof id === 'string' && id !== peer.id && !links.has(id)) { q.miss = q.miss || {}; q.miss[id] = q.miss[id] || clock(); if (peer.id > id || clock() - q.miss[id] > 6) { q.miss[id] = clock() + 10; dial(id); } } return;
    case 'st': { const a = G.actors.get(q.id); if (a && !a.sim && q.wid === N.wid && Array.isArray(m.s) && m.s[0] === a.id) { if (!has(a, m.s[11])) m.s[11] = -1; if (F.move(a, m.s)) a.unpack(m.s); } return; }
    case 'seat': if (q.wid === N.wid) { q.claim = +m.n || 0; claim(q); } return;
    case 'pass': if (q.id === N.ref && q.wid === N.wid && m.n === N.term + 1) seat(String(m.to), m.n); return;
    case 'flag': if (typeof m.p === 'string' && q.wid === N.wid && budget(q, 'flag', .05, 3)) vote(q.pid, m.p); return;
    case 'join': return welcome(q, m);
    case 'world': return settle(q, m);
    case 'new': if (q.id === N.ref) F.newcomer(); return;
  }
  if (q.wid !== N.wid) return; if (G.auth) { const a = G.actors.get(q.id); if (a && ASK.has(m.k)) H(m, a); return; }
  if (q.id === N.ref) event(q, m); else if (q.claim > N.term && EVENTS.has(m.k)) { (q.buf = q.buf || []).push(m); if (q.buf.length > 600) q.buf.shift(); }   // a new referee I have not been told about yet
}
function event(q, m) { if (!EVENTS.has(m.k) || !F.audit(m, q)) return; try { G.onMsg(m); } catch (e) { console.error(m.k, e); } }

// ---------- getting online. Each room has 16 numbered seats at the PeerJS broker; a taken seat is someone to call ----------
const later = (f, ms) => { const g = gen; setTimeout(() => { if (g === gen) f(); }, ms); };
function reset() { gen++; const p = peer; peer = null; for (const q of [...links.values(), ...N.peers.values()]) drop(q); want = null; if (p) setTimeout(() => { try { p.destroy(); } catch { /* already gone */ } }, 100); }
N.start = () => { reset(); setState('connecting', 'Looking for players…'); sit(0, []); };
function sit(i, taken) {
  if (i >= SEATS) { N.room++; return N.start(); } const g = gen, p = peer = new Peer(NS + (ROOM ? ROOM.self() : N.room + '-' + i), { debug: 0 }); let open = false; const live = () => g === gen && p === peer;
  p.on('open', () => { if (!live()) return; setState('online', 'Online'); if (open) return; open = true; retry = 0; if (ROOM) return; for (const k of taken) dial(NS + N.room + '-' + k); for (let k = i + 1; k < Math.min(SEATS, i + 4); k++) dial(NS + N.room + '-' + k); });
  p.on('connection', c => { if (live()) wire(c, false); else c.close(); });
  p.on('disconnected', () => { if (live() && open) later(() => { if (live() && p.disconnected && !p.destroyed) try { p.reconnect(); } catch { /* next time */ } }, 2500); });
  p.on('error', e => {
    if (!live()) return; if (e.type === 'peer-unavailable') { const q = links.get(String(e.message).match(/peer (\S+)/)?.[1]); if (q && !q.ok) drop(q); return; }
    if (!open && e.type === 'unavailable-id') { p.destroy(); later(() => sit(i + 1, [...taken, i]), ROOM ? 1500 : 20); return; }
    if (['network', 'server-error', 'socket-error', 'socket-closed', 'unavailable-id'].includes(e.type)) { if (!N.peers.size) offline(); else later(() => { if (live() && p.disconnected && !p.destroyed) try { p.reconnect(); } catch { /* next time */ } }, 8000); }
  });
  later(() => { if (!open && live()) offline(); }, 12000);
}
function offline() { reset(); retry = Math.min(retry + 1, 6); setState('offline', 'Offline, retrying…'); later(N.start, 4000 * retry); }
setInterval(() => { if (peer?.destroyed && !N.peers.size && N.state === 'online') offline(); }, 5000);
document.addEventListener('visibilitychange', () => { beat(); if (!document.hidden) { tP = 99; if (peer?.disconnected && !peer.destroyed) try { peer.reconnect(); } catch { /* next time */ } } });
addEventListener('pagehide', e => { if (!e.persisted) try { peer?.destroy(); } catch { /* closing */ } });
