// How every item fights: a swing style for normal hits, and one special attack of its own.
// Both the attacker (combat.js) and the anti-cheat (guard.js) read their limits from here.

// d: damage x, cd: time between hits x, reach: metres, c: how wide (cosine), n: how many people one swing can hit, kn: push x
export const STYLE = {
  slash: { n: 3, d: 1, cd: 1, reach: 3.5, c: .05, kn: 1, say: 'wide slash' },
  stab: { n: 1, d: 1.1, cd: 1.1, reach: 5.2, c: .8, kn: .8, say: 'long stab' },
  smash: { n: 1, d: 1.25, cd: 1.5, reach: 3.2, c: .35, kn: 1.2, splash: 2.6, say: 'heavy smash' },
  bash: { n: 2, d: 1, cd: 1.15, reach: 3.2, c: .3, kn: 1.5, say: 'knockback' },
  jab: { n: 1, d: .8, cd: .65, reach: 2.8, c: .4, kn: .7, say: 'fast jabs' },
};
const style = { sword: 'slash', axe: 'slash', scythe: 'slash', star: 'slash', spear: 'stab', pyramid: 'stab', gem: 'stab', hammer: 'smash', mace: 'smash', pickaxe: 'smash', anvil: 'smash', tv: 'smash', cube: 'smash', cylinder: 'smash', hex: 'smash', bat: 'bash', pan: 'bash', guitar: 'bash', fish: 'bash', chair: 'bash' };
export const styleOf = t => STYLE[t ? style[t.g] || (t.k === 'item' ? 'jab' : 'smash') : 'jab'];

