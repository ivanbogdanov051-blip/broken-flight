// Everything that can be carried or built: 13460 items (673 kinds in 20 materials), 225 walls, 75 traps, 1 chest.
// T is the master list; a thing's "type" is simply its index in T (order must stay stable: it is saved).
import * as THREE from '../lib/three.js';
import { styleOf, specOf, FXNAME } from './moves.js';
import { MORE, BITS } from './objects.js';
import { EXTRA, EXTRA_BITS } from './extra.js';
import { PLUS, PLUS_BITS } from './plus.js';

const W = 0;                                // colour 0 = "tinted by the material"
const K = 0x22252a, GY = 0x8a8f96, RD = 0xd63a2f, YE = 0xffc531, WH = 0xf4f1ea, BR = 0x7a4b28, GN = 0x4a9c3f, OR = 0xff7a1a, BL = 0x2f7de0, PK = 0xf28ab2;

// ---------- geometry: lists of primitive parts merged into one mesh ----------
// [kind, ...dims, x, y, z, colour, rx, ry, rz, spin]
const prim = {
  b: [3, (w, h, d) => new THREE.BoxGeometry(w, h, d)],
  c: [3, (rt, rb, h) => new THREE.CylinderGeometry(rt, rb, h, 14)],
  x: [3, (rt, rb, h) => new THREE.CylinderGeometry(rt, rb, h, 6)],
  y: [3, (rt, rb, h) => new THREE.CylinderGeometry(rt, rb, h, 4)],
  s: [1, r => new THREE.SphereGeometry(r, 14, 10)],
  i: [1, r => new THREE.IcosahedronGeometry(r, 0)],
  o: [1, r => new THREE.OctahedronGeometry(r, 0)],
  t: [2, (R, r) => new THREE.TorusGeometry(R, r, 8, 18)],
  h: [1, r => new THREE.SphereGeometry(r, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2)],
};
const tmpC = new THREE.Color(), tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler();

