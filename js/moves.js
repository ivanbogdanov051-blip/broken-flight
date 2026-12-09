// How every item is used: what a click does (swing or shoot), and the limits of its ability (abilities.js).
// Both the attacker (combat.js, powers.js) and the anti-cheat (guard.js) read their limits from here.
import { ABILITIES } from './abilities.js';
import { EXTRA_ABILITIES, EXTRA_STYLE, EXTRA_GUNS } from './extra.js';
import { PLUS_ABILITIES, PLUS_STYLE, PLUS_GUNS } from './plus.js';

// ---------- a click ----------
// d: damage x, cd: time between hits x, reach: metres, c: how wide (cosine), n: how many people one swing can hit, kn: push x
export const STYLE = {
  slash: { n: 3, d: 1, cd: 1, reach: 3.5, c: .05, kn: 1, say: 'wide slash' },
  stab: { n: 1, d: 1.1, cd: 1.1, reach: 5.2, c: .8, kn: .8, say: 'long stab' },
  smash: { n: 1, d: 1.25, cd: 1.5, reach: 3.2, c: .35, kn: 1.2, splash: 2.6, say: 'heavy smash' },
  bash: { n: 2, d: 1, cd: 1.15, reach: 3.2, c: .3, kn: 1.5, say: 'knockback' },
  jab: { n: 1, d: .8, cd: .65, reach: 2.8, c: .4, kn: .7, say: 'fast jabs' },
  lash: { n: 2, d: .85, cd: 1.2, reach: 7, c: .86, kn: .6, say: 'very long lash' },
  saw: { n: 2, d: .42, cd: .65, reach: 3.3, c: .5, kn: .25, say: 'saws without stopping' },
};
const OF = {
  slash: 'sword axe scythe star katana boomerang disc cross moon lasersword hockey machete halberd cleaver', stab: 'spear pyramid gem trident bolt pointer rapier cue baguette plunger',
  smash: 'hammer mace pickaxe anvil tv cube cylinder hex flail shovel stairs dome gnome trophy melon gate wedge dice tetro club jackhammer anchor stopsign boombox magnet toolbox extinguisher',
  bash: 'bat pan guitar fish chair umbrella keyboard heart tire cactus capsule egg cloud broom mop racket golf crowbar rollpin bone torch vacuum clock box cart mannequin toaster', jab: 'nunchucks', lash: 'whip rod grapple', saw: 'chainsaw',
};
const style = {}; for (const o of [OF, EXTRA_STYLE, PLUS_STYLE]) for (const k in o) for (const g of o[k].split(' ')) style[g] = k;
// Things that shoot. v: speed, pr: what comes out (objects.js), g: falls like an arrow, fx: what it does to people, spread, snd: sound, size
const gun = o => ({ n: 1, c: .9, kn: .3, shoot: 1, say: 'click to shoot', snd: 'shot', spread: .012, ...o });
const SHOOT = {
  blaster: gun({ d: .5, cd: .9, reach: 46, v: 110, pr: 'laser', snd: 'zap' }),
  revolver: gun({ d: .75, cd: 1.15, reach: 44, v: 130, pr: 'shell', kn: .6 }),
  shotgun: gun({ d: .34, cd: 2.2, reach: 17, v: 95, pr: 'shell', n: 4, spread: .1, kn: .7, say: 'click for a spread of shots' }),
  railgun: gun({ d: 1.15, cd: 2.8, reach: 60, v: 240, pr: 'laser', kn: 1, snd: 'zap', spread: 0, say: 'slow, strong, very long shots' }),
  bow: gun({ d: 1, cd: 1.9, reach: 50, v: 68, pr: 'arrow', g: 9, snd: 'throw', hold: 'up', say: 'click to shoot arrows' }),
  crossbow: gun({ d: 1.2, cd: 2.5, reach: 54, v: 96, pr: 'arrow', g: 4, kn: .8, snd: 'throw', say: 'slow, heavy arrows' }),
  slingshot: gun({ d: .85, cd: 1.2, reach: 36, v: 54, pr: 'rock', g: 14, snd: 'throw', hold: 'up', say: 'click to fling stones' }),
  watergun: gun({ d: .3, cd: .7, reach: 16, v: 34, pr: 'drop', g: 10, kn: 1.1, spread: .05, snd: 'splash', say: 'a jet that pushes people' }),
  flamegun: gun({ d: .3, cd: .65, reach: 9, v: 22, pr: 'flame', fx: 'burn', spread: .09, snd: 'fire', say: 'sprays fire' }),
  nailgun: gun({ d: .42, cd: .65, reach: 28, v: 90, pr: 'nail', spread: .03, say: 'very fast nails' }),
  bubblegun: gun({ d: .5, cd: .7, reach: 20, v: 15, pr: 'bubble', spread: .12, kn: .5, snd: 'pop', size: .6, say: 'slow, stinging bubbles' }),
  freezeray: gun({ d: .4, cd: .8, reach: 24, v: 70, pr: 'snow', fx: 'slow', size: .7, snd: 'zap', say: 'chills what it hits' }),
  bazooka: gun({ d: 1, cd: 3.4, reach: 56, v: 42, pr: 'missile', kn: 2, snd: 'fire', say: 'slow rockets' }),
  wand: gun({ d: .7, cd: 1, reach: 26, v: 40, pr: 'spark', snd: 'magic', hold: 'up', say: 'click to shoot sparks' }),
  staff: gun({ d: .8, cd: 1.3, reach: 32, v: 80, pr: 'spark', fx: 'shock', snd: 'zap', hold: 'up', say: 'shocking sparks' }),
};
for (const g in EXTRA_GUNS) SHOOT[g] = gun(EXTRA_GUNS[g]);
for (const g in PLUS_GUNS) SHOOT[g] = gun(PLUS_GUNS[g]);
for (const g in SHOOT) Object.assign(SHOOT[g], { r: SHOOT[g].reach, up: 2, rag: 0, wall: .5, m: SHOOT[g].d, max: SHOOT[g].n, gun: 1 });
export const styleOf = t => t ? SHOOT[t.g] || STYLE[style[t.g] || (t.k === 'item' ? 'jab' : 'smash')] : STYLE.jab;

