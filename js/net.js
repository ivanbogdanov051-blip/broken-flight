// Multiplayer over PeerJS. There is no game server: one player's browser is the host (the "authority"),
// everyone else connects to it. The host has a well-known id, so the public world is found automatically.
// If the host leaves, whoever claims the id first becomes the new host; all clients mirror the full world, so nothing is lost.
import { Peer } from '../lib/peer.js';
import { G, hash, rand, hyp, store, clamp, CHEST_SLOTS } from './g.js';
import { T } from './catalog.js';
import { packP } from './world.js';
import { makeActor, dropActor } from './actor.js';

const params = new URLSearchParams(location.search), NS = 'broken-flight-public-v1-' + (params.get('room') || 'world').replace(/[^\w-]/g, '').slice(0, 20), MAX = 20, W = G.world;
const N = G.net = { state: 'starting', room: 0, conns: new Map() };
let peer = null, up = null, lastRx = 0, gen = 0, retry = 0;

N.token = store.get('token', null); if (!N.token) store.set('token', N.token = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join(''));
N.pid = 'p' + hash(N.token); N.sid = Math.random().toString(36).slice(2, 7).padEnd(5, 'x');
const cleanName = s => (typeof s === 'string' ? s : '').replace(/[\u0000-\u001f\u007f​-‏‪-‮]/g, '').trim().slice(0, 16) || 'Pilot';
const cleanCol = c => /^#[0-9a-f]{6}$/i.test(c) ? c : '#ffffff', cleanWorn = l => Array.isArray(l) ? l.filter(i => T[i]?.wear).slice(0, 4) : [];
N.cleanName = cleanName;
const info = a => [a.id, a.pid, a.name, a.color, a.kind === 'bot' ? 1 : 0, a.worn];

// ---------- sending ----------
const raw = (c, m) => { try { if (c.open) c.send(JSON.stringify(m)); } catch { /* closing */ } };
N.cast = (m, except) => { if (!G.auth || !N.conns.size) return; const s = JSON.stringify(m); for (const [c, a] of N.conns) if (a && a !== except) try { if (c.open) c.send(s); } catch { /* closing */ } };
N.toHost = m => { if (G.auth) H(m, G.me); else if (up) raw(up, m); };
N.relay = m => { if (G.auth) N.cast(m); else if (up) raw(up, { k: 'rl', m }); };
const connOf = a => { for (const [c, b] of N.conns) if (b === a) return c; };
N.give = (a, l) => { if (!l.length) return; if (a === G.me) G.player.receive(l); else if (a.kind === 'bot') a.inv.push(...l); else { const c = connOf(a); if (c) raw(c, { k: 'give', l }); } };
N.notify = (pid, s, snd) => { for (const a of G.actors.values()) if (a.pid === pid) { if (a === G.me) G.onMsg({ k: 'note', s, snd }); else { const c = connOf(a); if (c) raw(c, { k: 'note', s, snd }); } } };
N.online = () => { let n = 0; for (const a of G.actors.values()) if (a.kind !== 'bot' && !a.idle) n++; return n; };
const setState = (s, text) => { N.state = s; N.text = text; G.ui?.net(); };