function finish(g, color, spin) {            // add uv (box projected), vertex colour, tint/spin flags
  if (g.index) g = g.toNonIndexed();
  const p = g.attributes.position, n = g.attributes.normal, c = p.count;
  const uv = new Float32Array(c * 2), vcol = new Float32Array(c * 3), aux = new Float32Array(c * 2);
  tmpC.set(color || 0xffffff);
  for (let i = 0; i < c; i += 3) {
    const nx = Math.abs(n.getX(i) + n.getX(i + 1) + n.getX(i + 2)), ny = Math.abs(n.getY(i) + n.getY(i + 1) + n.getY(i + 2)), nz = Math.abs(n.getZ(i) + n.getZ(i + 1) + n.getZ(i + 2));
    for (let j = i; j < i + 3; j++) {
      let u, v;
      if (ny >= nx && ny >= nz) { u = p.getX(j); v = p.getZ(j); } else if (nx >= nz) { u = p.getZ(j); v = p.getY(j); } else { u = p.getX(j); v = p.getY(j); }
      uv[j * 2] = u / 2; uv[j * 2 + 1] = v / 2;
      vcol[j * 3] = tmpC.r; vcol[j * 3 + 1] = tmpC.g; vcol[j * 3 + 2] = tmpC.b;
      aux[j * 2] = color ? 0 : 1; aux[j * 2 + 1] = spin || 0;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('vcol', new THREE.BufferAttribute(vcol, 3));
  g.setAttribute('aux', new THREE.BufferAttribute(aux, 2));
  return g;
}
function assemble(parts) {
  return THREE.mergeGeometries(parts.map(a => {
    const [n, f] = prim[a[0]], d = a.slice(1, 1 + n), [x = 0, y = 0, z = 0, col = 0, rx = 0, ry = 0, rz = 0, spin = 0] = a.slice(1 + n);
    let g = f(...d);
    tmpM.compose(new THREE.Vector3(x, y, z), tmpQ.setFromEuler(tmpE.set(rx, ry, rz)), new THREE.Vector3(1, 1, 1));
    g.applyMatrix4(tmpM);
    return finish(g, col, spin);
  }));
}
function hullGeo(pts, faces) {              // faces: quads/tris wound counter-clockwise
  const v = [];
  for (const f of faces) for (let i = 1; i < f.length - 1; i++) for (const k of [f[0], f[i], f[i + 1]]) v.push(...pts[k]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals();
  return finish(g, 0, 0);
}
const prism = (poly, t) => {                // polygon in xy extruded along z by thickness t
  const n = poly.length, pts = [...poly.map(p => [p[0], p[1], t / 2]), ...poly.map(p => [p[0], p[1], -t / 2])];
  const faces = [poly.map((_, i) => i), poly.map((_, i) => 2 * n - 1 - i)];
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; faces.push([i, i + n, j + n, j]); }
  return { pts, geo: hullGeo(pts, faces) };
};

// ---------- item archetypes ----------
// c: category, d: damage, v: value, m: mass; wear: {slot, y, z, s, ...bonuses}
// put (shapes): how it stands when placed: s: width in metres, ry: turned by, hull: solid shape (box, ball, hull or mesh)
const P = Math.PI;
const A = [
  // shapes
  ['cube', 'Cube', { c: 'shape', d: 14, v: 5, m: 6, put: { s: 2, hull: 'box' } }, [['b', .6, .6, .6]]],
  ['sphere', 'Sphere', { c: 'shape', d: 14, v: 5, m: 5, ball: 1, put: { s: 2, hull: 'ball' } }, [['s', .36]]],
  ['pyramid', 'Pyramid', { c: 'shape', d: 18, v: 6, m: 5, put: { s: 2.4, ry: P / 4, hull: 'hull' } }, [['y', 0, .48, .62]]],
  ['cylinder', 'Cylinder', { c: 'shape', d: 14, v: 5, m: 6, put: { s: 2, hull: 'hull' } }, [['c', .3, .3, .64]]],
  ['ring', 'Ring', { c: 'shape', d: 13, v: 7, m: 4, put: { s: 5.6, hull: 'mesh' } }, [['t', .32, .12]]],
  ['hex', 'Hex Prism', { c: 'shape', d: 15, v: 6, m: 6, put: { s: 2.2, hull: 'hull' } }, [['x', .38, .38, .42]]],
  ['star', 'Star', { c: 'shape', d: 20, v: 9, m: 4, put: { s: 2.6, hull: 'hull' } }, [['y', 0, .22, .4, 0, .3], ['y', 0, .22, .4, 0, -.3, 0, 0, P], ['y', 0, .22, .4, .3, 0, 0, 0, 0, 0, -P / 2], ['y', 0, .22, .4, -.3, 0, 0, 0, 0, 0, P / 2], ['y', 0, .22, .4, 0, 0, .3, 0, P / 2], ['y', 0, .22, .4, 0, 0, -.3, 0, -P / 2]]],
  ['gem', 'Gem', { c: 'shape', d: 16, v: 14, m: 3, put: { s: 2.2, hull: 'hull' } }, [['o', .4]]],
  // weapons (handle at the bottom, business end up)
  ['sword', 'Sword', { c: 'weapon', d: 34, v: 16, m: 4 }, [['b', .1, 1.15, .035, 0, .42], ['b', .36, .07, .1, 0, -.18, 0, YE], ['c', .035, .035, .28, 0, -.34, 0, BR], ['s', .06, 0, -.5, 0, YE]]],
  ['hammer', 'Sledgehammer', { c: 'weapon', d: 46, v: 18, m: 12, brk: 2.4 }, [['c', .04, .045, 1.2, 0, 0, 0, BR], ['b', .58, .28, .28, 0, .62]]],
  ['axe', 'Axe', { c: 'weapon', d: 38, v: 16, m: 7, brk: 1.8 }, [['c', .035, .04, 1.1, 0, 0, 0, BR], ['b', .36, .34, .05, .2, .42], ['b', .08, .46, .04, .4, .42, 0, WH]]],
  ['bat', 'Bat', { c: 'weapon', d: 28, v: 10, m: 4, knock: 2 }, [['c', .085, .035, 1.1, 0, .1], ['c', .04, .04, .2, 0, -.5, 0, K]]],
  ['spear', 'Spear', { c: 'weapon', d: 36, v: 15, m: 4, thr: 1.8 }, [['c', .03, .03, 1.7, 0, 0, 0, BR], ['y', 0, .11, .36, 0, 1]]],
  ['mace', 'Mace', { c: 'weapon', d: 40, v: 17, m: 9 }, [['c', .035, .04, .8, 0, 0, 0, BR], ['i', .24, 0, .52], ['y', 0, .07, .2, 0, .8], ['y', 0, .07, .2, .28, .52, 0, 0, 0, 0, -P / 2], ['y', 0, .07, .2, -.28, .52, 0, 0, 0, 0, P / 2]]],
  ['pan', 'Frying Pan', { c: 'weapon', d: 30, v: 12, m: 5, knock: 2.4 }, [['c', .28, .24, .08, 0, .34, 0, 0, P / 2], ['b', .06, .55, .04, 0, -.18, 0, K]]],
  ['wrench', 'Wrench', { c: 'weapon', d: 29, v: 11, m: 5, brk: 2 }, [['b', .1, .8, .05], ['b', .09, .24, .06, .11, .48], ['b', .09, .24, .06, -.11, .48], ['t', .1, .04, 0, -.45]]],
  ['pickaxe', 'Pickaxe', { c: 'weapon', d: 30, v: 17, m: 7, brk: 3 }, [['c', .035, .04, 1.1, 0, 0, 0, BR], ['y', 0, .07, .5, .24, .48, 0, 0, 0, 0, -P / 2 - .25], ['y', 0, .07, .5, -.24, .48, 0, 0, 0, 0, P / 2 + .25]]],
  ['scythe', 'Scythe', { c: 'weapon', d: 42, v: 22, m: 5 }, [['c', .03, .03, 1.6, 0, 0, 0, BR], ['b', .5, .12, .03, .24, .76], ['b', .34, .08, .03, .6, .66, 0, 0, 0, 0, -.5]]],
  ['guitar', 'Guitar', { c: 'weapon', d: 33, v: 20, m: 5, knock: 1.6 }, [['c', .07, .07, .8, 0, -.3, 0, BR], ['b', .46, .34, .1, 0, .32], ['b', .34, .26, .1, 0, .56], ['b', .12, .16, .06, 0, -.76, 0, K], ['c', .07, .07, .02, 0, .44, .06, K, P / 2]]],
  ['fish', 'Giant Fish', { c: 'weapon', d: 26, v: 13, m: 4, knock: 3 }, [['s', .2, 0, .26], ['s', .2, 0, .12], ['c', .17, .05, .5, 0, -.16], ['b', .34, .16, .04, 0, -.46], ['s', .04, .12, .34, .12, K], ['s', .04, -.12, .34, .12, K]]],
  // wearables
  ['tophat', 'Top Hat', { c: 'wear', d: 8, v: 14, m: 1, wear: { slot: 'head', y: .02, jump: .25 } }, [['c', .34, .34, .04], ['c', .21, .22, .42, 0, .22], ['c', .225, .225, .07, 0, .07, 0, RD]]],
  ['crown', 'Crown', { c: 'wear', d: 10, v: 34, m: 2, wear: { slot: 'head', y: .02, armor: .1, speed: .08 } }, [['c', .23, .21, .14, 0, 0], ...[0, 1, 2, 3, 4, 5].map(i => ['y', 0, .06, .18, Math.sin(i * P / 3) * .2, .15, Math.cos(i * P / 3) * .2]), ...[0, 1, 2].map(i => ['s', .035, Math.sin(i * P / 1.5) * .22, 0, Math.cos(i * P / 1.5) * .22, RD])]],
  ['helmet', 'Helmet', { c: 'wear', d: 16, v: 22, m: 5, wear: { slot: 'head', y: -.2, armor: .22 } }, [['h', .29], ['b', .62, .07, .62, 0, 0, 0], ['b', .06, .12, .5, 0, .28, 0, RD]]],
  ['cone', 'Traffic Cone', { c: 'wear', d: 9, v: 7, m: 2, wear: { slot: 'head', y: 0, armor: .06 } }, [['b', .5, .05, .5], ['c', .05, .2, .56, 0, .3], ['c', .1, .135, .13, 0, .3, 0, WH]]],
  ['halo', 'Halo', { c: 'wear', d: 8, v: 30, m: 1, wear: { slot: 'head', y: .14, regen: 2 } }, [['t', .24, .04, 0, 0, 0, 0, P / 2]]],
  ['horns', 'Horns', { c: 'wear', d: 18, v: 20, m: 2, wear: { slot: 'head', y: -.1, ram: .6 } }, [['b', .4, .07, .3], ['c', .05, .08, .24, .2, .12, 0, 0, 0, 0, -.5], ['c', 0, .05, .22, .28, .3, 0, 0, 0, 0, .1], ['c', .05, .08, .24, -.2, .12, 0, 0, 0, 0, .5], ['c', 0, .05, .22, -.28, .3, 0, 0, 0, 0, -.1]]],
  ['bucket', 'Bucket', { c: 'wear', d: 11, v: 6, m: 2, wear: { slot: 'head', y: -.2, armor: .12, flip: 1 } }, [['c', .29, .24, .42], ['c', .27, .23, .02, 0, .205, 0, K], ['t', .28, .02, 0, .2, 0, GY, P / 2]]],
  ['shades', 'Shades', { c: 'wear', d: 5, v: 16, m: 1, wear: { slot: 'face', y: 0, speed: .12 } }, [['b', .16, .11, .04, .1, 0, 0], ['b', .16, .11, .04, -.1, 0, 0], ['b', .4, .03, .04, 0, .05, 0, K]]],
  ['wings', 'Wings', { c: 'wear', d: 12, v: 36, m: 3, wear: { slot: 'back', y: .1, jet: .25 } }, [...[1, -1].flatMap(s => [['b', .5, .16, .04, s * .34, .16, 0, 0, 0, 0, s * .5], ['b', .44, .14, .035, s * .38, 0, 0, 0, 0, 0, s * .2], ['b', .34, .12, .03, s * .32, -.14, 0, 0, 0, 0, -s * .1]])]],
  ['booster', 'Booster Pack', { c: 'wear', d: 15, v: 38, m: 6, wear: { slot: 'back', y: -.02, jet: .45 } }, [['c', .11, .11, .5, .24, 0, 0], ['c', .11, .11, .5, -.24, 0, 0], ['c', 0, .11, .16, .24, .32, 0, RD], ['c', 0, .11, .16, -.24, .32, 0, RD], ['c', .07, .12, .12, .24, -.3, 0, K], ['c', .07, .12, .12, -.24, -.3, 0, K], ['b', .5, .08, .06, 0, .06, 0, GY]]],
  ['vest', 'Armor Vest', { c: 'wear', d: 14, v: 28, m: 8, wear: { slot: 'body', y: 0, armor: .3 } }, [['b', .52, .44, .36], ['b', .56, .06, .39, 0, -.1, 0, K], ['b', .16, .14, .4, .13, .08, 0, K], ['b', .16, .14, .4, -.13, .08, 0, K]]],
  // throwables
  ['bomb', 'Bomb', { c: 'boom', d: 60, v: 14, m: 5, ball: 1, boom: 6 }, [['s', .27], ['c', .07, .07, .08, 0, .28, 0, GY], ['c', .015, .015, .16, .03, .38, 0, BR, 0, 0, -.4], ['s', .035, .07, .45, 0, OR]]],
  ['grenade', 'Grenade', { c: 'boom', d: 48, v: 12, m: 2, boom: 5 }, [['s', .16], ['c', .13, .13, .14, 0, -.06], ['c', .06, .06, .09, 0, .18, 0, K], ['b', .04, .2, .05, .1, .12, 0, GY, 0, 0, .3]]],
  ['dynamite', 'Dynamite', { c: 'boom', d: 90, v: 22, m: 4, boom: 8 }, [['c', .08, .08, .5, 0, 0, .09], ['c', .08, .08, .5, .085, 0, -.05], ['c', .08, .08, .5, -.085, 0, -.05], ['c', .185, .185, .08, 0, 0, 0, K], ['c', .012, .012, .18, 0, .32, 0, WH]]],
  ['rocket', 'Firework', { c: 'boom', d: 55, v: 18, m: 2, boom: 6, fly: 1, thr: 1.5 }, [['c', .1, .1, .5], ['c', 0, .13, .2, 0, .34, 0, YE], ['b', .34, .16, .02, 0, -.2], ['b', .02, .16, .34, 0, -.2], ['c', .015, .015, .5, 0, -.45, 0, BR]]],
  // consumables
  ['medkit', 'Medkit', { c: 'food', d: 9, v: 16, m: 3, heal: 70 }, [['b', .52, .36, .22], ['b', .22, .07, .24, 0, 0, 0, RD], ['b', .07, .22, .24, 0, 0, 0, RD], ['b', .2, .05, .06, 0, .21, 0, K]]],
  ['burger', 'Burger', { c: 'food', d: 7, v: 8, m: 2, heal: 35 }, [['h', .25, 0, .06], ['c', .27, .27, .06, 0, .03, 0, GN], ['c', .25, .25, .08, 0, -.04, 0, BR], ['b', .46, .02, .46, 0, .005, 0, YE], ['c', .25, .22, .1, 0, -.13]]],
  ['apple', 'Apple', { c: 'food', d: 7, v: 5, m: 1, heal: 22, ball: 1 }, [['s', .2], ['c', .015, .015, .12, 0, .22, 0, BR], ['b', .12, .02, .07, .07, .25, 0, GN, 0, 0, .4]]],
  ['soda', 'Soda', { c: 'food', d: 8, v: 10, m: 1, heal: 12, rush: 12 }, [['c', .12, .12, .36], ['c', .1, .12, .03, 0, .195, 0, GY], ['c', .122, .122, .1, 0, 0, 0, WH], ['b', .05, .01, .03, 0, .215, .03, K]]],
  // junk
  ['chair', 'Chair', { c: 'junk', d: 24, v: 6, m: 6 }, [['b', .5, .07, .5], ['b', .5, .6, .06, 0, .32, -.22], ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, z]) => ['b', .06, .46, .06, x * .2, -.25, z * .2])]],
  ['tv', 'Old TV', { c: 'junk', d: 30, v: 10, m: 12 }, [['b', .74, .56, .46], ['b', .52, .42, .02, -.06, 0, .235, 0x3d6f86], ['c', .03, .03, .03, .29, .1, .24, WH, P / 2], ['c', .03, .03, .03, .29, 0, .24, WH, P / 2], ['c', .01, .01, .4, .1, .44, 0, K, 0, 0, -.5], ['c', .01, .01, .4, -.1, .44, 0, K, 0, 0, .5]]],
  ['anvil', 'Anvil', { c: 'junk', d: 55, v: 16, m: 40 }, [['b', .72, .18, .3, 0, .2], ['c', 0, .12, .3, .5, .2, 0, 0, 0, 0, -P / 2], ['b', .26, .2, .22, 0, .02], ['b', .46, .12, .34, 0, -.13]]],
  ['duck', 'Rubber Duck', { c: 'junk', d: 12, v: 18, m: 1, bounce: .9 }, [['s', .28, 0, 0, 0], ['s', .18, 0, .34, .14], ['b', .12, .05, .14, 0, .32, .34, OR], ['s', .03, .08, .4, .28, K], ['s', .03, -.08, .4, .28, K], ['y', 0, .12, .2, 0, .1, -.28, 0, -.9]]],
];
const ring = (n, r, f) => Array.from({ length: n }, (_, i) => f(Math.sin(i * 2 * P / n) * r, Math.cos(i * 2 * P / n) * r, i * 2 * P / n, i));
const B2 = [                                                // added later. Always add at the end: the order is saved
  ['dome', 'Dome', { c: 'shape', d: 14, v: 6, m: 6, put: { s: 3, hull: 'hull' } }, [['h', .38], ['c', .38, .38, .03]]],
  ['cross', 'Cross', { c: 'shape', d: 17, v: 8, m: 6, put: { s: 2.4, hull: 'mesh' } }, [['b', .72, .24, .24], ['b', .24, .72, .24]]],
  ['heart', 'Heart', { c: 'shape', d: 15, v: 12, m: 4, put: { s: 2.4, hull: 'hull' } }, [['s', .19, .14, .12], ['s', .19, -.14, .12], ['c', .315, .02, .42, 0, -.15]]],
  ['disc', 'Disc', { c: 'shape', d: 16, v: 6, m: 4, put: { s: 4, hull: 'hull' } }, [['c', .4, .4, .05]]],
  ['stairs', 'Stairs', { c: 'shape', d: 18, v: 7, m: 8, put: { s: 2, hull: 'mesh' } }, [['b', .6, .15, .6, 0, -.225, 0], ['b', .6, .15, .45, 0, -.075, .075], ['b', .6, .15, .3, 0, .075, .15], ['b', .6, .15, .15, 0, .225, .225]]],
  ['katana', 'Katana', { c: 'weapon', d: 33, v: 20, m: 3 }, [['b', .06, .75, .025, 0, .3], ['b', .055, .5, .024, -.045, .86, 0, 0, 0, 0, .16], ['c', .1, .1, .025, 0, -.09, 0, YE], ['c', .032, .032, .36, 0, -.28, 0, K], ['b', .075, .03, .075, 0, -.2, 0, RD], ['b', .075, .03, .075, 0, -.33, 0, RD]]],
  ['trident', 'Trident', { c: 'weapon', d: 37, v: 22, m: 5, thr: 1.7 }, [['c', .03, .03, 1.5, 0, -.1, 0, BR], ['b', .46, .06, .06, 0, .66], ...[-.2, 0, .2].flatMap(x => [['c', .025, .03, .3, x, .82], ['y', 0, .06, .18, x, 1.05]])]],
  ['flail', 'Flail', { c: 'weapon', d: 42, v: 21, m: 10 }, [['c', .04, .045, .7, 0, -.25, 0, BR], ...[0, 1, 2, 3].map(i => ['t', .045, .014, .02 * i, .16 + i * .085, 0, GY, 0, i % 2 * P / 2]), ['s', .2, .1, .66], ...ring(6, .22, (x, z, r) => ['y', 0, .05, .13, .1 + x, .66, z, 0, P / 2, 0, -r]), ['y', 0, .05, .14, .1, .92]]],
  ['boomerang', 'Boomerang', { c: 'weapon', d: 27, v: 14, m: 2, thr: 1.8 }, [['b', .12, .62, .04, .17, .16, 0, 0, 0, 0, .7], ['b', .12, .62, .04, .17, -.16, 0, 0, 0, 0, -.7], ['b', .125, .08, .045, .02, .33, 0, RD, 0, 0, .7], ['b', .125, .08, .045, .02, -.33, 0, RD, 0, 0, -.7]]],
  ['shovel', 'Shovel', { c: 'weapon', d: 31, v: 13, m: 6, brk: 2.2 }, [['c', .03, .03, 1, 0, -.1, 0, BR], ['b', .3, .34, .035, 0, .55], ['y', 0, .21, .16, 0, .79, 0, 0, 0, P / 4], ['b', .22, .05, .05, 0, -.6, 0, K]]],
  ['umbrella', 'Umbrella', { c: 'weapon', d: 24, v: 16, m: 2, knock: 2.2, glide: 1 }, [['c', .02, .02, 1.1, 0, -.1, 0, K], ['c', .03, .46, .26, 0, .4], ['c', 0, .02, .1, 0, .56, 0, GY], ['t', .07, .02, .06, -.65, 0, BR]]],
  ['blaster', 'Blaster', { c: 'weapon', d: 22, v: 26, m: 4 }, [['b', .16, .56, .2, 0, .2], ['c', .05, .05, .3, 0, .58, .02, K], ['t', .07, .02, 0, .52, .02, 0x4fe0ff, P / 2], ['t', .07, .02, 0, .62, .02, 0x4fe0ff, P / 2], ['b', .1, .12, .3, 0, 0, -.16, K, .3], ['b', .05, .3, .06, 0, .25, .13, YE]]],
  ['keyboard', 'Keyboard', { c: 'weapon', d: 25, v: 12, m: 3, knock: 1.6 }, [['b', .34, 1, .05], ...[0, 1, 2, 3, 4, 5, 6, 7].flatMap(i => [-.1, 0, .1].map(x => ['b', .075, .085, .03, x, -.4 + i * .112, .035, i === 7 && x > 0 ? RD : K]))]],
  ['propeller', 'Propeller Hat', { c: 'wear', d: 8, v: 26, m: 1, wear: { slot: 'head', y: -.14, jump: .2, glide: 1 } }, [['h', .25], ['c', .34, .34, .03, 0, .01, .1, RD], ['c', .02, .02, .16, 0, .3, 0, K], ['b', .62, .02, .09, 0, .38, 0, YE, .15, 0, 0, 16]]],
  ['wizard', 'Wizard Hat', { c: 'wear', d: 9, v: 30, m: 1, wear: { slot: 'head', y: .02, cool: .2 } }, [['c', .4, .4, .03], ['c', .12, .25, .34, 0, .17], ['c', .02, .12, .3, .05, .47, 0, 0, 0, 0, -.35], ['c', .255, .26, .05, 0, .045, 0, YE], ['o', .05, 0, .2, .2, YE]]],
  ['mask', 'Ninja Mask', { c: 'wear', d: 8, v: 28, m: 1, wear: { slot: 'face', y: 0, speed: .08, jump: .1 } }, [['b', .4, .17, .05, 0, -.09], ['b', .4, .06, .05, 0, .1], ['b', .09, .04, .03, .24, .02, -.02, 0, 0, 0, .5], ['b', .09, .04, .03, .25, -.04, -.02, 0, 0, 0, -.3]]],
  ['shell', 'Turtle Shell', { c: 'wear', d: 15, v: 30, m: 9, wear: { slot: 'back', y: 0, armor: .22 } }, [['s', .3, 0, .06], ['s', .3, 0, -.06], ['b', .5, .6, .05, 0, 0, .12, WH], ...ring(5, .17, (x, y, r) => ['x', .07, .09, .05, x, y, -.24, BR, P / 2]), ['x', .08, .1, .05, 0, 0, -.29, BR, P / 2]]],
  ['cape', 'Cape', { c: 'wear', d: 7, v: 24, m: 1, wear: { slot: 'back', y: -.22, speed: .1, glide: 1 } }, [['b', .46, .08, .05, 0, .5, .08], ['b', .5, .5, .03, 0, .24, .03, 0, .12], ['b', .56, .5, .03, 0, -.22, -.06, 0, .25], ['s', .04, .2, .5, .12, YE], ['s', .04, -.2, .5, .12, YE]]],
  ['boots', 'Spring Boots', { c: 'wear', d: 14, v: 25, m: 4, wear: { slot: 'feet', y: 0, jump: .35, soft: 1 } }, [['b', .23, .2, .24, 0, .12, -.02], ['b', .23, .12, .36, 0, .06, .05], ['t', .08, .02, 0, -.03, .02, GY, P / 2], ['t', .08, .02, 0, -.08, .02, GY, P / 2], ['b', .22, .03, .34, 0, -.12, .04, K]]],
  ['freezer', 'Frost Bomb', { c: 'boom', d: 34, v: 16, m: 3, boom: 8, bfx: 'slow' }, [['i', .24], ['t', .25, .03, 0, 0, 0, 0xbfefff, P / 2], ['c', .05, .05, .1, 0, .26, 0, K], ['s', .04, 0, .34, 0, 0x7fe0ff]]],
  ['void', 'Black Hole Bomb', { c: 'boom', d: 30, v: 26, m: 4, ball: 1, boom: 10, suck: 1 }, [['s', .2, 0, 0, 0, 0x08060f], ['t', .3, .035, 0, 0, 0, 0, P / 2 - .3, 0, 0, 5], ['t', .25, .02, 0, 0, 0, 0x8a5cff, P / 2 - .3]]],
  ['molotov', 'Fire Bottle', { c: 'boom', d: 36, v: 13, m: 2, boom: 6, bfx: 'burn' }, [['c', .11, .11, .32], ['c', .04, .11, .12, 0, .22], ['c', .04, .04, .12, 0, .34], ['b', .06, .14, .06, .02, .43, 0, WH, 0, 0, -.3], ['s', .05, .05, .52, 0, OR]]],
  ['pizza', 'Pizza', { c: 'food', d: 8, v: 12, m: 2, heal: 45 }, [['c', .36, .36, .04], ['t', .34, .04, 0, .02, 0, BR, P / 2], ['c', .32, .32, .02, 0, .03, 0, YE], ...ring(6, .2, (x, z) => ['c', .06, .06, .02, x, .045, z, RD])]],
  ['donut', 'Donut', { c: 'food', d: 7, v: 9, m: 1, heal: 25, rush: 4 }, [['t', .18, .1, 0, 0, 0, 0xd9a05a, P / 2], ['t', .18, .095, 0, .02, 0, 0, P / 2], ...ring(9, .18, (x, z, r, i) => ['b', .05, .02, .02, x, .12, z, [WH, YE, BL][i % 3], 0, r * 2])]],
  ['coffee', 'Coffee', { c: 'food', d: 9, v: 14, m: 1, rush: 20 }, [['c', .15, .11, .34], ['c', .16, .16, .04, 0, .18, 0, K], ['c', .146, .134, .12, 0, .02, 0, BR], ['c', .012, .012, .16, .06, .26, 0, RD]]],
  ['melon', 'Watermelon', { c: 'food', d: 16, v: 9, m: 6, heal: 40, ball: 1 }, [['s', .3], ...[0, 1, 2, 3].map(i => ['t', .298, .012, 0, 0, 0, 0x1e5a22, 0, i * P / 4]), ['c', .015, .02, .08, 0, .32, 0, BR]]],
  ['tire', 'Tire', { c: 'junk', d: 22, v: 7, m: 9, knock: 1.8, bounce: .8 }, [['t', .3, .13], ['c', .2, .2, .12, 0, 0, 0, GY, P / 2], ['c', .06, .06, .16, 0, 0, 0, K, P / 2]]],
  ['cactus', 'Cactus', { c: 'junk', d: 32, v: 13, m: 5 }, [['c', .18, .14, .22, 0, -.36, 0, 0xc06a3c], ['c', .12, .13, .62, 0, .04], ['s', .12, 0, .35], ['c', .06, .06, .2, .19, .06, 0, 0, 0, 0, P / 2], ['c', .06, .06, .2, .27, .15], ['c', .06, .06, .16, -.18, -.04, 0, 0, 0, 0, P / 2], ['c', .06, .06, .18, -.24, .04], ['o', .07, .03, .49, 0, PK]]],
  ['gnome', 'Garden Gnome', { c: 'junk', d: 26, v: 17, m: 7 }, [['c', .16, .2, .34, 0, -.14], ['s', .14, 0, .12, 0, 0xf0c09a], ['c', 0, .17, .36, 0, .36, 0, RD], ['c', .13, .02, .24, 0, -.02, .09, WH], ['s', .035, 0, .13, .14, 0xe89a7a], ['b', .12, .08, .2, .1, -.33, .06, K], ['b', .12, .08, .2, -.1, -.33, .06, K], ['b', .34, .06, .36, 0, -.1, 0, K]]],
  ['trophy', 'Trophy', { c: 'junk', d: 28, v: 32, m: 6 }, [['c', .22, .1, .34, 0, .2], ['c', .04, .05, .16, 0, -.04], ['b', .28, .14, .28, 0, -.18, 0, K], ['t', .1, .025, .24, .22], ['t', .1, .025, -.24, .22], ['o', .07, 0, .2, .18, WH]]],
];
// material variants: name, tint, texture layer, rough, metal (<0 = glows), damage x, value x, rarity weight, effect,
// and what makes it special: sp: time between hits x, brk: walls x, kn: push x, thr: throw x, m: weight x, reach: + metres, crit/frail: chance,
// leech: share of damage you get back, cool: special recharge x, ghost: through walls and armor, pull, boom: explodes when thrown, tr: see-through,
// hp: strength as a placed shape, wear: bonus when worn, safe: effect it protects from; say/ws: the same in words
const IM = [
  ['Wooden', 0xb98350, 1, .85, 0, .8, .7, 24, '', { sp: .85, hp: 700, wear: { jump: .06 }, say: 'quick', ws: '+jump' }], ['Stone', 0x9b9a94, 5, .9, 0, 1, .9, 22, '', { sp: 1.1, brk: 1.5, m: 1.3, hp: 2200, wear: { armor: .05 }, say: 'breaks walls', ws: '+armor' }],
  ['Rusty', 0xb5653a, 11, .85, .5, 1.05, 1, 17, 'rust', { hp: 3000, wear: { ram: .15 }, say: 'weakens armor', ws: '+ram' }], ['Steel', 0xc3ccd6, 10, .32, .9, 1.3, 1.6, 12, '', { reach: .6, thr: 1.15, hp: 5700, wear: { armor: .08 }, say: 'longer reach', ws: '+armor' }],
  ['Rubber', 0x3f464f, 15, .7, 0, .9, 1.3, 9, 'bounce', { kn: 2, hp: 3000, wear: { soft: .5 }, say: 'huge knockback', ws: 'soft landings' }], ['Frozen', 0x9fdcf5, 9, .12, .1, 1.35, 2.2, 6, 'slow', { hp: 1000, wear: {}, safe: 'burn', say: 'freezes', ws: 'fireproof' }],
  ['Toxic', 0x8be02a, 14, .5, -.7, 1.45, 2.6, 4.5, 'poison', { hp: 1500, wear: {}, safe: 'poison', say: 'poisons', ws: 'poison proof' }], ['Golden', 0xffc04a, 12, .22, 1, 1.5, 5, 2.8, '', { crit: .2, hp: 4000, wear: { speed: .06 }, say: '20% chance of double damage', ws: '+speed' }],
  ['Molten', 0xff5a1c, 5, .6, -1, 1.8, 6, 1.8, 'burn', { hp: 2500, wear: {}, safe: 'slow', say: 'burns', ws: 'freeze proof' }], ['Cosmic', 0x8a5cff, 14, .25, -1, 2.2, 10, .9, 'lift', { hp: 6500, wear: { jet: .1 }, say: 'lifts targets', ws: '+jetpack' }],
];
const IM2 = [
  ['Glass', 0xd6f2f6, 8, .05, .1, 1.9, 1.4, 8, '', { frail: .12, tr: .42, hp: 320, wear: { speed: .1 }, say: 'hits very hard but can shatter', ws: '+speed' }],
  ['Candy', 0xff8fc4, 3, .25, 0, .95, 1.5, 8, 'sticky', { hp: 800, wear: { regen: .8 }, say: 'glues feet down', ws: 'heals over time' }],
  ['Feather', 0xfbfaf4, 0, .95, 0, .75, 1.8, 6, '', { sp: .62, m: .3, thr: 1.2, hp: 400, wear: { jump: .15, glide: 1 }, say: 'super fast', ws: '+jump, you glide' }],
  ['Magnetic', 0xd0433c, 10, .3, .7, 1.2, 2.2, 5, '', { pull: 1, kn: 1.3, hp: 3500, wear: { ram: .25 }, say: 'pulls targets in', ws: '+ram' }],
  ['Obsidian', 0x3a3048, 13, .1, .35, 1.5, 3, 3.5, '', { sp: 1.2, brk: 2, m: 1.6, hp: 8800, wear: { armor: .1, ram: .15 }, say: 'crushes walls', ws: '+armor, +ram' }],
  ['Charged', 0xffe84a, 14, .3, -.8, 1.35, 3.2, 3, 'shock', { hp: 3000, wear: { speed: .1 }, safe: 'shock', say: 'cuts their jetpack', ws: '+speed, shock proof' }],
  ['Crystal', 0xff9af0, 13, .04, -.25, 1.3, 4, 2.4, '', { cool: .55, hp: 2400, wear: { cool: .12 }, say: 'special recharges twice as fast', ws: 'faster abilities' }],
  ['Unstable', 0xff2f6a, 16, .5, -1, 1.5, 3.5, 2.4, '', { boom: 3.6, kn: 1.5, hp: 900, wear: { ram: .5 }, say: 'explodes when thrown', ws: '+++ram' }],
  ['Cursed', 0x8d1030, 5, .5, -.5, 1.6, 6.5, 1.5, '', { leech: .3, hp: 3500, wear: { leech: .06 }, say: 'steals health', ws: 'hits heal you' }],
  ['Phantom', 0xa8fff0, 8, .2, -.45, 1.6, 7.5, 1.2, '', { ghost: 1, tr: .5, hp: 1800, wear: { armor: .05, speed: .05 }, say: 'hits through walls and armor', ws: '+armor, +speed' }],
];
export const RARITY = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary'];
export const RCOL = ['#b9bec6', '#6fcf63', '#4aa8ff', '#c077ff', '#ffb02e'];

