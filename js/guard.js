// Fair play. Nobody is trusted, not even the referee: every browser runs these checks on what the others claim.
// Limits are deliberately a little generous, so lag never looks like cheating.
import { G, HALF, hyp, clamp } from './g.js';
import { T, GEO, CHEST, BYNAME } from './catalog.js';
import { styleOf, specOf, waitOf, FIST, RAGE } from './moves.js';
import { priceOf } from './shop.js';

const W = G.world, F = G.guard = {}, HUMAN = a => a.kind !== 'bot';
export const clock = () => performance.now() / 1000;
export const KIT = [CHEST, ...['Plank Door Wall', 'Plank Wall', 'Plank Wall', 'Plank Wall', 'Plank Floor', 'Wooden Bat'].map(n => BYNAME[n])];
// allow n uses out of a budget that refills over time
export const budget = (o, key, rate, cap, n = 1) => { const t = clock(), b = o.budgets || (o.budgets = {}), e = b[key] || (b[key] = { v: cap, t }); e.v = Math.min(cap, e.v + (t - e.t) * rate); e.t = t; if (e.v < n) return false; e.v -= n; return true; };
export const has = (a, t) => a.inv.includes(t), lose = (a, t) => { const i = a.inv.indexOf(t); if (i >= 0) a.inv.splice(i, 1); return i >= 0; };
const gap = (a, p) => hyp(a.pos.x - p.x, a.pos.y - p.y, a.pos.z - p.z), at = a => a.ok || a.pos;
F.speed = a => a.sim ? hyp(a.vel.x, a.vel.y, a.vel.z) + 30 : a.top || 0;
F.near = (a, p, d) => { const q = at(a); return Math.min(gap(a, p), hyp(q.x - p.x, q.y - p.y, q.z - p.z)) < d + 2 + F.speed(a) * .25; };

// ---------- movement: too fast, teleporting, or through walls ----------
F.born = (a, life) => { a.life = life; a.idle = false; a.exp = 100; a.safeT = clock() + 7; a.warp = clock() + 4; a.ok = null; a.trail = []; a.top = 0; a.pickId = null; a.fallen = -1; };
F.move = (a, s) => {                                        // s: packed state. false means: ignore it
  for (let i = 1; i < 15; i++) if (typeof s[i] !== 'number' || !isFinite(s[i])) return false;
  const x = s[1], y = s[2], z = s[3], t = clock(), dead = !!(s[9] & 16); if (Math.abs(x) > HALF + 90 || Math.abs(z) > HALF + 90 || y < -70 || y > 330 || a.idle || s[14] !== a.life) return false;
  if (a.fallen === a.life && !dead) { if (budget(a, 'undead', 1, 60)) return false; a.budgets.undead = null; G.net.strike(a, 4, 'alive after dying'); return false; } if (dead && a.fallen !== a.life) { a.fallen = a.life; a.deadAt = t; }
  if (hyp(s[4], s[5], s[6]) > 420) return false;
  if (a.homeTo) { if (t > a.homeTo.t) a.homeTo = null; else if (Math.hypot(x - a.homeTo.x, z - a.homeTo.z) < (a.homeTo.r || 12)) { a.homeTo = a.ok = null; a.trail = []; } }   // they were allowed to teleport: to their chest, or to someone who said yes
  const o = a.ok;
  if (o && !(a.warp > t)) {
    const j = Math.sqrt(1 + (a.mods.jet || 0)), dt = t - o.t, d = hyp(x - o.x, y - o.y, z - o.z), h = Math.hypot(x - o.x, z - o.z);
    a.b3 = Math.min(260, a.b3 + (t - a.bT) * 260 * j); a.bh = Math.min(240, a.bh + (t - a.bT) * 112 * j);   // boost tops out near 86 m/s sideways, dives are far faster
    a.bT = t;
    if ((d > a.b3 || h > a.bh) && d > dt * 100 * j) {                 // after a long hiccup they may reappear as far away as they could have flown
      if (!budget(a, 'fast', 6, 70)) { a.budgets.fast = null; G.net.strike(a, 4, 'moving too fast'); } return false; } a.b3 = Math.max(0, a.b3 - d); a.bh = Math.max(0, a.bh - h);
    if (d > .05 && d < 14 && !dead && dt < .6 && W.crosses(o, { x, y, z })) a.ghostT = t + 12;       // went through a solid wall: their lockpick stops working for a while
  } else { a.b3 = 260; a.bh = 240; a.bT = t; if (o) a.warp = 0; }
  const tr = a.trail || (a.trail = []); tr.push([t, x, y, z]); while (tr.length > 2 && t - tr[0][0] > .45) tr.shift(); const f = tr[0], el = t - f[0], real = el > .1 ? hyp(x - f[1], y - f[2], z - f[3]) / el * 1.5 + 14 : 14, sp = Math.min(real, hyp(s[4], s[5], s[6]));
  if (sp >= (a.top || 0) || t > (a.topT || 0)) { a.top = sp; a.topT = t + .7; } a.ok = { x, y, z, t }; return true;
};
const loc = [(x, z) => [x, z], (x, z) => [-z, x], (x, z) => [-x, -z], (x, z) => [z, -x]];
W.crosses = (a, b) => {                                     // does the straight line a-b pass through something solid?
  const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2; let hit = false;
  W.near(mx, mz, hyp(a.x - b.x, 0, a.z - b.z) / 2 + 2.5, p => {
    const t = T[p.t], f = GEO[t.g].form; if (hit || t.k !== 'wall' || !f?.boxes || p.op) return; const [ax, az] = loc[p.r & 3](a.x - p.x, a.z - p.z), [bx, bz] = loc[p.r & 3](b.x - p.x, b.z - p.z);
    const A = [ax, a.y - p.y, az], B = [bx, b.y - p.y, bz]; for (const k of f.door ? [...f.boxes, f.door] : f.boxes) { let lo = 0, hi = 1; for (let i = 0; i < 3; i++) { const h = Math.max(.03, k[i] / 2 - (k[i] > 1 ? .3 : 0)), c = k[i + 3], d = B[i] - A[i]; if (Math.abs(d) < 1e-6) { if (Math.abs(A[i] - c) > h) { lo = 2; break; } continue; } let u = (c - h - A[i]) / d, v = (c + h - A[i]) / d; if (u > v) [u, v] = [v, u]; lo = Math.max(lo, u); hi = Math.min(hi, v); } if (lo < hi) { hit = true; return; } }
  }); return hit;
};