// ---------- abilities ----------
export const SPEC = {};
const ALL = { ...ABILITIES, ...EXTRA_ABILITIES, ...PLUS_ABILITIES };
for (const g in ALL) {
  const [name, k, cd, m, o, say] = ALL[g], s = SPEC[g] = { name, k, cd, m, say, up: 5, rag: 0, kn: 10, wall: 1, n: 1, gap: 0, r: 0, ...o };
  if (s.last) s.tick = s.tick || .5; const ticks = s.last ? Math.ceil(s.last / s.tick) + 1 : 0;
  // most hits one person can take from it, how long it can still hit, and how far away: what the anti-cheat allows
  s.max = s.max || (k === 'zone' ? ticks : k === 'shot' ? s.n * (s.back ? 2 : 1) + (s.split || 0) + ticks : k === 'dash' ? 1 + (s.end ? 1 : 0) + ticks : k === 'beam' ? s.n : s.n);
  s.life = 2.5 + s.n * s.gap + (s.last || 0) + (s.time || 0) + (k === 'shot' ? s.r / s.v * (s.back ? 2 : 1) + (s.split ? 1.5 : 0) : 0);
  s.far = s.r + (s.rad || 0) + (s.spot || 0) + (s.pop || 0) + (s.end || 0) + (s.chain || 0) * 10 + (s.split ? 14 : 0) + (k === 'dash' ? s.v * (s.time || .42) : 0);
}
export const specOf = t => !t ? SPEC.fists : t.k === 'item' ? SPEC[t.g] : null;
export const waitOf = (a, t) => specOf(t).cd * (t?.cool || 1) * (1 - (a.mods.cool || 0));   // seconds until it is ready again
export const FIST = a => 13 + (a.mods.punch || 0), RAGE = 1.4;
export const FXNAME = { slow: 'frozen', burn: 'burning', poison: 'poisoned', rust: 'armor down', shock: 'no jetpack', sticky: 'glued', blind: 'blinded', dizzy: 'dizzy', dance: 'dancing', disarm: 'disarmed', float: 'floating', heavy: 'too heavy', slip: 'slipped', stop: 'stopped' };