// ---------- wall forms. Origin: centre of the bottom edge, y = 0 is the level ----------
const t = .3, H = 4, hw = 2;
const fromBoxes = (bs, extra = []) => ({ boxes: bs, geo: assemble([...bs.map(([w, h, d, x, y, z]) => ['b', w, h, d, x, y, z]), ...extra]) });
const wedge = prism([[-2, 0], [2, 0], [2, 4]], 4);      // ramp rising towards +x
const slab = prism([[-2, 0], [-1.7, 0], [2, 3.7], [2, 4]], 4);
const gable = prism([[-2, 0], [2, 0], [2, 1.75], [0, 3.75], [-2, 1.75]], t);
const F = {
  wall: { n: 'Wall', cls: 'edge', hp: 1, ...fromBoxes([[4, H, t, 0, 2, 0]]) },
  window: { n: 'Window Wall', cls: 'edge', hp: .85, ...fromBoxes([[4, 1.3, t, 0, .65, 0], [4, 1.1, t, 0, 3.45, 0], [1.1, 1.6, t, -1.45, 2.1, 0], [1.1, 1.6, t, 1.45, 2.1, 0]], [['b', .08, 1.6, .1, 0, 2.1, 0], ['b', 1.8, .08, .1, 0, 2.1, 0]]) },
  doorway: { n: 'Doorway', cls: 'edge', hp: .8, ...fromBoxes([[1.1, H, t, -1.45, 2, 0], [1.1, H, t, 1.45, 2, 0], [1.8, 1.2, t, 0, 3.4, 0]]) },
  door: { n: 'Door Wall', cls: 'edge', hp: 1, door: [1.8, 2.8, .16, 0, 1.4, 0], ...fromBoxes([[1.1, H, t, -1.45, 2, 0], [1.1, H, t, 1.45, 2, 0], [1.8, 1.2, t, 0, 3.4, 0]]) },
  half: { n: 'Half Wall', cls: 'edge', hp: .6, ...fromBoxes([[4, 1.6, t, 0, .8, 0]], [['b', 4, .12, .42, 0, 1.6, 0]]) },
  bars: { n: 'Bars', cls: 'edge', hp: .6, boxes: [[4, H, .14, 0, 2, 0]], geo: assemble([['b', 4, .16, .16, 0, .08, 0], ['b', 4, .16, .16, 0, 3.92, 0], ['b', 4, .1, .1, 0, 2, 0], ...[-1.9, -1.42, -.95, -.47, 0, .47, .95, 1.42, 1.9].map(x => ['b', .1, 3.8, .1, x, 2, 0])]) },
  gable: { n: 'Gable', cls: 'edge', hp: .7, hull: gable.pts, geo: gable.geo },
  arch: { n: 'Arch', cls: 'edge', hp: .9, ...fromBoxes([[.5, H, .4, -1.75, 2, 0], [.5, H, .4, 1.75, 2, 0], [3, .6, .4, 0, 3.7, 0]], [['b', .7, .5, .38, -1.3, 3.3, 0, 0, 0, 0, .78], ['b', .7, .5, .38, 1.3, 3.3, 0, 0, 0, 0, -.78]]) },
  slit: { n: 'Arrow Slit', cls: 'edge', hp: 1.1, ...fromBoxes([[1.8, H, .45, -1.1, 2, 0], [1.8, H, .45, 1.1, 2, 0], [.4, 1.2, .45, 0, .6, 0], [.4, 1.2, .45, 0, 3.4, 0]]) },
  battlement: { n: 'Battlement', cls: 'edge', hp: .9, ...fromBoxes([[4, 1.1, .5, 0, .55, 0], [.8, .8, .5, -1.6, 1.5, 0], [.8, .8, .5, 0, 1.5, 0], [.8, .8, .5, 1.6, 1.5, 0]]) },
  floor: { n: 'Floor', cls: 'flat', hp: .9, ...fromBoxes([[4, t, 4, 0, 0, 0]]) },
  hatch: { n: 'Hatch', cls: 'flat', hp: .9, door: [1.9, .16, 1.9, 0, 0, 0], ...fromBoxes([[4, t, 1.05, 0, 0, 1.475], [4, t, 1.05, 0, 0, -1.475], [1.05, t, 1.9, 1.475, 0, 0], [1.05, t, 1.9, -1.475, 0, 0]]) },
  ramp: { n: 'Ramp', cls: 'vol', hp: 1.2, hull: wedge.pts, geo: wedge.geo },
  roof: { n: 'Roof', cls: 'vol', hp: .8, hull: slab.pts, geo: slab.geo },
  pillar: { n: 'Pillar', cls: 'post', hp: .8, ...fromBoxes([[.7, H, .7, 0, 2, 0]], [['b', .95, .25, .95, 0, .125, 0], ['b', .95, .25, .95, 0, 3.875, 0]]) },
};
// wall materials: name, tint, layer, rough, metal, hp, value, weight, transparent
const WM = [
  ['Wood', 0xb08050, 1, .85, 0, 90, 4, 18], ['Plank', 0xd2a468, 2, .8, 0, 110, 4, 16], ['Bamboo', 0xc6c06a, 3, .7, 0, 80, 4, 9], ['Brick', 0xb5553f, 4, .9, 0, 230, 8, 13],
  ['Stone', 0xa5a39b, 5, .95, 0, 280, 9, 12], ['Concrete', 0xb9bab8, 6, .9, 0, 340, 10, 12], ['Marble', 0xece8e1, 7, .2, 0, 300, 15, 5], ['Glass', 0xbfe6ee, 8, .05, .1, 40, 6, 7, .32],
  ['Ice', 0x9bd8f2, 9, .08, 0, 130, 9, 4, .7], ['Steel', 0xaab4bf, 10, .35, .85, 720, 24, 5], ['Rusted Iron', 0xa4603c, 11, .85, .5, 420, 13, 7], ['Gold', 0xffc04a, 12, .22, 1, 500, 60, 1.2],
  ['Obsidian', 0x2b2436, 13, .12, .3, 1100, 48, 1.6], ['Neon', 0x23e6d2, 14, .4, -.8, 260, 22, 2.4], ['Rubber', 0x41474f, 15, .75, 0, 380, 16, 3],
];
// ---------- traps ----------
const base = ['b', 1.8, .12, 1.8, 0, .06, 0];
const TR = [
  ['spikes', 'Spikes', 30, [base, ...[-.6, 0, .6].flatMap(x => [-.6, 0, .6].map(z => ['y', 0, .13, .6, x, .4, z, WH]))]],
  ['saw', 'Saw Blade', 38, [base, ['c', .9, .9, .05, 0, .45, 0, GY, 0, 0, 0, 14], ...[0, 1, 2, 3, 4, 5, 6, 7].map(i => ['y', 0, .16, .22, Math.sin(i * P / 4) * .95, .45, Math.cos(i * P / 4) * .95, WH, P / 2, i * P / 4, 0, 14]), ['c', .12, .16, .5, 0, .25, 0, K]]],
  ['flamer', 'Flame Jet', 34, [base, ['c', .22, .34, .4, 0, .3, 0, K], ['c', .28, .22, .1, 0, .52, 0, OR]]],
  ['mine', 'Landmine', 70, [['c', .5, .6, .16, 0, .08], ['c', .22, .22, .08, 0, .19, 0, RD]]],
  ['tesla', 'Shock Coil', 32, [base, ['c', .1, .2, 1.4, 0, .8, 0, K], ['t', .3, .07, 0, .5, 0, 0xd98a4a, P / 2], ['t', .25, .06, 0, .8, 0, 0xd98a4a, P / 2], ['t', .2, .06, 0, 1.1, 0, 0xd98a4a, P / 2], ['s', .26, 0, 1.6, 0, 0x9fe8ff]]],
  ['launch', 'Launch Pad', 0, [base, ['b', 1.5, .1, 1.5, 0, .2, 0, OR], ['y', 0, .4, .08, 0, .29, 0, WH]]],
  ['tramp', 'Trampoline', 0, [['t', .85, .08, 0, .5, 0, 0, P / 2], ['c', .8, .8, .03, 0, .5, 0, BL], ...[0, 1, 2, 3].map(i => ['c', .05, .05, .5, Math.sin(i * P / 2) * .85, .25, Math.cos(i * P / 2) * .85, K])]],
  ['glue', 'Glue Puddle', 4, [['c', .95, 1.05, .05, 0, .025], ['c', .4, .5, .05, .7, .02, .6], ['s', .12, .2, .04, -.3, WH]]],
  ['slick', 'Ice Slick', 2, [['c', 1.05, 1.1, .04, 0, .02], ['c', .5, .55, .04, -.8, .02, .5]]],
  ['fan', 'Wind Fan', 0, [base, ['t', .85, .08, 0, .4, 0, K, P / 2], ...[0, 1, 2, 3].map(i => ['b', .75, .04, .26, Math.cos(i * P / 2) * .42, .4, -Math.sin(i * P / 2) * .42, GY, .35, i * P / 2, 0, 18]), ['c', .12, .12, .2, 0, .4, 0, RD]]],
  ['glove', 'Boxing Glove', 26, [base, ['c', .08, .08, .8, 0, .5, 0, GY], ['s', .34, 0, 1, .1, RD], ['b', .34, .2, .3, 0, .72, 0, WH], ['s', .16, .3, 1, .18, RD]]],
  ['turret', 'Turret', 16, [base, ['c', .16, .3, .6, 0, .4, 0, K], ['b', .5, .36, .56, 0, .86, 0], ['c', .05, .05, .6, .12, .88, .5, K, P / 2], ['c', .05, .05, .6, -.12, .88, .5, K, P / 2], ['s', .07, 0, 1.06, .2, RD]]],
  ['laser', 'Laser Post', 44, [['b', .5, .12, .5, 0, .06, 0], ['b', .24, 2.6, .24, 0, 1.4, 0], ...[.5, 1.1, 1.7, 2.3].map(y => ['b', .28, .12, .28, 0, y, 0, RD])]],
  ['vortex', 'Gravity Well', 10, [base, ['t', .6, .07, 0, .6, 0, 0x8a5cff, P / 2, 0, 0, 6], ['o', .28, 0, .9, 0, 0x8a5cff, 0, 0, 0, 5]]],
  ['banana', 'Banana Peel', 3, [['s', .12, 0, .1, 0, YE], ...[0, 1, 2, 3].map(i => ['b', .12, .04, .5, Math.sin(i * P / 2) * .26, .06, Math.cos(i * P / 2) * .26, YE, .15, i * P / 2])]],
];
const TT = [['Basic', 0xa3a8ae, 10, .7, 8, 20], ['Sturdy', 0x62b457, 10, 1, 14, 11], ['Heavy', 0x3f8fe0, 10, 1.4, 22, 6], ['Savage', 0xb45cff, 10, 1.9, 36, 3], ['Insane', 0xffb02e, 12, 2.6, 60, 1]];

