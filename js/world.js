// The world: building pieces (natural + player built), loose items, destruction, collapse, persistence.
import * as THREE from '../lib/three.js';
import RAPIER from '../lib/rapier.js';
import { G, CELL, HALF, LOT, GR, CHEST_SLOTS, clamp, rand, hyp, r2, newId, store } from './g.js';
import { T, GEO, lootType, rareType, fullHp, geoOf } from './catalog.js';
import { START, MOST } from './shop.js';
import { genStructure, COUNT } from './structures.js';
import { fit } from './host.js';

const W = G.world = {
  pieces: new Map(), keys: new Map(), verts: new Map(), hash: new Map(), frees: new Set(), byGeo: new Map(),
  items: new Map(), itemsByGeo: new Map(), awake: new Set(), ref: new Map(), structs: [], tomb: new Map(), falling: [], dirty: new Set(), viewQ: [], later: [], viewDirty: true, bank: new Map(),
};
const gOf = p => geoOf(T[p.t]);
W.redraw = p => W.dirty.add(gOf(p));
const ITEM_TARGET = 760, REGEN = 240e3, MAX_PLACED = 4000, MAX_OWNED = 400;
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v3 = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), sc = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const QR = [0, 1, 2, 3].map(r => new THREE.Quaternion().setFromAxisAngle(UP, r * Math.PI / 2));
const ID = { x: 0, y: 0, z: 0, w: 1 };
export const itemScale = t => t.k === 'wall' ? .2 : t.k === 'trap' ? .42 : t.k === 'chest' ? .62 : 1;
export const centreY = t => t.k === 'item' || t.cls === 'flat' ? 0 : GEO[t.g].half.y;

W.init = async () => {
  await RAPIER.init();
  const w = W.w = new RAPIER.World({ x: 0, y: -22, z: 0 }); w.timestep = 1 / 60; W.R = RAPIER;
  w.createCollider(RAPIER.ColliderDesc.cuboid(2000, 10, 2000).setTranslation(0, -10, 0).setFriction(.8).setCollisionGroups(GR.static));
  for (let s = 0; s < COUNT; s++) {
    const st = genStructure(s); st.t = 0; st.missing = new Set(); W.structs.push(st);
    for (const p of st.pieces) { p.nat = true; p.full = p.c; W.add(p); }
    const solid = st.pieces.filter(p => T[p.t].k === 'wall'); st.ratio = solid.length / Math.max(1, solid.filter(p => p.y === 0).length);
  }
  w.step();
};

// ---------- pieces ----------
export const keyOf = (t, x, y, z, r) => t.cls === 'free' || t.cls === 'block' ? null : `${t.cls[0]}${t.cls === 'edge' ? r & 1 : ''}|${Math.round(x)}|${Math.round(y)}|${Math.round(z)}`;
export function vertsOf(t, x, y, z, r) {
  const o = [], a = (dx, dy, dz) => o.push(`${Math.round((x + dx) / 4)},${Math.round((y + dy) / 4)},${Math.round((z + dz) / 4)}`);
  if (t.cls === 'edge') { const X = r & 1 ? 0 : 2, Z = r & 1 ? 2 : 0; for (const h of t.g === 'half' || t.g === 'battlement' ? [0] : [0, 4]) { a(X, h, Z); a(-X, h, -Z); } }
  else if (t.cls === 'flat') { a(2, 0, 2); a(-2, 0, 2); a(2, 0, -2); a(-2, 0, -2); }
  else if (t.cls === 'vol') { for (const [i, j] of [[2, 2], [2, -2], [-2, 2], [-2, -2]]) a(i, 0, j); const d = [[1, 0], [0, -1], [-1, 0], [0, 1]][r & 3]; a(d[0] * 2 + d[1] * 2, 4, d[1] * 2 + d[0] * 2); a(d[0] * 2 - d[1] * 2, 4, d[1] * 2 - d[0] * 2); }
  else if (t.cls === 'post') { a(0, 0, 0); a(0, 4, 0); }
  return o;
}
const hk = (x, z) => (Math.floor(x / 8) + 512) * 1024 + Math.floor(z / 8) + 512;
W.near = (x, z, rad, fn) => { for (let i = Math.floor((x - rad) / 8); i <= Math.floor((x + rad) / 8); i++) for (let j = Math.floor((z - rad) / 8); j <= Math.floor((z + rad) / 8); j++) { const s = W.hash.get((i + 512) * 1024 + j + 512); if (s) for (const p of s) fn(p); } };

