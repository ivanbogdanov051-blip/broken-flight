// Abilities in action. What each one does is written down in abilities.js; this file makes the different kinds happen.
// Everything here runs on every machine for the show. Only the machine that simulates the attacker deals the damage.
import * as THREE from '../lib/three.js';
import { G, GR, clamp, rand, hyp, r2 } from './g.js';
import { T, GEO, fullHp } from './catalog.js';
import { specOf, styleOf, waitOf, FIST } from './moves.js';

const W = G.world, C = G.combat, X = G.fx, shots = C.shots = [], zones = C.zones = [], bits = [], lines = [], guided = new Set(), ID = { x: 0, y: 0, z: 0, w: 1 }, DOWN = { x: 0, y: -1, z: 0 }; let cap;
C.decoys = [];
const later = (dt, f) => W.later.push({ t: G.time + dt, f }), copy = p => ({ x: p.x, y: p.y, z: p.z }), gap = (a, b) => hyp(a.x - b.x, a.y - b.y, a.z - b.z);
const norm = d => { const l = hyp(d.x, d.y, d.z) || 1; return { x: d.x / l, y: d.y / l, z: d.z / l }; }, level = d => { const l = Math.hypot(d.x, d.z) || 1; return { x: d.x / l, y: 0, z: d.z / l }; };
const unseen = o => o.hideT > G.time || o.asT > G.time, foes = a => [...G.actors.values()].filter(o => o !== a && !o.dead && !o.idle), snd = (q, p = q.p, v = 1) => G.sfx(q.s.snd || 'throw', p, v);
const key = (q, pr = q.s.pr) => !pr || pr === 'me' ? q.t && q.t.g : 'b_' + pr;
const nearest = (p, a, max, dir, c = -1) => { let b = null; for (const o of foes(a)) { if (unseen(o) || o.god > G.time) continue; const l = gap(o.pos, p); if (l < max && (!dir || ((o.pos.x - p.x) * dir.x + (o.pos.y - p.y) * dir.y + (o.pos.z - p.z) * dir.z) / (l || 1) > c)) { max = l; b = o; } } return b; };
const aimOf = (a, d) => { if (a === G.me) return G.player.aim(); if (a.kind === 'bot') { const f = G.actors.get(a.foe); return f ? norm({ x: f.pos.x - a.pos.x, y: f.pos.y - a.pos.y, z: f.pos.z - a.pos.z }) : d; } const c = Math.cos(a.pitch); return { x: Math.sin(a.yaw) * c, y: Math.sin(a.pitch), z: Math.cos(a.yaw) * c }; };

// ---------- using one ----------
// worn: the type of a worn item whose ability to use, instead of what is in hand. Every body part recharges on its own.
C.special = (a, dir, worn) => {
  const ty = worn ?? a.held, t = T[ty], s = specOf(t), cd = a.gear || (a.gear = {}), slot = worn === undefined ? null : t.wear.slot; if (!s || a.st.dance > G.time || (slot ? cd[slot] : a.spT) > G.time) return false;
  const d = norm(dir), till = G.time + waitOf(a, t); if (slot) cd[slot] = till; else a.spT = till; a.emote = 0; G.net.toHost({ k: 'atk', t: ty, d: [d.x, d.y, d.z].map(r2), w: slot ? 1 : 0 }, a); C.play(a, ty, d, slot); return true;
};
C.play = (a, ty, d, worn) => {
  const t = T[ty], s = specOf(t), p = copy(a.pos), q = { a, ty, t, s, d, p, col: s.col || t?.col || 0xfff0d0, hits: new Map() }; a.castP = p; a.hideT = a.asT = 0; if (!worn) a.swing = 1;
  G.render.flash(p.x + d.x * 2, p.y, p.z + d.z * 2, 70, q.col); boon(q); KIND[s.k](q);
};
// the part that helps you
function boon(q) {
  const { a, s, d, p, col } = q, t = G.time, st = a.st, f = level(d);
  if (s.guard) { a.shieldT = t + s.guard; G.sfx('metal', p, .5); } if (s.rage) a.rageT = t + s.rage; if (s.clean) for (const k of ['burn', 'poison', 'slow', 'glue', 'shock', 'rust', 'blind', 'dizzy', 'heavy']) st[k] = 0;
  if (s.hide) { a.hideT = t + s.hide; a.hideAt = t; X.dust(p.x, p.y, p.z, 26, 1.6, 0x55565e, 4, .5, 1.4); G.sfx('warp', p, .5); } if (s.as) { a.asT = t + s.as; a.asTy = q.ty; X.dust(p.x, p.y, p.z, 12, 1.2); G.sfx('build', p); }
  for (const k of ['rush', 'glide', 'hover']) if (s[k]) st[k] = t + s[k]; if (s.fuel) a.energy = 1; if (s.hp && s.k !== 'rewind') { a.hp = Math.min(100, a.hp + s.hp); X.magic(p.x, p.y, p.z, 24, 0x8fe388, 3); }
  if (s.decoy) C.decoys.push({ wp: a.wp.map(v => v.clone()), wq: a.wq.map(v => v.clone()), color: a.color, worn: a.worn.slice(), p, till: t + s.decoy });
  if (s.leap || s.hover) { X.dust(p.x, p.y - .7, p.z, 16, 1.2, 0xc9c4ba, 7, .5, 1); G.sfx('spring', p); }
  if (a.sim && (s.leap || s.go)) { a.slam = false; a.jumpT = t + .2; a.grounded = false; const g = s.go || 0; a.knock(f.x * g, s.leap ? s.leap - Math.min(0, a.vel.y) : g ? 3 : 0, f.z * g); } if (s.leap || s.go) { a.trailT = t + .35; a.trailC = col; }
}
// eating: the same kind of help, from food
C.eat = (a, ty) => { const t = T[ty], p = copy(a.pos); if (a.sim && t.heal) a.hp = Math.min(100, a.hp + t.heal); a.st.burn = a.st.poison = 0; boon({ a, ty, t, p, d: aimOf(a, { x: 0, y: 0, z: 1 }), col: t.col, s: { k: 'eat', rush: t.rush, ...t.eat } }); G.sfx('eat', p); X.magic(p.x, p.y, p.z, 18, t.eat?.rage ? 0xff5a1c : t.rush ? 0x7ad0ff : 0x8fe388, 3); };
const recoil = ({ a, s, d }) => { if (s.self && a.sim) a.knock(d.x * s.self, d.y * s.self + (s.n > 1 ? 0 : 3), d.z * s.self); };
// repeat it s.n times, each time from where you are and where you look by then. Being knocked over interrupts it.
const pulses = (q, f) => { const { a, s } = q; f(q, 0); recoil(q); for (let i = 1; i < s.n; i++) later(i * s.gap, () => { if (a.dead || a.rag || G.actors.get(a.id) !== a) return; q.p = copy(a.pos); q.d = aimOf(a, q.d); f(q, i); recoil(q); }); };

