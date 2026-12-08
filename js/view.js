// First person: my own hands and what they hold. Everything is placed in front of the camera (x right, y up, -z ahead)
// and then shrunk towards it, which looks the same but keeps long things from poking into walls.
import * as THREE from '../lib/three.js';
import { G, clamp, lerp, angDiff } from './g.js';
import { T, GEO } from './catalog.js';
import { itemScale } from './world.js';
import { STYLE, styleOf } from './moves.js';

const SHRINK = .4, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), ONE = V(1, 1, 1), AHEAD = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)), GLOVE = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
const base = new THREE.Matrix4(), hand = new THREE.Matrix4(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = V(), w = V(), col = new THREE.Color(), dark = new THREE.Color();
let arms, n = 0, sx = 0, sy = 0, lastYaw = 0, lastPitch = 0, step = 0, dimT = 0, dim = 1, want = 1, low = 0;

export function initView() {
  arms = new THREE.InstancedMesh(new THREE.RoundedBoxGeometry(1, 1, 1, 2, .07), new THREE.MeshStandardMaterial({ roughness: .48, metalness: .04 }), 8);
  arms.frustumCulled = false; arms.setColorAt(0, col); arms.count = 0; G.render.scene.add(arms);
}
const box = (x, y, z, a, b, c, k) => { m.makeScale(a, b, c).setPosition(x, y, z).premultiply(hand); arms.setMatrixAt(n, m); arms.setColorAt(n++, k); };
// one arm: where the fist is, and how it is turned
function arm(x, y, z, rx, ry, rz, glove) {
  hand.compose(v.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, 'YXZ')), ONE).premultiply(base);
  box(0, 0, .62, .14, .15, 1.1, col); if (glove === undefined) box(0, 0, 0, .165, .16, .18, dark); else G.render.drawView(T[glove].g, m.compose(v.set(0, 0, -.02), GLOVE, ONE).premultiply(hand), glove);
}
const part = (a, b, k) => clamp((k - a) / (b - a), 0, 1), ease = k => k * k * (3 - 2 * k);