// Physics cost grows with the number of colliders, so only the surroundings of things that move have any.
const act = new Map();                                     // hash cell -> time until which it stays solid
const mark = (x, z, r) => { for (let i = Math.floor((x - r) / 8); i <= Math.floor((x + r) / 8); i++) for (let j = Math.floor((z - r) / 8); j <= Math.floor((z + r) / 8); j++) { const k = (i + 512) * 1024 + j + 512; if (!act.has(k)) { act.set(k, 0); const s = W.hash.get(k); if (s) for (const p of s) collide(p); } act.set(k, G.time + 1.3); } };
let streamT = 0;
W.stream = at => {                                         // at: also load around a place someone is about to appear in
  if (at) { mark(at.x, at.z, 24); W.w.step(); return; } if (G.time < streamT) return; streamT = G.time + .12;
  for (const a of G.actors.values()) { const r = a === G.me ? 60 : a.sim ? 18 : G.auth ? 10 : 0; if (r) mark(a.pos.x + a.vel.x * .2, a.pos.z + a.vel.z * .2, r); }
  let n = 60; for (const it of W.awake) { if (!n--) break; mark(it.x, it.z, 5); }
  for (const [k, t] of act) if (t < G.time) { act.delete(k); const s = W.hash.get(k); if (s) for (const p of s) uncollide(p, false); }
  for (const it of W.items.values()) { const on = !it.sl || act.has(hk(it.x, it.z)); if (on === it.on) continue; it.on = on; it.b.setEnabled(on); if (on && it.sl && it.y < .6) it.b.sleep(); }
};
function collide(p) {
  if (p.cols?.length || !act.has(hk(p.x, p.z))) return;
  const t = T[p.t], rot = QR[p.r & 3], f = GEO[t.g].form, w = W.w; p.cols = [];
  const mk = d => { d.setFriction(.7).setCollisionGroups(GR.static); if (t.rub) d.setRestitution(1.1).setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max); const c = w.createCollider(d); p.cols.push(c); W.ref.set(c.handle, p); };
  const box = ([bw, h, d, x, y, z]) => { v3.set(x, y, z).applyQuaternion(rot); const o = p.r & 1; mk(RAPIER.ColliderDesc.cuboid((o ? d : bw) / 2, h / 2, (o ? bw : d) / 2).setTranslation(p.x + v3.x, p.y + v3.y, p.z + v3.z)); };
  if (f) {
    if (f.hull) mk(RAPIER.ColliderDesc.convexHull(new Float32Array(f.hull.flat())).setTranslation(p.x, p.y, p.z).setRotation(rot)); else f.boxes.forEach(box);
    if (f.door && !p.op) box(f.door);
  } else if (t.b) {
    const b = GEO[t.b], h = b.half, D = RAPIER.ColliderDesc, v = () => new Float32Array(b.geo.attributes.position.array);
    if (b.solid === 'box') box([h.x * 2, h.y * 2, h.z * 2, 0, h.y, 0]); else if (b.solid === 'ball') mk(D.ball(h.y).setTranslation(p.x, p.y + h.y, p.z)); else mk((b.solid === 'mesh' ? D.trimesh(v(), Uint32Array.from({ length: b.geo.attributes.position.count }, (_, i) => i)) : D.convexHull(v())).setTranslation(p.x, p.y, p.z).setRotation(rot));
  } else if (t.k === 'chest') box([1.36, .96, .9, 0, .48, 0]);
  else if (['tesla', 'laser', 'turret', 'glove', 'flamer'].includes(t.g)) box([.5, GEO[t.g].half.y * 2, .5, 0, GEO[t.g].half.y, 0]);
}
const uncollide = (p, wake = true) => { for (const c of p.cols || []) { W.ref.delete(c.handle); W.w.removeCollider(c, wake); } p.cols = []; };
W.add = p => {
  const t = T[p.t]; if (W.pieces.has(p.id)) return false;
  const k = keyOf(t, p.x, p.y, p.z, p.r); if (k && W.keys.has(k)) return false;
  p.key = k; if (p.hp === undefined) p.hp = fullHp(t, p.nat); W.pieces.set(p.id, p); if (k) W.keys.set(k, p);
  for (const v of p.vs = vertsOf(t, p.x, p.y, p.z, p.r)) { let s = W.verts.get(v); if (!s) W.verts.set(v, s = new Set()); s.add(p); }
  const h = hk(p.x, p.z); let s = W.hash.get(h); if (!s) W.hash.set(h, s = new Set()); s.add(p);
  if (!k) W.frees.add(p);
  let g = W.byGeo.get(gOf(p)); if (!g) W.byGeo.set(gOf(p), g = new Set()); g.add(p);
  collide(p); W.redraw(p); return true;
};
W.remove = p => {
  if (!W.pieces.delete(p.id)) return false;
  if (p.key) W.keys.delete(p.key); for (const v of p.vs) { const s = W.verts.get(v); s?.delete(p); if (s && !s.size) W.verts.delete(v); }
  W.hash.get(hk(p.x, p.z))?.delete(p); W.frees.delete(p); W.byGeo.get(gOf(p)).delete(p); uncollide(p); W.redraw(p);
  if (p.nat) { const st = W.structs[p.s]; st.missing.add(p.id); st.t = Date.now(); }
  W.wake(p.x, p.y, p.z, 4.5); return true;
};
W.wake = (x, y, z, r) => { for (const it of W.items.values()) { if (Math.abs(it.x - x) < r && Math.abs(it.z - z) < r && it.y > y - 1 && it.on) it.b.wakeUp(); } };
W.moveFree = (p, y) => { uncollide(p); p.y = y; p.mvd = 1; collide(p); W.redraw(p); };
W.setDoor = (p, op) => { uncollide(p); p.op = op; collide(p); W.redraw(p); G.sfx?.('door', p); };
W.centre = p => { const t = T[p.t]; return { x: p.x, y: p.y + (t.b ? GEO[t.b].half.y : centreY(t)), z: p.z }; };
const sides = (t, r) => { const h = GEO[geoOf(t)].half; return r & 1 ? [h.z, h.x, h.y * 2] : [h.x, h.z, h.y * 2]; };   // half width, half depth, height of something standing freely

