// Shared helpers for the item lists in plus-*.js. Same part format as catalog.js:
// [kind, ...dims, x, y, z, colour, rx, ry, rz, spin]. Colour 0 = tinted by the material.
export const P = Math.PI, H = P / 2;
export const K = 0x22252a, GY = 0x8a8f96, RD = 0xd63a2f, YE = 0xffc531, WH = 0xf4f1ea, BR = 0x7a4b28, GN = 0x4a9c3f, OR = 0xff7a1a, BL = 0x2f7de0, PK = 0xf28ab2, CY = 0x7fe6ff, TN = 0xd9a05a, SK = 0xf0c09a, PU = 0x8a5cff;
export const ring = (n, r, f) => Array.from({ length: n }, (_, i) => f(Math.sin(i * 2 * P / n) * r, Math.cos(i * 2 * P / n) * r, i * 2 * P / n, i));
export const two = f => [1, -1].flatMap(f), row = (n, f) => Array.from({ length: n }, (_, i) => f(i, n > 1 ? i / (n - 1) - .5 : 0));
export const stick = (h, y = 0, col = BR, r = .035) => ['c', r, r * 1.15, h, 0, y, 0, col];
export const grip = (y = -.1, z = -.12, col = K) => ['b', .07, .1, .22, 0, y, z, col, -.35];   // the handle of a gun, under its body