G.view = dt => {
  const a = G.me, P = G.player; n = 0; G.fpHand = null; if (!a || !P.fpv || a.rag || a.dead) { if (arms) { arms.count = 0; arms.visible = false; } return; }
  const cam = G.render.cam, t = T[a.held], st = styleOf(t), sp = Math.hypot(a.vel.x, a.vel.z), k = 1 - a.swing, on = a.swing > 0, gun = st.shoot && !st.hold, glove = P.wornAt('hands'); cam.updateMatrixWorld();
  // light: full in the sun, less in the shade
  if ((dimT -= dt) < 0) { dimT = .12; want = G.world.ray(cam.position, G.render.sunDir, 90) ? .36 : .72; } dim = lerp(dim, want, 1 - Math.exp(-6 * dt)); G.render.uniforms.uDim.value = dim;
  col.set(a.color); if (a.st.slow > G.time) col.lerp(dark.set(0x8fdcff), .6); if (a.unseen) col.lerp(dark.set(0x7fe8ff), .8); if (a.flash) col.lerp(dark.set(0xff2a14), a.flash * .5); col.multiplyScalar(dim); dark.copy(col).multiplyScalar(.3);
  // hands lag behind when I look around, and bob when I run
  const s = 1 - Math.exp(-12 * dt); sx = lerp(sx, clamp(angDiff(lastYaw, P.yaw) / (dt || 1) * .012, -.12, .12), s); sy = lerp(sy, clamp((lastPitch - P.pitch) / (dt || 1) * .012 - a.vel.y * .003, -.12, .14), s); lastYaw = P.yaw; lastPitch = P.pitch;
  if (a.grounded) step += dt * clamp(5 + sp * .5, 5, 15); const run = a.grounded ? clamp(sp / 12, 0, 1) : 0, bx = Math.cos(step) * .03 * run, by = -Math.abs(Math.sin(step)) * .045 * run + Math.sin(G.time * 2) * .006; low = lerp(low, a.boost ? .16 : a.run ? .06 : 0, 1 - Math.exp(-8 * dt));
  base.copy(cam.matrixWorld).multiply(m.makeScale(SHRINK, SHRINK, SHRINK)); base.multiply(m.makeTranslation(sx + bx, sy + by - low, 0));
  let x = .4, y = -.4, z = -.82, rx = .12, ry = .12, rz = 0, tilt = -.3, roll = 0;   // tilt: how far the item leans ahead
  const back = ease(part(0, .22, k)), go = ease(part(.22, .5, k)), end = ease(part(.6, 1, k)), mix = (a0, a1, a2) => lerp(lerp(lerp(a0, a1, back), a2, go), a0, end);
  if (!t) {                                                 // bare hands: left, right, left, right
    const hit = on ? Math.sin(Math.min(1, k * 1.9) * Math.PI) : 0, left = a.swn & 1, f = (side, h) => arm(side * lerp(.42, .1, h), lerp(-.42, -.2, h), lerp(-.8, -1.5, h), .25 - h * .15, side * lerp(.22, .12, h), side * -.15, glove); f(1, left ? 0 : hit); f(-1, left ? hit : 0);
  } else {
    const g = GEO[t.g], k1 = itemScale(t) * (t.k === 'item' ? 1 : .8), big = Math.max(g.half.x, g.half.y, g.half.z) * k1;
    if (t.cat === 'weapon') tilt -= clamp(g.half.y * k1 - .35, 0, .8) * .9;   // long ones lean ahead, so I see their tip
    if (gun) { x = .3; y = -.32; z = -.72; rx = ry = 0; const kick = on ? Math.max(0, a.swing - .55) / .45 : 0; z += kick * .16; y += kick * .03; rx += kick * .2; }
    else if (st.hold) { x = .36; y = -.26; z = -.95; tilt = -.05; rx = 0; const kick = on ? a.swing * a.swing : 0; z -= kick * .16; tilt -= kick * .5; }
    else if (on) {
      if (st === STYLE.stab) { z = mix(z, -.5, -1.5); tilt = mix(tilt, -1.3, -1.5); x = mix(x, .42, .14); y = mix(y, -.36, -.26); }
      else if (st === STYLE.smash) { y = mix(y, .05, -.5); z = mix(z, -.7, -1.05); tilt = mix(tilt, .6, -1.75); x = mix(x, .34, .14); }
      else if (st === STYLE.jab) { z = mix(z, -.65, -1.35); tilt = mix(tilt, 0, -1.2); x = mix(x, .45, .1); y = mix(y, -.38, -.22); }
      else if (st === STYLE.saw) { z = -1 + Math.sin(G.time * 70) * .02; tilt = -1.35; x = .2 + Math.sin(G.time * 9) * .08; y = -.3 + Math.sin(G.time * 63) * .015; }
      else { x = mix(x, .75, -.45); y = mix(y, -.2, -.36); z = mix(z, -.75, -1.05); tilt = mix(tilt, -.5, -1.25); roll = mix(0, -.9, 1.25); ry = mix(ry, -.4, .7); }   // sweep from right to left
    }
    if (st === STYLE.saw && !on) tilt = -1.1; arm(x, y, z, rx, ry, rz, glove);
    if (gun) { q.copy(AHEAD); v.set(g.c.x, g.c.y - .02, g.c.z + .16).applyQuaternion(q); v.z -= Math.max(0, g.half.y - .5) * .9;   // the back end of a long gun stays away from my face
      w.setScalar(1); }
    else { q.setFromEuler(e.set(tilt, t.cat === 'weapon' || t.cat === 'shape' ? 0 : .35, roll, 'ZXY')); const size = k1 * (t.cat === 'weapon' ? 1 : Math.min(1, .34 / big)); v.set(0, st.hold ? .05 : t.cat === 'weapon' ? g.half.y - .12 : g.half.y * size + .07, 0).applyQuaternion(q); w.setScalar(size); }
    G.render.drawView(t.g, m.compose(v, q, w).premultiply(hand), a.held);
    if (gun && big > .42) arm(-.1, y - .02, z - .42, .15, -.55, .2, glove);   // long guns need both hands
  }
  if (P.ate > G.time) { const i = P.ateT, f = 1 - (P.ate - G.time) / .4; G.render.drawView(T[i].g, m.compose(v.set(.12 * (1 - f), lerp(-.35, -.16, f), -.75), q.setFromEuler(e.set(.5 * f, .4, 0)), w.setScalar(.8 * (1 - f * .6))).premultiply(base), i); }
  G.fpHand = v.set(x, y, z).applyMatrix4(base).clone();
  arms.visible = n > 0; arms.count = n; arms.instanceMatrix.needsUpdate = true; arms.instanceColor.needsUpdate = true;
};