// ---------- hitting ----------
function strike(q, o, d, k = 1, imp) {
  const { a, s, ty } = q; if (!a.sim || o.dead) return false;
  if (s.gun) { const n = (q.t?.knock || 1) * 9 * s.kn; C.hit(o, q.t.dmg * s.d * rand(.9, 1.1), [d.x * n, 1 + n * .2, d.z * n], a, 'm', ty, n > 14 ? 1 : 0); return true; }
  const n = q.hits.get(o) || 0; if (n >= s.max) return false; q.hits.set(o, n + 1); const luck = s.luck ? rand(.2, 3) : 1, kn = s.kn < 0 ? Math.max(s.kn, -1 - gap(a.pos, o.pos) * 1.15) : s.kn;   // a pull ends in front of you, not behind you
  C.hit(o, Math.max(1, (q.t ? q.t.dmg : FIST(a)) * s.m * k * luck * rand(.9, 1.1)), imp || [d.x * kn, s.up, d.z * kn], a, 'x', ty, n ? 0 : s.rag);
  if (s.heal && a.hp < 100) { a.hp = Math.min(100, a.hp + s.heal); X.magic(a.pos.x, a.pos.y, a.pos.z, 16, 0x8fe388, 3); } return true;
}
const dent = (q, h, d, k = 1) => { const t = q.t; X.hit(h.x, h.y, h.z, !q.s.gun, T[h.p.t].col); G.sfx(T[h.p.t].mat[2] > .3 ? 'metal' : 'hit', h, .5); if (q.a.sim) W.hurt(h.p, (t ? t.dmg * t.brk : FIST(q.a)) * q.s.m * q.s.wall * 1.15 * k, [r2(d.x * .6), r2(d.y * .4), r2(d.z * .6)], q.a.pid); };
const open = (q, p, o) => q.t?.mt?.ghost || C.clear(p, o.pos);
// everyone within r who passes the test and is not behind a wall
function area(q, p, r, test, push) { if (q.a.sim) for (const o of foes(q.a)) { const x = o.pos.x - p.x, y = o.pos.y - p.y, z = o.pos.z - p.z, l = hyp(x, y, z) || .1; if (l < r + .5 && (!test || test(x / l, y / l, z / l) || l < 1) && open(q, p, o)) strike(q, o, push || level({ x, y, z })); } }
// a small blast around a point, with walls
function blast(q, p, r, h) {
  if (q.s.fx?.includes('sticky') || q.s.fx === 'heavy') { X.ring(p.x, p.y + .2, p.z, r * 1.4, q.col, .4); X.magic(p.x, p.y + .4, p.z, 40, q.col, r * 2); X.dust(p.x, p.y, p.z, 12, 1.4, q.col, 6, 1, .9); snd(q, p); } else X.boom(p.x, p.y, p.z, r * .8, q.col);
  area(q, p, r); if (h?.p) dent(q, h, q.d); if (q.a.sim && q.s.wall > 2) { const l = []; W.near(p.x, p.z, r, o => { if (o !== h?.p && gap(W.centre(o), p) < r) l.push(o); }); for (const o of l.slice(0, 8)) dent(q, { ...W.centre(o), p: o }, q.d, .6); }
}
// little things that fly around for the show
const fling = (q, x, y, z, v, life = .7, size = 1, g = 14) => { const k = key(q); if (k && GEO[k] && bits.length < 160 && G.render.q.parts > rand(.5)) bits.push({ k, ty: q.ty, x, y, z, v, life, L: life, size, g, r: rand(6), w: rand(-9, 9) }); };
// the spot on the ground you look at, or the person standing in the way
function spot(q) {
  const { a, s, d, p } = q, o = { x: p.x, y: p.y + .5, z: p.z }, h = W.ray(o, d, s.r); let k = h ? Math.max(0, h.d - .3) : s.r, c = null;
  for (const f of foes(a)) { const x = f.pos.x - o.x, y = f.pos.y - o.y, z = f.pos.z - o.z, u = x * d.x + y * d.y + z * d.z; if (u > 0 && u < k && hyp(x - d.x * u, y - d.y * u, z - d.z * u) < 1.8 && !unseen(f)) { k = u; c = f.pos; } }
  const e = c || { x: o.x + d.x * k, y: o.y + d.y * k, z: o.z + d.z * k }, f = W.ray({ x: e.x, y: e.y + .3, z: e.z }, DOWN, 60); return { x: e.x, y: f ? f.y : 0, z: e.z };
}

// ---------- zones ----------
const zone = (q, at) => { const z = { q, ...copy(at), till: G.time + q.s.last, next: G.time + .05, ring: 0 }; zones.push(z); if (zones.length > 60) zones.shift(); return z; };
function zoneStep(dt) {
  for (let i = zones.length - 1; i >= 0; i--) {
    const z = zones[i], { q } = z, { a, s, col } = q; if (G.time > z.till || (s.follow && (a.dead || G.actors.get(a.id) !== a))) { zones.splice(i, 1); continue; } if (s.follow) { z.x = a.pos.x; z.y = a.pos.y - .8; z.z = a.pos.z; }
    const R = s.rad, far = gap(z, G.focus) > 110; if (!far) {
      if (G.time > z.ring) { z.ring = G.time + .6; X.ring(z.x, z.y + .12, z.z, R, col, .7); } const r = () => { const g = rand(6.283), k = Math.sqrt(rand(1)) * R; return [z.x + Math.cos(g) * k, z.z + Math.sin(g) * k]; };
      if (Math.random() < dt * R * 9) { const [x, y] = r(), f = s.fx || ''; if (/burn/.test(f)) X.fire(x, z.y + .3, y, 0, rand(2, 6), 0, rand(.6, 1.5), col, .5, 1.8); else if (/poison|blind/.test(f)) X.dust(x, z.y + .4, y, 2, 1.4, col, .8, .8, 1.6); else if (s.up > 10) X.fire(x, z.y + .2, y, 0, rand(12, 22), 0, .8, col, .6, 1.4); else X.magic(x, z.y + .3, y, 2, col, 1.4); }
      if (s.pr && Math.random() < dt * 26) { const [x, y] = r(); if (s.high) { fling(q, x, z.y + s.high, y, [0, -8, 0], .6, 1, 12); } else fling(q, x, z.y + .3, y, [0, rand(9, 16), 0], .8); } if (s.high && Math.random() < dt * 30) { const [x, y] = r(); X.dust(x, z.y + s.high, y, 1, 2.4, 0x8d97a5, .6, .2, .9); }
    }
    if (G.time < z.next) continue; z.next = G.time + s.tick; if (!a.sim) continue; const c = { x: z.x, y: z.y + .9, z: z.z };
    for (const o of foes(a)) { const x = o.pos.x - z.x, y = o.pos.y - .85 - z.y, v = o.pos.z - z.z, l = Math.hypot(x, v); if (l < R + .3 && y > -1.6 && y < (s.follow ? R : s.high || Math.max(4, s.up > 10 ? 9 : 0)) && open(q, c, o)) strike(q, o, { x: x / (l || 1), y: 0, z: v / (l || 1) }); }
  }
}