// ---------- damage. Anyone may call hurt(); the authority decides what drops and what collapses ----------
W.hurt = (p, amt, dir, by) => {
  if (!W.pieces.has(p.id) || !(amt > 0)) return false;
  const dead = p.hp - amt <= 0;
  if (G.auth) W.hostHurt(p, amt, dir, by); else { G.net.toHost({ k: 'pdmg', id: p.id, d: Math.round(amt), v: dir, dead }); if (dead) { G.guard.owe(p); W.shatter(p, dir); } else { p.hp -= amt; W.redraw(p); } }
  return dead;
};
W.hostHurt = (p, amt, dir, by) => {
  p.hp -= amt; if (p.nat) W.structs[p.s].t = Date.now(); else p.m = Date.now();
  if (p.hp > 0) { W.redraw(p); G.net.cast({ k: 'php', id: p.id, hp: Math.round(p.hp) }); return; }
  if (p.o && by && by !== p.o) G.net.notify(p.o, T[p.t].k === 'chest' ? `${G.nameOf(by)} smashed your chest!` : `${G.nameOf(by)} broke into your base!`, 'alarm');
  let th; if (p.o && p.c?.length && by && by !== p.o) for (const a of G.actors.values()) if (a.pid === by) { th = a.id; G.combat.stole(a); }
  W.hostBreak(p, dir, th);
};
W.hostBreak = (p, dir, th) => {                             // th: who robbed a chest by smashing it
  const t = T[p.t], c = W.centre(p); W.shatter(p, dir); G.net.cast({ k: 'brk', id: p.id, v: dir, th }); if (!p.nat) W.tomb.set(p.id, Date.now());
  const drops = []; if (p.c) for (const i of p.c) drops.push(i); if (t.k === 'chest' ? !p.nat : Math.random() < (p.nat ? .42 : .7)) drops.push(p.t);
  if (drops.length) W.spawnMany(drops.map(i => ({ t: i, x: c.x + rand(-.6, .6), y: c.y + rand(.2, .8), z: c.z + rand(-.6, .6), vx: rand(-3, 3) + (dir ? dir[0] * 4 : 0), vy: rand(2, 6), vz: rand(-3, 3) + (dir ? dir[2] * 4 : 0) })));
  if (t.k === 'wall') { W.support(p); W.settle(p); } else if (t.b) W.settle(p);
  if (t.b && t.boom) W.later.push({ t: G.time + .12, f: () => { if (G.auth) G.net.rule({ k: 'boom', x: r2(c.x), y: r2(c.y), z: r2(c.z), by: 0, src: 0, r: 4.5, d: 45, how: `an exploding ${t.name}` }); } });
};
W.shatter = (p, dir) => { if (W.remove(p)) G.fx?.shatter(p, dir); };

// Anything no longer connected to the ground (or standing on far too little) comes down.
W.support = p => {
  const seen = new Set(), st = p.nat ? W.structs[p.s] : null, limit = st ? Math.max(14, st.ratio * 2) : 34;
  for (const v of p.vs) for (const n0 of W.verts.get(v) || []) {
    if (seen.has(n0)) continue; const comp = [n0]; seen.add(n0); let ground = 0;
    for (let i = 0; i < comp.length && comp.length < 900; i++) { const c = comp[i]; if (c.y < 1) ground++; for (const w of c.vs) for (const n of W.verts.get(w) || []) if (!seen.has(n)) { seen.add(n); comp.push(n); } }
    if (comp.length < 900 && (!ground || comp.length / ground > limit)) { const ids = comp.filter(c => !ground || c.y >= 1).sort((a, b) => a.y - b.y).map(c => c.id); if (ids.length) W.hostCollapse(ids); }
  }
};
W.hostCollapse = ids => {
  G.net.cast({ k: 'col', ids }); const ps = ids.map(i => W.pieces.get(i)).filter(Boolean), drops = []; W.collapse(ids);
  for (const p of ps) { if (!p.nat) W.tomb.set(p.id, Date.now()); if (Math.random() < Math.min(p.nat ? .3 : .75, 16 / ps.length)) drops.push({ t: p.t, x: p.x + rand(-1, 1), y: Math.min(p.y + 1, 14), z: p.z + rand(-1, 1), vx: rand(-4, 4), vy: 2, vz: rand(-4, 4) }); }
  W.spawnMany(drops); const seen = new Set(); for (const p of ps) { const k = p.x + ',' + p.z; if (!seen.has(k)) { seen.add(k); W.settle(p); } }
};
W.collapse = ids => {
  const ps = ids.map(i => W.pieces.get(i)).filter(Boolean); if (!ps.length) return;
  const cx = ps.reduce((a, p) => a + p.x, 0) / ps.length, cz = ps.reduce((a, p) => a + p.z, 0) / ps.length, f = G.focus || { x: 0, y: 0, z: 0 }, close = hyp(cx - f.x, 0, cz - f.z) < 220;
  const a = Math.random() * 6.28, lx = Math.cos(a), lz = Math.sin(a); let k = 0;
  for (const p of ps) { W.remove(p); if (close && T[p.t].k === 'wall' && W.falling.length < 60 && (ps.length < 60 || k++ % Math.ceil(ps.length / 55) === 0)) W.drop(p, lx, lz); else if (close && Math.random() < .5) W.later.push({ t: G.time + rand(.1, 1.2), f: () => G.fx.shatter(p, null, true) }); }
  if (close) { G.fx.collapse(cx, ps[0].y, cz, ps.length); }
};
W.drop = (p, lx, lz) => {                                  // a wall becomes a tumbling rigid body until it smashes
  const t = T[p.t], h = GEO[t.g].half, c = centreY(t), b = W.w.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(p.x, p.y + c, p.z).setRotation(QR[p.r & 3]).setLinvel(lx * p.y * .09 + rand(-.5, .5), 0, lz * p.y * .09 + rand(-.5, .5)).setAngvel({ x: lz * .5 + rand(-.3, .3), y: rand(-.2, .2), z: -lx * .5 + rand(-.3, .3) }));
  W.w.createCollider(RAPIER.ColliderDesc.cuboid(h.x * .96, h.y * .96, h.z * .96).setDensity(3).setFriction(.6).setCollisionGroups(GR.debris), b);
  W.falling.push({ t: p.t, b, born: G.time, v: 0, life: rand(2.2, 4.5), pos: { x: p.x, y: p.y + c, z: p.z }, hit: new Set() });
};
W.settle = p => {                                          // chests and traps fall when their floor is gone
  for (const f of [...W.frees].sort((a, b) => a.y - b.y)) {   // from the bottom up, so stacks come down together
    if (f.y < .3 || Math.abs(f.x - p.x) > 4.5 || Math.abs(f.z - p.z) > 4.5) continue;
    const y = r2(W.roofY(f.x, f.z, f.y + .3));
    if (f.y - y > .3) { W.moveFree(f, y); G.net.cast({ k: 'mv', id: f.id, y }); }
  }
};
W.ray = (o, d, max, pred) => { const h = W.w.castRayAndGetNormal(new RAPIER.Ray(o, d), max, true, undefined, GR.qStatic, undefined, undefined, pred); return h && { d: h.timeOfImpact, n: h.normal, p: W.ref.get(h.collider.handle) || null, x: o.x + d.x * h.timeOfImpact, y: o.y + d.y * h.timeOfImpact, z: o.z + d.z * h.timeOfImpact }; };
W.roofY = (x, z, max = 1e3) => {                            // highest floor or slope under a point; works anywhere, loaded or not
  let y = 0; W.near(x, z, 3, p => { const c = T[p.t].cls, dx = x - p.x, dz = z - p.z; if (c === 'block') { const [a, b, h] = sides(T[p.t], p.r); if (Math.abs(dx) < a && Math.abs(dz) < b && p.y + h > y && p.y + h <= max) y = p.y + h; return; } if ((c !== 'flat' && c !== 'vol') || Math.abs(dx) > 2 || Math.abs(dz) > 2) return; const u = [dx, -dz, -dx, dz][p.r & 3], h = c === 'flat' ? p.y + .15 : p.y + 2 + u; if (h > y && h <= max) y = h; }); return y;
};