// ---------- requests handled by the authority. `a` is the actor asking ----------
const RELAY = new Set(['its', 'hit', 'boom', 'tfx', 'chat', 'kill']);
const close = (a, p, d) => hyp(a.pos.x - p.x, a.pos.y - p.y, a.pos.z - p.z) < d;
function H(m, a) {
  const p = m.id !== undefined ? W.pieces.get(m.id) : null;
  switch (m.k) {
    case 'take': { const it = W.items.get(m.id); if (!it || !close(a, it, 16)) return; W.unspawn(it.id); N.cast({ k: 'itx', id: it.id }); N.give(a, [it.t]); break; }
    case 'eat': if (W.unspawn(m.id)) N.cast({ k: 'itx', id: m.id }); break;
    case 'place': { const back = []; for (const q of (Array.isArray(m.l) ? m.l : []).slice(0, 20)) if (!q || !W.hostPlace({ ...q }, a.pid, a.name)) { if (T[q?.t]) back.push(q.t); } N.give(a, back); if (back.length && a === G.me) G.ui.toast('That spot is blocked'); break; }
    case 'reclaim': if (p && p.o === a.pid && !(p.c?.length) && close(a, p, 16)) { W.tomb.set(p.id, Date.now()); W.remove(p); N.cast({ k: 'rem', id: p.id }); N.give(a, [p.t]); if (T[p.t].k === 'wall') { W.support(p); W.settle(p); } } break;
    case 'pdmg': if (p) W.hostHurt(p, clamp(+m.d || 0, 0, 1e5), Array.isArray(m.v) ? m.v.slice(0, 3).map(v => clamp(+v || 0, -2, 2)) : null, a.pid, !!m.dead); break;
    case 'cput': if (T[m.t]) { if (p?.c && p.c.length < CHEST_SLOTS && close(a, p, 12)) { p.c.push(m.t); touched(p); } else N.give(a, [m.t]); } break;
    case 'cget': if (p?.c && p.c[m.i] === m.t && close(a, p, 12)) { p.c.splice(m.i, 1); touched(p); N.give(a, [m.t]); if (p.o && p.o !== a.pid && !(p.warn > G.time)) { p.warn = G.time + 8; N.notify(p.o, `${a.name} is stealing from your chest!`, 'alarm'); } } break;
    case 'pick': if (p?.o && p.o !== a.pid && !(p.warn2 > G.time)) { p.warn2 = G.time + 8; N.notify(p.o, `${a.name} is picking the lock on your chest!`, 'alarm'); } break;
    case 'door': if (p && (!p.o || p.o === a.pid) && close(a, p, 12)) { W.setDoor(p, p.op ? 0 : 1); p.m = Date.now(); N.cast({ k: 'door', id: p.id, op: p.op }); } break;
    case 'inv': a.inv = Array.isArray(m.l) ? m.l.filter(i => T[i]).slice(0, 20) : []; break;
    case 'inf': a.name = cleanName(m.n); a.color = cleanCol(m.c); a.worn = cleanWorn(m.w); a.refit(); a.drawTag(); if (!a.idle) N.cast({ k: 'inf', a: info(a) }, a); break;
    case 'st': if (!Array.isArray(m.s) || m.s[0] !== a.id) return; a.unpack(m.s); if (a.idle) { a.idle = false; N.cast({ k: 'inf', a: info(a) }, a); const s = { k: 'sys', s: `${a.name} joined` }; N.cast(s, a); G.onMsg(s); G.ui.net(); } break;
    case 'rl': { const r = m.m; if (!r || !RELAY.has(r.k)) return; if (r.k === 'chat') { if (G.time - (a.chatT || -9) < .6) return; a.chatT = G.time; r.id = a.id; r.s = String(r.s || '').slice(0, 120); } if (r.k === 'kill') r.id = a.id; if (r.k === 'its') r.l = (r.l || []).slice(0, 40); N.cast(r, a); G.onMsg(r); break; }
  }
}
N.H = H;
const touched = p => { p.m = Date.now(); if (p.nat) { p.touched = 1; W.structs[p.s].t = Math.max(W.structs[p.s].t, 0); } N.cast({ k: 'cset', id: p.id, c: p.c }); G.ui?.chestChanged(p); };

// ---------- events every machine applies ----------
G.onMsg = m => {
  const p = m.id !== undefined ? W.pieces.get(m.id) : null;
  switch (m.k) {
    case 'S': for (const s of m.l) G.actors.get(s[0])?.unpack(s); break;
    case 'ip': W.applyPoses(m.l); break;
    case 'its': W.unpackItems(m.l, m.rest); break;
    case 'itx': W.unspawn(m.id); break;
    case 'php': if (p) { p.hp = m.hp; W.dirty.add(T[p.t].g); } break;
    case 'brk': if (p) W.shatter(p, m.v); break;
    case 'col': W.collapse(m.ids); break;
    case 'add': { const q = W.unpackP(m.p); if (q && W.add(q)) G.fx.built(q); break; }
    case 'rem': if (p) W.remove(p); if (p && !p.nat) W.tomb.set(p.id, Date.now()); break;
    case 'mv': if (p) W.moveFree(p, m.y); break;
    case 'door': if (p) W.setDoor(p, m.op); break;
    case 'cset': if (p) { p.c = m.c; p.m = Date.now(); if (p.nat) p.touched = 1; G.ui.chestChanged(p); } break;
    case 'regen': W.regen(m.s); break;
    case 'boom': if ([m.x, m.y, m.z].every(Number.isFinite)) G.combat.boom(m); break;
    case 'hit': { const a = G.actors.get(m.to); if (a?.sim) G.combat.take(a, m); break; }
    case 'tfx': if (p && T[p.t].k === 'trap') G.combat.trapFx(p, m); break;
    case 'chat': { const a = G.actors.get(m.id); if (a) { a.speak(String(m.s)); G.ui.chat(a.name, String(m.s), a.color); } break; }
    case 'kill': G.ui.feed(m); break;
    case 'give': G.player.receive(m.l); break;
    case 'note': G.ui.toast(m.s, m.snd === 'alarm'); if (m.snd) G.sfx(m.snd); break;
    case 'drop': G.ui.toast('Supply drop incoming! Follow the orange marker'); G.sfx('drop'); G.drop = { x: m.x, z: m.z, t: G.time + 60 }; break;
    case 'inf': addInfo(m.a); break;
    case 'bye': dropActor(m.id); G.ui.net(); break;
    case 'sys': G.ui.chat('', m.s); break;
  }
};
function addInfo(i) {
  let a = G.actors.get(i[0]); if (a === G.me && a) return;
  if (!a) a = makeActor({ id: i[0], pid: i[1], name: cleanName(i[2]), color: cleanCol(i[3]), kind: i[4] ? 'bot' : 'net', worn: cleanWorn(i[5]), inv: [] });
  else { a.name = cleanName(i[2]); a.color = cleanCol(i[3]); a.worn = cleanWorn(i[5]); a.refit(); a.drawTag(); } G.ui.net(); return a;
}