// ---------- the kinds ----------
const KIND = {
  self: q => pulses(q, ({ p, col }, i) => { if (i) boon(q); X.ring(p.x, p.y - .6, p.z, 3, col, .4); X.magic(p.x, p.y, p.z, 30, col, 5); if (q.s.snd) snd(q, p); }),
  spin: q => pulses(q, ({ a, s, p, col }) => {
    if (s.twirl) a.spinT = G.time + .5; X.ring(p.x, p.y, p.z, s.r, col, .4); if (s.n < 3) X.ring(p.x, p.y - .5, p.z, s.r * .7, 0xffffff, .3); const w = s.kn < 0 ? -9 : 9, n = s.n > 2 ? 12 : 26;
    for (let i = 0; i < n; i++) { const g = i / n * 6.283, c = Math.cos(g), u = Math.sin(g), r = s.r * (s.kn < 0 ? .9 : .45), tw = s.twirl ? 12 : 0; X.fire(p.x + c * r, p.y + rand(-.5, .3), p.z + u * r, c * w - u * tw, 1, u * w + c * tw, .55, col, .4, 2); if (s.pr && i % 2) fling(q, p.x + c, p.y + .3, p.z + u, [c * rand(5, 10), rand(3, 8), u * rand(5, 10)], .9); }
    X.dust(p.x, p.y - .6, p.z, s.n > 2 ? 4 : 12, 1.2, 0xc9c4ba, 8, .5, 1); snd(q, p); G.shake(p, s.n > 2 ? .25 : .5); if (s.lines) for (const o of foes(a)) if (gap(o.pos, p) < s.r && open(q, p, o)) lines.push({ a, to: o.pos, till: G.time + .45, col, w: .09 });
    area(q, p, s.r); const o = { x: p.x, y: p.y + .1, z: p.z }; if (s.wall > 1) for (let i = 0; i < 6; i++) { const d = { x: Math.sin(i * 1.047), y: 0, z: Math.cos(i * 1.047) }, h = W.ray(o, d, s.r); if (h?.p) dent(q, h, d); }
  }),
  cone: q => pulses(q, ({ s, d, p, col }) => {
    const few = s.n > 3, sn = Math.sqrt(1 - s.c * s.c); for (let i = 1; i <= 4; i++) { const k = s.r * i / 4.5, w = k * sn + .3; later(i * .035, () => { if (!few || i === 3) X.ring(p.x + d.x * k, p.y + .3 + d.y * k, p.z + d.z * k, w, col, .3, d.x, d.y, d.z); for (let j = few ? 2 : 5; j--;) { const v = s.kn < 0 ? -14 : 14; X.fire(p.x + d.x * k + rand(-w, w) * .6, p.y + d.y * k + rand(-.4, .8), p.z + d.z * k + rand(-w, w) * .6, d.x * v, d.y * v + 1, d.z * v, .5, col, .35, 1.8); } if (/blind|burn/.test(s.fx || '') && !few) X.dust(p.x + d.x * k, p.y + d.y * k, p.z + d.z * k, 4, w * .7, col, 2, .6, .8); }); }
    if (s.pr) for (let i = few ? 2 : 9; i--;) { const v = rand(.6, 1.1) * s.r * 2.2; fling(q, p.x + d.x, p.y + .4, p.z + d.z, [(d.x + rand(-sn, sn) * .5) * v, d.y * v + rand(0, 3), (d.z + rand(-sn, sn) * .5) * v], .5, 1, 6); } if (few) X.dust(p.x + d.x * 3, p.y + d.y * 3, p.z + d.z * 3, 1, 1, col, 2, .5, .6);
    G.sfx(s.snd || (s.r > 6 ? 'sonic' : 'crash'), p, .7); G.shake(p, few ? .12 : .4); area(q, p, s.r, (x, y, z) => x * d.x + y * d.y + z * d.z > s.c, d); const h = W.ray({ x: p.x, y: p.y + .4, z: p.z }, d, Math.min(s.r, 4.5)); if (h?.p) dent(q, h, d);
  }),
  dash(q) {
    const { a, s, d, p, col } = q, T0 = s.time || .42; X.ring(p.x, p.y, p.z, 2.6, col, .35, d.x, d.y, d.z); X.dust(p.x, p.y - .6, p.z, 10, 1, 0xc9c4ba, 4, .5, .9); snd(q); G.sfx('sonic', p, .35); a.trailT = G.time + T0; a.trailC = col; if (s.pr === 'me') a.rideT = G.time + T0;
    if (s.trail) for (let i = 1; i * .09 < T0 + .1; i++) later(i * .09, () => { if (a.dead) return; const g = W.ray(a.pos, DOWN, 3); if (g) zone(q, g); });
    if (!a.sim || a.rag) return; if (s.loot && a === G.me) G.player.suck = G.time + T0; const f = s.flat ? level(d) : d; q.d = f; a.zip = null; a.dash = { till: G.time + T0, q, hit: new Set() };
    a.vel.set(f.x * s.v, s.arc ? s.arc : s.flat ? Math.max(0, a.vel.y * .3) + 1 : f.y * s.v * .75 + 3, f.z * s.v); a.body.setLinvel(a.vel, true); a.pre = null; a.ramT = G.time + T0 + .2; a.noCrash = G.time + T0 + .1; a.slam = false; a.jumpT = G.time + .12;
  },
  wave(q) {                                                 // crawls over the ground, climbs small steps, stops at walls
    const { a, s, p, col } = q, g = W.ray(p, DOWN, 14), w = s.w || 2.2, yaw = Math.atan2(q.d.x, q.d.z), N = s.ways || 1; G.sfx('boom', p, .4); G.shake(p, .5); if (!g) X.ring(p.x, p.y - 1, p.z, 2, col, .3);
    for (let k = 0; k < N; k++) { const b = yaw + k * 6.283 / N, dir = { x: Math.sin(b), y: 0, z: Math.cos(b) }, c = { x: p.x, y: g ? g.y : 0, z: p.z, on: !!g }; for (let i = 1; i <= s.r / 1.5; i++) later(.08 + i * .035, () => {
      if (!c.on) return; const h = W.ray({ x: c.x, y: c.y + .7, z: c.z }, dir, 1.6); if (h) { c.on = false; X.hit(h.x, h.y, h.z, true, col); if (h.p) dent(q, h, dir); return; }
      c.x += dir.x * 1.5; c.z += dir.z * 1.5; const f = W.ray({ x: c.x, y: c.y + 1, z: c.z }, DOWN, 4); if (!f) { c.on = false; return; } c.y = f.y; const { x, y, z } = c, side = () => { const u = rand(-w, w) * .7; return [x + dir.z * u, z - dir.x * u]; };
      for (let j = 0; j < (N > 1 ? 1 : 3); j++) { const [u, v] = side(); X.chunk(u, y + .2, v, rand(-2, 2), rand(5, 11), rand(-2, 2), rand(.15, .4), j ? 0x77736c : col, 1.4); } if (s.pr) for (let j = 0; j < w; j++) { const [u, v] = side(), sp = s.pr === 'spike'; fling(q, u, y + (sp ? .1 : .4), v, [dir.x * (sp ? 0 : 12), sp ? 3 : 4, dir.z * (sp ? 0 : 12)], sp ? .55 : .4, 1, sp ? 12 : 14); if (sp && bits.length) bits[bits.length - 1].w = bits[bits.length - 1].r = 0; }
      X.dust(x, y + .1, z, N > 1 ? 1 : 3, 1.3, 0xb5b0a8, 2, 1.5, .9); X.fire(x, y + .5, z, 0, 7, 0, 1.3, col, .35, 1.8); if (i % 4 === 0 && !k) { G.shake(c, .35); G.sfx('break', c, .3); }
      if (a.sim) for (const o of foes(a)) if (o.pos.y - y > -1 && o.pos.y - y < 3.2) { const ox = o.pos.x - x, oz = o.pos.z - z, al = ox * dir.x + oz * dir.z, ac = ox * dir.z - oz * dir.x; if (Math.abs(al) < 1.7 && Math.abs(ac) < w) strike(q, o, dir); }
    }); }
  },
  beam: q => pulses(q, ({ a, s, p, col }, i) => {
    const o = { x: p.x, y: p.y + .5, z: p.z }, N = s.ways || 1; for (let k = 0; k < N; k++) {
      const b = (k - (N - 1) / 2) * .2, c = Math.cos(b), n = Math.sin(b), d = { x: q.d.x * c + q.d.z * n, y: q.d.y, z: q.d.z * c - q.d.x * n }, h = W.ray(o, d, s.r), l = []; let L = h ? h.d : s.r;
      for (const f of foes(a)) { const x = f.pos.x - o.x, y = f.pos.y - o.y, z = f.pos.z - o.z, u = x * d.x + y * d.y + z * d.z; if (u > 0 && u < L + .6 && hyp(x - d.x * u, (y - d.y * u) * .75, z - d.z * u) < 1.15) l.push([u, f]); } l.sort((x, y) => x[0] - y[0]); if (!s.pierce && l.length) { l.length = 1; L = l[0][0]; }
      const e = { x: o.x + d.x * L, y: o.y + d.y * L, z: o.z + d.z * L }, show = (f, t) => { for (const w of s.n > 1 ? [0] : [0, .05, .1]) later(w, () => X.beam(f, t, w || s.n > 1 ? col : 0xffffff, s.zap ? .8 : .05)); }; show(o, e); X.hit(e.x, e.y, e.z, s.n < 3, col); if (!i) G.render.flash(e.x, e.y, e.z, 90, col);
      if (s.chain && l.length) { let at = l[0][1]; const done = new Set([at]); for (let j = 0; j < s.chain; j++) { let b = null, bd = 10; for (const f of foes(a)) { const g = gap(f.pos, at.pos); if (!done.has(f) && g < bd && C.clear(at.pos, f.pos)) { bd = g; b = f; } } if (!b) break; done.add(b); const from = copy(at.pos), to = b; at = b; later(.09 * (j + 1), () => { X.beam(from, to.pos, col, .8); G.sfx('zap', to.pos, .6); strike(q, to, level({ x: to.pos.x - from.x, y: 0, z: to.pos.z - from.z }), .85); }); } }
      if (s.swap) for (const e of l) a.warpAt = e[1].warpAt = G.time;
      if (a.sim) { for (const e of l) { const to = copy(e[1].pos); if (strike(q, e[1], d) && s.swap && !(e[1].god > G.time)) later(.04, () => { if (a.dead) return; if (a.rag) a.rise(); a.teleport(to.x, to.y + .05, to.z); a.noCrash = G.time + .4; C.warpFx(to); C.warpFx(p); }); } } if (h?.p && (s.pierce || !l.length)) dent(q, h, d);
    }
    G.sfx(s.snd || 'throw', p, i ? .5 : 1); G.shake(p, .2);
  }),
  shot(q) { const { a, s } = q; for (let i = 0; i < s.n; i++) if (s.gap && i) later(i * s.gap, () => { if (a.dead || a.rag || G.actors.get(a.id) !== a) return; q.p = copy(a.pos); q.d = aimOf(a, q.d); fire(q, i); if (i % 2 === 0) snd(q, q.p, .6); }); else fire(q, i); snd(q); recoil(q); },
  rain(q) {
    const { s, col } = q, c = spot(q); X.ring(c.x, c.y + .1, c.z, (s.rad + (s.spot || 0)) * 1.1, col, .7); if (s.snd) snd(q);
    for (let i = 0; i < s.n; i++) later(i * s.gap, () => {
      const g = rand(6.283), k = i ? Math.sqrt(rand(1)) * s.spot : 0, x = c.x + Math.cos(g) * k, z = c.z + Math.sin(g) * k, t = s.light ? .18 : .42, top = c.y + 17, h = W.ray({ x, y: top, z }, DOWN, 17.5), y = h ? h.y : c.y;   // a roof catches it
      if (!s.light) bits.push({ k: key(q), ty: q.ty, x, y: top, z, v: [0, -(top - y) / t, 0], life: t, L: t, size: s.size || 1.2, g: 0, r: s.pr === 'arrow' ? Math.PI / 2 : 0, w: s.pr === 'gift' ? 4 : 0, keep: 1 });
      later(t, () => { const p = { x, y: y + .5, z }; if (s.light) { for (const w of [0, .06, .12]) later(w, () => X.beam({ x, y: top + 22, z }, p, w ? col : 0xffffff, s.fx === 'shock' ? 1.6 : .1)); G.render.flash(x, y + 1, z, 300, col); X.ring(x, y + .1, z, s.rad * 1.5, col, .5); X.magic(x, y, z, 30, col, 6); G.shake(p, .6); } else if (s.blast) X.boom(x, y, z, s.rad * .9, col); else { X.hit(x, y + .2, z, s.n < 3, col); if (s.n < 3) { X.dust(x, y, z, 16, 1.8, 0xb5b0a8, 8, .6, 1.2); X.ring(x, y + .1, z, s.rad * 1.6, 0xfff0d0, .4); G.shake(p, 1); } }
        G.sfx(s.n > 3 ? 'hit' : s.snd || 'boom', p, s.n > 3 ? .5 : 1); area(q, p, s.rad + .4); if (h?.p) dent(q, h, DOWN); });
    });
  },
  zone(q) { const g = q.s.aim ? spot(q) : W.ray(q.p, DOWN, 4) || { x: q.p.x, y: q.p.y - .8, z: q.p.z }; zone(q, g); snd(q, g); X.ring(g.x, g.y + .2, g.z, q.s.rad * 1.3, q.col, .5); if (q.s.high) X.dust(g.x, g.y + q.s.high, g.z, 30, 4, 0x8d97a5, 3, .2, 2); },
  blink: q => pulses(q, ({ a, s, p, col }) => {
    let d = q.d; if (a.grounded && d.y < .12) d = norm({ ...level(d), y: .01 }); cap = cap || new W.R.Capsule(.5, .34); const o = { x: p.x, y: p.y + .1, z: p.z }, h = W.w.castShape(o, ID, d, cap, 0, s.r, true, undefined, GR.qStatic), L = h ? Math.max(0, h.time_of_impact - .15) : s.r, e = { x: o.x + d.x * L, y: o.y + d.y * L, z: o.z + d.z * L };
    for (let i = 0; i < L * 2; i++) X.magic(p.x + d.x * i / 2, p.y + d.y * i / 2, p.z + d.z * i / 2, 2, col, 1); X.ring(p.x, p.y, p.z, 2, col, .35, d.x, d.y, d.z); X.ring(e.x, e.y, e.z, 2.6, col, .4, d.x, d.y, d.z); G.sfx(s.cut ? 'swing' : 'warp', p); if (s.cut) { G.sfx('metal', e, .5); X.beam(o, e, 0xffffff, .02); }
    if (s.cut && a.sim) for (const f of foes(a)) { const x = f.pos.x - o.x, y = f.pos.y - o.y, z = f.pos.z - o.z, u = clamp(x * d.x + y * d.y + z * d.z, 0, L + 1.4); if (hyp(x - d.x * u, (y - d.y * u) * .7, z - d.z * u) < 1.7) strike(q, f, d); }
    if (a.sim) { if (a.rag) a.rise(); a.teleport(e.x, e.y, e.z); a.vel.set(d.x * 9, Math.max(0, d.y * 9), d.z * 9); a.body.setLinvel(a.vel, true); a.noCrash = G.time + .3; W.stream(e); }
  }),
  hook(q) {
    const { a, s, d, p, col } = q, o = { x: p.x, y: p.y + .5, z: p.z }, h = W.ray(o, d, s.r); let L = h ? h.d : s.r, m = null; snd(q);
    for (const f of foes(a)) { const x = f.pos.x - o.x, y = f.pos.y - o.y, z = f.pos.z - o.z, u = x * d.x + y * d.y + z * d.z; if (u > 0 && u < L && hyp(x - d.x * u, y - d.y * u, z - d.z * u) < 1.5) { L = u; m = f; } }
    const e = { x: o.x + d.x * L, y: o.y + d.y * L, z: o.z + d.z * L }, wall = !m && h && s.only !== 'man'; lines.push({ a, to: m ? m.pos : e, till: G.time + (wall ? Math.max(.3, L / 46) : .5), col: s.col || 0xcfc8ba, w: .05 }); X.hit(e.x, e.y, e.z, false, col);
    if (m) { const v = clamp(2 + L * 1.15, 0, 50); strike(q, m, d, 1, [-d.x * v, Math.max(s.up, -d.y * v), -d.z * v]); G.sfx('spring', e, .6); } else if (wall && a.sim) { a.dash = null; a.slam = false; a.zip = { ...e, till: G.time + L / 40 + .3 }; a.jumpT = G.time + .3; }
  },
  fetch(q) {
    const { a, s, d, p } = q; snd(q); if (a === G.me) { G.player.suck = G.time + 1.3; G.player.suckR = s.r; } for (let i = 0; i < 40; i++) { const k = rand(3, s.r), w = k * .6; X.fire(p.x + d.x * k + rand(-w, w), p.y + d.y * k + rand(-1, 2), p.z + d.z * k + rand(-w, w), -d.x * k * 2, -d.y * k * 2, -d.z * k * 2, .4, 0xcfe8ff, .5, 1.2); } area(q, p, s.r, (x, y, z) => x * d.x + y * d.y + z * d.z > s.c, d);
  },
  fix(q) {                                                  // the referee mends what is yours, and the city
    const { a, s, p, col } = q; snd(q); X.ring(p.x, p.y - .5, p.z, s.r, col, .7); const l = []; W.near(p.x, p.z, s.r, o => { const c = W.centre(o); if (gap(c, p) < s.r && (!o.o || o.o === a.pid) && o.hp < fullHp(T[o.t], o.nat) - 1) l.push([o, c]); });
    for (const [o, c] of l.slice(0, 80)) { if (Math.random() < .5) X.magic(c.x, c.y, c.z, 8, col, 3); if (G.auth) { const f = fullHp(T[o.t], o.nat); o.hp = Math.min(f, o.hp + f * .6); W.redraw(o); G.net.cast({ k: 'php', id: o.id, hp: Math.round(o.hp) }); } } if (a === G.me) G.ui.toast(l.length ? `Repaired ${Math.min(80, l.length)} pieces` : 'Nothing here is damaged');
  },
  rewind(q) {
    const { a, p } = q; C.warpFx(p); a.warpAt = G.time; if (!a.sim) return; const h = (a.past || []).find(e => G.time - e.t < 4.2 && gap(e, p) < 70 && e.life === a.life); if (!h) return; if (a.rag) a.rise(); a.teleport(h.x, h.y + .05, h.z); a.hp = Math.max(a.hp, Math.min(h.hp, a.hp + q.s.hp)); a.st = { rush: a.st.rush }; a.noCrash = G.time + .4; W.stream(h); C.warpFx(h); a.past = [];
  },
  throw(q) { q.a.lobbed = { t: q.ty, s: q.s, at: G.time }; G.sfx('throw', q.p); },   // the bomb itself follows as a thrown item
};

