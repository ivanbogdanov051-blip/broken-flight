// A person made of boxes. Players, bots and remote players are all Actors; `sim` ones are simulated on this machine.
import * as THREE from '../lib/three.js';
import RAPIER from '../lib/rapier.js';
import { G, GR, HALF, clamp, lerp, rand, hyp, angDiff, r2 } from './g.js';
import { T, GEO } from './catalog.js';
import { itemScale } from './world.js';
import { EMOTES } from './emotes.js';
import { STYLE, styleOf } from './moves.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), W = G.world;
// part: size, parent, joint on parent, offset from joint to centre, mass
const PARTS = [
  { s: [.36, .22, .25], p: -1, m: 10 },
  { s: [.48, .52, .29], p: 0, j: [0, .1, 0], o: [0, .27, 0], m: 16 },
  { s: [.36, .36, .36], p: 1, j: [0, .27, 0], o: [0, .2, 0], m: 5 },
  { s: [.16, .34, .17], p: 1, j: [.325, .2, 0], o: [0, -.14, 0], m: 3 },
  { s: [.14, .34, .15], p: 3, j: [0, -.17, 0], o: [0, -.16, 0], m: 2.5 },
  { s: [.16, .34, .17], p: 1, j: [-.325, .2, 0], o: [0, -.14, 0], m: 3 },
  { s: [.14, .34, .15], p: 5, j: [0, -.17, 0], o: [0, -.16, 0], m: 2.5 },
  { s: [.18, .42, .21], p: 0, j: [.1, -.1, 0], o: [0, -.2, 0], m: 5 },
  { s: [.16, .4, .18], p: 7, j: [0, -.21, 0], o: [0, -.2, 0], m: 4 },
  { s: [.18, .42, .21], p: 0, j: [-.1, -.1, 0], o: [0, -.2, 0], m: 5 },
  { s: [.16, .4, .18], p: 9, j: [0, -.21, 0], o: [0, -.2, 0], m: 4 },
].map(p => ({ ...p, sv: V(...p.s), jv: V(...(p.j || [0, 0, 0])), ov: V(...(p.o || [0, 0, 0])) }));
// decoration boxes: [part, size, offset, colour (1 = darker body colour)]
const DECO = [
  [2, [.07, .1, .03], [.085, .03, .18], 0x15171a], [2, [.07, .1, .03], [-.085, .03, .18], 0x15171a],
  [4, [.16, .13, .17], [0, -.17, 0], 1], [6, [.16, .13, .17], [0, -.17, 0], 1], [8, [.18, .12, .3], [0, -.17, .05], 1], [10, [.18, .12, .3], [0, -.17, .05], 1],
  [1, [.36, .4, .14], [0, .02, -.2], 0x3a3f46], [1, [.14, .46, .15], [.12, 0, -.3], 0x8d959e], [1, [.14, .46, .15], [-.12, 0, -.3], 0x8d959e],
  [1, [.1, .1, .11], [.12, -.26, -.3], 0x24272b], [1, [.1, .1, .11], [-.12, -.26, -.3], 0x24272b], [1, [.3, .05, .02], [0, .12, -.28], 0xff7a1a],
].map(d => [d[0], V(...d[1]), V(...d[2]), d[3] === 1 ? null : new THREE.Color(d[3])]);
const NOZ = [V(.12, -.34, -.3), V(-.12, -.34, -.3)], PER = PARTS.length + DECO.length, MAXA = 48;

const m4 = new THREE.Matrix4(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e1 = new THREE.Euler(), a1 = V(), a2 = V(), a3 = V(), col = new THREE.Color(), dark = new THREE.Color();
const HIDE = new Set([1, 2, 3, 4, 5, 6]);                   // parts you do not see of yourself in first person
const ALL = [...PARTS.map((p, i) => ({ k: i, i })), ...DECO.map((e, j) => ({ k: e[0], i: -1, e }))].sort((a, b) => HIDE.has(a.k) - HIDE.has(b.k)), HIDDEN = ALL.filter(p => HIDE.has(p.k)).length;   // those come last
const QZ = new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), Math.PI), QX = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), Math.PI / 2), ONE = V(1, 1, 1), ID = { x: 0, y: 0, z: 0, w: 1 };
const G_FOOT = ((0xffff << 16) | 5) >>> 0;    // feet can stand on buildings and items
let CAP, FOOT, mesh, used = 0, veiled = 0;

export function initActors() {
  CAP = new RAPIER.Capsule(.36, .3); FOOT = new RAPIER.Ball(.28);
  mesh = new THREE.InstancedMesh(new THREE.RoundedBoxGeometry(1, 1, 1, 2, .07), new THREE.MeshStandardMaterial({ roughness: .48, metalness: .04 }), PER * MAXA);
  mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; mesh.setColorAt(0, col); mesh.count = 0; G.render.scene.add(mesh);
  mesh.onBeforeShadow = () => { mesh.count = used * PER; }; mesh.onAfterShadow = () => { mesh.count = used * PER - veiled; };   // in first person my head and arms still cast a shadow
}

class Ragdoll {
  constructor(a, v, gib) {
    const w = W.w; this.b = []; this.gib = gib;
    PARTS.forEach((p, i) => {
      const t = a.wp[i], q = a.wq[i], sp = gib ? 7 : 1.2;
      const b = w.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(t.x, Math.max(t.y, .12), t.z).setRotation(q)
        .setLinvel(v.x + rand(-sp, sp), v.y + rand(-sp, sp) + (gib ? 4 : 0), v.z + rand(-sp, sp))
        .setAngvel({ x: rand(-5, 5) + v.z * .12, y: rand(-3, 3), z: rand(-5, 5) - v.x * .12 })
        .setLinearDamping(.12).setAngularDamping(1.6).setCcdEnabled(i < 3));
      const c = w.createCollider(RAPIER.ColliderDesc.cuboid(p.s[0] * .47, p.s[1] * .47, p.s[2] * .47).setMass(p.m).setFriction(.75).setRestitution(.25).setCollisionGroups(GR.limb), b);
      W.ref.set(c.handle, { limb: a }); b.h = c.handle; this.b.push(b);
      if (p.p >= 0 && !gib) {
        const j1 = p.jv, j2 = { x: -p.ov.x, y: -p.ov.y, z: -p.ov.z }, hinge = i > 3 && i % 2 === 0;
        const j = w.createImpulseJoint(hinge ? RAPIER.JointData.revolute(j1, j2, { x: 1, y: 0, z: 0 }) : RAPIER.JointData.spherical(j1, j2), this.b[p.p], b, true);
        if (hinge) j.setLimits(i < 7 ? -2.4 : -.05, i < 7 ? .05 : 2.3);
      }
    });
  }
  tone(dt, alive) {                                       // weak muscles so joints do not fold inside out
    if (this.gib) return;
    for (const [i, k] of [[1, 90], [2, 110], [3, 14], [5, 14], [7, 26], [9, 26]]) {
      const c = this.b[i], p = this.b[PARTS[i].p], qa = p.rotation(), qb = c.rotation();
      q1.set(qa.x, qa.y, qa.z, qa.w); q2.set(qb.x, qb.y, qb.z, qb.w).conjugate(); q1.multiply(q2); if (q1.w < 0) q1.set(-q1.x, -q1.y, -q1.z, -q1.w);
      const s = k * dt * (alive ? 1 : .55), v = c.angvel(), u = p.angvel(), d = .06;
      c.setAngvel({ x: v.x + q1.x * 2 * s - (v.x - u.x) * d, y: v.y + q1.y * 2 * s - (v.y - u.y) * d, z: v.z + q1.z * 2 * s - (v.z - u.z) * d }, true);
    }
  }
  push(x, y, z) { for (const b of this.b) { const v = b.linvel(); b.setLinvel({ x: v.x + x * rand(.8, 1.2), y: v.y + y * rand(.8, 1.2), z: v.z + z * rand(.8, 1.2) }, true); } }
  free() { for (const b of this.b) { W.ref.delete(b.h); W.w.removeRigidBody(b); } this.b = []; }
}