// Special attacks: [name, kind, cooldown, damage x, options]
// kinds: dash (charge forward), spin (all around you), cone (everything in front), wave (runs along the ground),
//        beam (instant line), shot (flying copies of the item), throw (a much harder throw)
// r: range, kn: push, up: lift, rag: seconds limp, wall: damage x against walls, fx: status effect, n: number of shots
const S = {
  fists: ['Uppercut', 'cone', 3, 1.8, { r: 3.2, c: .3, kn: 6, up: 20, rag: 1 }],
  cube: ['Block Shot', 'shot', 4, 1.6, { r: 34, v: 46, kn: 16 }],
  sphere: ['Bowling', 'wave', 5, 1.6, { r: 20, kn: 18, up: 9, rag: 1.2 }],
  pyramid: ['Spike Row', 'wave', 5, 1.5, { r: 15, kn: 3, up: 19 }],
  cylinder: ['Steam Roller', 'dash', 5, 1.5, { r: 2.4, v: 40, kn: 20, up: 6, rag: 1 }],
  ring: ['Ring Toss', 'shot', 4.5, 1.6, { r: 26, v: 40, kn: -20, up: 7 }],
  hex: ['Hex Burst', 'shot', 5, .9, { r: 16, v: 36, n: 6, fan: 6.283, kn: 12 }],
  star: ['Star Storm', 'shot', 4.5, .5, { r: 28, v: 52, n: 5, fan: .5, kn: 5 }],
  gem: ['Prism Beam', 'beam', 5, 1.5, { r: 28, kn: 8 }],
  sword: ['Dash Slash', 'dash', 4.5, 1.2, { r: 2.6, v: 44, kn: 10, up: 6 }],
  hammer: ['Quake', 'wave', 7, 1.1, { r: 17, w: 3, kn: 8, up: 17, rag: 1.2, wall: 1.6 }],
  axe: ['Whirlwind', 'spin', 5.5, 1, { r: 4.6, kn: 14, up: 6 }],
  bat: ['Home Run', 'cone', 5, 1.2, { r: 3.8, c: .2, kn: 46, up: 18, rag: 1.6 }],
  spear: ['Skewer', 'beam', 5, 1.2, { r: 12, kn: 14, pierce: 1 }],
  mace: ['Skull Crack', 'cone', 6, 1.3, { r: 3.6, c: .4, kn: 4, up: 4, rag: 2 }],
  pan: ['Gong', 'spin', 6, .7, { r: 7, kn: 12, up: 5, rag: 1.7 }],
  wrench: ['Bolt Spray', 'shot', 4.5, .28, { r: 24, v: 56, n: 6, fan: .35, kn: 3 }],
  pickaxe: ['Drill', 'dash', 5.5, 1.1, { r: 2.2, v: 34, kn: 8, up: 4, wall: 4 }],
  scythe: ['Reap', 'spin', 6, .9, { r: 6.5, kn: -16, up: 4, heal: 12 }],
  guitar: ['Power Chord', 'cone', 6, .9, { r: 14, c: .72, kn: 22, up: 8, rag: .8 }],
  fish: ['Tidal Slap', 'cone', 5, 1.1, { r: 7, c: .4, kn: 34, up: 10, fx: 'slow' }],
  tophat: ['Card Trick', 'shot', 4.5, .8, { r: 26, v: 54, n: 7, fan: .7, kn: 3 }],
  crown: ['Royal Order', 'spin', 7, 2, { r: 8, kn: 26, up: 8, rag: .8 }],
  helmet: ['Headbutt', 'dash', 4.5, 1.8, { r: 2.2, v: 40, kn: 20, up: 6, rag: 1.4, wall: 2 }],
  cone: ['Full Stop', 'cone', 5, 1.5, { r: 10, c: .6, kn: 0, up: 0, fx: 'slow' }],
  halo: ['Holy Light', 'beam', 5, 3, { r: 26, kn: 4, up: 8 }],
  horns: ['Bull Charge', 'dash', 5, 1.8, { r: 2.6, v: 50, kn: 28, up: 12, rag: 1.4, wall: 2 }],
  bucket: ['Splash', 'cone', 5, 1.5, { r: 8, c: .5, kn: 18, up: 4, fx: 'slow' }],
  shades: ['Laser Stare', 'beam', 4.5, 4, { r: 30, kn: 2, fx: 'burn' }],
  wings: ['Gust', 'cone', 5, .8, { r: 15, c: .6, kn: 44, up: 14 }],
  booster: ['Blast Off', 'dash', 6, 1.8, { r: 2.6, v: 64, kn: 26, up: 12, rag: 1.2, fx: 'burn' }],
  vest: ['Body Check', 'dash', 4.5, 1.8, { r: 2.4, v: 38, kn: 30, up: 8, rag: 1.4 }],
  bomb: ['Long Throw', 'throw', 3, 1, { r: 60 }],
  grenade: ['Fast Pitch', 'throw', 2.5, 1, { r: 60 }],
  dynamite: ['Big Heave', 'throw', 3.5, 1, { r: 60 }],
  rocket: ['Full Thrust', 'throw', 3, 1, { r: 80 }],
  medkit: ['Defib Shock', 'cone', 6, 2.2, { r: 3.6, c: .4, kn: 12, up: 8, rag: 1.8, zap: 1 }],
  burger: ['Food Fight', 'shot', 4.5, 1.1, { r: 22, v: 40, n: 4, fan: .4, kn: 5 }],
  apple: ['Fast Ball', 'shot', 3.5, 3.2, { r: 45, v: 78, kn: 14 }],
  soda: ['Fizz Jet', 'cone', 5, 1.6, { r: 10, c: .7, kn: 26, up: 8, self: -24 }],
  chair: ['Bar Fight', 'spin', 5, 1.2, { r: 4.2, kn: 18, up: 8, rag: .8 }],
  tv: ['Static Shock', 'beam', 6, 1, { r: 20, kn: 6, rag: 1.5, zap: 1 }],
  anvil: ['Shockwave', 'spin', 7, .8, { r: 7.5, kn: 14, up: 18, rag: 1.2, wall: 1.5 }],
  duck: ['Mega Squeak', 'spin', 5, 1.8, { r: 8, kn: 22, up: 22 }],
};
const SPEC = {};
for (const g in S) { const [name, k, cd, m, o] = S[g]; SPEC[g] = { name, k, cd, m, up: 5, rag: 0, kn: 10, wall: 1, n: 1, ...o }; }
export const specOf = t => !t ? SPEC.fists : t.k === 'item' ? SPEC[t.g] : null;
