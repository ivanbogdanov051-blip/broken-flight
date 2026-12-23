// The local player: input, camera, inventory, building, looting.
import * as THREE from '../lib/three.js';
import { G, SLOTS, CELL, HALF, clamp, lerp, rand, hyp, r2, newId, angDiff, store } from './g.js';
import { T, GEO, geoOf, wallType, fullHp } from './catalog.js';
import { styleOf, specOf } from './moves.js';
import { keyOf, vertsOf } from './world.js';
import { makeActor } from './actor.js';
import { KIT } from './guard.js';

const W = G.world, P = G.player = { inv: Array(SLOTS).fill(null), worn: new Set(), sel: 0, yaw: 0, pitch: -.1, rot: 0, pat: 0, ui: null, keys: {}, shake: 0, zoom: 6, target: null, hold: 0, cam: new THREE.Vector3(), ghost: [] };
export const PATTERNS = ['Single', 'Row of 3', 'Stack of 3', 'Room', 'House'];
const dir = new THREE.Vector3(), v3 = new THREE.Vector3(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
const OKC = new THREE.Color(.35, 1.1, .8), BADC = new THREE.Color(1.4, .18, .1);

// ---------- inventory ----------
P.types = () => P.inv.filter(t => t !== null);
P.free = () => P.inv.indexOf(null);
const changed = () => { const a = G.me; if (!a) return; const t = P.inv[P.sel]; a.held = t === null || P.worn.has(P.sel) ? -1 : t; G.ui.slots(); };
const rewear = () => { const a = G.me; a.worn = [...P.worn].map(i => P.inv[i]); a.refit(); G.net.sendInfo(); };
P.receive = l => { const over = []; for (const t of l) { const i = P.inv[P.sel] === null ? P.sel : P.free(); if (i < 0 || !G.me || G.me.dead) over.push(t); else { P.inv[i] = t; G.ui.gained(t); } } if (over.length && G.me) { const p = G.me.pos; W.spawnMany(over.map(t => ({ t, x: p.x + rand(-.6, .6), y: p.y + .6, z: p.z + rand(-.6, .6), vx: rand(-3, 3), vy: 4, vz: rand(-3, 3) })), G.me); if (!G.me.dead) G.ui.toast('Your 20 slots are full'); } G.sfx('pick'); changed(); };
P.setInv = l => { const want = l.slice(); let wear = false; P.inv.forEach((t, i) => { if (t === null) return; const k = want.indexOf(t); if (k >= 0) want.splice(k, 1); else { P.inv[i] = null; wear = P.worn.delete(i) || wear; } }); for (const t of want) { const i = P.free(); if (i >= 0) P.inv[i] = t; } if (wear) rewear(); changed(); };   // what everyone agreed I carry
P.remove = i => { const t = P.inv[i]; P.inv[i] = null; if (P.worn.delete(i)) rewear(); changed(); return t; };
P.drop = t => { const i = P.inv[P.sel] === t && !P.worn.has(P.sel) ? P.sel : P.inv.findIndex((x, i) => x === t && !P.worn.has(i)); if (i < 0) return false; P.remove(i); return true; };   // it broke
P.select = i => { P.sel = (i + SLOTS) % SLOTS; P.ghostKey = ''; changed(); G.ui.describe(); };
P.swap = (i, j) => { if (i === j) return; const a = P.inv[i], wi = P.worn.has(i), wj = P.worn.has(j); P.inv[i] = P.inv[j]; P.inv[j] = a; P.worn.delete(i); P.worn.delete(j); if (wi) P.worn.add(j); if (wj) P.worn.add(i); changed(); };
P.use = i => {                                             // wear or eat; returns true if the click was used up
  const t = T[P.inv[i]]; if (!t) return false; const a = G.me;
  if (t.wear) { if (P.worn.has(i)) P.worn.delete(i); else { for (const j of [...P.worn]) if (T[P.inv[j]].wear.slot === t.wear.slot) P.worn.delete(j); P.worn.add(i); } rewear(); G.sfx('wear', a.pos); changed(); return true; }
  if (t.heal || t.rush) { const ty = P.inv[i]; P.ate = G.time + .4; P.ateT = ty; G.net.toHost({ k: 'use', t: ty }); P.remove(i); G.combat.eat(a, ty); return true; }
  return false;
};
const lookDir = () => dir.set(Math.sin(P.yaw) * Math.cos(P.pitch), Math.sin(P.pitch), Math.cos(P.yaw) * Math.cos(P.pitch));
// from the hand towards whatever the crosshair covers
const aim = P.aim = () => { const c = G.render.cam.position, d = lookDir(), h = W.ray(c, d, 90), k = Math.max(h ? h.d : 60, P.fpv ? 2.5 : 0), from = P.fpv ? .2 : 3, p = G.me.pos; let x = c.x + d.x * k, y = c.y + d.y * k, z = c.z + d.z * k; for (const a of G.actors.values()) { if (a === G.me || a.dead || a.idle || a.unseen) continue; const vx = a.pos.x - c.x, vy = a.pos.y - c.y, vz = a.pos.z - c.z, t = vx * d.x + vy * d.y + vz * d.z; if (t > from && t < k && hyp(vx - d.x * t, vy - d.y * t, vz - d.z * t) < 1.1) { x = a.pos.x; y = a.pos.y + .2; z = a.pos.z; } } const l = hyp(x - p.x, y - p.y - .6, z - p.z) || 1; return { x: (x - p.x) / l, y: (y - p.y - .6) / l, z: (z - p.z) / l }; };

// ---------- life ----------
const beside = c => {                                      // a free spot next to a chest if there is room, else on the roof above it
  const cap = new W.R.Capsule(.5, .36); W.stream(c);
  for (let i = 0; i < 12; i++) { const a = i * .55, d = 1.5 + (i > 5 ? .8 : 0), px = c.x + Math.cos(a) * d, pz = c.z + Math.sin(a) * d, py = c.y + 1; if (!W.w.intersectionWithShape({ x: px, y: py, z: pz }, { x: 0, y: 0, z: 0, w: 1 }, cap, undefined, ((0xffff << 16) | 1) >>> 0) && !W.ray({ x: px, y: py, z: pz }, { x: (c.x - px) / d, y: 0, z: (c.z - pz) / d }, d - .7)) return { x: px, y: py, z: pz }; }
  return { x: c.x, y: W.roofY(c.x, c.z) + 1.2, z: c.z };
};
P.home = () => {                                           // teleport to my richest chest; from there, on to the next one
  const a = G.me; if (!a || a.dead) return; const l = W.chestsOf(G.net.pid), no = s => { G.sfx('no'); G.ui.toast(s); }; if (!l.length) return no('You have no chest yet. Build one first'); const w = G.combat.homeWait(a); if (w.s > 0) return no(w.why);
  const i = l.findIndex(c => hyp(c.x - a.pos.x, c.y - a.pos.y, c.z - a.pos.z) < 6); if (i >= 0 && l.length < 2) return no('You are already at your chest'); if (P.homeT > G.time) return; P.homeT = G.time + 1.5; G.net.toHost({ k: 'home', id: l[(i + 1) % l.length].id });
};
const jump = (c, s) => { const a = G.me; P.setUi(null); if (a.rag) a.rise(); a.dash = a.zip = null; a.slam = false; a.teleport(s.x, s.y, s.z); a.noCrash = G.time + .5; P.yaw = a.yaw = Math.atan2(c.x - s.x, c.z - s.z); P.pitch = -.1; P.cam.set(s.x, s.y + .5, s.z); W.viewDirty = true; G.combat.warpFx(a.pos); };
P.arrive = c => { if (!G.me.dead) jump(c, beside(c)); };
P.goTo = b => { if (G.me.dead) return; const c = { x: b.pos.x, y: b.pos.y - .8, z: b.pos.z }; let s = beside(c); if (s.x === c.x && s.z === c.z) s = { x: c.x, y: b.pos.y + 2, z: c.z }; jump(c, s); G.ui.toast(`Teleported to ${b.name}`); };   // someone said yes
P.spawn = () => {
  const c = W.chestsOf(G.net.pid)[0]; let x = rand(-HALF, HALF) * .8, z = rand(-HALF, HALF) * .8, y = 55;
  if (c) ({ x, y, z } = beside(c));
  let a = G.me; if (!a) { a = G.me = makeActor({ id: G.net.id, pid: G.net.pid, name: G.profile.name, color: G.profile.color, kind: 'me', sim: true, inv: [] }); }
  a.revive(x, y, z); G.net.toHost({ k: 'spawn', n: a.life, name: G.profile.name }); if (!c) a.god = a.noCrash = G.time + 5; P.yaw = c ? Math.atan2(c.x - x, c.z - z) : rand(6); P.pitch = c ? -.1 : -.35; P.cam.set(x, y + 3, z); P.inv.fill(null); P.worn.clear(); a.worn = []; a.refit();
  if (!c) { KIT.forEach((t, i) => { P.inv[i] = t; }); G.ui.toast(G.touch ? 'You have a starter kit: land somewhere, tap Shape until it says Room, then tap Build' : 'You have a starter kit: pick a spot, press B until it says Room, and click to build'); } else G.ui.toast(`Back at your ${W.value(c) ? 'richest ' : ''}chest`);
  P.sel = c ? 0 : 1; changed(); G.net.sendInfo(); G.ui.dead(null); P.setUi(null); P.keys = {}; P.tapJ = false;
};
P.died = (by, how) => {                                    // everything you carried falls out
  const a = G.me, p = a.pos, l = P.types(); P.inv.fill(null); P.worn.clear(); a.worn = []; a.refit(); changed(); G.net.sendInfo();
  if (l.length) W.spawnMany(l.map(t => ({ t, x: p.x + rand(-.8, .8), y: p.y + rand(.3, 1.6), z: p.z + rand(-.8, .8), vx: rand(-7, 7) + a.vel.x * .3, vy: rand(3, 10), vz: rand(-7, 7) + a.vel.z * .3 })), a);
  P.setUi(null); P.ghost = []; G.ui.dead(by ? `${G.nameOf(by)} got you with ${how}` : `Killed by ${how}`, l.length); P.shake = 1.5;
};

// ---------- building ----------
const cellOf = v => Math.floor(v / CELL) * CELL + 2;
function ghostAt(t) {
  const c = G.render.cam.position, d = lookDir(), h = W.ray(c, d, P.zoom + 15), k = h ? h.d : P.zoom + 8, pt = { x: c.x + d.x * k, y: Math.max(0, c.y + d.y * k), z: c.z + d.z * k }, fx = Math.sin(P.yaw), fz = Math.cos(P.yaw), alongX = Math.abs(fx) > Math.abs(fz);
  if (t.cls === 'free') { if (!h || h.n.y < .5) return null; return { x: Math.round(pt.x * 2) / 2, y: r2(Math.max(0, h.y)), z: Math.round(pt.z * 2) / 2, r: (Math.round(P.yaw / (Math.PI / 2)) + 2 + P.rot + 8) & 3 }; }
  if (t.b) {                                                // shapes snap to each other: on top, or standing beside what you aim at
    const r = Math.round(P.yaw / (Math.PI / 2)) & 3, b = GEO[t.b].half; if (!h || h.n.y < -.5 || h.d > P.zoom + 9) { const k = P.zoom + 3.5, x = Math.round(c.x + d.x * k), z = Math.round(c.z + d.z * k); return { x, y: r2(W.roofY(x, z, Math.max(.2, c.y + d.y * k))), z, r }; }   // aiming into the distance: a few steps ahead
    const o = h.p && T[h.p.t].b, tall = o && GEO[o].half.y * 2; if (o && h.n.y < .9 && h.y - h.p.y > tall * .6) return { x: h.p.x, y: r2(h.p.y + tall), z: h.p.z, r };   // upper part of its side: stack
    if (h.n.y > .5) return { x: Math.round(pt.x), y: r2(o ? h.p.y + tall : Math.max(0, h.y)), z: Math.round(pt.z), r };
    const x = Math.round(pt.x + h.n.x * (r & 1 ? b.z : b.x)), z = Math.round(pt.z + h.n.z * (r & 1 ? b.x : b.z)); return { x, y: r2(W.roofY(x, z, pt.y + .1)), z, r };
  }
  if (t.cls === 'edge') { const r = ((alongX ? 1 : 0) + P.rot) & 3; let y = Math.floor((pt.y + .35) / 4) * 4; const x = r & 1 ? Math.round(pt.x / 4) * 4 : cellOf(pt.x), z = r & 1 ? cellOf(pt.z) : Math.round(pt.z / 4) * 4; for (let i = 0; i < 8 && W.keys.has(keyOf(t, x, y, z, r)); i++) y += 4; return { x, y, z, r }; }
  if (t.cls === 'post') { const x = Math.round(pt.x / 4) * 4, z = Math.round(pt.z / 4) * 4; let y = Math.floor((pt.y + .35) / 4) * 4; for (let i = 0; i < 8 && W.keys.has(keyOf(t, x, y, z, 0)); i++) y += 4; return { x, y, z, r: 0 }; }
  const side = s => ({ x: cellOf(pt.x + d.x * s), z: cellOf(pt.z + d.z * s) }); let a = side(-.4); const wall = h?.p && Math.abs(h.n.y) < .5;
  if (t.cls === 'flat') { let y = Math.round(pt.y / 4) * 4; if (wall && y < 4) y = h.p.y + (pt.y - h.p.y > 1.2 ? 4 : 0); if (wall) { const b = side(.6), n = e => [[0, -2, 0], [0, 2, 0], [-2, 0, 1], [2, 0, 1]].filter(o => W.keys.has(`e${o[2]}|${e.x + o[0]}|${y - 4}|${e.z + o[1]}`)).length; if (n(b) > n(a)) a = b; } const key = () => W.keys.has(keyOf(t, a.x, y, a.z, 0)); if (key()) { const s = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(o => ({ x: a.x + o[0] * 4, z: a.z + o[1] * 4 })).sort((m, n) => hyp(m.x - pt.x - d.x * 2, 0, m.z - pt.z - d.z * 2) - hyp(n.x - pt.x - d.x * 2, 0, n.z - pt.z - d.z * 2)); a = s[0]; } return { ...a, y, r: P.rot & 3 }; }
  const face = alongX ? (fx > 0 ? 0 : 2) : fz > 0 ? 3 : 1; return { ...a, y: Math.floor((pt.y + .35) / 4) * 4, r: (face + P.rot) & 3 };
}
function shape(t, g) {                                      // expand one anchor into a whole pattern
  const pat = P.pat; if (t.k !== 'wall' || !pat || t.cls === 'post' || t.cls === 'vol') return [{ ...g, cls: t.cls }];
  const fx = Math.sin(P.yaw), fz = Math.cos(P.yaw), o = [];
  if (pat === 1) { const dx = t.cls === 'edge' ? (g.r & 1 ? 0 : 4) : Math.abs(fx) > Math.abs(fz) ? 0 : 4, dz = 4 - dx; for (const i of [0, -1, 1]) o.push({ ...g, x: g.x + dx * i, z: g.z + dz * i, cls: t.cls }); return o; }
  if (pat === 2) { if (t.cls !== 'edge') return [{ ...g, cls: t.cls }]; for (let i = 0; i < 3; i++) o.push({ ...g, y: g.y + i * 4, cls: 'edge' }); return o; }
  // room / house: the aimed wall is the front, the building extends away from you
  const n = pat === 3 ? 1 : 2; let x0, z0; const ry = t.cls === 'edge' ? g.y : Math.max(0, g.y - (g.y ? 4 : 0)), sx = fx > 0 ? 1 : -1, sz = fz > 0 ? 1 : -1, ax = t.cls === 'edge' ? g.r & 1 : Math.abs(fx) > Math.abs(fz);
  if (t.cls === 'edge') { if (ax) { x0 = sx > 0 ? g.x : g.x - n * 4; z0 = g.z - 2 - (sz < 0 ? (n - 1) * 4 : 0); } else { z0 = sz > 0 ? g.z : g.z - n * 4; x0 = g.x - 2 - (sx < 0 ? (n - 1) * 4 : 0); } } else { x0 = g.x - 2; z0 = g.z - 2; }
  const E = []; for (let i = 0; i < n; i++) { E.push({ x: x0 + i * 4 + 2, z: z0, r: 2, s: 0 }, { x: x0 + i * 4 + 2, z: z0 + n * 4, r: 0, s: 1 }, { x: x0, z: z0 + i * 4 + 2, r: 1, s: 2 }, { x: x0 + n * 4, z: z0 + i * 4 + 2, r: 1, s: 3 }); } const front = ax ? (sx > 0 ? 2 : 3) : sz > 0 ? 0 : 1; E.sort((a, b) => (b.s === front) - (a.s === front));
  E.forEach((e, i) => o.push({ x: e.x, y: ry, z: e.z, r: e.r, cls: 'edge', door: i === 0 })); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) o.push({ x: x0 + i * 4 + 2, y: ry + 4, z: z0 + j * 4 + 2, r: 0, cls: 'flat' }); return o;
}
// a shape can be built with or fought with: it hits when someone is right in front of you, or when you switched to hitting (B)
const fighting = () => { if (P.noPut) return true; const p = G.me.pos, d = lookDir(); for (const a of G.actors.values()) { if (a === G.me || a.dead || a.idle || a.unseen) continue; const x = a.pos.x - p.x, y = a.pos.y - p.y, z = a.pos.z - p.z, l = hyp(x, y, z) || 1; if (l < 4.6 && (x * d.x + z * d.z) / l > .5) return true; } return false; };
function planGhost() {
  P.ghost = []; const t = T[P.inv[P.sel]]; if (!t?.put || (t.b && fighting()) || P.ui || G.me.dead || G.me.rag || G.me.boost) return; const g = ghostAt(t); if (!g) return;
  const taken = new Set(), extra = new Set(), slots = shape(t, g), p = G.me.pos, far = hyp(g.x - p.x, g.y - p.y, g.z - p.z) > 22;
  const find = s => { const ok = i => P.inv[i] !== null && !taken.has(i) && T[P.inv[i]].cls === s.cls && T[P.inv[i]].k === (slots.length > 1 ? 'wall' : t.k); if (s.door) { const i = P.inv.findIndex((x, i) => ok(i) && T[x].g === 'door'); if (i >= 0) return i; } if (ok(P.sel)) return P.sel; let i = P.inv.findIndex((x, i) => ok(i) && x === P.inv[P.sel]); if (i < 0) i = P.inv.findIndex((x, i) => ok(i) && T[x].g !== 'door'); if (i < 0) i = P.inv.findIndex((x, i) => ok(i)); return i; };
  for (const s of slots) { const key = `${s.cls[0]}${s.cls === 'edge' ? s.r & 1 : ''}|${s.x}|${s.y}|${s.z}`; if (slots.length > 1 && W.keys.has(key)) continue; const i = find(s), type = i >= 0 ? P.inv[i] : s.cls === 'flat' ? wallType('floor', 'Plank') : wallType('wall', 'Plank'), ok = i >= 0 && !far && W.canPlace(T[type], s.x, s.y, s.z, s.r, extra); if (ok) { taken.add(i); for (const v of vertsOf(T[type], s.x, s.y, s.z, s.r)) extra.add(v); } P.ghost.push({ ...s, t: type, i: ok ? i : -1 }); }
}
function place() {
  const l = P.ghost.filter(g => g.i >= 0); if (!l.length) { if (!P.rep) { G.sfx('no'); G.ui.toast(P.ghost.length ? 'Cannot build there: it needs the ground or a neighbour, and free space' : 'Aim at a surface'); } return; } const key = l.map(g => `${g.x},${g.y},${g.z},${g.r}`).join(); const was = P.inv[P.sel];
  const send = l.map(g => ({ id: newId(), t: g.t, x: g.x, y: g.y, z: g.z, r: g.r })); for (const g of l) P.inv[g.i] = null; G.me.swing = .7; G.me.swn++; P.lastPlace = key; G.net.toHost({ k: 'place', l: send });
  if (P.inv[P.sel] === null) { let i = P.inv.indexOf(was); if (i < 0) i = P.inv.findIndex(x => x !== null && T[x].k === T[was].k && T[x].cls === T[was].cls); if (i >= 0) P.sel = i; } changed();
}

