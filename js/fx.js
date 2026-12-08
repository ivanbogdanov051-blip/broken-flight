// Effects. Particles are stateless: the GPU computes every position from birth data, so thousands cost almost nothing.
import * as THREE from '../lib/three.js';
import { G, rand, clamp, hyp } from './g.js';
import { T, GEO, geoOf } from './catalog.js';
import { centreY } from './world.js';

const FX = G.fx = {};
const C = new THREE.Color();
class Particles {
  constructor(n, additive) {
    this.n = n; this.i = 0; this.lo = n; this.hi = 0; const g = new THREE.BufferGeometry(); this.at = {};
    for (const [k, s] of [['position', 3], ['vel', 3], ['tint', 4], ['life', 4], ['misc', 4]]) { const a = this.at[k] = new THREE.BufferAttribute(new Float32Array(n * s), s); a.usage = THREE.DynamicDrawUsage; g.setAttribute(k, a); }
    this.at.life.array.fill(-999);
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { t: { value: 0 }, h: { value: 800 }, light: { value: new THREE.Color(1, 1, 1) }, fogF: { value: 300 } },
      vertexShader: `attribute vec3 vel; attribute vec4 tint,life,misc; uniform float t,h; varying vec4 c; varying float kind,rot,k;
        void main(){ float a=t-life.x; k=a/life.y; if(k<0.||k>=1.){ gl_Position=vec4(2.,2.,2.,1.); gl_PointSize=0.; return; }
          float d=max(misc.y,.01); vec3 p=position+vel*(1.-exp(-d*a))/d; p.y+=-.5*misc.x*a*a/(1.+d*a*.5);
          if(misc.w<.5||misc.w>1.5){ float s=position.x*7.+position.z*3.; p+=vec3(sin(a*2.1+s),sin(a*1.7+s*1.3)*.5,cos(a*1.9+s))*a*.16*step(.5,misc.z+.5); }
          p.y=max(p.y,.04); c=tint; kind=misc.w; rot=position.x*13.+a*misc.z;
          vec4 v=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*v; float sz=mix(life.z,life.w,kind<.5?sqrt(k):k); gl_PointSize=min(sz*h/max(-v.z,.2),h*.32); c.a*=smoothstep(.2,1.4,-v.z); }`,
      fragmentShader: `uniform vec3 light; varying vec4 c; varying float kind,rot,k; 
        float hh(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5); } float nn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y); }
        void main(){ vec2 p=gl_PointCoord-.5; float s=sin(rot),o=cos(rot); vec2 q=mat2(o,-s,s,o)*p; float a;
          if(kind<.5){ float n=nn(q*5.+rot*.3)*.6+nn(q*11.)*.4; a=smoothstep(.5,.05,length(p)+n*.2)*c.a*(1.-k)*smoothstep(0.,.06,k); if(a<.005) discard; vec3 l=light*(.72+.5*(-p.y+n*.4)); gl_FragColor=vec4(c.rgb*l,a); }
          else if(kind<1.5){ if(max(abs(q.x),abs(q.y))>.33) discard; gl_FragColor=vec4(c.rgb,c.a*(1.-k*k)); }
          else { float r=length(p)*2.; a=pow(max(0.,1.-r),1.8)*(1.-k); gl_FragColor=vec4(c.rgb*a*c.a,a); } }`,
    });
    this.m = m; this.p = new THREE.Points(g, m); this.p.frustumCulled = false; this.p.renderOrder = additive ? 11 : 10;
  }
  add(x, y, z, vx, vy, vz, col, alpha, life, s0, s1, grav, drag, spin, kind, bright = 1) {
    const i = this.i, a = this.at; this.i = (i + 1) % this.n; this.lo = Math.min(this.lo, i); this.hi = Math.max(this.hi, i); C.set(col);
    a.position.setXYZ(i, x, y, z); a.vel.setXYZ(i, vx, vy, vz); a.tint.setXYZW(i, C.r * bright, C.g * bright, C.b * bright, alpha); a.life.setXYZW(i, G.time, life, s0, s1); a.misc.setXYZW(i, grav, drag, spin, kind);
  }
  flush(h) { const u = this.m.uniforms; u.t.value = G.time; u.h.value = h; if (this.hi < this.lo) return; for (const k in this.at) { const a = this.at[k]; a.clearUpdateRanges(); a.addUpdateRange(this.lo * a.itemSize, (this.hi - this.lo + 1) * a.itemSize); a.needsUpdate = true; } this.lo = this.n; this.hi = -1; }
}
const DEB = 900, deb = [], rings = [], decals = []; let smoke, glow, dm, di = 0, dec, decI = 0;
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p3 = new THREE.Vector3(), s3 = new THREE.Vector3();