// ---------- build the master list ----------
export const T = [], GEO = {}, BYNAME = {};
// How much a piece can take. What players build is far tougher than the city, which is there to be flown through.
export const fullHp = (t, nat) => Math.round(t.hp * (t.k === 'wall' ? (nat ? 2.5 : 8) : t.k === 'chest' && !nat ? 4 : 1));
const rar = v => v >= 120 ? 4 : v >= 50 ? 3 : v >= 24 ? 2 : v >= 10 ? 1 : 0;
const add = o => { o.i = T.length; o.r = rar(o.v); T.push(o); BYNAME[o.name] = o.i; return o; };

const shapeOf = ([g, , st, parts]) => {
  const geo = assemble(parts); geo.computeBoundingBox(); const b = geo.boundingBox, c = b.getCenter(new THREE.Vector3());
  geo.translate(-c.x, -c.y, -c.z); geo.computeBoundingBox(); geo.computeBoundingSphere();
  GEO[g] = { geo, half: b.getSize(new THREE.Vector3()).multiplyScalar(.5), ball: st.ball ? Math.max(.12, b.max.x) : 0, cy: c.y, c }; const u = st.put; if (!u) return;
  const big = geo.clone().rotateY(u.ry || 0); big.computeBoundingBox(); const z = big.boundingBox.getSize(new THREE.Vector3()), k = u.s / Math.max(z.x, z.z); big.scale(k, k, k); big.translate(0, z.y * k / 2, 0);   // the same shape as a building block, standing on y = 0
  const uv = big.attributes.uv; for (let i = 0; i < uv.array.length; i++) uv.array[i] *= k; big.computeBoundingSphere(); GEO[g + '_b'] = { geo: big, half: z.multiplyScalar(k / 2), solid: u.hull };
};
const items = ([g, n, st], mats) => {
  for (const [mn, tint, layer, ro, me, dm, vm, w, fx, x] of mats)
    add({ k: 'item', g, name: `${mn} ${n}`, cat: st.c, col: tint, mat: [layer, ro, me], dmg: Math.round(st.d * dm), v: Math.max(1, Math.round(st.v * vm)), w: w * (st.c === 'junk' || st.c === 'shape' ? 1.2 : 1), m: st.m * (x.m || 1), fx, mt: x, tr: x.tr || 0,
      ...(st.put && { put: 1, cls: 'block', b: g + '_b', hp: x.hp, rub: fx === 'bounce' }), sp: x.sp || 1, cool: x.cool || 1, reach: x.reach || 0, glide: st.glide, bfx: st.bfx, suck: st.suck, puff: st.puff, soft: st.soft, bits: st.bits, eat: st.eat,
      brk: (st.brk || 1) * (x.brk || 1), knock: (st.knock || 1) * (x.kn || 1), thr: (st.thr || 1) * (x.thr || 1), boom: st.boom ? st.boom * (1 + vm * .06) * (x.boom ? 1.3 : 1) : x.boom || 0, fly: st.fly, heal: st.heal ? Math.round(st.heal * (.8 + vm * .12)) : 0, rush: st.rush ? st.rush * (.8 + vm * .2) : 0,
      wear: st.wear && { ...st.wear, mul: .8 + Math.min(vm, 6) * .2 }, bounce: fx === 'bounce' ? .85 : st.bounce || .25 });
};
[...A, ...B2, ...MORE, ...EXTRA, ...PLUS].forEach(shapeOf); for (const [k, v] of Object.entries({ ...BITS, ...EXTRA_BITS, ...PLUS_BITS })) shapeOf(['b_' + k, '', {}, v]); A.forEach(a => items(a, IM));
for (const g in F) {
  const f = F[g]; f.geo.computeBoundingSphere(); GEO[g] = { geo: f.geo, form: f, half: new THREE.Vector3(...(f.cls === 'flat' ? [2, .15, 2] : f.cls === 'vol' ? [2, 2, 2] : f.cls === 'post' ? [.45, 2, .45] : [2, g === 'half' || g === 'battlement' ? 1 : 2, .2])) };
  if (f.door) { GEO[g + '_door'] = { geo: assemble([['b', ...f.door.slice(0, 3), 0, 0, 0], g === 'door' ? ['s', .07, .7, 0, .12, YE] : ['b', .4, .06, .06, 0, .12, .6, K]]) }; }
  for (const [mn, tint, layer, ro, me, hp, v, w, tr] of WM)
    add({ k: 'wall', put: 1, g, cls: f.cls, name: `${mn} ${f.n}`, col: tint, mat: [layer, ro, me], hp: Math.round(hp * f.hp), v, w: w * (g === 'wall' ? 2.6 : g === 'floor' || g === 'door' ? 1.8 : 1), m: 14, dmg: 18, tr: tr || 0, rub: mn === 'Rubber', wm: mn, brk: 1.4, knock: 1.5, thr: 1, bounce: .2 });
}
for (const [g, n, d, parts] of TR) {
  const geo = assemble(parts); geo.computeBoundingBox(); geo.computeBoundingSphere(); const b = geo.boundingBox;
  GEO[g] = { geo, half: b.getSize(new THREE.Vector3()).multiplyScalar(.5), trap: 1 };
  TT.forEach(([tn, tint, layer, mul, v, w], tier) => add({ k: 'trap', put: 1, g, cls: 'free', name: `${tn} ${n}`, col: g === 'glue' ? 0xe9d98a : g === 'slick' ? 0xa8e4fa : tint, mat: [layer, .4, g === 'slick' ? 0 : .6], tdmg: Math.round(d * mul), mul, tier, hp: 60 + 70 * tier, v, w, m: 8, dmg: 16, brk: 1, knock: 1, thr: 1, bounce: .2 }));
}
{
  const geo = assemble([['b', 1.3, .62, .84, 0, .33, 0], ['b', 1.36, .3, .9, 0, .8, 0], ['b', 1.38, .08, .92, 0, .63, 0, K], ['b', .1, .96, .94, .48, .48, 0, YE], ['b', .1, .96, .94, -.48, .48, 0, YE], ['b', .22, .26, .06, 0, .64, .47, YE], ['b', .06, .1, .08, 0, .62, .48, K]]);
  geo.computeBoundingSphere(); GEO.chest = { geo, half: new THREE.Vector3(.68, .48, .46), trap: 1 };
  add({ k: 'chest', put: 1, g: 'chest', cls: 'free', name: 'Chest', col: 0x9b6233, mat: [2, .7, 0], hp: 420, v: 12, w: 1, m: 10, dmg: 22, brk: 1, knock: 1, thr: 1, bounce: .2 });
}
A.forEach(a => items(a, IM2)); for (const l of [B2, MORE, EXTRA, PLUS]) l.forEach(a => items(a, [...IM, ...IM2]));
export const geoOf = t => t.b || t.g;                       // the shape a thing has once it is built
export const CHEST = BYNAME.Chest;
export const ITEMS = T.filter(t => t.k === 'item'), WALLS = T.filter(t => t.k === 'wall'), TRAPS = T.filter(t => t.k === 'trap');
export const wallType = (form, mat) => BYNAME[`${mat} ${F[form].n}`];
export const trapType = (g, tier) => TRAPS.find(t => t.g === g && t.tier === tier).i;