// ---------- flying things ----------
const FACE = /^b_(laser|arrow|needle|nail|shell|drop|bee|dog|chick|fist|pie|missile|arc|flame)$/;
const arc = (p, e, v, g) => { const x = e.x - p.x, z = e.z - p.z, t = Math.max(.6, Math.hypot(x, z) / v); return { x: x / t, y: (e.y + .6 - p.y) / t + g * t / 2, z: z / t }; };   // the speed that gets you from p to e
function fire(q, i = 0) {
  const { s, p } = q, full = s.fan > 6, yaw = Math.atan2(q.d.x, q.d.z), c = full ? 1 : Math.hypot(q.d.x, q.d.z) || .01, u = s.jit ? rand(-.5, .5) : s.n > 1 ? i / (full ? s.n : s.n - 1) - (full ? 0 : .5) : 0, b = yaw + u * (s.fan || 0), y = (full ? 0 : q.d.y) + (s.lob || 0) + (s.jit ? rand(-.4, .4) * s.fan : 0);
  const d = norm({ x: Math.sin(b) * c, y: s.low ? 0 : y, z: Math.cos(b) * c }), o = { q, s, k: key(q), d, x: p.x, y: p.y + .5, z: p.z, go: s.r, v: s.v, hop: s.hop || 0, seek: s.seek || 0, vy: 0, g: s.g || 0, size: (s.size || 1) * (!s.pr && s.n > 1 ? .6 : 1), spin: rand(6), hit: new Set(), low: s.low, wide: s.wide || 0 };
  if (s.lob) { const e = q.spot || (q.spot = spot(q)), v = arc(o, e, s.v * .75, s.g), l = hyp(v.x, v.y, v.z), w = s.jit ? .1 : 0, u = (i - (s.n - 1) / 2) * (s.jit ? 0 : .12), c = Math.cos(u), n = Math.sin(u); o.v = l; o.d = norm({ x: (v.x * c + v.z * n) / l + rand(-w, w), y: v.y / l + rand(-w, w), z: (v.z * c - v.x * n) / l + rand(-w, w) }); o.go = s.r * 3; }
  if (s.low) { const h = W.ray(p, DOWN, 3); if (h) o.y = h.y + lift(o); } shots.push(o); if (shots.length > 220) shots.shift();
}
const lift = o => Math.max(.2, GEO[o.k] ? GEO[o.k].half.y * o.size : .3);
// a click with something that shoots. Also called for the others, so that you see their shots
C.shoot = (a, d) => { const t = T[a.held], s = styleOf(t); if (!s.shoot) return; for (let i = 0; i < s.n; i++) { const w = s.spread, v = norm({ x: d.x + rand(-w, w), y: d.y + rand(-w, w) + (s.g ? .02 : 0), z: d.z + rand(-w, w) }), p = a.pos; shots.push({ q: { a, ty: a.held, t, s, d: v, p: copy(p), col: t.col, hits: new Map() }, s, k: 'b_' + s.pr, d: v, x: p.x + v.x * .8 - v.z * .25, y: p.y + .5 + v.y * .8, z: p.z + v.z * .8 + v.x * .25, go: s.r, v: s.v, hop: 0, seek: 0, vy: 0, g: s.g || 0, size: s.size || 1, spin: rand(6), hit: new Set(), wide: 0 }); } G.sfx(s.snd, a.pos, .55); if (/shot|zap|fire/.test(s.snd)) G.render.flash(a.pos.x + d.x * 1.6, a.pos.y, a.pos.z + d.z * 1.6, 24, 0xffd9a0); };
function shotStep(dt) {
  for (let i = shots.length - 1; i >= 0; i--) {
    const o = shots[i], { q, s } = o, a = q.a; let L = o.v * dt, end = (o.go -= L) < 0, h = null; o.spin += dt * 16;
    if (o.seek) { const t = nearest(o, a, 26, o.d, -.4); if (t) { const x = t.pos.x - o.x, y = o.low ? 0 : t.pos.y + .1 - o.y, z = t.pos.z - o.z, l = hyp(x, y, z) || 1, k = Math.min(1, o.seek * dt); o.d = norm({ x: o.d.x + (x / l - o.d.x) * k, y: o.d.y + (y / l - o.d.y) * k, z: o.d.z + (z / l - o.d.z) * k }); } }
    if (s.back && !o.child && (o.rev || o.go < s.r / 2)) { if (!o.rev) { o.rev = 1; o.go = s.r * 1.5; o.hit.clear(); } const p = a.pos, l = gap(p, o); if (l < 1.3 || a.dead) { if (l < 1.3) G.sfx('pick', p, .5); shots.splice(i, 1); continue; } o.d = norm({ x: p.x - o.x, y: p.y + .4 - o.y, z: p.z - o.z }); }
    let dir = o.d; if (o.g) { o.vy -= o.g * dt; const v = { x: o.d.x * o.v, y: o.d.y * o.v + o.vy, z: o.d.z * o.v }, l = hyp(v.x, v.y, v.z); dir = { x: v.x / l, y: v.y / l, z: v.z / l }; L = l * dt; } o.face = dir;
    h = o.rev ? null : W.ray({ x: o.x, y: o.y, z: o.z }, dir, L + .2); if (!s.gun && Math.random() < .6) X.fire(o.x, o.y, o.z, 0, 0, 0, .35 * Math.min(1.6, o.size), q.col, .22, 1.6);
    let struck = null; for (const f of foes(a)) { if (o.hit.has(f)) continue; const x = f.pos.x - o.x, y = f.pos.y - o.y, z = f.pos.z - o.z, k = clamp(x * dir.x + y * dir.y + z * dir.z, 0, h ? Math.min(L, h.d) : L); if (hyp(x - dir.x * k, (y - dir.y * k) * .65, z - dir.z * k) < (s.gun ? .72 : .95) + o.wide + (o.size > 2 ? .4 : 0)) { struck = f; break; } }
    if (struck) { o.hit.add(struck); if (!s.pop) { const l = level(dir); if (o.child) strike(q, struck, l, .6, [l.x * s.kn * .6, Math.min(s.up, 1.5), l.z * s.kn * .6]); else strike(q, struck, dir); } if (s.back && !s.pierce && !o.child) { if (!o.rev) o.go = 0; } else if (!s.pierce || o.child) end = true; }
    if (!end && h) { if (o.low && h.n.y > .5) h = null; else if (o.hop > 0) { o.hop--; const n = h.n, k = 2 * (dir.x * n.x + dir.y * n.y + dir.z * n.z); o.d = norm({ x: dir.x - n.x * k, y: o.low ? 0 : dir.y - n.y * k, z: dir.z - n.z * k }); o.vy = 0; o.hit.clear(); X.hit(h.x, h.y, h.z, false, q.col); G.sfx('spring', h, .35); if (h.p) dent(q, h, dir, .5); o.x = h.x + n.x * .25; o.y = h.y + n.y * .25; o.z = h.z + n.z * .25; continue; } else if (s.back && !o.child) { if (h.p) dent(q, h, dir); o.go = 0; continue; } else { end = true; X.hit(h.x, h.y, h.z, false, q.col); if (h.p && !s.pop) dent(q, h, dir, o.child ? .5 : 1); } }
    const m = h && end ? Math.max(0, h.d - .15) : L; o.x += dir.x * m; o.y += dir.y * m; o.z += dir.z * m;
    if (o.low) { const u = lift(o), g = W.ray({ x: o.x, y: o.y + .9, z: o.z }, DOWN, 30); if (g) { if (g.y + u < o.y - .08) { o.fall = (o.fall || 0) + 22 * dt; o.y = Math.max(g.y + u, o.y - o.fall * dt); } else { o.y = g.y + u; o.fall = 0; } } } else if (o.y < .03) { o.y = .05; end = true; }
    if (!end) continue; shots.splice(i, 1); if (!s.gun) X.sparks(o.x, o.y, o.z, 8, q.col, 5); if (o.child) continue;
    if (s.pop) blast(q, { x: o.x, y: o.y, z: o.z }, s.pop, h); if (s.leave) { const g = W.ray({ x: o.x, y: o.y + .3, z: o.z }, DOWN, 12); if (g) zone(q, g); G.sfx(s.snd, o); }
    if (s.split) { G.sfx('break', o, .5); const b = rand(6); for (let j = 0; j < s.split; j++) { const g = b + j * 6.283 / s.split, v = { x: Math.sin(g), y: .35, z: Math.cos(g) }; if (h) { v.x += h.n.x; v.y += h.n.y * .4; v.z += h.n.z; } const back = h ? .2 : 0; shots.push({ q, s, k: key(q, s.spr), child: 1, d: norm(v), x: o.x - dir.x * back, y: o.y + .15 - dir.y * back, z: o.z - dir.z * back, go: 13, v: s.sseek ? 13 : 20, hop: 0, seek: s.sseek || 0, vy: 0, g: s.sseek ? 3 : 14, size: s.spr === 'me' ? .6 : .8, spin: rand(6), hit: new Set(struck && !s.sseek ? [struck] : []), wide: 0 }); } }
  }
}