FX.init = () => {
  const sc = G.render.scene; smoke = new Particles(9000, false); glow = new Particles(9000, true); sc.add(smoke.p, glow.p);
  dm = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: .8 }), DEB); dm.frustumCulled = false; dm.castShadow = true; dm.receiveShadow = true; dm.setColorAt(0, C.set(1, 1, 1)); m4.makeScale(0, 0, 0); for (let i = 0; i < DEB; i++) { dm.setMatrixAt(i, m4); deb.push({ l: 0 }); } sc.add(dm);
  const rg = new THREE.RingGeometry(.72, 1, 48); for (let i = 0; i < 12; i++) { const m = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })); m.visible = false; m.userData = { l: 0 }; sc.add(m); rings.push(m); }
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d'); for (let i = 0; i < 70; i++) { const a = Math.random() * 6.3, r = Math.random() ** .7 * 46, g = x.createRadialGradient(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, 0, 64 + Math.cos(a) * r, 64 + Math.sin(a) * r, 18); g.addColorStop(0, 'rgba(8,7,6,.16)'); g.addColorStop(1, 'rgba(8,7,6,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); }
  dec = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 48); for (let i = 0; i < 48; i++) dec.setMatrixAt(i, m4); dec.frustumCulled = false; sc.add(dec);
};
const far = (p, d = 190) => { const f = G.focus; return !f || hyp(p.x - f.x, p.y - f.y, p.z - f.z) > d; };
const qn = n => { const v = n * G.render.q.parts; return Math.floor(v) + (Math.random() < v % 1 ? 1 : 0); };
FX.dust = (x, y, z, n, size = 1.2, col = 0xb5b0a8, sp = 3, up = 1, life = 1.6) => { for (let i = qn(n); i--;) smoke.add(x + rand(-.5, .5) * size, y + rand(0, .4), z + rand(-.5, .5) * size, rand(-sp, sp), rand(0, up * 2), rand(-sp, sp), col, rand(.25, .5), life * rand(.6, 1.4), size * .5, size * rand(1.6, 2.8), -.5, 1.8, rand(-1, 1), 0); };
FX.sparks = (x, y, z, n, col = 0xffb04a, sp = 9, dx = 0, dy = 0, dz = 0) => { for (let i = qn(n); i--;) glow.add(x, y, z, dx + rand(-sp, sp), dy + rand(-sp * .3, sp), dz + rand(-sp, sp), col, 1, rand(.25, .9), rand(.05, .13), .02, 16, .6, rand(-9, 9), 1, 3.5); };
FX.fire = (x, y, z, vx, vy, vz, s, col = 0xff7a22, life = .35, br = 2.4) => glow.add(x, y, z, vx, vy, vz, col, 1, life, s, s * .3, -3, 2, 2, 2, br);
FX.magic = (x, y, z, n, col, sp = 3) => { for (let i = qn(n); i--;) glow.add(x + rand(-.4, .4), y + rand(-.4, .4), z + rand(-.4, .4), rand(-sp, sp), rand(0, sp), rand(-sp, sp), col, 1, rand(.4, 1), .16, .03, -2, 1.5, 3, 1, 2); };
FX.ring = (x, y, z, r, col = 0xffd9a8, life = .5, nx = 0, ny = 1, nz = 0) => { if (far({ x, y, z })) return; const m = rings.reduce((a, b) => a.userData.l < b.userData.l ? a : b); m.position.set(x, y, z); m.lookAt(x + nx, y + ny, z + nz); m.material.color.set(col); m.userData = { l: life, L: life, r }; m.visible = true; };
FX.scorch = (x, z, r) => { m4.compose(p3.set(x, .015 + decI * .0004, z), q.setFromEuler(e.set(0, rand(6), 0)), s3.set(r, 1, r)); dec.setMatrixAt(decI, m4); dec.instanceMatrix.needsUpdate = true; decI = (decI + 1) % 48; };
FX.chunk = (x, y, z, vx, vy, vz, s, col, life = 4, sy = s, sz = s) => { const d = deb[di]; Object.assign(d, { x, y, z, vx, vy, vz, sx: s, sy, sz, l: life * rand(.7, 1.3), rx: rand(6), ry: rand(6), wx: rand(-12, 12), wy: rand(-12, 12), still: false }); dm.setColorAt(di, C.set(col).multiplyScalar(rand(.75, 1.1))); dm.instanceColor.needsUpdate = true; di = (di + 1) % DEB; };

