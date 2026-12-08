// Melee, throwing, explosions, ramming and traps. Works the same for the player and for bots.
import { G, clamp, rand, hyp, r2, newId } from './g.js';
import { T, GEO, geoOf } from './catalog.js';
import * as THREE from '../lib/three.js';
import { styleOf, specOf, waitOf } from './moves.js';
import { clock } from './guard.js';

const W = G.world, C = G.combat = { proj: [], shots: [] };

// ---------- trouble: nobody teleports home out of a fight, or with fresh loot from someone else's chest ----------
const FIGHT = 10, THEFT = 30;
C.fought = (a, b) => { if (a && b && a !== b) a.fightAt = b.fightAt = clock(); };
C.stole = a => { a.stoleAt = clock(); };
C.homeWait = a => { const t = clock(), f = FIGHT - (t - (a.fightAt ?? -99)), s = THEFT - (t - (a.stoleAt ?? -99)), n = Math.ceil(Math.max(f, s)); return n <= 0 ? { s: 0 } : s > f ? { s: n, why: `You just stole something. Hold on to it for ${n} s first` } : { s: n, why: `You are in a fight. Stay out of it for ${n} s` }; };
C.warpFx = p => { G.fx.magic(p.x, p.y, p.z, 50, 0x9fe8ff, 6); G.fx.ring(p.x, p.y - .6, p.z, 4, 0x9fe8ff, .5); G.fx.ring(p.x, p.y + .4, p.z, 2.5, 0xffffff, .35); G.render.flash(p.x, p.y, p.z, 120, 0x9fe8ff); G.sfx('warp', p); };

// Deal damage to any actor, wherever it is simulated.
// w: how (m melee, x special attack, t thrown, s slam, r ram); ty: the item used
C.hit = (to, dmg, imp, by, w, ty = -1, rag = 0) => {
  if (to.dead || to.idle) return; C.fought(to, by); const p = to.pos, x = T[ty]?.mt;
  if (x?.crit && Math.random() < x.crit) { dmg *= 2; G.fx.sparks(p.x, p.y + .5, p.z, 26, 0xffd24a, 9); G.sfx('pick', p); } if (x?.pull && imp[0] * (to.pos.x - by.pos.x) + imp[2] * (to.pos.z - by.pos.z) > 0) imp = [-imp[0], imp[1], -imp[2]];
  const back = dmg * ((x?.leech || 0) + (by.mods.leech || 0)); if (back && by.hp < 100) { by.hp = Math.min(100, by.hp + back); G.fx.magic(by.pos.x, by.pos.y, by.pos.z, 8, 0xff3a5a, 2); } G.fx.hit(p.x, p.y + .3, p.z, dmg > 30, to.color); G.sfx('hit', p); if (by === G.me) G.ui.marker(dmg, p);
  const m = { k: 'hit', to: to.id, w, t: ty, d: Math.round(dmg), i: imp.map(r2), r: rag }; if (to.sim) C.take(to, { ...m, by: by.id }); else G.net.toHost(m, by); if (w === 'm') wear(by, ty);
};
const wear = (a, ty) => {                                   // glass may shatter in your hands
  const x = T[ty]?.mt; if (!x?.frail || Math.random() > x.frail) return; const p = a.pos; G.sfx('glass', p); G.fx.sparks(p.x, p.y + .5, p.z, 24, 0xd6f4ff, 6); if (a === G.me) { if (!G.player.drop(ty)) return; G.ui.toast(`Your ${T[ty].name} shattered`); } G.net.toHost({ k: 'use', t: ty }, a); if (a !== G.me && a.held === ty) a.held = -1;
};
const HOW = m => { const n = T[m.t]?.name; return m.w === 't' ? `a flying ${n}` : m.w === 'x' ? `${specOf(T[m.t])?.name}${n ? ` (${n})` : ''}` : m.w === 's' ? 'a ground slam' : m.w === 'r' ? 'a full-speed body slam' : n ? `a ${n}` : 'bare fists'; };
C.take = (a, m) => { const i = m.i || [0, 0, 0]; a.knock(clamp(i[0], -60, 60), clamp(i[1], -60, 60), clamp(i[2], -60, 60), clamp(+m.r || 0, 0, 4)); a.hurt(clamp(+m.d || 0, 0, 400), m.by, HOW(m), m.w === 'x' ? specOf(T[m.t])?.fx || T[m.t]?.fx : m.w === 'm' || m.w === 't' ? T[m.t]?.fx : '', T[m.t]?.mt?.ghost); };
const clear = (p, q) => { const x = q.x - p.x, y = q.y - p.y, z = q.z - p.z, l = hyp(x, y, z); return l < .6 || !W.ray({ x: p.x, y: p.y + .3, z: p.z }, { x: x / l, y: y / l, z: z / l }, l - .3); };   // no hitting through walls