// ---------- loose items ----------
W.spawn = s => {                                            // {id,t,x,y,z,vx,vy,vz,q,by}
  if (W.items.has(s.id)) return; const t = T[s.t], g = GEO[t.g], k = itemScale(t), moving = s.vx || s.vy || s.vz;
  const d = RAPIER.RigidBodyDesc.dynamic().setTranslation(s.x, s.y, s.z).setLinearDamping(.15).setAngularDamping(.6).setCcdEnabled(!!s.by);
  if (s.q) d.setRotation({ x: s.q[0], y: s.q[1], z: s.q[2], w: s.q[3] }); if (moving) { d.setLinvel(s.vx || 0, s.vy || 0, s.vz || 0); d.setAngvel({ x: rand(-8, 8), y: rand(-8, 8), z: rand(-8, 8) }); } else d.setSleeping(!s.drop);
  const b = W.w.createRigidBody(d), cd = g.ball ? RAPIER.ColliderDesc.ball(g.ball) : RAPIER.ColliderDesc.cuboid(Math.max(.05, g.half.x * k * .95), Math.max(.05, g.half.y * k * .95), Math.max(.05, g.half.z * k * .95));
  const c = W.w.createCollider(cd.setMass(t.m * .6).setFriction(.7).setRestitution(t.bounce).setCollisionGroups(GR.item), b), it = { id: s.id, t: s.t, b, x: s.x, y: s.y, z: s.z, by: s.by, born: G.time, on: true, mx: new THREE.Matrix4(), sl: !moving && !s.drop, lit: s.lit };
  W.ref.set(c.handle, it); it.h = c.handle; W.items.set(s.id, it); let set = W.itemsByGeo.get(t.g); if (!set) W.itemsByGeo.set(t.g, set = new Set()); set.add(it); W.mat(it); if (!it.sl) W.awake.add(it); else W.dirty.add(t.g); if (s.by && t.boom) G.combat.thrown(it);
  return it;
};
W.mat = it => { const t = T[it.t], k = itemScale(t), p = it.b.translation(), r = it.b.rotation(); it.x = p.x; it.y = p.y; it.z = p.z; q.set(r.x, r.y, r.z, r.w); v3.set(0, -centreY(t) * k, 0).applyQuaternion(q).add(p); it.mx.compose(v3, q, sc.setScalar(k)); };
W.unspawn = id => { const it = W.items.get(id); if (!it) return; W.items.delete(id); W.awake.delete(it); W.itemsByGeo.get(T[it.t].g).delete(it); W.ref.delete(it.h); W.w.removeRigidBody(it.b); W.dirty.add(T[it.t].g); return it; };
// who: the actor these come from; without one they are debris or supplies, which only the referee may create
W.spawnMany = (list, who) => { if (!list.length) return; for (const s of list) { s.id = s.id || newId(); s.drop = 1; W.spawn(s); } const l = list.map(packItem); if (who) G.net.toHost({ k: 'its', l }, who); else G.net.cast({ k: 'its', l }); };
const packItem = s => [s.id, s.t, r2(s.x), r2(s.y), r2(s.z), r2(s.vx || 0), r2(s.vy || 0), r2(s.vz || 0), s.by || 0, s.q || 0];
const num = v => typeof v === 'number' && isFinite(v);
W.unpackItems = (l, rest) => { for (const a of Array.isArray(l) ? l.slice(0, 2000) : []) if (typeof a[0] === 'string' && T[a[1]] && a.slice(2, 8).every(num) && Math.abs(a[2]) < 900 && Math.abs(a[4]) < 900) W.spawn({ id: a[0], t: a[1], x: a[2], y: a[3], z: a[4], vx: a[5], vy: a[6], vz: a[7], by: a[8], q: Array.isArray(a[9]) && a[9].every(num) ? a[9] : 0, drop: !rest }); };
W.applyPoses = l => { for (const a of l) { const it = W.items.get(a[0]); if (!it || (it.mode && it.own?.sim)) continue; if (!it.on) { it.b.setTranslation({ x: a[1], y: a[2], z: a[3] }, false); it.b.setRotation({ x: a[4], y: a[5], z: a[6], w: a[7] }, false); W.mat(it); W.dirty.add(T[it.t].g); continue; } const p = it.b.translation(), e = hyp(p.x - a[1], p.y - a[2], p.z - a[3]); if (it.by === G.me?.id && G.time - it.born < 1) continue; if (e > .25 || a[11]) { it.b.setTranslation({ x: a[1], y: a[2], z: a[3] }, !a[11]); it.b.setRotation({ x: a[4], y: a[5], z: a[6], w: a[7] }, !a[11]); } if (a[11]) { it.b.setLinvel({ x: 0, y: 0, z: 0 }, false); it.b.sleep(); it.sl = true; W.mat(it); W.awake.delete(it); W.dirty.add(T[it.t].g); } else it.b.setLinvel({ x: a[8], y: a[9], z: a[10] }, true); } };
W.poses = () => {                                           // authority: what moved since last time
  const o = []; for (const it of W.awake) { if (o.length > 40) break; const p = it.b.translation(), r = it.b.rotation(), v = it.b.linvel(); o.push([it.id, r2(p.x), r2(p.y), r2(p.z), r2(r.x), r2(r.y), r2(r.z), r2(r.w), r2(v.x), r2(v.y), r2(v.z), 0]); }
  for (const it of W.slept || []) if (W.items.get(it.id) === it) { const r = it.b.rotation(); o.push([it.id, r2(it.x), r2(it.y), r2(it.z), r2(r.x), r2(r.y), r2(r.z), r2(r.w), 0, 0, 0, 1]); } W.slept = []; return o;
};