// ---------- people on the move: dashes and lines ----------
C.moveStep = (a, dt) => {
  const p = a.pos; if (!(a.pastT > G.time)) { a.pastT = G.time + .25; const l = a.past || (a.past = []); if (!a.rag) l.push({ ...copy(p), hp: a.hp, t: G.time, life: a.life }); if (l.length > 18) l.shift(); }
  const z = a.zip; if (z) { const x = z.x - p.x, y = z.y - p.y, v = z.z - p.z, l = hyp(x, y, v); if (a.rag || G.time > z.till || l < 2.4) { a.zip = null; if (!a.rag) { a.vel.set(x / l * 8, 9, v / l * 8); a.body.setLinvel(a.vel, true); a.pre = null; } } else { a.vel.set(x / l * 46, y / l * 46, v / l * 46); a.body.setLinvel(a.vel, true); a.pre = null; a.ramT = a.noCrash = G.time + .25; } }
  const D = a.dash; if (!D) return; const { q } = D, s = q.s; a.noCrash = Math.max(a.noCrash || 0, G.time + .12); if (G.time > D.till || a.rag) { a.dash = null; if (s.end && !a.rag) { X.ring(p.x, p.y - .6, p.z, s.end * 1.4, q.col, .4); X.dust(p.x, p.y - .7, p.z, 14, 1.3); G.sfx('crash', p); area(q, p, s.end); } return; }
  if (s.ride || s.time > .45) { if (s.ride) q.d = s.flat ? level(aimOf(a, q.d)) : aimOf(a, q.d); const d = q.d; a.vel.x = d.x * s.v; a.vel.z = d.z * s.v; if (s.ride && !s.flat) a.vel.y = d.y * s.v + 1; a.body.setLinvel(a.vel, true); a.pre = null; }
  for (const o of foes(a)) if (!D.hit.has(o) && gap(o.pos, p) < s.r && C.clear(p, o.pos)) { D.hit.add(o); strike(q, o, level(q.d)); }
  if (!(D.wall > G.time)) { const h = W.ray({ x: p.x, y: p.y + .3, z: p.z }, q.d, 2); if (h?.p) { D.wall = G.time + .3; dent(q, h, q.d); } }
};