// ---------- health: hits have to count ----------
F.struck = (a, m) => { if (a.safeT > clock()) return; a.exp = (a.exp ?? 100) - m.d * a.through(T[m.t]?.mt?.ghost && m.w !== 'r') * .8; if (a.exp < -110) { a.exp = 20; if (!a.dead) G.net.strike(a, 4, 'not taking damage'); } };
F.tick = dt => { for (const a of G.actors.values()) if (HUMAN(a) && !a.sim && !a.idle) { if (a.dead) { a.exp = 100; continue; } a.exp = Math.min(100, (a.exp ?? 100) + dt * (5 + (a.mods.regen || 0))); if (a.hp > 100.5) G.net.strike(a, 4, 'too much health'); } };

// ---------- attacks. Each returns the damage that is believable, or 0 ----------
// sp: what the hand did last, and one for each worn ability
const slotOf = (t, worn) => worn ? T[t].wear.slot : 'hand';
F.special = (a, t, worn) => {
  const s = specOf(T[t]), e = { t, s, at: clock(), p: { x: a.pos.x, y: a.pos.y, z: a.pos.z }, hit: {}, walls: 14 + s.n * 6 }; (a.sp = a.sp || {})[slotOf(t, worn)] = e; a.casts = [...recent(a).slice(-11), e]; if (s.hp) a.exp = Math.min(100, (a.exp ?? 100) + s.hp);
};
F.rested = (a, t, worn) => { const e = a.sp?.[slotOf(t, worn)]; return !e || clock() - e.at > waitOf(a, T[e.t]) * .8; };
const recent = a => (a.casts || []).filter(e => clock() - e.at < e.s.life + 1);   // abilities that can still hit somebody
const within = (a, e, p, d) => F.near(a, p, d) || hyp(e.p.x - p.x, e.p.y - p.y, e.p.z - p.z) < d + 4;
const best = a => { let d = FIST(a), b = 1; for (const i of a.inv) { d = Math.max(d, T[i].dmg); b = Math.max(b, T[i].dmg * (T[i].brk || 1)); } return { d, b: Math.max(b, d) }; };
F.hit = (a, to, m) => {
  if (to.dead || to === a) return 0; const t = T[m.t], d = clamp(+m.d || 0, 0, 400), sp = F.speed(a), x = t?.mt; let max = 0; const rage = a.rageT > G.time - 1 ? RAGE : 1;
  if (a.sim) return d; if (!budget(a, 'hits', 40, 60)) return 0; const reach = r => F.near(a, to.pos, r + (hyp(to.vel.x, to.vel.y, to.vel.z)) * .2);
  if (m.w === 'm') {
    const g = styleOf(t), n = g.shoot ? g.n : 1; if ((t && !has(a, m.t)) || !reach(g.reach + .6 + (t?.reach || 0) + (g.shoot ? 6 : 0)) || !budget(a, 'melee' + to.id, 5 * n / Math.min(1, t?.sp || 1), g.shoot || g.cd < .6 ? 3 + n * 2 : 3)) return 0; max = (t ? t.dmg : FIST(a)) * (g.shoot ? 1.15 : 2.45) * g.d * rage;
  } else if (m.w === 'x') {
    const v = hyp(to.vel.x, to.vel.y, to.vel.z) * .2, e = recent(a).find(e => e.t === (t ? m.t : -1) && (e.hit[to.id] || 0) < e.s.max && within(a, e, to.pos, e.s.far + 2 + v)); if (!e) return 0; e.hit[to.id] = (e.hit[to.id] || 0) + 1; max = Math.max(2, (t ? t.dmg : FIST(a)) * e.s.m * 1.15 * rage * (e.s.luck ? 3 : 1)); if (e.s.heal) a.exp = Math.min(100, (a.exp ?? 100) + e.s.heal);
  }
  else if (m.w === 't') { const k = (a.thrown || []).findIndex(q => q.t === m.t && clock() - q.at < 6); if (k < 0) return 0; a.thrown.splice(k, 1); max = t.dmg * 2.1 * t.thr * rage; }
  else if (m.w === 's') { if (!reach(7)) return 0; max = 31; }
  else if (m.w === 'r') { if (sp < 8 || !reach(2.5)) return 0; max = (sp + hyp(to.vel.x, to.vel.y, to.vel.z) + 12) * .9 * (1 + (a.mods.ram || 0)); }
  if (x?.crit && m.w !== 's' && m.w !== 'r') max *= 2;
  if (d > max * 3 + 30) { G.net.strike(a, 3, 'impossible damage'); return 0; } return Math.min(d, max);
};
F.wall = (a, p, d) => {
  if (a.sim) return d; const sp = F.speed(a), c = W.centre(p), close = F.near(a, c, 6.5), smash = sp > 11 && close ? (sp + 4) ** 2 * .36 * (1 + (a.mods.ram || 0)) * 1.8 : 0; if (!budget(a, 'walls', 45, 90)) return 0;
  let max = smash; if (close) { const m = best(a).b * 3.4; if (m > max && budget(a, 'chop', 7, 7)) max = m; max = Math.max(max, sp > 11 ? 75 : 0); }
  for (const e of recent(a)) { const s = e.s, t = T[e.t]; if (!(e.walls > 0 && within(a, e, c, s.far + 5))) continue; e.walls--; max = Math.max(max, (t ? t.dmg * t.brk : FIST(a)) * s.m * s.wall * 1.5); }
  for (const i of a.inv) { const t = T[i], g = styleOf(t), k = g.shoot ? t.dmg * t.brk * g.d * g.wall * 1.5 : 0; if (k > max && F.near(a, c, g.reach + 8) && budget(a, 'shots', 14, 16)) max = k; }
  for (const q of a.thrown || []) if (clock() - q.at < 6) { const it = W.items.get(q.id), t = T[q.t]; if (it && hyp(it.x - c.x, it.y - c.y, it.z - c.z) < 16) max = Math.max(max, t.dmg * t.brk * 8 * (1 + t.m * .04)); }
  if (close && d > max * 4 + 400) G.net.strike(a, 2, 'impossible wall damage'); return Math.min(d, max);
};
F.lock = (a, p) => {                                        // someone else's chest: the lock takes 3.5 seconds, for everyone
  if (!p.o || p.o === a.pid || a.sim) return true; if (a.ghostT > clock()) return false; return a.pickId === p.id && clock() - a.pickAt > 3.2 && clock() - a.pickAt < 120;
};