W.randomSpot = () => {
  if (Math.random() < .3) { const s = W.structs[Math.random() * COUNT | 0]; return { x: s.x + rand(-s.w, s.w) * .4, y: rand(0, 1) < .5 ? 0 : -1, z: s.z + rand(-s.d, s.d) * .4 }; }
  return { x: rand(-HALF + 6, HALF - 6), y: -1, z: rand(-HALF + 6, HALF - 6) };
};
W.refill = n => {
  const l = []; for (let i = 0; i < n; i++) { const p = W.randomSpot(), t = lootType(), h = GEO[T[t].g], y = (p.y < 0 ? W.roofY(p.x, p.z) : 0) + (h.ball || h.half.y * itemScale(T[t])) + .03, a = Math.random() * Math.PI; const s = { id: newId(), t, x: p.x, y, z: p.z, q: [0, r2(Math.sin(a)), 0, r2(Math.cos(a))] }; W.spawn(s); l.push(packItem(s)); }
  G.net.cast({ k: 'its', l, rest: 1 });
};
W.airdrop = () => {
  const x = rand(-HALF * .8, HALF * .8), z = rand(-HALF * .8, HALF * .8), l = []; for (let i = 0; i < 12; i++) l.push({ t: i < 7 ? rareType() : lootType(), x: x + rand(-2, 2), y: 95 + i * 1.2, z: z + rand(-2, 2), vx: rand(-1, 1), vy: -4, vz: rand(-1, 1) });
  W.spawnMany(l); const m = { k: 'drop', x: r2(x), z: r2(z) }; G.net.cast(m); G.onMsg(m);
};

// ---------- authority upkeep ----------
let tick = 0, nextDrop = 45;
W.hostTick = dt => {
  tick += dt; if (tick < 2) return; tick = 0; const now = Date.now();
  if (W.items.size < ITEM_TARGET) W.refill(Math.min(14, ITEM_TARGET - W.items.size));
  if (W.items.size > ITEM_TARGET * 1.5) { let n = 10; for (const it of W.items.values()) { if (G.time - it.born < 240 || T[it.t].r > 1) continue; W.unspawn(it.id); G.net.cast({ k: 'itx', id: it.id }); if (!--n) break; } }
  for (const it of W.items.values()) if (it.y < -5 || Math.abs(it.x) > HALF + 60 || Math.abs(it.z) > HALF + 60) { W.unspawn(it.id); G.net.cast({ k: 'itx', id: it.id }); }
  if (G.time > nextDrop) { nextDrop = G.time + rand(80, 130); W.airdrop(); }
  for (const st of W.structs) if (st.missing.size && now - st.t > REGEN) {
    let busy = false; for (const a of G.actors.values()) if (Math.abs(a.pos.x - st.x) < 45 && Math.abs(a.pos.z - st.z) < 45) busy = true;
    if (busy) continue; const m = { k: 'regen', s: st.s }; G.net.cast(m); W.regen(st.s); break;
  }
};
W.regen = s => { const st = W.structs[s]; if (!st) return; for (const p of st.pieces) if (!W.pieces.has(p.id)) { p.hp = undefined; p.op = 0; if (p.full) p.c = p.full.slice(); if (p.home === undefined) p.home = p.y; W.add(p); } else if (p.hp !== fullHp(T[p.t], true)) { p.hp = fullHp(T[p.t], true); W.redraw(p); } st.missing.clear(); };