const bag = list => { const s = list.reduce((a, t) => a + t.w, 0); return r => { let x = r * s; for (const t of list) if ((x -= t.w) <= 0) return t.i; return list[0].i; }; };
const bI = bag(ITEMS), bW = bag(WALLS), bT = bag(TRAPS), bRare = bag(T.filter(t => t.r >= 2));
export const lootType = (r = Math.random) => { const x = r(); return x < .58 ? bI(r()) : x < .9 ? bW(r()) : x < .98 ? bT(r()) : CHEST; };
export const rareType = (r = Math.random) => bRare(r());

export function describe(i) {
  const t = T[i], s = [];
  if (t.k === 'wall') s.push(`${fullHp(t)} HP`, 'click to build');
  else if (t.k === 'trap') s.push(t.tdmg ? `${t.tdmg} trap damage` : 'launches anyone', 'click to place');
  else if (t.k === 'chest') s.push('keeps your loot safe', 'click to place');
  else {
    if (t.cat === 'boom') s.push('click to throw', t.suck ? 'sucks everyone in' : t.soft ? 'no damage to walls' : t.bits ? 'bursts again and again' : 'explodes', ...(t.bfx || '').split(' ').filter(Boolean).map(f => 'people get ' + (FXNAME[f] || f))); else if (t.boom) s.push('explodes when thrown');
    if (t.heal) s.push(`heals ${t.heal}`);
    if (t.rush) s.push(`${Math.round(t.rush)}s speed rush`); if (t.eat) { const e = t.eat; if (e.guard) s.push(`shields you for ${e.guard}s`); if (e.rage) s.push(`hit harder for ${e.rage}s`); if (e.leap) s.push('launches you, then you glide'); }
    if (t.wear) { const w = t.wear, p = v => Math.round(v * w.mul * 100); if (w.armor) s.push(`+${p(w.armor)}% armor`); if (w.speed) s.push(`+${p(w.speed)}% speed`); if (w.jet) s.push(`+${p(w.jet)}% jetpack`); if (w.jump) s.push(`+${p(w.jump)}% jump`); if (w.ram) s.push(`+${p(w.ram)}% ram`); if (w.regen) s.push('heals over time'); if (w.soft) s.push('no fall damage'); if (w.glide) s.push('you glide'); if (w.punch) s.push(`+${Math.round(w.punch * w.mul)} fist damage`); if (w.cool) s.push(`abilities recharge ${p(w.cool)}% faster`); s.push(`${t.name.split(" ")[0]}: ${t.mt.ws}`, 'click to wear'); }
    if (t.cls === 'block') s.push(`click to place (${fullHp(t)} HP)`);
    const g = styleOf(t); s.push(g.shoot ? `${Math.max(1, Math.round(t.dmg * g.d))}${g.n > 1 ? ' x ' + g.n : ''} dmg` : `${t.dmg} dmg`); if (t.cat === 'weapon' || t.cat === 'junk' || t.cls === 'block') s.push(styleOf(t).say);
    if (t.brk > 1) s.push(`x${Math.round(t.brk * 10) / 10} vs walls`);
    if (!t.wear && !(t.mt.boom && t.boom)) s.push(t.mt.say); if (t.glide) s.push('you glide while holding it');
  }
  s.push(`worth ${t.v}`);
  return s.join(' · ');
}
export const skill = i => { const s = specOf(T[i]); return s ? `${s.name}: ${s.say}` : ''; };   // its ability in words
