// Scene, lighting, sky, the one shared instanced material, and post processing.
import * as THREE from '../lib/three.js';
import { G, HALF, clamp, lerp, rng, store } from './g.js';
import { GEO, T } from './catalog.js';

const R = G.render = { dyn: new Map(), stat: new Map(), view: new Map() };
export const QUALITY = {
  low: { pr: .8, shadow: 1024, bloom: 0, view: 170, parts: .4, msaa: 0 },
  medium: { pr: 1, shadow: 1024, bloom: 1, view: 260, parts: .75, msaa: 0 },
  high: { pr: 1.5, shadow: 2048, bloom: 1, view: 380, parts: 1, msaa: 4 },
};
// Phones have tiny pixels and GPUs that smooth edges almost for free, so they get their own levels.
const PHONE = {
  low: { pr: 1.4, shadow: 1024, reach: 42, bloom: 0, view: 150, parts: .35, msaa: 2 },
  medium: { pr: 2, shadow: 2048, reach: 48, bloom: 0, view: 190, parts: .5, msaa: 4 },
  high: { pr: 2.5, shadow: 2048, reach: 62, bloom: 1, view: 260, parts: .8, msaa: 4 },
};

// ---------- procedural texture array: rgb = shade, a = height ----------
const TEX = 256, LAYERS = 17;
function makeTextures() {
  const data = new Uint8Array(TEX * TEX * 4 * LAYERS), rnd = rng(5), N = 64, lat = new Float32Array(N * N);
  for (let i = 0; i < lat.length; i++) lat[i] = rnd();
  const noise = (x, y, f) => {                          // tileable value noise, f lattice cells per tile
    x *= f; y *= f; const xi = Math.floor(x), yi = Math.floor(y); let fx = x - xi, fy = y - yi; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const a = (((xi % f) + f) % f), b = (a + 1) % f, c = (((yi % f) + f) % f), d = (c + 1) % f, o = f * 7;
    const g = (i, j) => lat[((j + o) % N) * N + ((i + o * 3) % N)];
    return lerp(lerp(g(a, c), g(b, c), fx), lerp(g(a, d), g(b, d), fx), fy);
  };
  const fbm = (x, y, f) => noise(x, y, f) * .5 + noise(x, y, f * 2) * .28 + noise(x, y, f * 4) * .22;
  const cells = (x, y, n, seed) => {                    // distance to voronoi edge
    let d1 = 9, d2 = 9; const cx = Math.floor(x * n), cy = Math.floor(y * n);
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const gx = ((cx + i) % n + n) % n, gy = ((cy + j) % n + n) % n, h = (gx * 37 + gy * 101 + seed) % 4096; const dx = cx + i + lat[h] - x * n, dy = cy + j + lat[(h * 7 + 13) % 4096] - y * n, d = Math.sqrt(dx * dx + dy * dy); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
    return d2 - d1;
  };
  const sm = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
  const L = [
    (u, v) => { const n = fbm(u, v, 8); return [.9 + n * .1, .5 + n * .2]; },
    (u, v) => { const g = fbm(u * 1, v + 0, 4), l = Math.sin((v * 22 + g * 5) * Math.PI * 2) * .5 + .5, n = noise(u, v, 32); return [.62 + l * .22 + n * .14, .4 + l * .4]; },
    (u, v) => { const p = v * 6, i = Math.floor(p), f = p - i, gap = sm(0, .05, f) * sm(1, .95, f), e = sm(0, .006, Math.abs(((u + i * .37) % 1) - .5)), n = noise(u, v, 8) * .2 + noise((u + i * .3) % 1, v, 32) * .15; return [(.6 + n + (i * 7 % 5) * .04) * (.35 + .65 * gap * e), gap * e * .8 + n * .3]; },
    (u, v) => { const p = u * 10, f = p - Math.floor(p), c = Math.sqrt(Math.max(0, 1 - (f * 2 - 1) ** 2)), k = sm(0, .02, Math.abs((v * 2 + Math.floor(p) * .31) % 1 - .5)); return [(.45 + c * .5) * (.7 + .3 * k), c]; },
    (u, v) => { const row = Math.floor(v * 10), x = u * 5 + (row % 2) * .5, f = x - Math.floor(x), g = v * 10 - row, m = sm(0, .05, f) * sm(1, .95, f) * sm(0, .09, g) * sm(1, .91, g), h = lat[(((Math.floor(x) % 5) + row * 5) * 17) % 4096], n = fbm(u, v, 16); return [m ? lerp(.85, .62 + h * .3 + n * .15, m) : .85, m * .8 + n * .2]; },
    (u, v) => { const c = sm(.02, .16, cells(u, v, 5, 3)), n = fbm(u, v, 8); return [(.5 + .3 * c) + n * .28, c * .6 + n * .4]; },
    (u, v) => { const n = fbm(u, v, 4), g = noise(u, v, 64), s = sm(0, .008, Math.abs(u - .5)) * sm(0, .008, Math.abs(v - .5)), h = Math.hypot((u * 2 % 1) - .12, (v * 2 % 1) - .12) < .022 ? .5 : 1; return [(.76 + n * .18 + g * .06) * (.72 + .28 * s) * h, (.6 + g * .25) * s * h]; },
    (u, v) => { const n = fbm(u, v, 4), w = Math.abs(Math.sin((u * 2 + n * 2.4) * Math.PI * 2)); return [.72 + .28 * sm(0, .22, w), .5]; },
    () => [1, .5],
    (u, v) => { const c = sm(0, .07, cells(u, v, 4, 11)), n = fbm(u, v, 8); return [.78 + c * .12 + n * .12, .3 + n * .6]; },
    (u, v) => { const fx = u * 2 % 1, fy = v * 2 % 1, s = sm(0, .02, Math.min(fx, 1 - fx)) * sm(0, .02, Math.min(fy, 1 - fy)), rv = Math.hypot(Math.min(fx, 1 - fx) - .07, Math.min(fy, 1 - fy) - .07) < .022 ? 1 : 0, n = noise(u, v, 2) * .06 + noise(u * 1, v, 64) * .07; return [(.84 + n) * (.5 + .5 * s) + rv * .1, .5 * s + rv * .5]; },
    (u, v) => { const n = fbm(u, v, 6), r = sm(.42, .58, n), f = u * 8 % 1, c = Math.sin(f * Math.PI * 2) * .5 + .5; return [.48 + r * .4 + c * .1, c * .8 + n * .2]; },
    (u, v) => { const n = noise(u, v, 64) * .1 + noise(u, v, 4) * .1; return [.82 + n, .5 + n]; },
    (u, v) => { const c = cells(u, v, 5, 29), n = fbm(u, v, 4); return [.55 + sm(0, .5, c) * .35 + n * .15, sm(0, .6, c)]; },
    (u, v) => { const a = Math.min(Math.abs(u * 4 % 1 - .5), Math.abs(v * 4 % 1 - .5)); return [.35 + .65 * (1 - sm(.02, .1, a)), 1 - sm(.03, .07, a)]; },
    (u, v) => { const d = ((u * 12 + Math.floor(v * 12) * .5) % 1 - .5) ** 2 + (v * 12 % 1 - .5) ** 2, n = noise(u, v, 32); return [.75 + n * .12 + (d < .08 ? .13 : 0), d < .08 ? 1 : .2]; },
    (u, v) => { const n = fbm(u, v, 8) * .05, a = cells(u + n * .3, v + n * .3, 3, 7), b = cells(u, v, 7, 19); return [1 - Math.min(sm(0, .1, a), .35 + .65 * sm(0, .12, b)), 0]; },   // 16: cracks
  ];
  let o = 0;
  for (let l = 0; l < LAYERS; l++) for (let y = 0; y < TEX; y++) for (let x = 0; x < TEX; x++) {
    const [s, h] = L[l](x / TEX, y / TEX), c = clamp(s, 0, 1) * 255; data[o++] = c; data[o++] = c; data[o++] = c; data[o++] = clamp(h, 0, 1) * 255;
  }
  const t = new THREE.DataArrayTexture(data, TEX, TEX, LAYERS);
  t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

const U = R.uniforms = { uTex: { value: null }, uTime: { value: 0 }, uDim: { value: 1 } };
function worldMaterial(transparent, hands) {                // hands: what I hold in first person; it gets no shadows, only uDim
  const m = new THREE.MeshStandardMaterial({ transparent, depthWrite: !transparent, side: transparent ? THREE.DoubleSide : THREE.FrontSide });
  m.onBeforeCompile = s => {
    s.uniforms.uTex = U.uTex; s.uniforms.uTime = U.uTime; s.uniforms.uDim = U.uDim; if (hands) s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uDim;').replace('#include <opaque_fragment>', 'outgoingLight=mix(outgoingLight*uDim,outgoingLight,step(.01,-vMat.z)*vTint);\n#include <opaque_fragment>');
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 iMat; attribute vec4 iCol; attribute vec3 vcol; attribute vec2 aux; uniform float uTime;
      varying vec4 vMat; varying vec4 vI; varying vec3 vV; varying vec2 vT; varying float vTint;
      vec3 spinY(vec3 p){ float a=uTime*aux.y, c=cos(a), s=sin(a); return vec3(c*p.x+s*p.z,p.y,c*p.z-s*p.x); }`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n if(aux.y!=0.) objectNormal=spinY(objectNormal);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n if(aux.y!=0.) transformed=spinY(transformed); vMat=iMat; vI=iCol; vV=vcol; vT=uv; vTint=aux.x;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2DArray uTex; varying vec4 vMat; varying vec4 vI; varying vec3 vV; varying vec2 vT; varying float vTint;`)
      .replace('#include <map_fragment>', `vec4 tx=texture(uTex,vec3(vT,floor(vMat.x+.5)));
        vec3 wcol=mix(vV, vV*vI.rgb*tx.rgb, vTint);
        if(vMat.w>.02){ float ck=texture(uTex,vec3(vT*.7,16.)).r; float c=smoothstep(1.02-vMat.w*.75,1.1-vMat.w*.75,ck); wcol*=1.-.85*c; }
        diffuseColor.rgb=wcol; diffuseColor.a=vI.a;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.55,clamp(vMat.y+(tx.a-.5)*.2,.04,1.),vTint);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=mix(.1,max(vMat.z,0.),vTint);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if(vTint>.5){ vec2 dx=dFdx(vT), dy=dFdy(vT); float fade=1.-smoothstep(.02,.06,max(length(dx),length(dy)));
          if(fade>0.){ float h0=tx.a*.035*fade, hx=texture(uTex,vec3(vT+dx,floor(vMat.x+.5))).a*.035*fade-h0, hy=texture(uTex,vec3(vT+dy,floor(vMat.x+.5))).a*.035*fade-h0;
          vec3 sx=dFdx(-vViewPosition), sy=dFdy(-vViewPosition), r1=cross(sy,normal), r2=cross(normal,sx); float det=dot(sx,r1);
          normal=normalize(abs(det)*normal-sign(det)*(hx*r1+hy*r2)); } }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=wcol*max(0.,-vMat.z)*1.9*vTint;');
  };
  return m;
}

// ---------- instance batches: one draw call per shape ----------
class Batch {
  constructor(key, cap, transparent, hands) { this.key = key; this.tr = transparent; this.hands = hands; this.n = 0; this.alloc(cap); }
  alloc(cap) {
    const src = GEO[this.key].geo, g = new THREE.BufferGeometry(), old = this.mesh;
    for (const a in src.attributes) g.setAttribute(a, src.attributes[a]);
    this.mat = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); this.col = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    this.mat.usage = this.col.usage = THREE.DynamicDrawUsage;
    g.setAttribute('iMat', this.mat); g.setAttribute('iCol', this.col);
    const m = new THREE.InstancedMesh(g, this.hands ? (this.tr ? R.matVT : R.matV) : this.tr ? R.matT : R.matO, cap);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = !this.tr && !this.hands; m.receiveShadow = !this.hands; m.count = 0;
    m.onBeforeShadow = () => { m.count = Math.min(this.n, this.near ?? this.n); }; m.onAfterShadow = () => { m.count = this.n; };   // only close instances cast shadows
    if (old) { this.mat.array.set(old.geometry.attributes.iMat.array); this.col.array.set(old.geometry.attributes.iCol.array); m.instanceMatrix.array.set(old.instanceMatrix.array); R.scene.remove(old); old.geometry.dispose(); old.dispose(); }
    this.mesh = m; this.cap = cap; R.scene.add(m);
  }
  push(matrix, type, dmg = 0, tint, alpha) {
    if (this.n >= this.cap) this.alloc(this.cap * 2);
    const i = this.n++, t = T[type], c = t.rgb || (t.rgb = new THREE.Color(t.col)), k = tint || c;
    matrix.toArray(this.mesh.instanceMatrix.array, i * 16);
    const a = this.mat.array, b = this.col.array, j = i * 4;
    a[j] = t.mat[0]; a[j + 1] = t.mat[1]; a[j + 2] = t.mat[2]; a[j + 3] = dmg; b[j] = k.r; b[j + 1] = k.g; b[j + 2] = k.b; b[j + 3] = alpha || t.tr || 1;
  }
  flush() {
    const m = this.mesh, n = this.n; m.count = n; m.visible = n > 0;
    if (!n && !this.had) return; this.had = n;
    for (const [a, s] of [[m.instanceMatrix, 16], [this.mat, 4], [this.col, 4]]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * s); a.needsUpdate = true; }
  }
}
const batch = (map, key, tr, cap) => { const k = tr ? key + '~' : key; let b = map.get(k); if (!b) map.set(k, b = new Batch(key, cap, !!tr, map === R.view)); return b; };
R.statBatch = (key, tr) => batch(R.stat, key, tr, 64);
// dynamic instances are re-submitted every frame
R.draw = (key, matrix, type, dmg, tint, alpha) => batch(R.dyn, key, alpha || T[type].tr, 16).push(matrix, type, dmg, tint, alpha);
R.drawView = (key, matrix, type) => batch(R.view, key, T[type].tr, 4).push(matrix, type);
R.beginDyn = () => { for (const m of [R.dyn, R.view]) for (const b of m.values()) b.n = 0; };
R.endDyn = () => { for (const m of [R.dyn, R.view]) for (const b of m.values()) b.flush(); };

// ---------- setup ----------
R.init = canvas => {
  const r = R.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace;
  const sc = R.scene = new THREE.Scene(); R.cam = new THREE.PerspectiveCamera(70, 1, .1, 1400);
  U.uTex.value = makeTextures(); R.matO = worldMaterial(false); R.matT = worldMaterial(true); R.matV = worldMaterial(false, true); R.matVT = worldMaterial(true, true); R.matV.customProgramCacheKey = R.matVT.customProgramCacheKey = () => 'hands';
  sc.fog = new THREE.Fog(0xbfc7cf, 120, 400);

  R.sun = new THREE.DirectionalLight(0xfff0d8, 3.2); R.sun.castShadow = true; const sh = R.sun.shadow; sh.camera.left = sh.camera.bottom = -62; sh.camera.right = sh.camera.top = 62; sh.camera.near = 10; sh.camera.far = 330; sh.bias = -.0004; sh.normalBias = .06; sh.mapSize.set(2048, 2048);
  sc.add(R.sun, R.sun.target); R.hemi = new THREE.HemisphereLight(0xcfe0f2, 0x77736c, .7); sc.add(R.hemi);

  // sky dome
  R.sky = new THREE.Mesh(new THREE.SphereGeometry(1000, 24, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { sun: { value: new THREE.Vector3(0, 1, 0) }, top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunc: { value: new THREE.Color() }, time: U.uTime, night: { value: 0 } },
    vertexShader: 'varying vec3 d; void main(){ d=position; vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position=p.xyww; }',
    fragmentShader: `varying vec3 d; uniform vec3 sun,top,hor,sunc; uniform float time,night;
      float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      void main(){ vec3 v=normalize(d); float y=max(v.y,0.); vec3 c=mix(hor,top,pow(y,.55)); float s=max(dot(v,sun),0.);
        c+=sunc*(pow(s,900.)*18.+pow(s,24.)*.28+pow(s,5.)*.12);
        if(v.y>.02){ vec2 p=v.xz/(v.y+.12)*1.5+time*.006; float f=n(p)*.5+n(p*2.1)*.27+n(p*4.3)*.14+n(p*8.7)*.09; float k=smoothstep(.5,.78,f)*smoothstep(.02,.22,v.y); c=mix(c,hor*1.12+sunc*(.16+pow(s,6.)*.5),k*.8);
          if(night>.05){ vec2 q=floor(v.xz/(v.y+.3)*170.); c+=step(.9975,h(q))*night*(1.-k)*.9; } }
        gl_FragColor=vec4(c,1.); }`,
  })); R.sky.frustumCulled = false; sc.add(R.sky);

  // ground: one huge quad, concrete in world space so it never tiles visibly
  const gm = new THREE.MeshStandardMaterial({ color: 0x8d9094, roughness: .92, metalness: 0 });
  gm.onBeforeCompile = s => {
    s.uniforms.uTex = U.uTex;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvW=(modelMatrix*vec4(transformed,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform sampler2DArray uTex;')
      .replace('#include <map_fragment>', `vec2 w=vW.xz; float a=texture(uTex,vec3(w/4.,6.)).r, b=texture(uTex,vec3(w/61.,5.)).r, c=texture(uTex,vec3(w/17.+.3,0.)).r, e=texture(uTex,vec3(w/23.,16.)).r;
        float g=a*(.62+.5*b)*c; g*=1.-.16*smoothstep(.8,1.,e);
        vec2 q=abs(fract(w/40.+.5)-.5)*40.; float ln=1.-smoothstep(.07,.13,min(q.x,q.y)); g=mix(g,1.05,ln*.35*(.5+b));
        float edge=max(abs(w.x),abs(w.y)); diffuseColor.rgb*=g; if(edge>${HALF}.){ float st=step(.5,fract((w.x+w.y)/6.)); diffuseColor.rgb=mix(vec3(.05),vec3(.8,.35,.03),st)*a*step(edge,${HALF}.+9.)+diffuseColor.rgb*.5*step(${HALF}.+9.,edge); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(roughness-.45*smoothstep(.62,.5,b)*c,.2,1.);');
  };
  const gr = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000), gm); gr.rotation.x = -Math.PI / 2; gr.receiveShadow = true; sc.add(gr);

  // reflections come from a small prefiltered copy of the sky
  R.pm = new THREE.PMREMGenerator(r); R.envScene = new THREE.Scene(); const s2 = new THREE.Mesh(R.sky.geometry, R.sky.material); s2.frustumCulled = false; s2.scale.setScalar(.05); R.envScene.add(s2);
  const fl = new THREE.Mesh(new THREE.CircleGeometry(40, 16), new THREE.MeshBasicMaterial({ color: 0x55585c })); fl.rotation.x = -Math.PI / 2; fl.position.y = -3; R.envScene.add(fl);

  R.lights = [0, 1, 2].map(() => { const l = new THREE.PointLight(0xff8a3a, 0, 34, 1.8); l.userData.k = 0; sc.add(l); return l; });
  R.final = {
    uniforms: { tDiffuse: { value: null }, uBlur: { value: 0 }, uHurt: { value: 0 }, uTime: U.uTime, uExp: { value: 1 }, uGrey: { value: 0 }, uPx: { value: new THREE.Vector2(1, 1) }, uUp: { value: 0 } },
    vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec2 u; uniform sampler2D tDiffuse; uniform float uBlur,uHurt,uTime,uExp,uGrey,uUp; uniform vec2 uPx;
      vec3 S(float x,float y){ vec3 c=texture2D(tDiffuse,vec2(x,y)).rgb; return c/(1.+max(c.r,max(c.g,c.b))); }
      // bicubic enlargement: sharp, without visible pixels
      vec3 crisp(vec2 p){ vec2 s=p/uPx, c=floor(s-.5)+.5, f=s-c, w0=f*(-.5+f*(1.-.5*f)), w1=1.+f*f*(-2.5+1.5*f), w2=f*(.5+f*(2.-1.5*f)), w3=f*f*(-.5+.5*f), w=w1+w2, a=(c-1.)*uPx, b=(c+w2/w)*uPx, d=(c+2.)*uPx;
        vec3 k=S(b.x,a.y)*w.x*w0.y+S(a.x,b.y)*w0.x*w.y+S(b.x,b.y)*w.x*w.y+S(d.x,b.y)*w3.x*w.y+S(b.x,d.y)*w.x*w3.y; k=clamp(k/(w.x*w0.y+w0.x*w.y+w.x*w.y+w3.x*w.y+w.x*w3.y),0.,.995); return k/(1.-max(k.r,max(k.g,k.b))); }
      vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
      void main(){ vec2 c=u-.5; float r=dot(c,c); vec3 k=uUp>.5?crisp(u):texture2D(tDiffuse,u).rgb;
        if(uBlur>.01){ float w=uBlur*smoothstep(.02,.4,r); vec2 s=c*w*.05; k*=.28; for(int i=1;i<7;i++){ k+=texture2D(tDiffuse,u-s*float(i)).rgb*.12; } k.r=mix(k.r,texture2D(tDiffuse,u-c*w*.02).r,.5); k.b=mix(k.b,texture2D(tDiffuse,u+c*w*.02).b,.5); }
        k=aces(k*uExp*.72); k=pow(k,vec3(1./2.2));
        k*=1.-r*.55; k=mix(k,vec3(dot(k,vec3(.3,.6,.1)))*vec3(1.,.93,.9),uGrey); k=mix(k,vec3(.75,.04,.02),uHurt*smoothstep(.06,.5,r));
        k+=(fract(sin(dot(u*(1.+fract(uTime)),vec2(12.99,78.23)))*43758.5)-.5)*.018; gl_FragColor=vec4(k,1.); }`,
  };
  R.setTime(.32); R.apply(); addEventListener('resize', R.apply);
};

const guess = () => { const g = R.r.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'), s = e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : ''; return /RTX|GTX|RX d|Apple M/i.test(s) ? 'high' : 'medium'; };
let most; const smooth = () => { if (most === undefined) { const g = R.r.getContext(); try { most = Math.max(0, ...g.getInternalformatParameter(g.RENDERBUFFER, g.RGBA16F, g.SAMPLES)); } catch { most = 0; } } return most; };   // how much edge smoothing this GPU offers
R.apply = () => {                                       // (re)build everything that depends on quality or size
  const q = G.settings.quality, Q = R.q = G.mobile ? PHONE[q] || PHONE[R.auto = 'medium'] : QUALITY[q] || QUALITY[R.auto || (R.auto = store.get('tier', null) || guess())], w = innerWidth, h = innerHeight, dpr = devicePixelRatio || 1;
  R.scale = R.scale || 1; const pr = Math.min(dpr, Q.pr) * R.scale, out = G.mobile ? Math.max(pr, Math.min(dpr, 2.5)) : pr; R.H = h * pr;   // pr: what the 3D scene is drawn at, out: what reaches the screen
  R.r.setPixelRatio(out); R.r.setSize(w, h); R.cam.aspect = w / h; R.cam.updateProjectionMatrix();
  R.sun.castShadow = Q.shadow > 0; if (Q.shadow && R.sun.shadow.mapSize.x !== Q.shadow) { R.sun.shadow.mapSize.set(Q.shadow, Q.shadow); if (R.sun.shadow.map) { R.sun.shadow.map.dispose(); R.sun.shadow.map = null; } }
  const sc = R.sun.shadow.camera, sr = R.reach = Q.reach || 62; if (sc.right !== sr) { sc.left = sc.bottom = -sr; sc.right = sc.top = sr; sc.updateProjectionMatrix(); }
  R.composer?.renderTarget1.dispose(); R.composer?.renderTarget2.dispose(); R.bloom?.dispose?.();
  const rt = new THREE.WebGLRenderTarget(w * pr, h * pr, { type: THREE.HalfFloatType, samples: Math.min(Q.msaa, smooth()) });
  const c = R.composer = new THREE.EffectComposer(R.r, rt); c.setPixelRatio(pr); c.setSize(w, h); c.addPass(new THREE.RenderPass(R.scene, R.cam));
  R.bloom = null; if (Q.bloom) c.addPass(R.bloom = new THREE.UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), .38, .55, 1.5));
  if (R.bloom) { const full = R.bloom.setSize.bind(R.bloom); R.bloom.setSize = (a, b) => full(a / 2, b / 2); R.bloom.setSize(w * pr, h * pr); }
  R.fp = new THREE.ShaderPass(R.final); c.addPass(R.fp); R.fp.uniforms.uTime = U.uTime; R.fp.uniforms.uPx.value.set(1 / Math.floor(w * pr), 1 / Math.floor(h * pr)); R.fp.uniforms.uUp.value = out > pr * 1.02 ? 1 : 0;
  R.scene.fog.near = Q.view * .35; R.scene.fog.far = Q.view; if (G.world) G.world.viewDirty = true;
};

// Frame-time governor: drops resolution first, then the quality tier.
let acc = 0, cnt = 0, calm = 0, trial = null, hold = 0;
// Phones: lower the resolution only while that really helps. In battery saver mode the browser itself limits the frame
// rate, and a blurrier picture would gain nothing.
const phone = R.phone = ms => {
  const set = s => { R.scale = s; R.apply(); }, LOW = .64, back = () => { set(trial.s); trial = null; hold = 40; };
  if (trial && ms < trial.ms * .9) trial = null;             // it helped: keep it
  if (trial && (trial.n > 1 || R.scale <= LOW)) return back();   // two steps and no faster: sharp again
  if (hold > 0) { hold--; return; }
  if (ms > 21) { calm = 0; if (R.scale > LOW) { trial = trial || { ms, s: R.scale, n: 0 }; trial.n++; set(Math.max(LOW, R.scale - .16)); } }
  else { trial = null; if (ms < 17.4 && R.scale < 1 && ++calm > 14) { calm = 0; set(Math.min(1, R.scale + .16)); } }
};
R.govern = dt => {
  if (G.settings.quality !== 'auto' || document.hidden || dt > .25) return;
  acc += dt; if (++cnt < 90) return; const ms = acc / cnt * 1000; acc = cnt = 0; if (G.mobile) return phone(ms);
  if (ms > 20.5) { calm = 0; if (R.scale > .72) R.scale -= .14; else if (R.auto !== 'low') { R.auto = R.auto === 'high' ? 'medium' : 'low'; R.scale = 1; store.set('tier', R.auto); } else if (R.scale > .5) R.scale -= .1; else return; R.apply(); }
  else if (ms < 17.2 && R.scale < 1 && ++calm > 14) { calm = 0; R.scale = Math.min(1, R.scale + .14); R.apply(); }
};

// t: 0..1 through a day. Nights are short and never fully dark.
const C = (a, b, k, o) => o.set(a).lerp(tmp.set(b), k), tmp = new THREE.Color();
let envT = -1;
R.setTime = t => {
  const a = t * Math.PI * 2, el = Math.sin(a) * .52 + .44, day = clamp(el * 3 + .3, .06, 1), gold = clamp(1 - Math.abs(el - .12) * 4.5, 0, 1);
  const u = R.sky.material.uniforms, dir = R.sunDir = R.sunDir || new THREE.Vector3(), e = Math.max(Math.abs(el), .2);
  dir.set(Math.cos(a) * .8, e, .45).normalize(); u.sun.value.copy(dir);
  C(0x070b18, 0x3f78b8, day, u.top.value); C(0x2c3850, 0xb9c8d4, day, u.hor.value); u.hor.value.lerp(tmp.set(0xffa061), gold * .55);
  C(0x8fa8d8, 0xfff1dc, day, R.sun.color); R.sun.color.lerp(tmp.set(0xff9a55), gold * .6); u.sunc.value.copy(R.sun.color).multiplyScalar(.15 + .85 * day); u.night.value = 1 - day;
  R.sun.intensity = 1.5 + 1.9 * day; R.hemi.intensity = 1.1 - .4 * day; R.scene.environmentIntensity = 1.5 - .75 * day; R.scene.fog.color.copy(u.hor.value).multiplyScalar(.95);
  R.night = 1 - day;
  if (envT < 0 || Math.abs(t - envT) > .05) { envT = t; const old = R.env; R.env = R.pm.fromScene(R.envScene, .02, .1, 100); R.scene.environment = R.env.texture; old?.dispose(); }
};

R.flash = (x, y, z, power, color = 0xff8a3a) => { const l = R.lights.reduce((a, b) => a.userData.k < b.userData.k ? a : b); l.position.set(x, y + 1, z); l.color.set(color); l.userData.k = l.intensity = power; };
R.frame = (dt, focus) => {
  U.uTime.value = G.time % 3600;
  for (const l of R.lights) l.intensity = l.userData.k = l.userData.k * Math.exp(-dt * 7);
  const s = R.reach * 2 / R.sun.shadow.mapSize.x * 4, fx = Math.round(focus.x / s) * s, fz = Math.round(focus.z / s) * s, fy = Math.round(clamp(focus.y, 0, 90) / s) * s;
  R.sun.target.position.set(fx, fy, fz); R.sun.position.set(fx, fy, fz).addScaledVector(R.sunDir, 160); R.sky.position.copy(R.cam.position);
  const sm = R.r.shadowMap; sm.autoUpdate = false; if ((R.q.msaa && !G.mobile) || (R.fr = (R.fr || 0) + 1) % 2) sm.needsUpdate = true;
  R.composer.render(dt);
};

// ---------- item icons for the HUD, rendered once per type ----------
const icons = new Map(), queue = [];
let iconRT, iconScene, iconCam, iconCv;
R.icon = (type, cb) => { const u = icons.get(type); if (u) return cb(u); queue.push([type, cb]); };
R.iconTick = () => {
  if (!queue.length) return; const [type, cb] = queue.shift(); if (icons.has(type)) return cb(icons.get(type));
  const S = 128;
  if (!iconRT) {
    iconRT = new THREE.WebGLRenderTarget(S, S, { samples: 4 }); iconScene = new THREE.Scene(); iconCam = new THREE.PerspectiveCamera(28, 1, .1, 60); iconCv = document.createElement('canvas'); iconCv.width = iconCv.height = S;
    const l = new THREE.DirectionalLight(0xffffff, 3); l.position.set(2, 4, 3); iconScene.add(l, new THREE.HemisphereLight(0xffffff, 0x888888, 1.6)); iconScene.environment = R.env.texture;
  }
  iconScene.environment = R.env.texture;
  const t = T[type], src = GEO[t.g].geo, g = new THREE.BufferGeometry(); for (const a in src.attributes) g.setAttribute(a, src.attributes[a]);
  const c = new THREE.Color(t.col); g.setAttribute('iMat', new THREE.InstancedBufferAttribute(new Float32Array([...t.mat, 0]), 4)); g.setAttribute('iCol', new THREE.InstancedBufferAttribute(new Float32Array([c.r, c.g, c.b, 1]), 4));
  const m = new THREE.InstancedMesh(g, R.matO, 1); m.setMatrixAt(0, new THREE.Matrix4()); m.frustumCulled = false; iconScene.add(m);
  const b = src.boundingSphere, d = b.radius * 4.3; iconCam.position.set(b.center.x + d * .5, b.center.y + d * .42, b.center.z + d * .78); iconCam.lookAt(b.center);
  const oc = R.r.getClearColor(new THREE.Color()), oa = R.r.getClearAlpha(); R.r.setClearColor(0, 0); R.r.setRenderTarget(iconRT); R.r.clear(); R.r.render(iconScene, iconCam);
  const px = new Uint8Array(S * S * 4); R.r.readRenderTargetPixels(iconRT, 0, 0, S, S, px); R.r.setRenderTarget(null); R.r.setClearColor(oc, oa); iconScene.remove(m); g.dispose(); m.dispose();
  const ctx = iconCv.getContext('2d'), im = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = ((S - 1 - y) * S + x) * 4, o = (y * S + x) * 4; for (let k = 0; k < 3; k++) im.data[o + k] = 255 * Math.pow(px[i + k] / 255, 1 / 2.2); im.data[o + 3] = px[i + 3]; }
  ctx.putImageData(im, 0, 0); const url = iconCv.toDataURL(); icons.set(type, url); cb(url);
};