// dir: unit look vector. How it lands depends on the item's swing style.
C.swing = (a, dir, from) => {
  const ty = a.held, t = T[ty], s = styleOf(t), dmg = (t ? t.dmg : 13) * s.d, reach = s.reach + (t?.reach || 0), kn = (t?.knock || 1) * 9 * s.kn; a.swing = 1; a.swn++; a.emote = 0; a.hideT = 0; G.sfx('swing', a.pos); const mv = hyp(a.vel.x, a.vel.y, a.vel.z), k = 1 + clamp((mv - 8) / 40, 0, 1.2);
  if (!t) { a.combo = G.time - (a.punchT || -9) < .9 ? (a.combo || 0) + 1 : 0; a.punchT = G.time; } const third = !t && a.combo % 3 === 2;   // every third punch in a row sends them flying
  W.later.push({ t: G.time + (s.splash ? .16 : .1), f: () => {
    if (a.dead) return; const p = a.pos, l = [];
    for (const o of G.actors.values()) { if (o === a || o.dead || o.idle) continue; const dx = o.pos.x - p.x, dy = o.pos.y - p.y, dz = o.pos.z - p.z, d = hyp(dx, dy, dz); if (d > reach + .4 || (dx * dir.x + dy * dir.y + dz * dir.z) / (d || 1) < s.c || !(t?.mt?.ghost || clear(p, o.pos))) continue; l.push([d, o]); }
    const push = (o, m) => { const n = third ? 26 : kn, heavy = third || n > 12 || dmg * k > 40; C.hit(o, dmg * k * m * rand(.9, 1.1), [dir.x * n + a.vel.x * .3, 4 + n * .35, dir.z * n + a.vel.z * .3], a, 'm', ty, heavy ? 1.2 : 0); };
    const splash = (q, not) => { if (!s.splash) return; G.fx.ring(q.x, q.y, q.z, s.splash, 0xfff0d0, .3); G.fx.dust(q.x, q.y, q.z, 6, .9, 0xb5b0a8, 5, .5, .8); G.shake(q, .3); for (const o of G.actors.values()) if (o !== a && o !== not && !o.dead && !o.idle && hyp(o.pos.x - q.x, o.pos.y - q.y, o.pos.z - q.z) < s.splash && hyp(o.pos.x - p.x, o.pos.y - p.y, o.pos.z - p.z) < reach + .5 && clear(p, o.pos)) push(o, .6); };
    l.sort((x, y) => x[0] - y[0]); if (l.length) { l.slice(0, s.n).forEach((e, i) => push(e[1], i ? .75 : 1)); splash(l[0][1].pos, l[0][1]); return; }
    const h = W.ray(from || { x: p.x, y: p.y + .5, z: p.z }, dir, from ? reach + 8 : reach + .6);
    if (h) splash(h, null);
    if (h?.p && hyp(h.x - p.x, h.y - p.y, h.z - p.z) < reach + 1.2) { const hp = h.p, hit = dmg * k * (t?.brk || 1) * 1.15; G.fx.hit(h.x, h.y, h.z, false, T[hp.t].col); G.sfx(T[hp.t].mat[2] > .3 ? 'metal' : 'hit', h, .6); G.shake(p, .12); W.hurt(hp, hit, [r2(dir.x * .5), r2(dir.y * .5), r2(dir.z * .5)], a.pid); wear(a, ty); if (a === G.me) G.ui.marker(0); }
    for (const it of W.items.values()) if (Math.abs(it.x - p.x) < reach && Math.abs(it.z - p.z) < reach && Math.abs(it.y - p.y) < 2) { const dx = it.x - p.x, dz = it.z - p.z; if (dx * dir.x + dz * dir.z > 0) it.b.applyImpulse({ x: dir.x * 30, y: 18, z: dir.z * 30 }, true); }
  } });
};