// ---------- the referee is checked too: loot cannot appear from nowhere ----------
let owed = new Map(), newcomer = 0; const booms = [];
F.newcomer = () => { newcomer = clock(); };
const owe = F.owe = p => { if (!p) return; for (const t of [p.t, ...(p.c || [])]) owed.set(t, (owed.get(t) || 0) + 1); if (owed.size > 400) owed = new Map(); };
F.audit = (m, ref) => {                                     // false: refuse to apply it
  const bad = (n, why) => { if (clock() - G.net.syncedAt > 8) G.net.strike(ref, n, 'referee: ' + why); }, a = m.a && typeof m.a === 'string' ? G.actors.get(m.a) : null, p = m.id !== undefined ? W.pieces.get(m.id) : null, jumped = a?.homeAt > clock() - 3 || a?.warpAt > G.time - 3;   // jumped: just teleported (home, rewind, swap), so their last known spot may be behind
  switch (m.k) {
    case 'got': { const it = W.items.get(m.id); if (it && it.t !== m.t) { bad(5, 'swapped an item'); return false; } if (!it) bad(1, 'gave out an item that is not there'); else if (a && HUMAN(a) && !jumped && !F.near(a, it, 34)) bad(2, 'item taken from far away'); break; }
    case 'its': if (a) { const l = a.inv.slice(); for (const s of m.l) { const i = l.indexOf(s[1]); if (i < 0) bad(2, 'threw an item nobody had'); else l.splice(i, 1); } } else { let n = 0, rare = 0; for (const s of m.l) { const k = owed.get(s[1]); if (k) { if (k < 2) owed.delete(s[1]); else owed.set(s[1], k - 1); continue; } n++; if (T[s[1]]?.r > 2) rare++; } if (n && !budget(F, 'spawn', 12, 120, n)) bad(3, 'too much loot'); if (rare && !budget(F, 'rare', .3, 20, rare)) bad(5, 'too much rare loot'); } break;
    case 'add': { const o = m.p?.[7]; if (a) { if (!has(a, m.p[1])) bad(3, 'built without material'); } else if (!/^bot\d+$/.test(o) && clock() - newcomer > 90) bad(4, 'a base from nowhere'); break; }
    case 'cmv': if (!p?.c || !a) break; if (m.d > 0 ? !has(a, m.t) : !p.c.includes(m.t)) bad(3, 'chest loot from nowhere'); if (!jumped && !F.near(a, p, 30)) bad(3, 'chest opened from far away'); break;
    case 'sell': if (!a || !T[m.t]) return false; if (!has(a, m.t)) bad(2, 'sold an item nobody had'); break;   // right after the job changed hands this can happen once
    case 'buy': if (!a || !T[m.t]) return false; if (W.coins(a.pid) < priceOf(m.t)) bad(2, 'sold to someone without coins'); break;
    case 'bank': if (clock() - newcomer > 90) { bad(4, 'coins from nowhere'); return false; } break;
    case 'boom': booms.push({ x: m.x, y: m.y, z: m.z, t: clock() }); if (booms.length > 30) booms.shift(); break;
    case 'col': for (const i of m.ids || []) owe(W.pieces.get(i)); break;
    case 'brk': if (p) { owe(p); if (p.o) { let ok = booms.some(b => clock() - b.t < 5 && hyp(b.x - p.x, b.y - p.y, b.z - p.z) < 24); for (const o of G.actors.values()) if (!ok && F.near(o, p, 55)) ok = true; if (!ok) bad(3, 'broke a base from far away'); } } break;
    case 'hit': { const o = G.actors.get(m.by); if (m.to === G.me?.id && m.w !== 't' && o && !F.near(o, G.me.pos, Math.max(45, 25 + (m.w === 'x' ? specOf(T[m.t])?.far || 0 : styleOf(T[m.t]).reach)))) { bad(1, 'hit from far away'); return false; } break; }
    case 'home': if (!a || !p?.c || p.o !== a.pid) return false; if (HUMAN(a) && G.combat.homeWait(a).s > 5) bad(3, 'teleported out of trouble'); break;
    case 'tpgo': if (!a || !G.actors.has(m.to)) return false; if (HUMAN(a) && G.combat.homeWait(a).s > 5) bad(3, 'teleported out of trouble'); break;
    case 'rem': if (p?.o && !a && clock() - newcomer > 90) { bad(4, 'erased a base'); return false; } break;
    case 'cset': if (p?.o && clock() - newcomer > 90) { bad(4, 'rewrote a chest'); return false; } break;
  } return true;
};