// ---------- looking at things ----------
function findTarget() {
  const c = G.render.cam.position, d = lookDir(), p = G.me.pos, h = W.ray(c, d, P.zoom + 5); let t = null;
  if (h?.p && hyp(h.x - p.x, h.y - p.y, h.z - p.z) < 5.2) t = { p: h.p };
  if (!t || T[t.p.t].k !== 'chest') { let b = null, bs = 4.2; for (const f of W.frees) if (T[f.t].k === 'chest' && Math.abs(f.x - p.x) < 3 && Math.abs(f.z - p.z) < 3 && Math.abs(f.y + .4 - p.y) < 2.2) { const k = hyp(f.x - p.x, f.y - p.y, f.z - p.z); if (k < bs) { bs = k; b = f; } } if (b && !(t && T[t.p.t].g === 'door')) t = { p: b }; }
  if (!t || !(T[t.p.t].k === 'chest' || GDOOR(t.p))) { let b = null, bs = 9; for (const it of W.items.values()) { if (Math.abs(it.x - p.x) > 4 || Math.abs(it.z - p.z) > 4 || Math.abs(it.y - p.y) > 3.4) continue; const x = it.x - c.x, y = it.y - c.y, z = it.z - c.z, l = hyp(x, y, z), off = 1 - (x * d.x + y * d.y + z * d.z) / l, s = hyp(it.x - p.x, it.y - p.y, it.z - p.z) * .4 + off * 9; if (s < bs) { bs = s; b = it; } } if (b) t = { it: b, p: t?.p }; }
  P.target = t;
}
const GDOOR = p => T[p.t].g === 'door' || T[p.t].g === 'hatch';
P.hint = () => {
  const t = P.target; if (!t || G.me.dead) return null; const p = t.p, own = p && p.o === G.net.pid;
  if (t.it) return { key: 'E', s: `Pick up ${T[t.it.t].name}`, c: T[t.it.t].r }; if (!p) return null;
  if (T[p.t].k === 'chest') return own || !p.o ? { key: 'E', s: own ? `Open your chest (${p.c.length}/30)` : 'Open chest', x: own && !p.c.length } : { key: 'Hold E', s: `Pick the lock on ${p.on}'s chest`, k: P.hold / 3.5 };
  if (GDOOR(p) && (own || !p.o)) return { key: 'E', s: p.op ? 'Close' : 'Open', x: own }; if (own) return { key: 'X', s: `Take back ${T[p.t].name}` }; return p.o ? { s: `${T[p.t].name}, built by ${p.on}`, hp: p.hp / fullHp(T[p.t]) } : null;
};
function interact(dt) {
  const t = P.target, K = P.keys, e = P.tapE; P.tapE = false; if (!t) { P.hold = 0; return; }
  if (t.it) { if (e) grab(t.it); return; } const p = t.p; if (!p) return;
  if (T[p.t].k === 'chest') { if (p.o && p.o !== G.net.pid) { if (K.KeyE) { if (!P.hold) G.net.toHost({ k: 'pick', id: p.id }); P.hold += dt; if (Math.floor(P.hold * 5) !== Math.floor((P.hold - dt) * 5)) G.sfx('lock'); if (P.hold > 3.5) { P.hold = 0; P.openChest(p); } } else P.hold = 0; } else if (e) P.openChest(p); } else { P.hold = 0; if (e && GDOOR(p)) G.net.toHost({ k: 'door', id: p.id }); }
}
const asked = new Map();
const grab = it => { if (asked.get(it.id) > G.time) return; asked.set(it.id, G.time + 1.5); if (asked.size > 300) asked.clear(); if (P.free() < 0) { G.sfx('no'); G.ui.toast('Your 20 slots are full'); return; } G.fx.magic(it.x, it.y, it.z, 8, 0xfff0b0, 2); G.net.toHost({ k: 'take', id: it.id }); };
function vacuum(R = 9) {                                       // hold F: everything nearby flies into your pockets
  const p = G.me.pos; let room = P.inv.filter(x => x === null).length; for (const it of W.items.values()) { const dx = p.x - it.x, dy = p.y - it.y, dz = p.z - it.z, d = hyp(dx, dy, dz); if (d > R) continue; if (d < 2.4) { if (room > 0 && !(asked.get(it.id) > G.time)) { room--; grab(it); } } else if (room > 0) { it.b.setLinvel({ x: dx / d * 15, y: dy / d * 15 + 2, z: dz / d * 15 }, true); if (Math.random() < .12) G.fx.magic(it.x, it.y, it.z, 1, 0x9fd8ff, 1); } }
}
P.openChest = p => { P.chest = p.id; P.setUi('chest'); G.sfx('door', p); };