// ---------- placing ----------
W.canPlace = (t, x, y, z, r, extra) => {                    // extra: Set of verts already planned in this batch
  if (Math.abs(x) > HALF - 2 || Math.abs(z) > HALF - 2 || y < 0 || y > 100) return false; const k = keyOf(t, x, y, z, r);
  if (t.cls === 'free') { let ok = true; W.near(x, z, 3, p => { if (T[p.t].b) { const [c, d, e] = sides(T[p.t], p.r); if (Math.abs(p.x - x) < c + .3 && Math.abs(p.z - z) < d + .3 && y < p.y + e - .12 && p.y < y + .5) ok = false; } else if (!p.key && Math.abs(p.y - y) < 1 && Math.abs(p.x - x) < (t.k === 'chest' || T[p.t].k === 'chest' ? 1.2 : 1.6) && Math.abs(p.z - z) < (t.k === 'chest' || T[p.t].k === 'chest' ? 1.2 : 1.6)) ok = false; }); return ok; }
  if (t.cls === 'block') {                                // not inside another free-standing thing, and not on top of somebody
    const [a, b, h] = sides(t, r); let ok = true; W.near(x, z, 4, p => { const u = T[p.t]; if (p.key) return; const [c, d, e] = sides(u, p.r); if (Math.abs(p.x - x) < a + c - .12 && Math.abs(p.z - z) < b + d - .12 && y < p.y + e - .12 && p.y < y + h - .12) ok = false; });
    if (ok) for (const o of G.actors.values()) if (!o.dead && !o.idle && Math.abs(o.pos.x - x) < a + .3 && Math.abs(o.pos.z - z) < b + .3 && o.pos.y + .8 > y && o.pos.y - .8 < y + h) return false; return ok;
  }
  if (W.keys.has(k)) return false; if (y < 1) return true;
  return vertsOf(t, x, y, z, r).some(v => W.verts.has(v) || extra?.has(v));
};
W.hostPlace = (a, owner, name, who) => {                         // returns the piece, or null if refused
  const t = T[a.t]; if (!t?.put || ![a.x, a.y, a.z, a.r].every(num)) return null; a.r &= 3;
  if (t.cls !== 'free' && t.cls !== 'block') { a.y = Math.round(a.y / 4) * 4; a.x = Math.round(a.x / 2) * 2; a.z = Math.round(a.z / 2) * 2; }
  if (!W.canPlace(t, a.x, a.y, a.z, a.r)) return null; let n = 0; for (const p of W.pieces.values()) if (p.o === owner) n++; if (n >= MAX_OWNED) return null;
  const p = { id: typeof a.id === 'string' && a.id.length < 24 && !W.pieces.has(a.id) ? a.id : newId(), t: a.t, x: r2(a.x), y: r2(a.y), z: r2(a.z), r: a.r, o: owner, on: name, m: Date.now() }; if (t.k === 'chest') p.c = [];
  p.hp = fullHp(t); G.net.rule({ k: 'add', p: packP(p), a: who?.id }); return W.pieces.get(p.id) || null;
};
export const packP = p => [p.id, p.t, p.x, p.y, p.z, p.r, Math.round(p.hp), p.o, p.on, p.m, p.op ? 1 : 0, p.c || 0];
const str = (s, n) => typeof s === 'string' ? s.slice(0, n) : '';
W.unpackP = a => { if (!Array.isArray(a)) return null; const t = T[a[1]]; if (!t?.put || typeof a[0] !== 'string' || a[0].length > 24 || !a.slice(2, 7).every(num) || Math.abs(a[2]) > HALF || Math.abs(a[4]) > HALF || a[3] < 0 || a[3] > 110) return null; const p = { id: a[0], t: a[1], x: a[2], y: a[3], z: a[4], r: a[5] & 3, hp: clamp(a[6], 1, fullHp(t)), o: str(a[7], 24), on: str(a[8], 16), m: Math.min(+a[9] || 0, Date.now() + 6e4), op: a[10] ? 1 : 0 }; if (t.k === 'chest') p.c = cleanC(a[11]); return p; };
export const cleanC = c => Array.isArray(c) ? c.filter(i => T[i]).slice(0, CHEST_SLOTS) : [];

// ---------- coins ----------
W.coins = pid => W.bank.get(pid)?.[0] ?? START;
W.setCoins = (pid, c, m = Date.now()) => { W.bank.delete(pid); W.bank.set(pid, [clamp(Math.round(c), 0, MOST), m]); if (pid === G.net.pid) G.ui?.coins?.(); };
const bankOf = l => (Array.isArray(l) ? l : []).slice(-600).filter(e => Array.isArray(e) && typeof e[0] === 'string' && e[0].length < 25 && num(e[1]) && num(e[2]) && e[1] >= 0 && e[1] <= MOST);