// ---------- special attacks ----------
// worn: the type of a worn item whose ability to use, instead of what is in hand. Every body part recharges on its own.
C.special = (a, dir, worn) => {
  const ty = worn ?? a.held, t = T[ty], s = specOf(t), cd = a.gear || (a.gear = {}), slot = worn === undefined ? null : t.wear.slot; if (!s || s.k === 'throw' || (slot ? cd[slot] : a.spT) > G.time) return false; const l = hyp(dir.x, dir.y, dir.z) || 1, d = { x: dir.x / l, y: dir.y / l, z: dir.z / l }; const till = G.time + waitOf(a, t); if (slot) cd[slot] = till; else a.spT = till; a.emote = 0;
  G.net.toHost({ k: 'atk', t: ty, d: [d.x, d.y, d.z].map(r2), w: slot ? 1 : 0 }, a); C.play(a, ty, d, slot); return true;
};
// Runs on every machine for the show. Only the machine that simulates the attacker deals the damage.
C.play = (a, ty, d, worn) => {
  const t = T[ty], s = specOf(t), p = { x: a.pos.x, y: a.pos.y, z: a.pos.z }, flat = Math.hypot(d.x, d.z) || .01;
  a.hideT = 0; if (!worn) a.swing = 1; G.render.flash(p.x + d.x * 2, p.y, p.z + d.z * 2, 70, t?.col || 0xfff0d0); KIND[s.k]({ a, ty, s, d, p, flat, col: t?.col || 0xfff0d0, fx: d.x / flat, fz: d.z / flat });
};
const foes = a => [...G.actors.values()].filter(o => o !== a && !o.dead && !o.idle);
const strike = (a, o, ty, s, d) => C.hit(o, (T[ty]?.dmg || 13) * s.m * rand(.9, 1.1), [d.x * s.kn, s.up, d.z * s.kn], a, 'x', ty, s.rag);
const dent = (a, h, ty, s, d) => { const t = T[ty]; G.fx.hit(h.x, h.y, h.z, true, T[h.p.t].col); G.sfx(T[h.p.t].mat[2] > .3 ? 'metal' : 'hit', h, .6); W.hurt(h.p, (t ? t.dmg * t.brk : 13) * s.m * s.wall * 1.15, [r2(d.x * .6), r2(d.y * .4), r2(d.z * .6)], a.pid); };
// everyone in range who passes the test and is not behind a wall; also dents the wall straight ahead
function area({ a, ty, s, d, p }, test, push) {
  if (!a.sim) return; let n = 0;
  for (const o of foes(a)) { const x = o.pos.x - p.x, y = o.pos.y - p.y, z = o.pos.z - p.z, l = hyp(x, y, z) || .1; if (l > s.r + .5 || !test(x / l, y / l, z / l) || !(T[ty]?.mt?.ghost || clear(p, o.pos))) continue; n++; strike(a, o, ty, s, push(x / l, z / l)); }
  if (n && s.heal) { a.hp = Math.min(100, a.hp + s.heal * n); G.fx.magic(p.x, p.y, p.z, 20, 0x8fe388, 3); }
  const h = W.ray({ x: p.x, y: p.y + .4, z: p.z }, d, Math.min(s.r, 4.5)); if (h?.p) dent(a, h, ty, s, d);
}
const KIND = {
  self({ a, s, p, col }) {
    const X = G.fx; X.ring(p.x, p.y - .6, p.z, 3, col, .4); X.magic(p.x, p.y, p.z, 30, col, 5);
    if (s.guard) { a.shieldT = G.time + s.guard; G.sfx('metal', p, .6); } if (s.hide) { a.hideT = G.time + s.hide; X.dust(p.x, p.y, p.z, 26, 1.6, 0x55565e, 4, .5, 1.4); G.sfx('warp', p, .5); }
    if (s.leap) { X.dust(p.x, p.y - .7, p.z, 16, 1.2, 0xc9c4ba, 7, .5, 1); G.sfx('spring', p); if (a.sim) { a.slam = false; a.jumpT = G.time + .2; a.grounded = false; a.knock(0, s.leap - Math.min(0, a.vel.y), 0); } }
  },
  spin(q) {
    const { a, s, p, col } = q, X = G.fx; a.spinT = G.time + .5; X.ring(p.x, p.y, p.z, s.r, col, .4); X.ring(p.x, p.y - .5, p.z, s.r * .7, 0xffffff, .3);
    for (let i = 0; i < 26; i++) { const g = i / 26 * 6.283, c = Math.cos(g), n = Math.sin(g), r = s.r * .55, w = s.kn < 0 ? -9 : 9; X.fire(p.x + c * r, p.y + rand(-.4, .4), p.z + n * r, c * w - n * 12, 1, n * w + c * 12, .55, col, .4, 2); }
    X.dust(p.x, p.y - .6, p.z, 12, 1.2, 0xc9c4ba, 8, .5, 1); G.sfx(s.rag ? 'metal' : 'throw', p); G.shake(p, .5); area(q, () => true, (x, z) => ({ x, y: 0, z }));
  },
  cone(q) {
    const { a, s, d, p, col } = q, X = G.fx;
    for (let i = 1; i <= 4; i++) W.later.push({ t: G.time + i * .04, f: () => { const k = s.r * i / 4.5, w = k * Math.sqrt(1 - s.c * s.c) + .5; X.ring(p.x + d.x * k, p.y + .3 + d.y * k, p.z + d.z * k, w, col, .3, d.x, d.y, d.z); for (let j = 0; j < 5; j++) X.fire(p.x + d.x * k + rand(-w, w) * .6, p.y + d.y * k + rand(-.5, 1), p.z + d.z * k + rand(-w, w) * .6, d.x * 14, d.y * 14 + 1, d.z * 14, .5, col, .35, 1.8); } });
    if (s.zap) G.sfx('zap', p); G.sfx(s.r > 6 ? 'sonic' : 'crash', p, .7); G.shake(p, .4); area(q, (x, y, z) => x * d.x + y * d.y + z * d.z > s.c, () => d); if (s.self && a.sim) a.knock(d.x * s.self, d.y * s.self + 4, d.z * s.self);
  },
  dash({ a, ty, s, d, p, col }) {
    G.fx.ring(p.x, p.y, p.z, 2.6, col, .35, d.x, d.y, d.z); G.fx.dust(p.x, p.y - .6, p.z, 10, 1, 0xc9c4ba, 4, .5, .9); G.sfx('throw', p); G.sfx('sonic', p, .35); a.trailT = G.time + .42; a.trailC = col; if (!a.sim || a.rag) return;
    a.dash = { till: G.time + .42, hit: new Set(), ty, s, d }; a.vel.set(d.x * s.v, d.y * s.v * .75 + 3, d.z * s.v); a.body.setLinvel(a.vel, true); a.pre = null; a.ramT = G.time + .6; a.noCrash = G.time + .5; a.slam = false;
  },
  wave({ a, ty, s, p, col, fx, fz }) {                      // crawls over the ground, climbs small steps, stops at walls
    const X = G.fx, g = W.ray(p, { x: 0, y: -1, z: 0 }, 14), hit = new Set(), c = { x: p.x, y: g ? g.y : 0, z: p.z, on: !!g }, w = s.w || 2.2, dir = { x: fx, y: 0, z: fz }; G.sfx('boom', p, .4); G.shake(p, .5); if (!g) X.ring(p.x, p.y - 1, p.z, 2, col, .3);
    for (let i = 1; i <= s.r / 1.5; i++) W.later.push({ t: G.time + .08 + i * .035, f: () => {
      if (!c.on) return; const h = W.ray({ x: c.x, y: c.y + .7, z: c.z }, dir, 1.6); if (h) { c.on = false; X.hit(h.x, h.y, h.z, true, col); if (h.p && a.sim) dent(a, h, ty, s, dir); return; }
      c.x += fx * 1.5; c.z += fz * 1.5; const f = W.ray({ x: c.x, y: c.y + 1, z: c.z }, { x: 0, y: -1, z: 0 }, 4); if (!f) { c.on = false; return; } c.y = f.y; const { x, y, z } = c;
      for (let j = 0; j < 3; j++) X.chunk(x + rand(-w, w) * .5, y + .2, z + rand(-w, w) * .5, rand(-2, 2), rand(5, 11), rand(-2, 2), rand(.15, .4), j ? 0x77736c : col, 1.4); X.dust(x, y + .1, z, 3, 1.3, 0xb5b0a8, 2, 1.5, .9); X.fire(x, y + .5, z, 0, 7, 0, 1.3, col, .35, 1.8); if (i % 4 === 0) { G.shake(c, .35); G.sfx('break', c, .3); }
      if (a.sim) for (const o of foes(a)) if (!hit.has(o) && Math.hypot(o.pos.x - x, o.pos.z - z) < w && o.pos.y - y > -1 && o.pos.y - y < 3.2) { hit.add(o); strike(a, o, ty, s, dir); }
    } });
  },
  beam({ a, ty, s, d, p, col }) {
    const o = { x: p.x, y: p.y + .5, z: p.z }, h = W.ray(o, d, s.r), l = []; let L = h ? h.d : s.r;
    for (const q of foes(a)) { const x = q.pos.x - o.x, y = q.pos.y - o.y, z = q.pos.z - o.z, k = x * d.x + y * d.y + z * d.z; if (k > 0 && k < L + .6 && hyp(x - d.x * k, (y - d.y * k) * .75, z - d.z * k) < 1.15) l.push([k, q]); } l.sort((x, y) => x[0] - y[0]); if (!s.pierce && l.length) { l.length = 1; L = l[0][0]; }
    if (a.sim) { for (const e of l) strike(a, e[1], ty, s, d); if (h?.p && (s.pierce || !l.length)) dent(a, h, ty, s, d); }
    const e = { x: o.x + d.x * L, y: o.y + d.y * L, z: o.z + d.z * L }; for (const w of [0, .05, .1]) W.later.push({ t: G.time + w, f: () => G.fx.beam(o, e, w ? col : 0xffffff, s.zap ? .8 : .05) }); G.fx.hit(e.x, e.y, e.z, true, col); G.render.flash(e.x, e.y, e.z, 90, col); G.sfx(s.pierce ? 'throw' : 'zap', p); G.shake(p, .25);
  },
  shot({ a, ty, s, d, p, flat, col }) {
    const yaw = Math.atan2(d.x, d.z), full = s.fan > 6;     // full: a circle around you, otherwise a fan in front
    for (let i = 0; i < s.n; i++) { const q = yaw + (s.n > 1 ? (i / (full ? s.n : s.n - 1) - (full ? 0 : .5)) * s.fan : 0), c = full ? 1 : flat, v = { x: Math.sin(q) * c, y: full ? 0 : d.y, z: Math.cos(q) * c }; C.shots.push({ a, ty, s, d: v, x: p.x, y: p.y + .5, z: p.z, go: s.r, spin: rand(6), col }); } G.sfx('throw', p); G.sfx('shot', p, .35);
  },
};
function dash(a) {
  const D = a.dash, p = a.pos; if (G.time > D.till || a.rag) { a.dash = null; return; }
  for (const o of foes(a)) if (!D.hit.has(o) && hyp(o.pos.x - p.x, o.pos.y - p.y, o.pos.z - p.z) < D.s.r && clear(p, o.pos)) { D.hit.add(o); strike(a, o, D.ty, D.s, D.d); }
  if (!D.wall) { const h = W.ray({ x: p.x, y: p.y + .3, z: p.z }, D.d, 2); if (h?.p) { D.wall = 1; dent(a, h, D.ty, D.s, D.d); } }
}
function shots(dt) {
  for (let i = C.shots.length - 1; i >= 0; i--) {
    const q = C.shots[i], a = q.a, L = q.s.v * dt, h = W.ray({ x: q.x, y: q.y, z: q.z }, q.d, L + .2); let end = (q.go -= L) < 0; q.spin += dt * 16; if (q.s.back && q.go < q.s.r / 2 && !q.rev) { q.rev = 1; const p = a.pos, x = p.x - q.x, y = p.y + .4 - q.y, z = p.z - q.z, l = hyp(x, y, z) || 1; q.d = { x: x / l, y: y / l, z: z / l }; } if (Math.random() < .7) G.fx.fire(q.x, q.y, q.z, 0, 0, 0, .35, q.col, .22, 1.6);
    for (const o of foes(a)) { const x = o.pos.x - q.x, y = o.pos.y - q.y, z = o.pos.z - q.z, k = clamp(x * q.d.x + y * q.d.y + z * q.d.z, 0, L); if (hyp(x - q.d.x * k, (y - q.d.y * k) * .65, z - q.d.z * k) < .95) { if (a.sim) strike(a, o, q.ty, q.s, q.d); end = true; break; } }
    if (!end && h) { end = true; G.fx.hit(h.x, h.y, h.z, false, q.col); if (h.p && a.sim) dent(a, h, q.ty, q.s, q.d); } q.x += q.d.x * L; q.y += q.d.y * L; q.z += q.d.z * L; if (end) { G.fx.sparks(q.x, q.y, q.z, 8, q.col, 5); C.shots.splice(i, 1); }
  }
}
const m4 = new THREE.Matrix4(), qt = new THREE.Quaternion(), eu = new THREE.Euler(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3();
C.frame = () => { for (const q of C.shots) G.render.draw(T[q.ty].g, m4.compose(v3.set(q.x, q.y, q.z), qt.setFromEuler(eu.set(q.spin, q.spin * .7, 0)), s3.setScalar(q.s.n > 1 ? .55 : 1)), q.ty); };

C.throw = (a, type, dir, power = 1) => {
  const t = T[type], s = power * 36 * Math.min(t.thr, 1.5) / (1 + t.m * .008), p = a.pos, id = newId(); a.swing = .75; a.swn++; a.hideT = 0; G.sfx('throw', p);
  W.spawnMany([{ id, t: type, x: p.x + dir.x * 1.1, y: p.y + .65 + dir.y * .8, z: p.z + dir.z * 1.1, vx: dir.x * s + a.vel.x, vy: dir.y * s + 2 + a.vel.y * .7, vz: dir.z * s + a.vel.z, by: a.id }], a);
  const it = W.items.get(id); if (it) { if (t.fly) it.b.setGravityScale(.05, true); C.proj.push({ it, a, t: G.time, px: it.x, py: it.y, pz: it.z }); }
};

// src: { it: item id } for a thrown bomb, { id: piece id } for a mine. The referee looks up how strong it is.
C.explode = (x, y, z, src, a, r, d, how, ty) => { G.net.toHost({ k: 'boom', x: r2(x), y: r2(y), z: r2(z), ...src }, a); if (!G.auth) { if (src.it) W.unspawn(src.it); C.boom({ x, y, z, r, d, by: src.it ? a.id : 0, how, ty }); } };
C.boom = m => {                                             // runs everywhere; each machine applies it to what it simulates
  const r = clamp(+m.r || 0, 0, 18), d = clamp(+m.d || 0, 0, 400), b = T[m.ty], fx = b?.bfx || b?.fx, suck = b?.suck || b?.mt?.pull ? -.55 : 1; G.fx.boom(m.x, m.y, m.z, r); if (fx || suck < 0) { G.fx.magic(m.x, m.y + .5, m.z, 50, b.col, r * 1.6); G.fx.ring(m.x, m.y + .3, m.z, r * 1.5, b.col, .7); } const own = G.actors.get(m.by); if (own) for (const a of G.actors.values()) if (!a.dead && !a.idle && hyp(a.pos.x - m.x, a.pos.y - m.y, a.pos.z - m.z) < r * 1.25) C.fought(a, own);
  for (const a of G.actors.values()) { if (!a.sim || a.dead) continue; const dx = a.pos.x - m.x, dy = a.pos.y - m.y, dz = a.pos.z - m.z, l = hyp(dx, dy, dz); if (l > r * 1.25) continue; const k = 1 - l / (r * 1.4), q = 26 * k / (l + .4) * suck; a.knock(dx * q, Math.abs(dy) * q + 13 * k, dz * q, 1.2 + k); a.hurt(d * k, m.by, m.how || 'an explosion', l < r ? fx : ''); }
  for (const it of W.items.values()) { const dx = it.x - m.x, dy = it.y - m.y, dz = it.z - m.z, l = hyp(dx, dy, dz); if (l < r * 1.2) { const q = suck * T[it.t].m * .6 * 15 * (1 - l / (r * 1.3)) / (l + .5); it.b.applyImpulse({ x: dx * q, y: Math.abs(dy) * q + T[it.t].m * 4, z: dz * q }, true); } }
  if (!G.auth) return; const by = G.actors.get(m.by)?.pid, hits = [];
  W.near(m.x, m.z, r + 2, p => { const c = W.centre(p), hx = GEO[geoOf(T[p.t])].half, l = Math.max(0, hyp(c.x - m.x, c.y - m.y, c.z - m.z) - Math.min(hx.x, 1.6)); if (l < r) hits.push([p, d * 5.5 * (1 - l / r), c]); });
  for (const [p, h, c] of hits) if (W.pieces.has(p.id)) { const l = hyp(c.x - m.x, c.y - m.y, c.z - m.z) || 1; W.hostHurt(p, h, [r2((c.x - m.x) / l), r2((c.y - m.y) / l), r2((c.z - m.z) / l)], by); }
};

C.slam = (a, p) => {
  G.fx.ring(p.x, p.y - .7, p.z, 9, 0xfff0d0, .45); G.fx.dust(p.x, p.y - .7, p.z, 26, 1.8, 0xb5b0a8, 11, .5, 1.6); G.fx.sparks(p.x, p.y - .6, p.z, 20); G.sfx('boom', p, .6); G.shake(p, 1.1);
  for (const o of G.actors.values()) { if (o === a) continue; const dx = o.pos.x - p.x, dz = o.pos.z - p.z, d = hyp(dx, o.pos.y - p.y, dz); if (d < 6.5) C.hit(o, 30 * (1 - d / 8), [dx / (d + .3) * 14, 13, dz / (d + .3) * 14], a, 's', -1, 1.3); }
  const l = []; W.near(p.x, p.z, 5, q => { const c = W.centre(q); if (q.o !== a.pid && hyp(c.x - p.x, c.y - p.y, c.z - p.z) < 5) l.push(q); }); for (const q of l) W.hurt(q, 70, [0, -.3, 0], a.pid);
  for (const it of W.items.values()) if (hyp(it.x - p.x, it.y - p.y, it.z - p.z) < 7) it.b.applyImpulse({ x: 0, y: T[it.t].m * 6, z: 0 }, true);
};

C.step = dt => {
  for (let i = C.proj.length - 1; i >= 0; i--) {
    const q = C.proj[i], it = q.it, t = T[it.t], end = () => C.proj.splice(i, 1); if (!W.items.has(it.id)) { end(); continue; }
    const p = it.b.translation(), v = it.b.linvel(), s = hyp(v.x, v.y, v.z), age = G.time - q.t, dx = p.x - q.px, dy = p.y - q.py, dz = p.z - q.pz, L = hyp(dx, dy, dz) || .001; let boom = t.boom && age > 2.6, done = !t.boom && (age > 4 || (s < 7 && age > .2));
    if (t.boom) G.fx.fire(p.x, p.y + .2, p.z, 0, 1, 0, .4); else if (s > 14) G.fx.streak(p, { x: 0, y: 0, z: 0 });
    for (const o of G.actors.values()) { if (o.dead || (o === q.a && age < .6) || o === q.a) continue; const k = clamp(((o.pos.x - q.px) * dx + (o.pos.y - q.py) * dy + (o.pos.z - q.pz) * dz) / (L * L), 0, 1); if (hyp(q.px + dx * k - o.pos.x, (q.py + dy * k - o.pos.y) * .6, q.pz + dz * k - o.pos.z) < 1) { if (t.boom) boom = true; else if (s > 8) { const n = t.knock * 9; C.hit(o, t.dmg * clamp(s / 30, .4, 2) * t.thr, [v.x / s * n, 5, v.z / s * n], q.a, 't', it.t, t.m > 9 || s > 40 ? 1.2 : .5); it.b.setLinvel({ x: -v.x * .15, y: 4, z: -v.z * .15 }, true); done = true; } break; } }
    if (!done && !boom && s > 6) { const h = W.ray({ x: p.x, y: p.y, z: p.z }, { x: v.x / s, y: v.y / s, z: v.z / s }, s * dt * 1.5 + .45, t.cat === 'weapon' ? undefined : undefined); if (h) { if (h.p && !t.boom) { W.hurt(h.p, t.dmg * t.brk * s / 16 * (1 + t.m * .04), [r2(v.x / s * .6), 0, r2(v.z / s * .6)], q.a.pid); G.fx.hit(h.x, h.y, h.z, true, T[h.p.t].col); done = true; } else if (t.boom && (h.p || age > .15)) boom = true; } }
    q.px = p.x; q.py = p.y; q.pz = p.z; if (boom) { end(); C.explode(p.x, p.y, p.z, { it: it.id }, q.a, t.boom, t.dmg, `an exploding ${t.name}`, it.t); } else if (done) end();
  }
  for (const a of G.actors.values()) if (a.sim && !a.dead) { if (a.dash) dash(a); ram(a); traps(a, dt); }
  shots(dt);
};

function ram(a) {                                           // flying into people
  const v = a.vel, s = hyp(v.x, v.y, v.z); if (s < 17 || a.ramT > G.time) return;
  for (const o of G.actors.values()) { if (o === a || o.dead || o.idle) continue; const dx = o.pos.x - a.pos.x, dy = o.pos.y - a.pos.y, dz = o.pos.z - a.pos.z; if (hyp(dx, dy * .7, dz) > 1.5) continue; const rel = hyp(v.x - o.vel.x, v.y - o.vel.y, v.z - o.vel.z); if (rel < 15 || dx * v.x + dy * v.y + dz * v.z < 0) continue; a.ramT = G.time + .7; a.noCrash = G.time + .3; C.hit(o, rel * .75 * (1 + a.mods.ram), [v.x * .7, 6 + Math.abs(v.y) * .3, v.z * .7], a, 'r', -1, 1.6); a.hurt(rel * .12, null, 'a collision'); if (Math.random() < .35) a.flop(.7); return; }
}

// ---------- traps act on whoever this machine simulates ----------
const tell = (p, a, f) => { trapFx(p, a.pos, f); G.net.toHost({ k: 'tfx', id: p.id, x: r2(a.pos.x), y: r2(a.pos.y), z: r2(a.pos.z) }, a); };
const trapFx = C.trapFx = (p, q, f) => {
  const g = T[p.t].g, x = p.x, y = p.y, z = p.z;
  if (g === 'flamer') { for (let i = 0; i < 12; i++) G.fx.fire(x + rand(-.2, .2), y + .6, z + rand(-.2, .2), rand(-1.6, 1.6), rand(7, 15), rand(-1.6, 1.6), rand(.7, 1.5), 0xff7a22, .5); G.render.flash(x, y + 2, z, 60); }
  else if (g === 'tesla' || g === 'laser') { G.fx.beam({ x, y: y + (g === 'laser' ? 1.4 : 1.6), z }, q, g === 'laser' ? 0xff3a2a : 0x9fe8ff, g === 'laser' ? 0 : .5); G.sfx('zap', p); G.render.flash(x, y + 1, z, 90, g === 'laser' ? 0xff3a2a : 0x9fe8ff); }
  else if (g === 'turret') { G.fx.beam({ x, y: y + .9, z }, q, 0xffd27a, 0); G.sfx('shot', p, .7); G.render.flash(x, y + 1, z, 40); }
  else if (g === 'launch' || g === 'tramp') { G.fx.ring(x, y + .5, z, 3, 0xffc27a, .35); G.fx.dust(x, y + .3, z, 8, .9); G.sfx('spring', p); }
  else if (g === 'fan') { for (let i = 0; i < 2; i++) G.fx.dust(x, y + .5, z, 1, .6, 0xffffff, 1, 8, .6); }
  else if (g === 'vortex') G.fx.magic(x, y + .9, z, 5, 0x9a6cff, 5); else if (g === 'glue') G.sfx('eat', p, .4); else { G.fx.hit(q.x, q.y - .3, q.z, true, 0xffffff); G.sfx(g === 'saw' ? 'metal' : g === 'banana' ? 'spring' : 'hit', p); }
};
let alt = 0;
function traps(a, dt) {
  if (!(a.trapT > G.time)) { a.trapT = G.time + .25 + Math.random() * .1; a.trap = []; for (const p of W.frees) if ((T[p.t].k === 'trap' || (T[p.t].b && T[p.t].fx && !T[p.t].rub)) && Math.abs(p.x - a.pos.x) < 34 && Math.abs(p.z - a.pos.z) < 34) a.trap.push(p); }
  for (const p of a.trap) {
    if (!W.pieces.has(p.id)) continue; const t = T[p.t], g = t.g, dx = a.pos.x - p.x, dz = a.pos.z - p.z, dy = a.pos.y - .85 - p.y, r = Math.hypot(dx, dz), cd = a.tcd || (a.tcd = new Map()), ready = !(cd.get(p.id) > G.time), wait = s => cd.set(p.id, G.time + s), mine = p.o && p.o === a.pid, on = r < 1.15 && dy < .9 && dy > -.6, by = null, who = `${p.on ? p.on + "'s" : 'a'} ${t.name}`;
    if (g === 'launch') { if (on && ready) { wait(.4); tell(p, a); a.knock(0, 33 + t.tier * 8 - Math.min(0, a.vel.y), 0); } continue; }
    if (g === 'tramp') { if (r < 1.1 && dy < 1 && dy > 0 && a.vel.y < 1 && ready) { wait(.25); tell(p, a); a.knock(0, clamp(Math.abs(a.vel.y) * 1.08, 15, 60) + t.tier * 2 - a.vel.y, 0); } continue; }
    if (g === 'fan') { if (r < 1.5 && dy > -.5 && dy < 14 + t.tier * 5) { if (a.rag) a.rag.push(0, 60 * dt, 0); else a.vel.y = Math.min(a.vel.y + 62 * dt, 24 + t.tier * 4); if (ready) { wait(.2); trapFx(p, a.pos); } } continue; }
    if (mine) continue;
    if (t.b) { const h = GEO[t.b].half, o = p.r & 1, gx = Math.abs(dx) - (o ? h.z : h.x), gz = Math.abs(dz) - (o ? h.x : h.z); if (gx < .6 && gz < .6 && dy > -1.9 && dy < h.y * 2 + .35 && ready) { wait(1.2); a.hurt(4, by, who, t.fx); G.fx.magic(a.pos.x, a.pos.y - .4, a.pos.z, 10, t.col, 3); } continue; }   // a placed shape passes on what its material does
    if (g === 'spikes') { if (on && ready) { wait(.8); tell(p, a); a.knock(dx * 3, 9, dz * 3); a.hurt(t.tdmg, by, who); } }
    else if (g === 'saw') { if (r < 1.35 && dy < 1 && dy > -.6 && ready) { wait(.7); tell(p, a); a.knock(dz * 10, 9, -dx * 10, 1.1); a.hurt(t.tdmg, by, who); } }
    else if (g === 'flamer') { if (r < 1.5 && dy > -.6 && dy < 5 && ready) { wait(.3); tell(p, a); a.hurt(t.tdmg * .3, by, who, 'burn'); } }
    else if (g === 'mine') { if (r < 1.1 && dy < 1.2 && dy > -.6 && ready) { wait(9); C.explode(p.x, p.y + .2, p.z, { id: p.id }, a, 4.5 + t.tier * .8, t.tdmg, who); } }
    else if (g === 'tesla') { if (hyp(dx, dy, dz) < 5 + t.tier && ready) { wait(1.5); tell(p, a); a.knock(dx * 1.5, 5, dz * 1.5, .9); a.hurt(t.tdmg, by, who); } }
    else if (g === 'laser') { if (r < 2.2 && dy > -1 && dy < 3 && ready) { wait(.7); tell(p, a); a.hurt(t.tdmg * .6, by, who, 'burn'); } }
    else if (g === 'glue') { if (on) { a.st.glue = G.time + .25 + t.tier * .1; if (ready) { wait(1); tell(p, a); a.hurt(t.tdmg * .3, by, who); } } }
    else if (g === 'slick') { if (r < 1.5 && dy < .8 && dy > -.5) { a.st.slick = G.time + .7; if (a.run && ready) { wait(1.4); tell(p, a); a.flop(.8); } } }
    else if (g === 'banana') { if (r < .9 && dy < .8 && dy > -.5 && Math.hypot(a.vel.x, a.vel.z) > 3 && ready && !a.rag) { wait(3); tell(p, a); a.knock(a.vel.x * .5, 7, a.vel.z * .5, 1.5); a.hurt(t.tdmg, by, who); } }
    else if (g === 'glove') { if (r < 2 && dy < 2 && dy > -1 && ready) { wait(1.4); tell(p, a); const k = (20 + t.tier * 6) / (r + .2); a.knock(dx * k, 10 + t.tier * 2, dz * k, 1.6); a.hurt(t.tdmg, by, who); } }
    else if (g === 'vortex') { const l = hyp(dx, dy, dz); if (l < 9 + t.tier) { const k = (34 + t.tier * 8) * dt / (l + .6); if (a.rag) a.rag.push(-dx * k, -dy * k, -dz * k); else { a.vel.x -= dx * k; a.vel.y -= dy * k * .6; a.vel.z -= dz * k; } if (ready) { wait(.35); trapFx(p, a.pos); if (l < 1.6) { a.hurt(t.tdmg, by, who); a.flop(.5); } } } }
    else if (g === 'turret') { const l = hyp(dx, dy, dz); if (l < 17 + t.tier * 3 && ready && !a.rag) { wait(.42); if (a.god > G.time) continue; const o = { x: p.x, y: p.y + 1.3, z: p.z }, ux = a.pos.x - o.x, uy = a.pos.y - o.y, uz = a.pos.z - o.z, m = hyp(ux, uy, uz), h = W.ray(o, { x: ux / m, y: uy / m, z: uz / m }, m - .4, c => W.ref.get(c.handle) !== p); if (h) continue; tell(p, a); if (Math.random() < clamp(1.15 - hyp(a.vel.x, a.vel.y, a.vel.z) / 40, .15, 1)) a.hurt(t.tdmg * .45, by, who); } }
    if (a.dead) return;
  }
}