export class Actor {
  constructor(o) {
    Object.assign(this, { id: '', pid: '', name: '?', color: '#ffffff', kind: 'net', sim: false, pos: V(0, 2, 0), vel: V(), yaw: 0, pitch: 0, hp: 100, energy: 1, held: -1, worn: [], emote: 0, emT: 0, swing: 0, swn: 0, st: {}, mods: {}, inp: {}, rag: null, ragT: 0, dead: false, grounded: false, airT: 0, jumpT: 0, phase: rand(6), flash: 0, lean: 0, roll: 0, trap: [], blend: 0 }, o);
    this.ang = new Float32Array(33); this.av = new Float32Array(33); this.tg = new Float32Array(33);
    this.wp = PARTS.map(() => V()); this.wq = PARTS.map(() => new THREE.Quaternion()); this.bp = PARTS.map(() => V()); this.bq = PARTS.map(() => new THREE.Quaternion());
    this.net = { p: this.pos.clone(), v: V() }; this.lastV = V();
    const b = this.body = W.w.createRigidBody((this.sim ? RAPIER.RigidBodyDesc.dynamic() : RAPIER.RigidBodyDesc.kinematicPositionBased()).setTranslation(this.pos.x, this.pos.y, this.pos.z).lockRotations().setCanSleep(false).setCcdEnabled(true));
    this.col = W.w.createCollider(RAPIER.ColliderDesc.capsule(.5, .35).setMass(80).setFriction(0).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min).setCollisionGroups(GR.actor), b);
    W.ref.set(this.col.handle, { actor: this }); this.makeTag(); this.pose(0);
  }
  free() { this.rag?.free(); W.ref.delete(this.col.handle); W.w.removeRigidBody(this.body); G.render.scene.remove(this.tag); this.tag.material.map.dispose(); this.tag.material.dispose(); }
  setSim(s) {
    if (this.sim === s) return; this.sim = s; this.dash = null;
    this.body.setBodyType(s ? RAPIER.RigidBodyType.Dynamic : RAPIER.RigidBodyType.KinematicPositionBased, true);
    this.net.p.copy(this.pos); this.pre = null; if (s) this.body.setLinvel(this.vel, true);
  }
  teleport(x, y, z) { this.pos.set(x, y, z); this.vel.set(0, 0, 0); this.net.p.copy(this.pos); this.net.v.set(0, 0, 0); this.body.setTranslation(this.pos, true); if (this.sim) this.body.setLinvel(this.vel, true); this.pre = null; }
  refit() {                                               // recompute bonuses from worn gear
    const m = this.mods = { armor: 0, speed: 0, jet: 0, jump: 0, ram: 0, regen: 0, cool: 0, leech: 0, soft: 0, glide: 0, punch: 0 }, safe = this.safe = {};
    for (const i of this.worn) { const w = T[i]?.wear, x = T[i]?.mt; if (w) { for (const k in m) m[k] += (w[k] || 0) * w.mul + (x.wear[k] || 0); if (x.safe) safe[x.safe] = 1; } }
    m.armor = Math.min(m.armor, .7); m.cool = Math.min(m.cool, .5); m.soft = Math.min(m.soft, 1.5);
  }

  get unseen() { return this.hideT > G.time || this.asT > G.time; }   // invisible or disguised

  // ---------- name tag ----------
  makeTag() {
    const c = this.tc = document.createElement('canvas'); c.width = 384; c.height = 144; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    this.tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false, toneMapped: false })); this.tag.renderOrder = 20; G.render.scene.add(this.tag); this.drawTag();
  }
  drawTag() {
    const x = this.tc.getContext('2d'); x.clearRect(0, 0, 384, 144); x.textAlign = 'center';
    if (this.say) {
      x.font = '600 26px "Segoe UI",system-ui,sans-serif'; let s = this.say; while (x.measureText(s).width > 340) s = s.slice(0, -2); if (s !== this.say) s += '…';
      const w = x.measureText(s).width + 28; x.fillStyle = 'rgba(250,250,248,.95)'; x.beginPath(); x.roundRect(192 - w / 2, 6, w, 42, 8); x.fill(); x.beginPath(); x.moveTo(184, 47); x.lineTo(200, 47); x.lineTo(192, 58); x.fill(); x.fillStyle = '#1b1d20'; x.fillText(s, 192, 36);
    }
    x.font = '700 30px "Segoe UI",system-ui,sans-serif'; x.lineWidth = 6; x.strokeStyle = 'rgba(14,16,19,.85)'; x.lineJoin = 'round'; x.strokeText(this.name, 192, 94); x.fillStyle = this.kind === 'bot' ? '#d7dbe0' : '#ffffff'; x.fillText(this.name, 192, 94);
    x.fillStyle = 'rgba(14,16,19,.8)'; x.fillRect(112, 106, 160, 12); x.fillStyle = this.hp > 50 ? '#6fd25e' : this.hp > 25 ? '#ffc531' : '#f0442e'; x.fillRect(114, 108, 156 * clamp(this.hp / 100, 0, 1), 8);
    this.tag.material.map.needsUpdate = true; this.tagHp = Math.round(this.hp);
  }
  speak(s) { this.say = s; this.sayT = G.time + 5; this.drawTag(); }

  // ---------- damage ----------
  through(ghost) { return (1 - (ghost ? 0 : (this.mods.armor || 0) * (this.st.rust > G.time ? .4 : 1))) * (this.shieldT > G.time ? .2 : 1); }   // share of damage that gets through
  hurt(d, by, how, fx, ghost) {                                   // by: actor id or null; how: text for the kill feed
    if (!this.sim || this.dead || this.god > G.time || !(d > 0)) return;
    d *= this.through(ghost); this.hp -= d; this.flash = Math.max(this.flash, Math.min(1, d / 6)); this.hurtT = G.time;
    if (by && by !== this.id) { this.lastBy = by; this.lastByT = G.time; } if (how) this.lastHow = how; if (fx) this.affect(fx); G.onHurt?.(this, d, by);
    if (this.hp <= 0) this.die(by && by !== this.id ? by : G.time - (this.lastByT || -99) < 8 ? this.lastBy : null, how || this.lastHow);
  }
  affect(fx) { for (const f of fx.split(' ')) if (f && !this.safe?.[f]) this.suffer(f); }
  suffer(f) {                                             // whatever takes control away cannot be repeated right away
    const s = this.st, t = G.time, once = (k, last, rest) => { if (s[k + 'W'] > t) return false; s[k] = t + last; s[k + 'W'] = t + rest; return true; };
    if (f === 'rust') s.rust = t + 5; else if (f === 'slow') s.slow = t + 2.5; else if (f === 'burn') s.burn = t + 3; else if (f === 'poison') s.poison = t + 5;
    else if (f === 'shock') { if (once('shock', 1.4, 4)) G.sfx('zap', this.pos, .6); } else if (f === 'sticky') once('glue', 1.1, 3.5); else if (f === 'blind') once('blind', 2.2, 6); else if (f === 'dizzy') once('dizzy', 3, 7); else if (f === 'heavy') once('heavy', 2.6, 5);
    else if (f === 'stop') { if (once('stop', 1.2, 5)) { this.dash = this.zip = null; if (!this.rag) { this.vel.set(0, Math.min(0, this.vel.y), 0); this.body.setLinvel(this.vel, true); this.pre = null; } } }
    else if (f === 'dance') { if (once('dance', 2.4, 8)) { this.emote = [2, 3, 4, 6, 14][Math.random() * 5 | 0]; this.emT = 0; this.dash = null; } }
    else if (f === 'float') { if (once('float', 2.2, 7)) { this.jumpT = t + .3; this.grounded = false; } } else if (f === 'lift') { if (once('lift', .1, 3)) this.knock(0, 16, 0, 1.4); }
    else if (f === 'slip') { if (once('slip', .1, 3.5)) { G.sfx('spring', this.pos, .5); this.flop(1.1); } } else if (f === 'disarm') { if (this.held >= 0 && once('disarm', .1, 6)) G.onDisarm?.(this); }
  }
  knock(x, y, z, rag = 0) {
    if (!this.sim) return; this.noCrash = G.time + .12;
    if (this.rag) { this.rag.push(x, y, z); this.preR = null; this.ragT = Math.max(this.ragT, G.time + rag); return; }
    this.vel.x += x; this.vel.y += y; this.vel.z += z; this.body.setLinvel(this.vel, true); this.pre = null; if (rag) this.flop(rag);
  }
  flop(t, gib) { this.ragT = Math.max(this.ragT, G.time + t); this.emote = 0; this.preR = null; if (this.rag) return; this.rag = new Ragdoll(this, this.vel, gib); this.body.setEnabled(false); }
  rise() {                                                // ragdoll -> standing, blending from the lying pose
    const r = this.rag; if (!r) return; const p = r.b[0].translation(), v = r.b[0].linvel();
    for (let i = 0; i < 11; i++) { this.bp[i].copy(this.wp[i]); this.bq[i].copy(this.wq[i]); }
    r.free(); this.rag = null; this.blend = 1; this.body.setEnabled(true);
    const h = W.ray({ x: p.x, y: p.y + .3, z: p.z }, { x: 0, y: -1, z: 0 }, 1.6), y = h ? Math.max(p.y, h.y + .9) : p.y;
    this.pos.set(p.x, y, p.z); this.body.setTranslation(this.pos, true); if (this.sim) { this.vel.set(v.x, v.y, v.z); this.body.setLinvel(v, true); }
    this.ang.fill(0); this.av.fill(0); this.noCrash = G.time + .25; this.pre = null;
  }
  die(by, how) {
    if (this.dead) return; this.dead = true; this.hp = 0; this.deadT = G.time; this.emote = 0;
    const gib = /explo|bomb|mine/i.test(how || '') && Math.random() < .6; if (this.rag && gib) { this.rag.free(); this.rag = null; }
    this.flop(99, gib); this.deathFx(); G.onDeath?.(this, by, how || 'gravity');
  }
  deathFx() {
    const p = this.pos; G.fx.hit(p.x, p.y, p.z, true, this.color); G.fx.dust(p.x, p.y, p.z, 8, 1.2); G.sfx('death', p); this.deadT = G.time;
    for (let i = 0; i < 22; i++) G.fx.chunk(p.x, p.y + rand(-.5, .8), p.z, rand(-7, 7), rand(2, 10), rand(-7, 7), rand(.07, .17), this.color, 5);
  }
  revive(x, y, z) {
    this.rag?.free(); this.rag = null; this.life = (this.life || 0) + 1; this.body.setEnabled(true); Object.assign(this, { dead: false, hp: 100, energy: 1, st: {}, ragT: 0, blend: 0, slam: false, shieldT: 0, hideT: 0, asT: 0, rageT: 0, dash: null, zip: null, past: [], god: G.time + 2, lastBy: null, lastHow: null });
    this.teleport(x, y, z); this.ang.fill(0); this.av.fill(0);
  }

  // ---------- control, once per physics step ----------
  step(dt) {
    const t = G.time, s = this.st, v = this.vel, held = s.dance > t || s.stop > t, odd = s.dizzy > t ? -1 : 1, I = held || odd < 0 ? { ...this.inp, x: held ? 0 : (this.inp.x || 0) * odd, z: held ? 0 : (this.inp.z || 0) * odd, ...(held && { jump: false, slam: false, sprint: false }) } : this.inp;   // dizzy: left is right
    if (!this.dead) {
      if (s.burn > t) { this.hurt(dt * 8, null, 'fire'); if (Math.random() < .5) G.fx.fire(this.pos.x + rand(-.3, .3), this.pos.y + rand(-.6, .7), this.pos.z + rand(-.3, .3), v.x * .6, 3, v.z * .6, .7); }
      if (s.poison > t) { this.hurt(dt * 5, null, 'poison'); if (Math.random() < .2) G.fx.magic(this.pos.x, this.pos.y, this.pos.z, 1, 0x8be02a, 1); }
      if (s.shock > t && Math.random() < .5) G.fx.sparks(this.pos.x + rand(-.3, .3), this.pos.y + rand(-.5, .7), this.pos.z + rand(-.3, .3), 3, 0xffe84a, 4);
      if (!this.dead && this.hp < 100) this.hp = Math.min(100, this.hp + dt * ((t - (this.hurtT || -99) > 7 ? 4 : 0) + this.mods.regen));
    }
    if (this.rag) { this.ragStep(dt, I); return; }
    const p = this.body.translation(); this.pos.set(p.x, p.y, p.z);
    const was = this.grounded, gh = v.y < 5 && t > this.jumpT ? W.w.castShape({ x: p.x, y: p.y - .4, z: p.z }, ID, { x: 0, y: -1, z: 0 }, FOOT, 0, .34, true, undefined, G_FOOT, this.col) : null;
    this.grounded = !!gh; this.airT = gh ? 0 : this.airT + dt;
    const stuck = s.glue > t || s.heavy > t || s.float > t, slick = s.slick > t, my = Math.hypot(I.x || 0, I.z || 0) > .1;
    const fast = (1 + this.mods.speed) * (s.rush > t ? 1.5 : 1) * (s.slow > t ? .45 : 1) * (s.glue > t ? .22 : s.heavy > t ? .5 : 1);
    let jet = false, boost = false;
    if (I.jump && !this.jHeld) {
      if (this.grounded && !stuck) { v.y = 10.5 * (1 + this.mods.jump); this.jumpT = t + .16; this.grounded = false; this.jetAt = t + .2; G.sfx('jump', p); } else this.jetAt = t;
      this.emote = 0;
    }
    this.jHeld = I.jump;
    if (I.jump && t >= (this.jetAt || 0) && !stuck && !(s.shock > t)) { jet = true; boost = !!I.sprint && this.energy > .02; }
    this.energy = clamp(this.energy + dt * (boost ? -.13 : this.grounded ? .7 : .22), 0, 1);

    if (this.grounded && !jet) {
      const sp = (I.sprint ? 23 : 10) * fast, ac = (slick ? 7 : my ? (I.sprint ? 62 : 95) : 75) * dt, dx = (my ? I.x * sp : 0) - v.x, dz = (my ? I.z * sp : 0) - v.z, d = Math.hypot(dx, dz);
      if (d > 0) { const k = Math.min(1, ac / d); v.x += dx * k; v.z += dz * k; }
      if (my) { this.emote = 0; this.stepD = (this.stepD || 0) + Math.hypot(v.x, v.z) * dt; if (this.stepD > 2.6) { this.stepD = 0; G.sfx('step', p); if (I.sprint) G.fx.dust(p.x, p.y - .8, p.z, 2, .6, 0xbdb8af, 1.5, .5, .7); } }
    } else if (jet) {
      const jp = (1 + this.mods.jet) * (s.slow > t ? .6 : 1), cp = Math.cos(this.pitch), lx = Math.sin(this.yaw) * cp, ly = Math.sin(this.pitch), lz = Math.cos(this.yaw) * cp;
      if (boost) { const A = 78 * jp * dt; v.x += (my ? I.x * .55 + lx * .45 : lx) * A; v.y += (22 + (ly + .12) * 70 * jp) * dt; v.z += (my ? I.z * .55 + lz * .45 : lz) * A; }
      else { v.x += (I.x || 0) * 48 * jp * dt; v.z += (I.z || 0) * 48 * jp * dt; v.y += (v.y < 0 ? 72 : 50) * jp * dt; }
      const max = (boost ? 72 : 34) * Math.sqrt(jp), h = Math.hypot(v.x, v.z), dr = Math.exp(-(boost ? .25 : .5) * dt), top = boost ? max * .85 : 25 * jp;
      v.x *= dr; v.z *= dr; if (h > max) { const k = lerp(1, max / h, 4 * dt); v.x *= k; v.z *= k; }
      if (v.y > top) v.y = lerp(v.y, top, 6 * dt); if (p.y > 140) v.y -= (p.y - 140) * dt * 12;
    } else if (my) {
      const sp = 12 * fast, d = v.x * I.x + v.z * I.z, a = 26 * dt, k = Math.exp(-.12 * dt); if (d < sp) { v.x += I.x * a; v.z += I.z * a; } v.x *= k; v.z *= k;
    }
    const glide = s.glide > t ? -5 : this.mods.glide || T[this.held]?.glide ? -11 : 0; if (glide && !jet && !this.slam && !(s.heavy > t) && v.y < glide) v.y = lerp(v.y, glide, 5 * dt);
    if (s.hover > t || s.float > t) { v.y = lerp(v.y, s.float > t ? 4.5 : 13, 6 * dt); this.slam = false; this.noCrash = t + .1; if (s.float > t) { v.x *= .97; v.z *= .97; } if (Math.random() < .4) G.fx.magic(p.x, p.y - .8, p.z, 1, 0xbfd8ff, 2); } if (s.heavy > t) v.y -= 55 * dt; if (s.stop > t) { v.x *= .7; v.z *= .7; if (v.y > 0) v.y = 0; }
    if (s.dance > t) { if (!this.emote) this.emote = 2; this.danced = true; } else if (this.danced) { this.danced = false; this.emote = 0; }
    if (I.slam && !this.grounded && !this.slam && this.airT > .25) { this.slam = true; v.x *= .35; v.z *= .35; v.y = Math.min(v.y, -34); }
    if (jet) this.slam = false; if (this.slam) v.y -= 75 * dt;
    if (this.slam && this.grounded && !was) { this.slam = false; v.y = 0; G.combat.slam(this, p); this.noCrash = t + .2; }
    if (I.flop && !this.fHeld) this.flop(1.2); this.fHeld = I.flop;
    if (Math.abs(p.x) > HALF) v.x -= Math.sign(p.x) * 130 * dt; if (Math.abs(p.z) > HALF) v.z -= Math.sign(p.z) * 130 * dt;
    if ((Math.abs(p.x) > HALF + 5 || Math.abs(p.z) > HALF + 5) && Math.random() < .3) G.fx.magic(p.x, p.y, p.z, 4, 0xffa040, 4);
    this.jet = jet; this.boost = boost; this.run = this.grounded && !!I.sprint && my; if (this.rag) return;
    this.smash(dt, p, v, CAP, .12); if (this.rag) return;
    this.body.setLinvel(v, true); this.pre = this.pre || V(); this.pre.copy(v);
  }
  ragStep(dt, I) {
    const r = this.rag, b = r.b[0], p = b.translation(), v = b.linvel(); this.pos.set(p.x, p.y, p.z); this.vel.set(v.x, v.y, v.z); r.tone(dt, !this.dead);
    if (this.sim) {
      this.grounded = this.jet = this.boost = false; if (this.dead) return;
      // limp, but the jetpack still works: steer yourself around like a rag on a rocket
      const t = r.b[1];
      if (I.jump) { this.jet = true; const u = t.linvel(); t.setLinvel({ x: u.x + (I.x || 0) * 150 * dt, y: u.y + 160 * dt, z: u.z + (I.z || 0) * 150 * dt }, true); }
      else if (I.x || I.z) { const w = t.angvel(); t.setAngvel({ x: w.x + (I.z || 0) * 60 * dt, y: w.y, z: w.z - (I.x || 0) * 60 * dt }, true); }
      const sp = hyp(v.x, v.y, v.z), pr = this.preR;
      if (sp > 13) { const o = { x: v.x, y: v.y, z: v.z }; if (this.smash(dt, p, o, FOOT, 0) && this.rag) { r.push(o.x - v.x, o.y - v.y, o.z - v.z); this.preR = null; } if (this.dead) return; }
      if (pr && this.preR) { const d = hyp(v.x - pr.x, v.y - pr.y, v.z - pr.z); if (d > 12 && G.time > (this.noCrash || 0)) { this.noCrash = G.time + .25; G.sfx('crash', p, .7); G.fx.dust(p.x, p.y, p.z, 5, .9); this.hurt((d - 12) * .7, null, 'a hard landing'); if (this.dead) return; } }
      this.preR = { x: v.x, y: v.y, z: v.z };
      if (!I.flop && G.time > this.ragT && (sp < 5 || G.time > this.ragT + 3.5)) { this.rise(); this.preR = null; }
    } else if (!r.gib) {                                  // remote ragdoll: local physics, gently pulled to where it really is
      const n = this.net.p, u = this.net.v; b.setLinvel({ x: v.x + ((n.x - p.x) * 5 + u.x - v.x) * .12, y: v.y + ((n.y - p.y) * 5 + u.y - v.y) * .12, z: v.z + ((n.z - p.z) * 5 + u.z - v.z) * .12 }, true);
      if (hyp(n.x - p.x, n.y - p.y, n.z - p.z) > 12) for (const o of r.b) { const t = o.translation(); o.setTranslation({ x: t.x + n.x - p.x, y: t.y + n.y - p.y, z: t.z + n.z - p.z }, true); }
    }
  }
  // Fast movers do not stop at walls. They go through, if the wall is weak enough.
  smash(dt, p, v, shape, up) {
    let hit = false;
    for (let i = 0; i < 3; i++) {
      const sp = hyp(v.x, v.y, v.z); if (sp < 13) break;
      const h = W.w.castShape({ x: p.x, y: p.y + up, z: p.z }, ID, v, shape, 0, dt * 1.7, true, undefined, GR.qStatic), pc = h && W.ref.get(h.collider.handle); if (!pc?.id && pc?.id !== 0) break;
      const n = h.normal1, vn = -(v.x * n.x + v.y * n.y + v.z * n.z); if (vn < 12 || T[pc.t].rub || (this.hitP === pc && this.hitPT > G.time)) break; this.hitP = pc; this.hitPT = G.time + .2;   // one crash, one blow
      const dmg = vn * vn * .36 * (1 + this.mods.ram) * (this.slam ? 1.6 : 1), hp = pc.hp, broke = W.hurt(pc, dmg, [r2(v.x / sp), r2(v.y / sp), r2(v.z / sp)], this.pid);
      G.fx.hit(h.witness1.x, h.witness1.y, h.witness1.z, true, T[pc.t].col); if (!broke) break;
      hit = true; const c = clamp(hp / dmg, .05, 1), k = 1 - .42 * c; v.x *= k; v.y *= k; v.z *= k; this.noCrash = G.time + .1;
      this.hurt(1 + 7 * c * (1 - Math.min(.8, this.mods.ram)), null, 'a wall'); if (this.dead) break;
      if (!this.rag && Math.random() < c * .5) { this.vel.set(v.x, v.y, v.z); this.flop(.9); break; }
    }
    return hit;
  }
  after() {                                               // after the world stepped: did we hit something?
    if (this.rag) return; const p = this.body.translation(), v = this.body.linvel(); this.pos.set(p.x, p.y, p.z); this.vel.set(v.x, v.y, v.z);
    if (p.y < -3) return this.teleport(p.x, 3, p.z); if (!this.pre || this.dead) return;
    const b = this.pre, d = hyp(v.x - b.x, v.y - b.y, v.z - b.z); if (d < 13 || G.time < (this.noCrash || 0) || (this.slam && b.y < -25)) return;
    const flat = Math.hypot(v.x - b.x, v.z - b.z), ground = flat < 8, safe = (ground ? 27 : 15) + this.mods.soft * (ground ? 60 : 8); this.noCrash = G.time + .2; G.sfx('crash', p, clamp(d / 30, .3, 1)); G.fx.dust(p.x, p.y - (ground ? .8 : 0), p.z, d * .5, 1.1); if (d < safe) return;
    G.fx.hit(p.x, p.y, p.z, true, this.color); G.shake(p, d / 30); this.hurt((d - safe) * 1.05 + 2, null, ground ? 'the ground' : 'a wall');
    if (!this.dead && d > safe + 2) { this.vel.set(lerp(v.x, b.x, .12), v.y + 3, lerp(v.z, b.z, .12)); this.flop(clamp(d / 24, .8, 2.4)); }
  }

  // ---------- remote state ----------
  pack() {
    const p = this.pos, v = this.vel, f = (this.grounded ? 1 : 0) | (this.jet ? 2 : 0) | (this.boost ? 4 : 0) | (this.rag ? 8 : 0) | (this.dead ? 16 : 0) | (this.run ? 32 : 0) | (this.slam ? 64 : 0);
    return [this.id, r2(p.x), r2(p.y), r2(p.z), r2(v.x), r2(v.y), r2(v.z), r2(this.yaw), r2(this.pitch), f, Math.ceil(this.hp), this.held, this.emote, this.swn & 255, this.life || 0];
  }
  unpack(s) {
    if (this.sim) return; for (let i = 1; i < 14; i++) if (typeof s[i] !== 'number' || !isFinite(s[i])) return;
    const n = this.net, f = s[9]; if (hyp(n.p.x - s[1], n.p.y - s[2], n.p.z - s[3]) > 25) { this.pos.set(s[1], s[2], s[3]); this.body.setTranslation(this.pos, true); }
    n.p.set(s[1], s[2], s[3]); n.v.set(s[4], s[5], s[6]); this.yawT = s[7]; this.pitch = s[8]; if (s[10] < this.hp - 3) this.flash = 1; this.hp = s[10]; this.held = T[s[11]] ? s[11] : -1;
    if (s[12] !== this.emote) { this.emote = s[12]; this.emT = 0; } if (s[13] !== this.swn) { this.swn = s[13]; this.swing = 1; if (!(G.time - this.hideAt < .6)) this.hideT = this.asT = 0; if (styleOf(T[this.held]).shoot) { const c = Math.cos(s[8]); G.combat.shoot(this, { x: Math.sin(s[7]) * c, y: Math.sin(s[8]), z: Math.cos(s[7]) * c }); } else G.sfx('swing', this.pos); }
    this.grounded = !!(f & 1); this.jet = !!(f & 2); this.boost = !!(f & 4); this.run = !!(f & 32); this.slam = !!(f & 64);
    const dead = !!(f & 16); if (dead && !this.dead) this.deathFx(); this.dead = dead;
    if (f & 8 && !this.rag) { this.rag = new Ragdoll(this, n.v); this.body.setEnabled(false); } else if (!(f & 8) && this.rag) { this.rise(); this.pos.copy(n.p); }
  }
  netStep(dt) {
    const n = this.net; n.p.addScaledVector(n.v, dt); if (n.p.y < .85 && n.v.y < 0) n.p.y = .85; if (this.rag) return this.ragStep(dt, this.inp);
    this.vel.lerp(n.v, .25); const k = 1 - Math.exp(-14 * dt); this.pos.lerp(n.p, k); if (this.yawT !== undefined) this.yaw += angDiff(this.yaw, this.yawT) * k; this.body.setNextKinematicTranslation(this.pos);
  }

  // ---------- animation ----------
  pose(dt) {
    const g = this.tg, v = this.vel, t = G.time, A = (i, x, y = 0, z = 0) => { g[i * 3] = x; g[i * 3 + 1] = y; g[i * 3 + 2] = z; };
    const fs = Math.sin(this.yaw), fc = Math.cos(this.yaw), fwd = v.x * fs + v.z * fc, side = v.x * fc - v.z * fs, h = Math.hypot(v.x, v.z), sp = hyp(v.x, v.y, v.z);
    g.fill(0); let lean = 0, roll = 0, bob = 0, K = 190, D = 19; this.spin = 0;
    if (this.emote && EMOTES[this.emote]) {
      this.emT += dt; const o = { lean: 0, roll: 0, bob: 0, spin: 0 }; EMOTES[this.emote].f(this.emT, A, o); lean = this.lean = o.lean; roll = this.roll = o.roll; bob = o.bob; this.spin = o.spin; K = 320; D = 26;
    } else {
      if (this.grounded && !this.jet) {
        if (h > .6) {                                     // run
          const am = clamp(h / 9, .25, 1.25); this.phase += dt * clamp(5 + h * .62, 5, 19) * (fwd < -.5 ? -1 : 1); const s = Math.sin(this.phase), c = Math.cos(this.phase);
          lean = clamp(fwd * .022, -.2, .5); roll = clamp(-side * .012, -.2, .2); bob = Math.abs(c) * .07 * am - .03;
          A(7, -s * am - .15, 0, .03); A(8, .18 + 1.35 * am * Math.max(0, c)); A(9, s * am - .15, 0, -.03); A(10, .18 + 1.35 * am * Math.max(0, -c));
          A(3, s * am * .95, 0, .12); A(4, -.5 - am * .8); A(5, -s * am * .95, 0, -.12); A(6, -.5 - am * .8); A(1, .05, s * .16 * am, 0); K = 420; D = 30;
        } else {                                          // idle
          const b = Math.sin(t * 2 + this.phase); A(1, .02 + b * .015); A(3, 0, 0, .1 + b * .02); A(5, 0, 0, -.1 - b * .02); A(4, -.16); A(6, -.16); A(7, -.04, 0, .05); A(9, -.04, 0, -.05); A(8, .08); A(10, .08); bob = b * .006 - .01;
        }
      } else {
        const fl = Math.sin(t * 17 + this.phase) * .1, f2 = Math.cos(t * 14.3 + this.phase) * .1, w = clamp(sp / 45, 0, 1); K = 120; D = 12;
        if (this.slam) { A(7, -1.5, 0, .1); A(8, 1.9); A(9, -1.2, 0, -.1); A(10, 1.9); A(3, -2.9, 0, .2); A(5, -2.9, 0, -.2); lean = .25; }
        else if (this.jet || sp > 26) {                   // hover -> superman
          const el = Math.atan2(v.y, Math.max(.1, h)), b = clamp((h - 12) / 22, 0, 1); lean = this.boost || h > 26 ? clamp(1.45 - el, .2, 2.4) * clamp(h / 24, 0, 1) : clamp(fwd * .03, -.5, .9); roll = clamp(-side * .035, -.8, .8);
          A(7, lerp(.15, .12, b) + fl * w, 0, .08); A(8, lerp(.6, .12, b) + f2 * w); A(9, lerp(-.15, .05, b) - fl * w, 0, -.08); A(10, lerp(.9, .2, b) - f2 * w);
          A(3, lerp(-.25, .5, b) + f2 * w, 0, lerp(.6, .28, b)); A(4, lerp(-.7, -.1, b)); A(5, lerp(-.25, this.boost ? -2.9 : .5, b) - fl * w, 0, -lerp(.6, .18, b)); A(6, lerp(-.7, -.08, b));
        } else {                                          // falling: flail
          A(3, -1 + fl * 4 * w, 0, 1.5 + f2 * 3); A(5, -1 - fl * 4 * w, 0, -1.5 + fl * 3); A(4, -.5 + fl * 2); A(6, -.5 + f2 * 2); A(7, -.5 + fl * 3 * w, 0, .15); A(8, .8); A(9, .1 + f2 * 3 * w, 0, -.15); A(10, .9); lean = clamp(fwd * .015, -.3, .4);
        }
      }
      const ho = styleOf(T[this.held]);
      if (this.held >= 0 && !this.boost) { A(5, -.75, 0, -.12); A(6, -.75); if (ho.shoot) { const up = -1.5 - this.pitch - lean; A(5, up, 0, ho.hold ? -.1 : .08); A(6, -.06); if (!ho.hold) { A(3, up + .15, 0, -.5); A(4, -.35); } } }
      if (this.rideT > t) { A(7, -1.35, 0, .3); A(8, 1.5); A(9, -1.35, 0, -.3); A(10, 1.5); A(3, -1.1, 0, -.1); A(4, -.4); A(5, -1.1, 0, .1); A(6, -.4); lean = .15; roll = 0; }
      g[6] += clamp(-this.pitch * .7 - lean * .75, -1, .7);
      if (this.swing > 0) {
        const st = styleOf(T[this.held]), jab = st === STYLE.jab; this.swing = Math.max(0, this.swing - dt * (jab ? 4.6 : st === STYLE.smash ? 2.7 : 3.4)); const k = 1 - this.swing, back = Math.min(1, k / .25), go = clamp((k - .25) / .25, 0, 1);
        const arm = (x, e, tw) => { A(5, x, 0, -.1); A(6, e); this.ang[15] = x; this.ang[18] = e; this.ang[4] = tw; this.av[15] = this.av[18] = this.av[4] = 0; };
        if (st === STYLE.slash || st === STYLE.bash || st === STYLE.lash) arm(-1.35, -.25, lerp(-1.25 * back, 1.1, go) * (k > .7 ? (1 - k) / .3 : 1));   // sweep from side to side
        else if (st === STYLE.stab) arm(lerp(.9 * back, -.75, go), lerp(-.8 * back, .55, go), lerp(-.6 * back, .7, go));
        else if (st.shoot) { this.ang[15] -= this.swing > .8 ? dt * 9 : 0; }   // recoil
        else if (st === STYLE.saw) arm(-1.45 + Math.sin(t * 70) * .05, -.15, Math.sin(t * 9) * .25);
        else if (jab) arm(lerp(-.3, -1.5, go), lerp(-1.9 * back, -.05, go), lerp(-.45 * back, .65, go));
        else { const u = k < .3 ? lerp(-.8, -2.9, k / .3) : lerp(-2.9, -.1, Math.min(1, (k - .3) / .28));
          A(5, u, 0, -.1); this.ang[15] = u; this.av[15] = 0; A(6, k < .3 ? -1.1 : -.1); this.ang[4] = k < .3 ? -.5 * k / .3 : lerp(-.5, .6, Math.min(1, (k - .3) / .3)); }
      }
    }
    if (this.spinT > G.time) { const k = 1 - (this.spinT - G.time) / .5; this.spin = -k * (2 - k) * Math.PI * 4; A(5, -.2, 0, -1.5); A(6, 0); A(3, -.2, 0, 1.5); }
    // floppy springs: limbs lag behind acceleration
    const ax = dt ? clamp((v.x - this.lastV.x) / dt, -160, 160) : 0, az = dt ? clamp((v.z - this.lastV.z) / dt, -160, 160) : 0, af = (ax * fs + az * fc) * .16, as = (ax * fc - az * fs) * .16; this.lastV.copy(v);
    const n = dt > .02 ? 3 : 2, h2 = Math.min(dt, .05) / n;
    for (let s = 0; s < n; s++) for (let i = 3; i < 33; i++) { const x = i % 3, kick = i > 8 ? (x === 0 ? af : x === 2 ? -as : 0) : 0; this.av[i] += ((g[i] - this.ang[i]) * K - this.av[i] * D + kick) * h2; this.ang[i] = clamp(this.ang[i] + this.av[i] * h2, -4, 4); }
    if (!this.emote) { this.lean = lerp(this.lean, lean, 1 - Math.exp(-9 * dt)); this.roll = lerp(this.roll, roll, 1 - Math.exp(-8 * dt)); } this.bob = bob; this.fk();
  }
  fk() {
    this.wq[0].setFromEuler(e1.set(this.lean, this.yaw + (this.spin || 0), this.roll, 'YXZ')); this.wp[0].copy(this.pos); this.wp[0].y += .08 + (this.bob || 0);
    for (let i = 1; i < 11; i++) {
      const p = PARTS[i], a = i * 3; this.wq[i].copy(this.wq[p.p]).multiply(q1.setFromEuler(e1.set(this.ang[a], this.ang[a + 1], this.ang[a + 2], 'XYZ')));
      this.wp[i].copy(p.jv).applyQuaternion(this.wq[p.p]).add(this.wp[p.p]).add(a1.copy(p.ov).applyQuaternion(this.wq[i]));
    }
  }
  draw(dt, f) {
    const p = this.pos, fp = this === G.me && G.player.fpv, box = this.asT > G.time && !this.dead;
    if (this.rag) this.rag.b.forEach((b, i) => { const t = b.translation(), q = b.rotation(); this.wp[i].set(t.x, t.y, t.z); this.wq[i].set(q.x, q.y, q.z, q.w); });
    else { this.pose(dt); if (this.blend > 0) { this.blend = Math.max(0, this.blend - dt * 2.2); const k = this.blend * this.blend * (3 - 2 * this.blend); for (let i = 0; i < 11; i++) { this.wp[i].lerp(this.bp[i], k); this.wq[i].slerp(this.bq[i], k); } } }
    const d = hyp(p.x - f.x, p.y - f.y, p.z - f.z), tg = this.tag, gone = this.hideT > G.time && !this.dead; tg.visible = this !== G.me && d < 130 && !this.dead && !this.idle && !gone && !box;
    if (tg.visible) { if (Math.abs(this.hp - this.tagHp) > 2) this.drawTag(); const s = clamp(d * .085, 1.5, 7); tg.scale.set(s, s * .375, 1); tg.position.set(p.x, this.wp[2].y + .42 + s * .16, p.z); tg.material.opacity = clamp((130 - d) / 40, 0, 1); }
    if (this.say && G.time > this.sayT) { this.say = null; this.drawTag(); }
    if (this.idle || d > 320 || used >= MAXA) return; if (gone && this !== G.me) { if (Math.random() < .12) G.fx.magic(p.x, p.y, p.z, 1, 0xcfe8ff, .6); return; }
    if (box) { const g = GEO[T[this.asTy].g], k = 1.25 / Math.max(g.half.x, g.half.y, g.half.z) / 2 * 1.2; G.render.draw(T[this.asTy].g, m4.compose(a1.set(p.x, p.y - .85 + g.half.y * k + Math.abs(Math.sin(this.phase)) * .05, p.z), q1.setFromEuler(e1.set(0, this.yaw, 0)), a3.setScalar(k)), this.asTy); return; }
    this.flash = Math.max(0, this.flash - dt * 4); col.set(this.color); if (this.st.slow > G.time) col.lerp(dark.set(0x8fdcff), .6); if (gone) col.lerp(dark.set(0x7fe8ff), .8); if (this.flash) col.lerp(dark.set(0xff2a14), this.flash * .75); dark.copy(col).multiplyScalar(.55);
    paint(this.wp, this.wq, fp);
    if (this.sim && this.god > G.time && Math.random() < .3) G.fx.magic(p.x, p.y, p.z, 1, 0xfff0c0, 1);
    if (this.shieldT > G.time && d < 150) { if (!(this.shRing > G.time)) { this.shRing = G.time + .16; G.fx.ring(p.x, p.y, p.z, 1.9, 0x8fe8ff, .35, rand(-1, 1), rand(-1, 1), rand(-1, 1)); } }
    if (this.trailT > G.time && d < 150 && !fp) for (let i = 0; i < 3; i++) G.fx.fire(p.x + rand(-.3, .3), p.y + rand(-.7, .8), p.z + rand(-.3, .3), this.vel.x * .2, 0, this.vel.z * .2, .7, this.trailC, .35, 1.8);
    if (d < 150 && !gone) { if (this.held >= 0 && !this.dead && !fp) this.drawHeld(); drawWorn(this, fp); } if (this.rageT > G.time && !fp && Math.random() < .5) G.fx.fire(p.x + rand(-.3, .3), p.y + rand(-.2, .9), p.z + rand(-.3, .3), 0, 3, 0, .5, 0xff3a1c, .4, 1.8);
    if (this.jet && !this.dead) {
      a3.set(0, -1, 0).applyQuaternion(this.wq[1]); if (this.boost) { const s = hyp(this.vel.x, this.vel.y, this.vel.z) || 1; a3.lerp(a2.copy(this.vel).multiplyScalar(-1 / s), .5).normalize(); }
      for (const n of NOZ) { a1.copy(n).applyQuaternion(this.wq[1]).add(this.wp[1]); G.fx.jet(a1, a3, this.vel, this.boost, dt); }
    }
    if (!this.rag && d < 120 && hyp(this.vel.x, this.vel.y, this.vel.z) > 38) G.fx.streak(p, this.vel);
  }
  drawHeld() {
    const i = this.held, t = T[i], g = GEO[t.g], s = itemScale(t) * (t.k === 'item' ? 1 : .8), st = styleOf(t);
    if (this.rideT > G.time) { const b = t.g === 'broom'; q1.setFromEuler(e1.set(b ? Math.PI / 2 : 0, this.yaw, 0, 'YXZ')); G.render.draw(t.g, m4.compose(a2.set(0, b ? 0 : -.1, b ? .15 : 0).applyQuaternion(q2.setFromEuler(e1.set(0, this.yaw, 0))).add(a1.set(this.pos.x, this.pos.y - .32, this.pos.z)), q1, a3.setScalar(b ? 1.2 : 1.7)), i); return; }   // sitting on it
    a1.set(0, -.2, 0).applyQuaternion(this.wq[6]).add(this.wp[6]);
    if (st.shoot && !st.hold) { const q = q1.copy(this.wq[6]).multiply(QZ); a2.set(g.c.x, g.c.y - .02, g.c.z + .16).applyQuaternion(q).add(a1); G.render.draw(t.g, m4.compose(a2, q, ONE), i); return; }   // guns point where the arm points
    const q = q1.copy(this.wq[6]).multiply(QX); a2.set(0, st.hold ? .05 : t.cat === 'weapon' ? g.half.y - .12 : g.half.y * (t.k === 'item' ? 1 : .1) * s + .08, 0).applyQuaternion(q).add(a1); G.render.draw(t.g, m4.compose(a2, q, a3.setScalar(s)), i);
  }
}
function paint(wp, wq, fp) {                                // one person out of boxes, in the colours col and dark
  let o = used++ * PER; if (fp) veiled = HIDDEN;
  for (const { k, i, e } of ALL) { if (e) { a1.copy(e[2]).applyQuaternion(wq[k]).add(wp[k]); m4.compose(a1, wq[k], e[1]); mesh.setColorAt(o, e[3] || dark); } else { m4.compose(wp[i], wq[i], PARTS[i].sv); mesh.setColorAt(o, col); } mesh.setMatrixAt(o++, m4); }
}
function drawWorn({ worn, wp, wq }, fp) {
  for (const i of worn) {
    const t = T[i], w = t?.wear; if (!w || (fp && w.slot !== 'feet')) continue; const g = GEO[t.g], k = w.slot === 'head' || w.slot === 'face' ? 2 : 1;
    if (w.slot === 'feet') { for (const k of [8, 10]) { a1.set(0, -.15, .02).applyQuaternion(wq[k]).add(wp[k]); G.render.draw(t.g, m4.compose(a1, wq[k], ONE), i); } continue; }
    if (w.slot === 'hands') { for (const k of [4, 6]) { a1.set(0, -.17, 0).applyQuaternion(wq[k]).add(wp[k]); q1.copy(wq[k]).multiply(QZ); G.render.draw(t.g, m4.compose(a1, q1, ONE), i); } continue; }
    if (w.slot === 'head') a1.set(0, .18 + g.half.y + w.y, 0); else if (w.slot === 'face') a1.set(0, .04, .2); else if (w.slot === 'back') a1.set(0, w.y + .05, -.34); else a1.set(0, .01, 0);
    a1.applyQuaternion(wq[k]).add(wp[k]); q1.copy(wq[k]); if (w.flip) q1.multiply(q2.setFromEuler(e1.set(Math.PI, 0, 0))); G.render.draw(t.g, m4.compose(a1, q1, ONE), i);
  }
}
export const drawDecoys = () => { for (const d of G.combat.decoys) if (used < MAXA - 1) { col.set(d.color); dark.copy(col).multiplyScalar(.55); paint(d.wp, d.wq); drawWorn(d); } };
export const beginDraw = () => { used = veiled = 0; };
export const endDraw = () => { mesh.count = used * PER - veiled; mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true; };
export const makeActor = o => { const a = new Actor(o); G.actors.set(a.id, a); a.refit(); return a; };
export const dropActor = id => { const a = G.actors.get(id); if (a) { a.free(); G.actors.delete(id); } };
G.nameOf = id => { for (const a of G.actors.values()) if (a.id === id || a.pid === id) return a.name; return 'Someone'; };