FX.shatter = (p, dir, light) => {
  const t = T[p.t], h = GEO[geoOf(t)].half, c = { x: p.x, y: p.y + (t.b ? h.y : centreY(t)), z: p.z }; if (far(c, 230)) return; const o = p.r & 1, hx = o ? h.z : h.x, hz = o ? h.x : h.z, n = qn(light ? 7 : t.k === 'wall' ? 24 : 10), glass = !!t.tr, d = dir || [0, 0, 0], col = t.col;
  for (let i = 0; i < n; i++) { const s = rand(.12, glass ? .4 : .55); FX.chunk(c.x + rand(-hx, hx), c.y + rand(-h.y, h.y), c.z + rand(-hz, hz), d[0] * rand(4, 16) + rand(-3, 3), d[1] * 6 + rand(0, 6), d[2] * rand(4, 16) + rand(-3, 3), s, col, 4, glass ? .04 : s * rand(.4, 1), s * rand(.5, 1.2)); }
  for (let i = 0; i < (light ? 2 : 5); i++) FX.dust(c.x + rand(-hx, hx), c.y + rand(-h.y, h.y) * .8, c.z + rand(-hz, hz), 2, 1.7, glass ? 0xe8f6fa : new THREE.Color(col).lerp(C.set(0xbab5ad), .65).getHex(), 2.5, 1);
  if (t.mat[2] > .3 || t.mat[2] < 0) FX.sparks(c.x, c.y, c.z, 20, t.mat[2] < 0 ? col : 0xffc46b); if (glass) for (let i = qn(24); i--;) glow.add(c.x + rand(-hx, hx), c.y + rand(-h.y, h.y), c.z + rand(-hz, hz), d[0] * 9 + rand(-4, 4), rand(0, 5), d[2] * 9 + rand(-4, 4), 0xd6f4ff, .8, rand(.4, 1.1), .09, .04, 15, .4, 9, 1, 1);
  G.sfx(glass ? 'glass' : t.mat[2] > .3 ? 'metal' : 'break', c, light ? .4 : 1); if (!light) G.shake(c, .35);
};
FX.collapse = (x, y, z, n) => { const k = Math.min(n, 60); for (let i = 0; i < k * .7; i++) { const a = rand(6.28), r = rand(2, 9); W2(() => FX.dust(x + Math.cos(a) * r, .4, z + Math.sin(a) * r, 2, 4.2, 0xaaa59c, 7, 1.2, 3.4), rand(.3, 2.4)); } G.sfx('rumble', { x, y, z }, 1); W2(() => { G.shake({ x, y: 0, z }, 1.4); G.sfx('boom', { x, y: 0, z }, .7); FX.ring(x, .3, z, 18, 0x998f80, .9); }, 1); };
const W2 = (f, d) => G.world.later.push({ t: G.time + d, f });
FX.built = p => { const t = T[p.t], c = { x: p.x, y: p.y, z: p.z }; if (far(c, 120)) return; const h = GEO[geoOf(t)].half, o = p.r & 1; for (let i = 0; i < 8; i++) FX.dust(p.x + rand(-1, 1) * (o ? h.z : h.x), p.y + .1, p.z + rand(-1, 1) * (o ? h.x : h.z), 1, .8, 0xc9c4ba, 1.4, .5, .9); G.sfx('build', c); };
FX.boom = (x, y, z, r, col = 0xff7a22) => {
  const p = { x, y, z }; if (far(p, 300)) return; const k = r / 6;
  for (let i = qn(34 * k); i--;) { const a = rand(6.28), b = rand(-.3, 1.5), s = rand(3, 15) * k; FX.fire(x, y + .3, z, Math.cos(a) * s * Math.cos(b), Math.sin(b) * s, Math.sin(a) * s * Math.cos(b), rand(1.4, 3.4) * k, Math.random() < .4 ? 0xffd27a : col, rand(.3, .8), 2); }
  for (let i = qn(26 * k); i--;) { const a = rand(6.28), s = rand(1, 7) * k; smoke.add(x + rand(-1, 1), y + rand(0, 2), z + rand(-1, 1), Math.cos(a) * s, rand(1, 8) * k, Math.sin(a) * s, 0x2c2926, .62, rand(1.4, 3.4), 1.4 * k, rand(4, 7) * k, -1.2, 1.6, rand(-1, 1), 0); }
  FX.sparks(x, y, z, 70 * k, 0xffc06a, 22 * k); for (let i = qn(14 * k); i--;) FX.chunk(x, y + .3, z, rand(-14, 14), rand(5, 17), rand(-14, 14), rand(.08, .28), 0x55504a);
  FX.ring(x, y + .2, z, r * 1.9, 0xffe0b0, .45); FX.ring(x, y + .2, z, r * 1.3, 0xffffff, .3, rand(-1, 1), .5, rand(-1, 1)); if (y < 3) { FX.scorch(x, z, r * 1.5); FX.dust(x, .2, z, 14, 2.4, 0xa39d94, 12, .6, 2); }
  G.render.flash(x, y, z, 900 * k, col); G.sfx('boom', p, 1); G.shake(p, 1.6 * k);
};
FX.hit = (x, y, z, hard, col = 0xffffff) => { FX.sparks(x, y, z, hard ? 22 : 10, 0xfff0c8, hard ? 10 : 6); FX.dust(x, y, z, 4, .5, 0xe6e2da, 2, .5, .5); FX.ring(x, y, z, hard ? 2.4 : 1.2, 0xfff3d6, .22, rand(-1, 1), rand(-1, 1), rand(-1, 1)); for (let i = qn(hard ? 6 : 2); i--;) FX.chunk(x, y, z, rand(-5, 5), rand(2, 7), rand(-5, 5), rand(.05, .11), col, 2); };
FX.beam = (a, b, col = 0x9fe8ff, jag = .5) => { const n = 22, d = hyp(b.x - a.x, b.y - a.y, b.z - a.z); for (let i = 0; i <= n; i++) { const k = i / n, j = jag * Math.sin(k * Math.PI); glow.add(a.x + (b.x - a.x) * k + rand(-j, j), a.y + (b.y - a.y) * k + rand(-j, j), a.z + (b.z - a.z) * k + rand(-j, j), 0, 0, 0, col, 1, .14, d / n * 1.6, .1, 0, 1, 0, 2, 3); } };