// ---------- bombs with a mind of their own ----------
// roll: along the ground · air: goes off after `fuse` · feet: dropped · seek: chases people · hover: hangs in the air and pulls · wait: until someone is near
// skip: hops over the ground · stick: to whatever it hits · far · lob: bursts above the ground · hop: bounces towards people
C.thrown = it => { const a = G.actors.get(it.by), m = a?.lobbed, t = T[it.t]; if (t.fly) it.b.setGravityScale(.05, true); if (!m || m.t !== it.t || G.time - m.at > 2) return; a.lobbed = null; it.mode = m.s; it.own = a; it.hops = 0; guided.add(it); if (['seek', 'hover'].includes(m.s.how)) it.b.setGravityScale(0, true); };
C.aimThrow = (s, d, a, t) => { if (s.how !== 'lob') return heading(s, d); const p = copy(a.pos), v = arc({ x: p.x, y: p.y + 1.2, z: p.z }, spot({ a, s: { r: 40 }, d, p }), 17, 22), k = 36 * Math.min(t.thr, 1.5) / (1 + t.m * .008); return { x: (v.x - a.vel.x) / k, y: (v.y - 2 - a.vel.y * .7) / k, z: (v.z - a.vel.z) / k }; };
const heading = (s, d) => s.how === 'feet' ? { x: d.x * .1, y: -.6, z: d.z * .1 } : s.how === 'roll' || s.how === 'skip' ? norm({ ...level(d), y: -.12 }) : s.how === 'wait' ? norm({ x: d.x, y: d.y + .15, z: d.z }) : d;
function guide(dt) {
  for (const it of guided) {
    const age = G.time - it.born, how = it.mode.how; if (W.items.get(it.id) !== it || age > 6) { guided.delete(it); it.mode = null; continue; } const b = it.b, p = b.translation(), v = b.linvel(), low = v.y < 1 && !!W.ray(p, DOWN, .55), set = (x, y, z) => b.setLinvel({ x, y, z }, true);
    if (how === 'roll') { const l = Math.hypot(v.x, v.z); if (l > 2 && l < 22) set(v.x / l * 22, v.y, v.z / l * 22); }
    else if (how === 'seek') { const t = nearest(p, it.own, 60), l = hyp(v.x, v.y, v.z) || 1, d = t && age > .15 ? norm({ x: t.pos.x - p.x, y: t.pos.y - p.y, z: t.pos.z - p.z }) : { x: v.x / l, y: v.y / l, z: v.z / l }, k = Math.min(1, 5 * dt), n = norm({ x: v.x / l + (d.x - v.x / l) * k, y: v.y / l + (d.y - v.y / l) * k, z: v.z / l + (d.z - v.z / l) * k }); set(n.x * 30, n.y * 30, n.z * 30); }
    else if (how === 'hover') { const k = age > .3 ? Math.exp(-9 * dt) : 1; set(v.x * k, v.y * k, v.z * k); if (age > .5) { if (Math.random() < .5) X.magic(p.x, p.y, p.z, 4, T[it.t].col, 6); for (const a of G.actors.values()) if (a.sim && a !== it.own && !a.dead) { const x = p.x - a.pos.x, y = p.y - a.pos.y, z = p.z - a.pos.z, l = hyp(x, y, z); if (l < 12) { const g = 70 * dt / (l + 1); if (a.rag) a.rag.push(x * g, y * g, z * g); else { a.vel.x += x * g; a.vel.y += y * g + 8 * dt; a.vel.z += z * g; } } } } }
    else if (how === 'skip' && low && it.hops < 3 && age > (it.hopT || 0)) { it.hops++; it.hopT = age + .2; const l = Math.hypot(v.x, v.z) || 1; set(v.x / l * 22, 6, v.z / l * 22); X.fire(p.x, p.y, p.z, 0, 3, 0, 1.6); X.hit(p.x, p.y, p.z, false, T[it.t].col); }
    else if (how === 'hop' && low && age > (it.hopT || 0)) { it.hopT = age + .2; const t = nearest(p, it.own, 30), x = t ? t.pos.x - p.x : v.x, z = t ? t.pos.z - p.z : v.z, l = Math.hypot(x, z) || 1; set(x / l * 11, 9, z / l * 11); X.magic(p.x, p.y, p.z, 12, [0xff7fe0, 0x7fe6ff, 0xffe066][it.hops++ % 3], 5); G.sfx('spring', p, .4); }
    else if (how === 'stick') {
      if (!it.stuck) { const o = nearest(p, it.own, 1.3), l = hyp(v.x, v.y, v.z) || 1, h = !o && W.ray(p, { x: v.x / l, y: v.y / l, z: v.z / l }, l * dt * 1.6 + .3); if (o) it.stuck = { o, x: p.x - o.pos.x, y: p.y - o.pos.y, z: p.z - o.pos.z }; else if (h) it.stuck = { x: p.x, y: p.y, z: p.z }; if (it.stuck) { it.stuck.t = G.time; b.setGravityScale(0, true); G.sfx('splat', p); } }
      if (it.stuck) { const s = it.stuck, o = s.o?.pos || { x: 0, y: 0, z: 0 }; b.setTranslation({ x: o.x + s.x * (s.o ? .5 : 1), y: o.y + s.y * (s.o ? .5 : 1), z: o.z + s.z * (s.o ? .5 : 1) }, true); set(0, 0, 0); if (G.time % .3 < .05) { X.sparks(p.x, p.y, p.z, 3, 0xff3a2a, 2); G.sfx('lock', p); } }
    }
  }
}
// does it go off now? Asked only on the machine of whoever threw it. undefined: behaves like a normal bomb
C.fuse = (it, age) => {
  const s = it.mode; if (!s || s.how === 'far') return undefined; const p = it.b.translation(), v = it.b.linvel(), near = r => !!nearest(p, it.own, r), wall = () => { const l = hyp(v.x, v.y, v.z), h = l > 4 && W.ray(p, { x: v.x / l, y: v.y / l, z: v.z / l }, .7); return h && Math.abs(h.n.y) < .5; };
  switch (s.how) {
    case 'air': case 'feet': return age > s.fuse; case 'hover': return age > s.fuse; case 'roll': return near(1.6) || (age > .2 && wall()) || age > 4; case 'seek': return near(1.7) || (age > .2 && !!W.ray(p, norm(v), .8)) || age > 4;
    case 'wait': return (age > .6 && near(3.4)) || age > 5.4; case 'skip': return near(1.5) || (it.hops > 2 && v.y < 0 && age > it.hopT + .2) || (age > .2 && wall()) || age > 4; case 'stick': return it.stuck ? G.time - it.stuck.t > s.fuse : age > 4;
    case 'lob': return (v.y < -4 && !!W.ray(p, DOWN, 5)) || age > 5; case 'hop': return (age > .5 && near(2.8)) || age > 4.6;
  }
};