// ---------- periodic sync ----------
let tS = 0, tI = 0, tInv = 0;
N.tick = dt => {
  tS += dt; tI += dt; tInv += dt;
  if (tS > 1 / 16) { tS = 0; if (G.auth) { if (N.conns.size) N.cast({ k: 'S', l: [...G.actors.values()].map(a => a.pack()) }); } else if (G.me) N.toHost({ k: 'st', s: G.me.pack() }); }
  if (tI > .12) { tI = 0; if (G.auth) { const l = W.poses(); if (l.length) N.cast({ k: 'ip', l }); } }
  if (tInv > 1) { tInv = 0; if (!G.auth && !G.me) N.toHost({ k: 'ping' }); const now = performance.now(); if (!G.auth && now - lastRx > 9000) lost(); if (G.auth) for (const [c, a] of N.conns) if (now - c.rx > 20000) { c.close(); gone(c, a); } }
};
N.sendInfo = () => { const a = G.me; if (!a) return; if (G.auth) N.cast({ k: 'inf', a: info(a) }); else N.toHost({ k: 'inf', n: a.name, c: a.color, w: a.worn }); };
N.sendInv = l => { if (!G.auth) N.toHost({ k: 'inv', l }); };
N.botJoined = a => N.cast({ k: 'inf', a: info(a) }); N.left = id => N.cast({ k: 'bye', id });
N.say = s => { s = s.trim().slice(0, 120); if (!s || !G.me) return; const m = { k: 'chat', id: G.me.id, s }; N.relay(m); G.onMsg(m); };

// ---------- connecting ----------
const opts = { debug: 0 };
function reset() { gen++; const p = peer; peer = null; up = null; for (const c of N.conns.keys()) c.close(); N.conns.clear(); try { p?.destroy(); } catch { /* already gone */ } }
N.start = () => join();
const later = (f, ms) => { const g = gen; setTimeout(() => { if (g === gen) f(); }, ms); };