// ---------- persistence and sync ----------
W.snapshot = withItems => {
  const s = { v: 2, at: Date.now(), br: [], pl: [], tomb: [], nc: [], mv: [], bk: [...W.bank].slice(-600).map(([p, e]) => [p, ...e]) };
  for (const st of W.structs) if (st.missing.size) s.br.push([st.s, st.t, [...st.missing].map(i => i % 1000)]);
  for (const p of W.pieces.values()) { if (!p.nat) s.pl.push(packP(p)); else { if (p.c && p.touched) s.nc.push([p.id, p.c]); if (p.mvd) s.mv.push([p.id, p.y]); } }
  if (!withItems) for (const [id, a] of mine) if (!W.pieces.has(id) && !W.tomb.has(id)) s.pl.push(a); const t = [...W.tomb]; s.tomb = t.slice(-3000); if (withItems) s.items = [...W.items.values()].map(it => { const r = it.b.rotation(); return packItem({ id: it.id, t: it.t, x: it.x, y: it.y, z: it.z, q: [r2(r.x), r2(r.y), r2(r.z), r2(r.w)] }); });
  return s;
};
W.restore = s => {                                          // replace my world by this one
  if (!s || s.v !== 2) return; for (const p of [...W.pieces.values()]) if (!p.nat) W.remove(p); for (const st of W.structs) if (st.missing.size) W.regen(st.s);
  for (const [i, t, ids] of s.br || []) { const st = W.structs[i]; if (!st) continue; for (const k of ids) { const p = W.pieces.get(i * 1000 + k); if (p) W.remove(p); } st.t = t; }
  for (const [id, y] of s.mv || []) { const p = W.pieces.get(id); if (p?.nat && num(y)) W.moveFree(p, y); } for (const [id, c] of s.nc || []) { const p = W.pieces.get(id); if (p?.c) { p.c = cleanC(c); p.touched = 1; } }
  for (const a of s.pl || []) { const p = W.unpackP(a); if (p) W.add(p); } W.tomb = new Map(s.tomb || []); W.bank = new Map(bankOf(s.bk).map(([p, c, m]) => [p, [c, m]])); G.ui?.coins?.();
  if (s.items) { for (const id of [...W.items.keys()]) W.unspawn(id); W.unpackItems(s.items, true); }
};
// A newcomer brings the world they remember, so nobody's base is lost. It is only a claim, though: they may speak freely
// about their own base, but about others' bases only within what they could also have done by playing.
W.merge = (s, from) => {
  if (!s || s.v !== 2 || !Array.isArray(s.pl)) return 0; let n = 0, razed = 0, total = 0; const rule = G.net.rule, owned = new Map(), now = Date.now(); for (const p of W.pieces.values()) if (!p.nat) { total++; owned.set(p.o, (owned.get(p.o) || 0) + 1); }
  for (const [p, c, m] of bankOf(s.bk)) if (p === from && m < now + 6e4 && !(W.bank.get(p)?.[1] >= m)) rule({ k: 'bank', p, c, m });   // their own coins, unless we know better
  for (const e of (Array.isArray(s.tomb) ? s.tomb : []).slice(-3000)) {
    if (!Array.isArray(e) || typeof e[0] !== 'string' || e[0].length > 24 || !num(e[1]) || e[1] > now + 6e4) continue; const p = W.pieces.get(e[0]);
    if (!p) { if (!W.tomb.has(e[0])) W.tomb.set(e[0], e[1]); } else if (p.m < e[1] && (p.o === from || ++razed <= 40)) rule({ k: 'rem', id: p.id });
  }
  for (const a of s.pl.slice(0, MAX_PLACED)) {
    const p = W.unpackP(a); if (!p || W.tomb.has(p.id)) continue; const cur = W.pieces.get(p.id);
    if (cur) { if (!cur.nat && cur.c && p.c && p.m > cur.m) { const l = cur.c.slice(), less = p.c.every(t => { const i = l.indexOf(t); if (i >= 0) l.splice(i, 1); return i >= 0; }); if (cur.o === from || less) rule({ k: 'cset', id: p.id, c: p.c }); } continue; }
    const k = owned.get(p.o) || 0; if (!p.o || k >= MAX_OWNED || total >= MAX_PLACED) continue; const key = keyOf(T[p.t], p.x, p.y, p.z, p.r), o = key && W.keys.get(key); if (o?.nat) rule({ k: 'rem', id: o.id }); else if (o) continue;
    rule({ k: 'add', p: packP(p) }); if (W.pieces.has(p.id)) { n++; total++; owned.set(p.o, k + 1); }
  }
  return n;
};
// The save carries a seal, so editing it by hand only breaks it.
let mine = new Map();                                       // my own pieces survive even if a world I joined does not have them
W.save = () => { for (const p of W.pieces.values()) if (p.o === G.net.pid) mine.set(p.id, packP(p)); for (const id of mine.keys()) if (W.tomb.has(id)) mine.delete(id); const w = JSON.stringify(fit(W.snapshot(false), G.net.pid)); store.set('world', { w, s: G.net.seal(w) }); };
W.load = () => {
  let s = store.get('world', null); if (!s) return; if (s.w) { if (s.s !== G.net.seal(s.w)) return console.warn('The saved world was changed from outside and is ignored'); s = JSON.parse(s.w); } else if (!G.net.oldPid) return;
  if (s.v === 1) { s.v = 2; for (const a of s.pl || []) { const t = T[a[1]]; if (t) a[6] *= fullHp(t) / t.hp; } }   // saved before walls got stronger
  for (const a of s.pl || []) if (G.net.oldPid && a[7] === G.net.oldPid) a[7] = G.net.pid; W.restore(s); for (const p of W.pieces.values()) if (p.o === G.net.pid) mine.set(p.id, packP(p));
};
W.forget = id => { if (typeof id === 'string') W.tomb.set(id, Date.now()); };
W.fix = m => {                                              // I broke something too early: the referee says it still stands
  let p = W.pieces.get(m.id); if (!p) { if (m.p) p = W.unpackP(m.p); else { const st = W.structs[Math.floor(m.id / 1000)]; p = st?.pieces.find(q => q.id === m.id); st?.missing.delete(m.id); } if (!p) return; p.hp = m.hp; W.add(p); } p.hp = m.hp; W.redraw(p);
};
W.value = p => { let v = 0; for (const i of p.c || []) v += T[i].v; return v; };
W.chestsOf = pid => [...W.frees].filter(p => p.o === pid && T[p.t].k === 'chest').sort((a, b) => W.value(b) - W.value(a));