// ---------- input ----------
// The mouse is captured while you fly. Where that is refused, moving it looks around all the same, and near the edge of the
// picture you keep turning. Every click tries again.
const refused = () => { if (!P.caught && !G.touch) P.loose = true; };
P.lock = () => { if (G.touch) return; try { G.render.r.domElement.requestPointerLock()?.catch?.(refused); } catch { refused(); } };
document.addEventListener('pointerlockerror', refused);
const edge = { x: 0, y: 0 }, side = (v, n) => { const k = v / n * 2 - 1; return Math.abs(k) > .8 ? Math.sign(k) * (Math.abs(k) - .8) / .2 : 0; }, still = () => { edge.x = edge.y = 0; };
const turnBy = (x, y) => { P.yaw -= x; P.pitch = clamp(P.pitch - y * (G.settings.invert ? -1 : 1), -1.45, 1.45); };
P.setUi = u => { if (P.ui === u) return; if (u) G.letGo?.(); const was = P.ui; P.ui = u; P.keys = {}; P.lmb = P.rmb = P.click = P.tapE = P.tapJ = false; G.ui.show(u); still(); if (u) { if (document.pointerLockElement) { P.expect = true; document.exitPointerLock(); } } else if (G.playing && was !== undefined) P.lock(); };
P.bind = cv => {
  cv.addEventListener('mousedown', e => { if (!G.playing || G.touch) return; G.audioStart(); if (P.ui) { if (P.ui !== 'menu') P.setUi(null); return; } if (document.pointerLockElement !== cv) { P.lock(); if (!P.test && !P.loose) return; } if (e.button === 0) { P.lmb = P.click = true; P.rep = false; P.fireT = 0; } if (e.button === 2) P.rmb = true; });
  addEventListener('mouseup', e => { if (e.button === 0) P.lmb = false; }); addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('mousemove', e => { if (document.pointerLockElement !== cv) { if (!P.loose || !G.playing || P.ui || G.touch) return; edge.x = side(e.clientX, innerWidth); edge.y = side(e.clientY, innerHeight); } const s = .0022 * G.settings.sens; turnBy(clamp(e.movementX, -300, 300) * s, clamp(e.movementY, -300, 300) * s); });
  document.documentElement.addEventListener('mouseleave', still);
  document.addEventListener('pointerlockchange', () => { const on = document.pointerLockElement === cv; if (on) { P.caught = true; P.loose = false; still(); } if (!on && G.playing && !P.ui && !P.expect && !G.me?.dead && !G.touch) P.setUi('menu'); P.expect = false; });
  addEventListener('wheel', e => { if (G.playing && !P.ui) P.select(P.sel + (e.deltaY > 0 ? 1 : -1)); }, { passive: true });
  addEventListener('blur', () => { still(); P.keys = {}; P.lmb = P.rmb = false; });
  addEventListener('keyup', e => { P.keys[e.code] = false; });
  addEventListener('keydown', e => {
    if (!G.playing) return; const typing = /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName); if (P.ui === 'chat') { if (e.key === 'Enter') { G.ui.sendChat(); P.setUi(null); } else if (e.code === 'Escape') P.setUi(null); e.stopPropagation(); return; } if (typing) return;
    if (['Tab', 'Space', 'Slash', 'Quote', 'F1'].includes(e.code)) e.preventDefault(); if (e.repeat) return; const c = e.code;
    if ((c === 'KeyK' || c === 'KeyL') && G.tpa.open()) { G.tpa.answer(c === 'KeyK'); return; }
    if (P.ui) { if (c === 'Escape' || (c === 'KeyJ' && P.ui === 'tp') || (c === 'Tab' && P.ui === 'inv') || (c === 'KeyE' && P.ui === 'chest') || (c === 'KeyN' && P.ui === 'shop') || (c === 'KeyV' && P.ui === 'emote')) P.setUi(null); else if (P.ui === 'emote' && /^Digit\d$/.test(c)) P.emote(+c[5] || 10); return; }
    P.keys[c] = true; if (c === 'KeyE') P.tapE = true; if (c === 'Space') P.tapJ = true; if (G.me?.dead) { if (c === 'Space' && G.time - G.me.deadT > 2) P.spawn(); if (c === 'Enter' || c === 'KeyT') { e.preventDefault(); P.setUi('chat'); } return; }
    if (c === 'Escape') P.setUi('menu'); else if (c === 'Tab') P.setUi('inv'); else if (c === 'KeyT' || c === 'Enter') { e.preventDefault(); P.setUi('chat'); } else if (c === 'KeyV') P.setUi('emote'); else if (/^Digit\d$/.test(c)) { const n = (+c[5] || 10) - 1; P.select(P.sel === n ? n + 10 : n); }
    else if (c === 'KeyR') P.special() || P.turn(); else if (c === 'KeyZ') P.gear(); else if (c === 'KeyH') P.home(); else if (c === 'KeyN') P.setUi('shop'); else if (c === 'KeyP') G.full(); else if (c === 'KeyB') P.shape(); else if (c === 'KeyQ') P.letGo(); else if (c === 'KeyY') P.view(); else if (c === 'KeyJ') P.setUi('tp');
    else if (c === 'KeyX') P.reclaim();
  });
};
P.letGo = () => { if (P.inv[P.sel] === null || !G.me) return false; const t = P.remove(P.sel), p = G.me.pos, d = lookDir(); W.spawnMany([{ t, x: p.x + d.x, y: p.y + .4, z: p.z + d.z, vx: d.x * 4 + G.me.vel.x, vy: 3, vz: d.z * 4 + G.me.vel.z }], G.me); return true; };
P.view = (first = !G.settings.first) => { G.settings.first = first; store.set('settings', G.settings); G.ui.synced('first'); G.ui.toast(first ? 'First person' : 'Third person'); };
P.special = () => {                                        // false: what I hold has no special attack
  const a = G.me; if (P.worn.has(P.sel)) { P.gear(P.inv[P.sel]); return true; } const s = specOf(T[a.held]); if (!s) return false; if (a.dead || a.rag || P.ui) return true; if (a.spT > G.time) { G.sfx('no'); return true; } a.yaw = P.yaw; const d = aim();
  if (G.combat.special(a, d) && s.k === 'throw') G.combat.throw(a, P.remove(P.sel), G.combat.aimThrow(s, d, a, T[P.inv[P.sel]] || T[a.lobbed.t]), s.how === 'feet' ? .1 : s.how === 'lob' ? 1 : s.power || 1); P.fireT = .35; return true;
};
export const BODY = ['head', 'face', 'back', 'body', 'hands', 'feet'];
P.wornAt = slot => G.me.worn.find(t => T[t]?.wear.slot === slot);
P.gear = t => {                                            // ability of something I wear; without t, the next one that is ready
  const a = G.me; if (!a || a.dead || a.rag || P.ui) return; const ok = t => !(a.gear?.[T[t].wear.slot] > G.time); if (t === undefined) t = P.nextGear(); if (t === undefined || !ok(t)) { G.sfx('no'); if (!a.worn.length) G.ui.toast('Wear something first: each hat, mask, pack, vest, glove and boot has an ability'); return; }
  a.yaw = P.yaw; G.combat.special(a, aim(), t);
};
P.nextGear = () => BODY.map(P.wornAt).find(t => t !== undefined && !(G.me.gear?.[T[t].wear.slot] > G.time));
P.turn = () => { P.rot = (P.rot + 1) & 3; };
P.shape = () => { if (T[P.inv[P.sel]]?.b) { P.noPut = !P.noPut; G.ui.describe(); return G.ui.toast(P.noPut ? 'Shapes: hit' : 'Shapes: build'); } P.pat = (P.pat + 1) % PATTERNS.length; G.ui.describe(); G.ui.toast('Build mode: ' + PATTERNS[P.pat]); };
P.reclaim = () => { const p = P.target?.p; if (p?.o !== G.net.pid) return; if (p.c?.length) G.ui.toast('Empty the chest first'); else if (P.free() < 0) G.ui.toast('Your 20 slots are full'); else G.net.toHost({ k: 'reclaim', id: p.id }); };
P.emote = i => { if (G.me && !G.me.dead && !G.me.rag && !(G.me.st.dance > G.time)) { G.me.emote = i; G.me.emT = 0; } P.setUi(null); };