function join() {
  reset(); const g = gen; setState('connecting', 'Looking for the world…'); const p = peer = new Peer(opts); let done = false;
  const fail = host => { if (done || g !== gen) return; done = true; host ? claim() : offline(); };
  p.on('open', () => {
    if (g !== gen) return; const c = p.connect(NS + '-' + N.room, { reliable: true, serialization: 'binary' });
    c.on('open', () => { if (g === gen) raw(c, { k: 'hello', v: G.VERSION, tok: N.token, sid: N.sid, n: G.profile.name, c: G.profile.color, w: G.me?.worn || [], inv: G.player?.types?.() || [], save: W.snapshot(false) }); });
    c.on('data', d => { if (g !== gen) return; lastRx = performance.now(); let m; try { m = JSON.parse(d); } catch { return; } if (m.k === 'welcome') { done = true; up = c; welcome(m); } else if (m.k === 'full') { done = true; N.room++; join(); } else if (m.k === 'old') { done = true; setState('offline', 'Reload the page: a newer version is live'); } else if (up === c) { try { G.onMsg(m); } catch (e) { console.error(m.k, e); } } });
    c.on('close', () => { if (g !== gen) return; if (up === c) lost(); else fail(true); });
    later(() => fail(true), 11000);
  });
  p.on('error', e => { if (g !== gen) return; if (e.type === 'peer-unavailable') fail(true); else if (!up) fail(false); });
  later(() => { if (!p.open) fail(false); }, 9000);
}
function claim() {                                         // nobody home: become the host with the world I have
  reset(); const g = gen; const p = peer = new Peer(NS + '-' + N.room, opts);
  p.on('open', () => { if (g === gen) { retry = 0; setState('host', 'Online'); } });
  p.on('connection', c => { if (g !== gen) return c.close(); c.rx = performance.now(); N.conns.set(c, null); c.on('data', d => hostData(c, d)); c.on('close', () => gone(c, N.conns.get(c))); c.on('error', () => gone(c, N.conns.get(c))); });
  p.on('disconnected', () => { if (g === gen && N.state === 'host') { setState('host', 'Reconnecting…'); later(() => { try { p.reconnect(); } catch { join(); } }, 2500); } });
  p.on('error', e => { if (g !== gen) return; if (e.type === 'unavailable-id') { setState('connecting', 'Joining…'); later(join, rand(1500, 4500)); } else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type) && !N.conns.size) offline(); });
}
function offline() { reset(); retry = Math.min(retry + 1, 6); setState('offline', 'Offline, retrying…'); later(join, 4000 * retry); }
function lost() {                                          // host vanished: carry on alone with the mirrored world, then find each other again
  if (G.auth) return; G.auth = true; up = null; for (const a of [...G.actors.values()]) { if (a === G.me) continue; if (a.kind === 'bot') a.setSim(true); else dropActor(a.id); }
  W.save(); reset(); setState('connecting', 'Host left, switching…'); later(join, rand(200, 2200));
}
function welcome(m) {
  G.auth = false; retry = 0; G.combat.proj.length = 0; for (const a of [...G.actors.values()]) if (a !== G.me) dropActor(a.id);
  if (G.me) { G.actors.delete(G.me.id); G.me.id = m.you; G.actors.set(m.you, G.me); } N.myId = m.you; W.restore(m.w); for (const i of m.a) if (i[0] !== m.you) addInfo(i); for (const s of m.S) G.actors.get(s[0])?.unpack(s);
  setState('guest', 'Online'); N.sendInfo(); G.player?.synced?.(); W.viewDirty = true;
}
function hostData(c, d) {
  c.rx = performance.now(); let m; try { m = JSON.parse(d); } catch { return; } if (!m || typeof m !== 'object') return; const a = N.conns.get(c);
  if (a) { try { H(m, a); } catch (e) { console.error(m.k, e); } return; } if (m.k !== 'hello') return;
  if (m.v !== G.VERSION) { raw(c, { k: 'old' }); return; } if (N.conns.size > MAX) { raw(c, { k: 'full' }); return; }
  const pid = 'p' + hash(String(m.tok)), id = pid + '.' + String(m.sid).replace(/\W/g, '').slice(0, 8); if (G.actors.has(id)) { const o = G.actors.get(id), oc = connOf(o); if (oc) { N.conns.delete(oc); oc.close(); } dropActor(id); }
  try { W.merge(m.save); } catch (e) { console.warn('could not merge a guest world', e); }
  const b = makeActor({ id, pid, name: cleanName(m.n), color: cleanCol(m.c), kind: 'net', worn: cleanWorn(m.w), inv: (Array.isArray(m.inv) ? m.inv : []).filter(i => T[i]).slice(0, 20), dead: true, idle: true }); b.teleport(0, -60, 0);   // invisible until they press Fly
  raw(c, { k: 'welcome', you: id, w: W.snapshot(true), a: [...G.actors.values()].filter(x => !x.idle).map(info), S: [...G.actors.values()].map(x => x.pack()) }); N.conns.set(c, b); G.ui.net();
}
function gone(c, a) {
  if (!N.conns.has(c)) return; N.conns.delete(c); if (!a) return; const p = a.pos;   // whatever was not in a chest falls to the floor
  if (a.inv?.length && !a.dead && !a.idle) W.spawnMany(a.inv.map(t => ({ t, x: p.x + rand(-1, 1), y: p.y + rand(.3, 1.4), z: p.z + rand(-1, 1), vx: rand(-4, 4), vy: rand(2, 6), vz: rand(-4, 4) })));
  dropActor(a.id); if (a.idle) return; N.cast({ k: 'bye', id: a.id }); const s = { k: 'sys', s: `${a.name} left` }; N.cast(s); G.onMsg(s); G.ui.net();
}
addEventListener('pagehide', () => { try { peer?.destroy(); } catch { /* closing */ } });