// ---------- per frame ----------
const DOOR_OPEN = new THREE.Quaternion().setFromAxisAngle(UP, -1.75), HATCH_OPEN = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 1.75);
function rebuild(g) {
  const R = G.render, f = G.focus, view = R.q.view + 12, t0 = GEO[g], ps = W.byGeo.get(g), its = W.itemsByGeo.get(g), bo = R.statBatch(g, false), hasDoor = t0.form?.door; bo.n = 0; const bt = R.stat.get(g + '~'); if (bt) bt.n = 0;
  const dk = g + '_door', bd = hasDoor && R.statBatch(dk, false), bdt = hasDoor && R.stat.get(dk + '~'); if (bd) bd.n = 0; if (bdt) bdt.n = 0;
  if (ps) for (const far of [false, true]) { for (const p of ps) {
    const dx = p.x - f.x, dz = p.z - f.z, d2 = dx * dx + dz * dz; if (d2 > view * view || d2 > 9025 !== far) continue; const t = T[p.t]; m4.compose(v3.set(p.x, p.y, p.z), QR[p.r & 3], one); const dmg = clamp(1 - p.hp / fullHp(t, p.nat), 0, 1);
    (t.tr ? R.statBatch(g, true) : bo).push(m4, p.t, dmg);
    if (hasDoor) { const [, , , x, y, z] = hasDoor; q.copy(QR[p.r & 3]); v3.set(x, y, z); if (p.op) { if (g === 'door') v3.set(-.9 + Math.cos(1.75) * .9, y, Math.sin(1.75) * .9); else v3.set(.95 + Math.cos(1.4) * .95, .95, 0); } v3.applyQuaternion(q); v3.x += p.x; v3.y += p.y; v3.z += p.z; if (p.op) q.multiply(g === 'door' ? DOOR_OPEN : HATCH_OPEN); m4.compose(v3, q, one); (t.tr ? R.statBatch(dk, true) : bd).push(m4, p.t, dmg); }
  } if (!far) { bo.near = bo.n; if (bd) bd.near = bd.n; } }
  const iv = Math.min(view, 190); if (!ps) bo.near = undefined; if (its) for (const it of its) { if (!it.sl) continue; const dx = it.x - f.x, dz = it.z - f.z; if (dx * dx + dz * dz < iv * iv) (T[it.t].tr ? R.statBatch(g, true) : bo).push(it.mx, it.t, 0); }
  bo.flush(); R.stat.get(g + '~')?.flush(); bd && bd.flush(); hasDoor && R.stat.get(dk + '~')?.flush();
}
let lastF = { x: 1e9, z: 0 };
W.frame = () => {
  const f = G.focus, R = G.render;
  for (const it of W.items.values()) if (it.sl && it.on && !it.b.isSleeping()) { it.sl = false; W.awake.add(it); W.dirty.add(T[it.t].g); }
  for (const it of W.awake) { if (it.b.isSleeping()) { it.sl = true; W.awake.delete(it); W.mat(it); (W.slept = W.slept || []).push(it); W.dirty.add(T[it.t].g); continue; } W.mat(it); const dx = it.x - f.x, dz = it.z - f.z; if (dx * dx + dz * dz < 36000) R.draw(T[it.t].g, it.mx, it.t); }
  for (const d of W.falling) { const p = d.b.translation(), r = d.b.rotation(); q.set(r.x, r.y, r.z, r.w); v3.set(0, -centreY(T[d.t]), 0).applyQuaternion(q).add(p); m4.compose(v3, q, one); R.draw(T[d.t].g, m4, d.t, .45); }
  if (W.viewDirty || hyp(f.x - lastF.x, 0, f.z - lastF.z) > 22) { W.viewDirty = false; lastF = { x: f.x, z: f.z }; W.viewQ = [...new Set([...W.byGeo.keys(), ...W.itemsByGeo.keys()])]; }
  for (let i = 0; i < 8 && W.viewQ.length; i++) W.dirty.add(W.viewQ.pop());
  for (const g of W.dirty) rebuild(g); W.dirty.clear();
};
W.step = () => {                                            // after each physics step
  for (let i = W.falling.length - 1; i >= 0; i--) {
    const d = W.falling[i], v = d.b.linvel(), s = hyp(v.x, v.y, v.z), p = d.pos = d.b.translation(), age = G.time - d.born;
    if ((d.v > 9 && s < d.v * .55) || age > d.life) { W.falling.splice(i, 1); W.w.removeRigidBody(d.b); G.fx.shatter({ t: d.t, x: p.x, y: p.y - centreY(T[d.t]) * .5, z: p.z, r: 0 }, null, W.falling.length > 12); continue; } d.v = Math.max(s, d.v * .98);
    if (s > 7) for (const a of G.actors.values()) if (a.sim && !a.dead && !d.hit.has(a) && Math.abs(a.pos.x - p.x) < 1.9 && Math.abs(a.pos.y - p.y) < 1.7 && Math.abs(a.pos.z - p.z) < 1.9) { d.hit.add(a); a.hurt(8 + s * .7, null, 'a falling building'); a.knock(v.x * .7, v.y * .5, v.z * .7, 1.6); }
  }
  for (let i = W.later.length - 1; i >= 0; i--) if (W.later[i].t < G.time) W.later.splice(i, 1)[0].f();
};
