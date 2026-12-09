// 300 more kinds of things (plus-a.js, plus-b.js, plus-c.js), split into what catalog.js and moves.js read.
// Always add at the end: the order is saved.
import { H, K, GY, WH, OR, PK, YE, BL, ring } from './kit.js';
import { PLUS_A } from './plus-a.js';
import { PLUS_B } from './plus-b.js';
import { PLUS_C } from './plus-c.js';

const L = [...PLUS_A, ...PLUS_B, ...PLUS_C];

export const PLUS = L.map(([g, n, st, parts]) => [g, n, st, parts]);
export const PLUS_ABILITIES = Object.fromEntries(L.map(e => [e[0], e[4]]));
export const PLUS_STYLE = {}, PLUS_GUNS = {};
for (const [g, , , , , click] of L) {
  if (typeof click === 'string') PLUS_STYLE[click] = PLUS_STYLE[click] ? PLUS_STYLE[click] + ' ' + g : g;
  else if (click) PLUS_GUNS[g] = click;
}

// ---------- new little things that fly out of them ----------
export const PLUS_BITS = {
  web: [...ring(6, .14, (x, y, a) => ['b', .01, .28, .01, x / 2, y / 2, 0, WH, 0, 0, -a]), ['t', .1, .006, 0, 0, 0, WH], ['t', .05, .006, 0, 0, 0, WH]],
  fishy: [['s', .1, 0, 0, 0, BL], ['c', .07, .1, .14, 0, 0, -.1, BL, H], ['y', 0, .08, .1, 0, 0, -.2, OR, -H], ['s', .02, .05, .03, .06, K]],
  petal: [['s', .06, 0, 0, 0, PK], ['s', .04, 0, 0, .06, PK], ['s', .02, 0, .01, 0, YE]],
  dart: [['c', .025, .025, .2, 0, 0, 0, OR, H], ['h', .03, 0, 0, .1, BL, H], ['c', .03, .03, .02, 0, 0, -.1, GY, H]],
};