C.powerStep = dt => { shotStep(dt); zoneStep(dt); guide(dt); for (let i = C.decoys.length - 1; i >= 0; i--) { const d = C.decoys[i]; if (G.time > d.till) { X.dust(d.p.x, d.p.y, d.p.z, 16, 1.2, 0xd8d4cc, 3, .6, 1); C.decoys.splice(i, 1); } } };
const m4 = new THREE.Matrix4(), qt = new THREE.Quaternion(), eu = new THREE.Euler(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3(), z3 = new THREE.Vector3(0, 0, 1), lc = new THREE.Color();
C.frame = dt => {
  const R = G.render; for (const o of shots) { if (!GEO[o.k]) continue; if (FACE.test(o.k)) qt.setFromUnitVectors(z3, v3.set(o.face?.x ?? o.d.x, o.low ? 0 : o.face?.y ?? o.d.y, o.face?.z ?? o.d.z).normalize()); else if (o.low) qt.setFromEuler(eu.set(o.q.ty >= 0 && GEO[o.k].ball ? o.spin : 0, Math.atan2(o.d.x, o.d.z), o.k === 'gnome' ? Math.sin(o.spin) * .2 : 0, 'YXZ')); else qt.setFromEuler(eu.set(o.s.flip ? Math.PI / 2 : o.spin, o.s.flip ? o.spin * 1.6 : o.spin * .7, 0, 'YXZ')); const hop = /dog|chick|gnome/.test(o.k) ? Math.abs(Math.sin(o.spin * .8)) * .22 : 0; R.draw(o.k, m4.compose(v3.set(o.x, o.y + hop, o.z), qt, s3.setScalar(o.size)), o.q.ty); }
  for (let i = bits.length - 1; i >= 0; i--) { const b = bits[i]; b.life -= dt; if (b.life <= 0) { bits.splice(i, 1); continue; } b.v[1] -= b.g * dt; b.x += b.v[0] * dt; b.y += b.v[1] * dt; b.z += b.v[2] * dt; b.r += b.w * dt; R.draw(b.k, m4.compose(v3.set(b.x, b.y, b.z), qt.setFromEuler(eu.set(b.r, b.w ? b.r * .6 : 0, 0)), s3.setScalar(b.size * (b.keep ? 1 : Math.min(1, b.life / b.L * 2.5)))), b.ty); }
  for (let i = lines.length - 1; i >= 0; i--) { const l = lines[i]; if (G.time > l.till || l.a.dead) { lines.splice(i, 1); continue; } const f = (l.a === G.me && G.fpHand) || l.a.wp[6], x = l.to.x - f.x, y = l.to.y - f.y, z = l.to.z - f.z, L = hyp(x, y, z) || .1; qt.setFromUnitVectors(z3, v3.set(x / L, y / L, z / L)); R.draw('b_link', m4.compose(v3.set(f.x + x / 2, f.y + y / 2, f.z + z / 2), qt, s3.set(l.w, l.w, L)), 0, 0, lc.set(l.col)); }
};