// ---------- per physics step / per frame ----------
P.step = () => {
  const a = G.me, K = P.keys, I = a.inp; if (a.dead || P.ui) { I.x = I.z = 0; I.jump = I.sprint = I.slam = I.flop = false; return; } const j = P.stick, f = j ? -j.y : (K.KeyW || K.ArrowUp ? 1 : 0) - (K.KeyS || K.ArrowDown ? 1 : 0), s = j ? j.x : (K.KeyD || K.ArrowRight ? 1 : 0) - (K.KeyA || K.ArrowLeft ? 1 : 0), l = j ? 1 : Math.hypot(f, s) || 1, sy = Math.sin(P.yaw), cy = Math.cos(P.yaw);
  I.x = (sy * f - cy * s) / l; I.z = (cy * f + sy * s) / l; I.jump = !!K.Space || P.tapJ; P.tapJ = false; I.sprint = !!(K.ShiftLeft || K.ShiftRight || (j?.run && !I.jump)); I.slam = !!K.KeyC; I.flop = !!K.KeyG; if (!a.emote) a.yaw += angDiff(a.yaw, P.yaw) * .35; a.pitch = P.pitch;
};
let tgT = 0;
P.frame = dt => {
  const a = G.me; if (!a) return; P.fireT = (P.fireT || 0) - dt; if (P.loose && !P.ui) turnBy(edge.x * 2.4 * G.settings.sens * dt, edge.y * 1.4 * G.settings.sens * dt);
  if (!a.dead) {
    if ((tgT -= dt) < 0) { tgT = .08; findTarget(); } if (!P.ui) { interact(dt); if (P.suck > G.time) vacuum(P.suckR || 9); else { P.suckR = 0; if (P.keys.KeyF) vacuum(); } } planGhost();
    const t = T[P.inv[P.sel]];
    const fire = P.lmb || P.click; if (fire && P.fireT <= 0 && !P.ui && !a.rag) { P.click = false; if (!P.rep) P.laid = false; if (t?.put && !(t.b && (P.laid || !P.ghost.length))) { const k = P.ghost.filter(g => g.i >= 0).map(g => `${g.x},${g.y},${g.z},${g.r}`).join(); if (!P.rep || (k && k !== P.lastPlace)) place(); P.rep = true; P.laid = !!t.b; P.fireT = .17; } else if (P.laid) P.fireT = .1; else if (t?.cat === 'boom') { if (!P.rep && !(a.st.dance > G.time)) { a.yaw = P.yaw; G.combat.throw(a, P.remove(P.sel), aim()); } P.rep = true; P.fireT = .3; } else if (P.rep || !P.use(P.sel)) { if (!t || !(t.wear || t.heal || t.rush)) { a.yaw = P.yaw; G.combat.swing(a, aim()); P.fireT = (t ? .34 + t.m * .008 : .42) * styleOf(T[a.held]).cd * (T[a.held]?.sp || 1); } P.rep = true; } else { P.rep = true; P.fireT = .3; } }
    if (P.rmb) { P.rmb = false; if (P.inv[P.sel] !== null && !a.rag) { a.yaw = P.yaw; G.combat.throw(a, P.remove(P.sel), aim()); } }
  } else { P.target = null; P.ghost = []; }
  for (const g of P.ghost) { m4.compose(v3.set(g.x, g.y + .01, g.z), q.setFromAxisAngle(UP, g.r * Math.PI / 2), one); G.render.draw(geoOf(T[g.t]), m4, g.t, 0, g.i >= 0 ? OKC : BADC, g.i >= 0 ? .5 : .28); }
};
G.shake = (p, k) => { if (!G.settings.shake || !G.focus) return; const d = hyp(p.x - G.focus.x, p.y - G.focus.y, p.z - G.focus.z); P.shake = Math.min(2.2, P.shake + k / (1 + (d / 14) ** 2)); };
let roll = 0, boosted = false, bob = 0;
P.fp = 0;                                                   // 0: behind me, 1: through my eyes
P.camera = dt => {
  const c = G.render.cam, a = G.me, t = G.time; P.shake = Math.max(0, P.shake * Math.exp(-5 * dt) - dt * .05); const u = G.render.fp.uniforms;
  if (!a || !G.playing) { const k = t * .035; c.position.set(Math.cos(k) * 150, 46 + Math.sin(k * 2.3) * 14, Math.sin(k) * 150); c.lookAt(0, 12, 0); c.fov = 62; c.near = .1; c.updateProjectionMatrix(); P.fpv = false; G.focus = { x: c.position.x * .7, y: 10, z: c.position.z * .7 }; u.uBlur.value = u.uHurt.value = u.uGrey.value = 0; return; }
  const sp = hyp(a.vel.x, a.vel.y, a.vel.z), d = lookDir(), fast = clamp((sp - 14) / 55, 0, 1), hx = a.rag ? a.wp[1] : a.pos, k = 1 - Math.exp(-dt * (a.rag ? 12 : 26)); if (P.cam.distanceTo(hx) > 30) P.cam.copy(hx); P.cam.x = lerp(P.cam.x, hx.x, k); P.cam.y = lerp(P.cam.y, hx.y, k); P.cam.z = lerp(P.cam.z, hx.z, k);
  const ry = a.rag ? .6 : .85, sh = a.dead ? 0 : .75, rx = -Math.cos(P.yaw), rz = Math.sin(P.yaw), o = { x: P.cam.x, y: P.cam.y + ry, z: P.cam.z }; let want = (a.dead ? 8 : 5.2) + fast * 2.6; const tx = rx * sh - d.x * want, ty = -d.y * want + .15, tz = rz * sh - d.z * want, L = hyp(tx, ty, tz), h = W.ray(o, { x: tx / L, y: ty / L, z: tz / L }, L + .3), m = h ? Math.max(.4, h.d - .3) / L : 1; P.zf = m < (P.zf || 1) ? m : lerp(P.zf || 1, m, 1 - Math.exp(-6 * dt)); 
  // through my eyes, unless I am dead, dancing or sitting in a box
  const own = G.settings.first && !a.dead && !a.emote && !(a.asT > t); P.fp = clamp(P.fp + (own ? dt : -dt) * 5, 0, 1); const e = P.fp * P.fp * (3 - 2 * P.fp); P.fpv = own && P.fp > .8; P.zoom = want * P.zf * (1 - e);
  const s = P.shake * .16 * (1 - e * .6), n = i => Math.sin(t * (41 + i * 13) + i * 9) * s; c.position.set(o.x + tx * P.zf + n(1), Math.max(.25, o.y + ty * P.zf + n(2)), o.z + tz * P.zf + n(3));
  if (e) { const L = a.rag ? 0 : G.lead || 0; if (a.grounded) bob += dt * clamp(sp * .9, 0, 15); const h = a.rag ? a.wp[2] : a.pos; v3.set(h.x + a.vel.x * L, h.y + a.vel.y * L + (a.rag ? .05 : .76 + (a.grounded ? Math.abs(Math.sin(bob)) * clamp(sp / 16, 0, 1) * .05 : 0)), h.z + a.vel.z * L); v3.y = Math.max(.15, v3.y); c.position.lerp(v3, e); c.position.x += n(1) * e * .3; c.position.y += n(2) * e * .3; }
  c.lookAt(c.position.x + d.x, c.position.y + d.y, c.position.z + d.z);
  roll = lerp(roll, clamp((a.vel.x * rx + a.vel.z * rz) * -.0035, -.16, .16), 1 - Math.exp(-5 * dt)); const limp = a.rag && !a.dead ? clamp(v3.set(1, 0, 0).applyQuaternion(a.wq[2]).y, -1, 1) * .7 * e : 0; P.tilt = lerp(P.tilt || 0, limp + (a.st.dizzy > t ? Math.sin(t * 3.2) * .22 : 0), 1 - Math.exp(-8 * dt)); c.rotateZ(roll * (1 - e * .4) + n(4) * .12 + P.tilt); const fov = lerp(70, 80, e) + fast * lerp(24, 18, e) + (a.boost ? 5 : 0); c.near = e > .5 ? .06 : .1; c.fov = lerp(c.fov, fov, 1 - Math.exp(-6 * dt)); c.updateProjectionMatrix();
  G.focus = G.focusV = { x: a.pos.x, y: a.pos.y, z: a.pos.z }; u.uBlur.value = lerp(u.uBlur.value, (fast * 1.6 + (a.boost ? .3 : 0)) * (1 - e * .5), .1); u.uHurt.value = Math.max(a.flash * .5, a.hp < 30 && !a.dead ? .22 + Math.sin(t * 6) * .08 : 0); u.uGrey.value = lerp(u.uGrey.value, a.dead ? .85 : 0, .05);
  if (a.boost && sp > 58 && !boosted) { boosted = true; G.fx.ring(a.pos.x, a.pos.y, a.pos.z, 7, 0xdcecff, .5, a.vel.x, a.vel.y, a.vel.z); G.sfx('sonic', a.pos, .8); P.shake += .5; } if (sp < 40) boosted = false; G.audioFrame(a.jet, a.boost, sp);
};