// jet exhaust; a = actor, p = nozzle world position, down = exhaust direction
FX.jet = (p, d, v, boost, dt, hot) => {
  const f = G.focus, df = hyp(p.x - f.x, p.y - f.y, p.z - f.z); if (df > 170) return; const n = qn(dt * (boost ? 130 : 80) * (df > 60 ? .4 : 1)), sp = boost ? 17 : 11;
  for (let i = 0; i < n; i++) { const k = Math.random() * dt, s = 1.3; glow.add(p.x - v.x * k, p.y - v.y * k, p.z - v.z * k, v.x * .55 + d.x * sp + rand(-s, s), v.y * .55 + d.y * sp + rand(-s, s), v.z * .55 + d.z * sp + rand(-s, s), boost ? (Math.random() < .5 ? 0x6ab8ff : 0xffb35a) : Math.random() < .5 ? 0xff8a2a : 0xffc05a, 1, rand(.12, .3), boost ? .5 : .36, .06, -2, 1.5, 4, 2, 2.6); }
  if (Math.random() < dt * 34 * G.render.q.parts) smoke.add(p.x + d.x, p.y + d.y, p.z + d.z, v.x * .2 + d.x * 5, v.y * .2 + d.y * 5, v.z * .2 + d.z * 5, 0xd2d0cc, .22, rand(.8, 1.9), .4, rand(1.5, 2.8), -.6, 1.5, rand(-1, 1), 0);
  if (p.y < 5 && Math.random() < dt * 40) { const a = rand(6.28); smoke.add(p.x + Math.cos(a), .15, p.z + Math.sin(a), Math.cos(a) * 9, .5, Math.sin(a) * 9, 0xb9b4ab, .3, 1, .6, 2.6, -.2, 2.4, 1, 0); }
};
FX.streak = (p, v) => { if (Math.random() < .6) glow.add(p.x + rand(-.4, .4), p.y + rand(-.8, .8), p.z + rand(-.4, .4), v.x * .5, v.y * .5, v.z * .5, 0xbcd4ea, .35, .35, .1, .02, 0, 1, 0, 2, 1); };

FX.frame = dt => {
  const h = G.render.H * .72, L = smoke.m.uniforms.light.value.copy(G.render.sun.color).multiplyScalar(.34 + .5 * (1 - G.render.night)); L.r += .08; L.g += .08; L.b += .1; smoke.flush(h); glow.flush(h);
  for (let i = 0; i < DEB; i++) { const d = deb[i]; if (d.l <= 0) continue; d.l -= dt; if (!d.still) {
    d.vy -= 22 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; d.rx += d.wx * dt; d.ry += d.wy * dt; const g = d.sy * .5; if (d.y < g) { d.y = g; d.vy *= -.38; d.vx *= .62; d.vz *= .62; d.wx *= .5; d.wy *= .5; if (Math.abs(d.vy) < .9) { d.still = true; d.rx = 0; } } }
    else if (d.l > .55) continue; const k = clamp(d.l * 2, 0, 1); m4.compose(p3.set(d.x, d.y, d.z), q.setFromEuler(e.set(d.rx, d.ry, 0)), s3.set(d.sx * k, d.sy * k, d.sz * k)); dm.setMatrixAt(i, m4); dm.instanceMatrix.needsUpdate = true; }
  for (const m of rings) { const u = m.userData; if (u.l <= 0) { m.visible = false; continue; } u.l -= dt; const k = 1 - u.l / u.L; m.scale.setScalar(u.r * (1 - (1 - k) ** 3) + .01); m.material.opacity = (1 - k) * .7; }
};
