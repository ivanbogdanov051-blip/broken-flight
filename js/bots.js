// Bots. They fly with exactly the same physics and inputs as a player: loot, build a home, stash, raid, fight, show off.
import { G, rand, pick, hyp, clamp, angDiff, HALF, LOT, CELL, r2 } from './g.js';
import { T, CHEST, wallType, trapType } from './catalog.js';
import { specOf, styleOf } from './moves.js';
import { freeLots } from './structures.js';
import { EMOTES } from './emotes.js';
import { makeActor, dropActor } from './actor.js';

const W = G.world, B = G.bots = {};
const NAMES = ['Turbo Tim', 'Lady Crash', 'Boxy', 'NoBrakes', 'Wobbles', 'Jetlag', 'Sir Flops', 'Kaboomer', 'Ramona', 'Dentist', 'Skid', 'Gravity Greg', 'Pixel Pete', 'Mango', 'Oopsie', 'Vaultina'];
const COLS = ['#ff8a5c', '#7ec8ff', '#ffe066', '#b28dff', '#8fe388', '#ff7fa8', '#f4f1ea', '#5fd6c8', '#d0a070', '#ff5b4a', '#9aa7b5', '#ffb3d9', '#7fa0ff', '#ffa93a', '#c6ff6b', '#e0b0ff'];
const TALK = { kill: ['gotcha', 'that was not a landing', 'walls are optional', 'thanks for the loot', 'boom!'], hurt: ['hey!!', 'ow', 'my jetpack!', 'not fair', 'rude'], raid: ['knock knock', 'nice base. mine now', 'what is in the box', 'just visiting'], idle: ['anyone seen a golden crown?', 'i believe i can fly', 'building a fortress, brb', 'who put a banana there', 'trade?', 'this jetpack pulls left', 'nice day to hit a tower'], die: ['worth it', 'i saw my life flash', 'lag', 'who built that wall there'] };
B.names = NAMES; B.talk = Object.values(TALK).flat();
const say = (a, k) => { if (G.time - (a.talkT || -99) < 14) return; a.talkT = G.time; G.net.rule({ k: 'chat', id: a.id, s: pick(TALK[k]) }); };
const d3 = (a, b) => hyp(a.x - b.x, a.y - b.y, a.z - b.z);

B.count = () => G.mobile ? 6 : clamp(15 - G.net.online(), 7, 14);   // a phone can run fewer of them
let tick = 0;
B.tick = dt => {
  tick += dt; if (tick > 1.5) { tick = 0; const l = [...G.actors.values()].filter(a => a.kind === 'bot'), n = B.count();
    if (l.length < n) { const used = new Set(l.map(a => a.pid)), i = NAMES.findIndex((_, k) => !used.has('bot' + k)), y = rand(40, 80), a = makeActor({ id: 'bot' + i, pid: 'bot' + i, name: NAMES[i], color: COLS[i], kind: 'bot', sim: true, inv: [] }); a.teleport(rand(-HALF, HALF) * .9, y, rand(-HALF, HALF) * .9); a.god = G.time + 3; G.net.botJoined(a); }
    else if (l.length > n + 1) { const a = l.find(a => !a.target); if (a) { dropActor(a.id); G.net.left(a.id); } } }
  for (const a of G.actors.values()) if (a.kind === 'bot' && a.sim) { a.inv = a.inv || []; a.dead ? reviveWhen(a) : think(a, dt); }
};
function reviveWhen(a) { if (G.time - a.deadT < 5) return; const c = W.chestsOf(a.pid)[0]; a.revive(c ? c.x + rand(-9, 9) : rand(-HALF, HALF) * .85, c ? 26 : rand(40, 80), c ? c.z + rand(-9, 9) : rand(-HALF, HALF) * .85); a.mode = null; a.foe = null; }
B.died = (a, by) => {
  const p = a.pos, l = a.inv.slice(); a.worn = []; a.held = -1; a.refit(); G.net.botJoined(a); if (l.length) W.spawnMany(l.map(t => ({ t, x: p.x + rand(-.8, .8), y: p.y + rand(.3, 1.5), z: p.z + rand(-.8, .8), vx: rand(-6, 6), vy: rand(3, 9), vz: rand(-6, 6) })), a);
  if (Math.random() < .3) say(a, 'die'); const k = G.actors.get(by); if (k?.kind === 'bot') { k.foe = null; if (Math.random() < .5) say(k, 'kill'); if (Math.random() < .4) k.party = G.time + 2.5; }
};
B.hurt = (a, by) => { const k = G.actors.get(by); if (k && k !== a && (!a.foe || Math.random() < .4)) { a.foe = by; a.foeT = G.time + rand(8, 18); if (Math.random() < .25) say(a, 'hurt'); } };

// a bot's home: walls around 2x2 cells, a roof, one door, a chest and a couple of traps
function plan(a) {
  const i = +a.pid.slice(3), lot = freeLots[i * 3 % freeLots.length], x = lot.x + LOT / 2 - CELL, z = lot.z + LOT / 2 - CELL, r = Math.random, m = pick(['Wood', 'Plank', 'Brick', 'Stone', 'Concrete', 'Bamboo']), h = r() < .4 ? 2 : 1, l = [], w = pick([2, 3]); a.home = { x: x + CELL, y: 1, z: z + CELL };
  l.push({ t: CHEST, x: x + w * 2, y: 0, z: z + 4, r: 0 }); for (let k = 0; k < h; k++) { for (let j = 0; j < w; j++) { l.push({ t: wallType(k ? 'window' : j ? 'wall' : 'door', m), x: x + j * 4 + 2, y: k * 4, z, r: 2 }, { t: wallType(k ? 'slit' : 'wall', m), x: x + j * 4 + 2, y: k * 4, z: z + 8, r: 0 }); } for (let j = 0; j < 2; j++) l.push({ t: wallType('wall', m), x, y: k * 4, z: z + j * 4 + 2, r: 1 }, { t: wallType(k ? 'window' : 'wall', m), x: x + w * 4, y: k * 4, z: z + j * 4 + 2, r: 1 }); }
  for (let j = 0; j < w; j++) for (let k = 0; k < 2; k++) l.push({ t: wallType('floor', m), x: x + j * 4 + 2, y: h * 4, z: z + k * 4 + 2, r: 0 }); l.push({ t: trapType(pick(['spikes', 'glove', 'banana', 'mine']), 0), x: x + 2, y: 0, z: z - 2, r: 0 }, { t: trapType(pick(['turret', 'tesla', 'flamer', 'spikes']), 0), x: x + w * 4 - 2, y: h * 4 + .15, z: z + 4, r: 0 });
  return l;
}

function choose(a) {                                       // pick the next thing to do
  const p = a.pos, chest = W.chestsOf(a.pid)[0]; a.modeT = G.time + rand(14, 26); a.target = a.mode = null;
  if (!chest && a.inv.length >= 2) { a.mode = 'build'; a.plan = plan(a); a.modeT = G.time + 70; return; }
  if (chest && a.inv.length >= 8) { a.mode = 'stash'; a.target = chest; a.modeT = G.time + 35; return; }
  const r = Math.random();
  if (r < .14) { const l = [...W.frees].filter(c => T[c.t].k === 'chest' && c.o !== a.pid && c.c?.length && d3(c, p) < 260); if (l.length) { l.sort((x, y) => W.value(y) / (60 + d3(y, p)) - W.value(x) / (60 + d3(x, p))); a.mode = 'raid'; a.target = l[Math.random() * Math.min(4, l.length) | 0]; a.modeT = G.time + 40; return; } }
  if (r < .24) { let b = null, bd = 110; for (const o of G.actors.values()) if (o !== a && !o.dead && !o.idle && !o.unseen && d3(o.pos, p) < bd) { bd = d3(o.pos, p); b = o; } if (b && !(b.god > G.time)) { a.foe = b.id; a.foeT = G.time + rand(8, 16); return; } }
  if (r < .34) { a.mode = 'stunt'; const s = pick(W.structs); a.target = { x: s.x + rand(-30, 30), y: rand(8, 60), z: s.z + rand(-30, 30) }; a.modeT = G.time + 9; return; }
  if (r < .4) { a.mode = 'party'; a.party = G.time + rand(2.5, 5); a.modeT = a.party; if (Math.random() < .4) say(a, 'idle'); return; }
  let best = null, bs = -1; const range = a.inv.length < 3 ? 150 : 100; for (const it of W.items.values()) { const d = d3(it, p); if (d > range || (a.bad && a.bad.has(it.id))) continue; const s = (T[it.t].v + 8) / (d + 14) * rand(.6, 1.4); if (s > bs) { bs = s; best = it; } } a.mode = best ? 'loot' : 'stunt'; a.target = best || { x: rand(-HALF, HALF) * .8, y: 25, z: rand(-HALF, HALF) * .8 }; a.modeT = G.time + (best ? 14 : 9);
}

function steer(a, t, arrive, style = 0) {                  // fly or run towards t; returns distance
  const p = a.pos, I = a.inp, dx = t.x - p.x, dz = t.z - p.z, h = Math.hypot(dx, dz), dy = t.y - p.y, d = hyp(dx, dy, dz), v = a.vel, sp = hyp(v.x, v.y, v.z); const ux = dx / (h || 1), uz = dz / (h || 1);
  a.yaw += angDiff(a.yaw, Math.atan2(dx, dz)) * .16; if (d < arrive) { I.x = I.z = 0; I.sprint = false; I.jump = dy > 1.5; return d; }
  if (!(a.scanT > G.time)) { a.scanT = G.time + .16; const L = clamp(sp * .75, 7, 34); a.block = W.ray({ x: p.x, y: p.y + .2, z: p.z }, { x: ux, y: 0, z: uz }, Math.min(L, h)); }
  const brave = style || a.brave, want = h > 45 ? 16 + (a.alt || 0) : h > 12 ? Math.max(t.y + 3, Math.min(p.y, t.y + 10)) : t.y + .5; let up = p.y + v.y * .45 < want; if (a.block && !brave) up = true; const slow = h < sp * .7 && h < 40;
  I.x = slow && sp > 12 ? -v.x / (sp || 1) * .4 + ux * .2 : ux; I.z = slow && sp > 12 ? -v.z / (sp || 1) * .4 + uz * .2 : uz; if (a.block && !brave && a.block.d < 5) { I.x *= .25; I.z *= .25; }
  const run = h < 45 && Math.abs(dy) < 2.5 && a.grounded && !a.block; I.jump = !run && up; I.sprint = run ? h > 14 : (h > 60 && a.energy > .25) || (brave && h > 18); a.pitch = clamp((want - p.y) / 30, -.6, .7); if (I.jump && a.grounded && a.jHeld && a.airT === 0 && Math.random() < .2) I.jump = false; return d;
}
function arm(a) { let b = -1, s = 0; for (const i of a.inv) { const t = T[i], k = t.dmg * t.brk * (t.boom ? .1 : 1); if (k > s) { s = k; b = i; } } a.held = b; }
const look = (a, t) => { const dx = t.x - a.pos.x, dy = t.y - a.pos.y, dz = t.z - a.pos.z, l = hyp(dx, dy, dz) || 1; return { x: dx / l, y: dy / l, z: dz / l }; };

const reach = (a, s) => s.k === 'throw' || s.k === 'fix' || s.k === 'fetch' ? 0 : s.k === 'rewind' ? (a.hp < 45 ? 12 : 0) : s.hp && s.k === 'self' ? (a.hp < 65 ? 12 : 0) : s.k === 'self' ? 12 : s.k === 'dash' ? s.v * (s.time || .42) * .6 : s.k === 'zone' ? (s.aim ? Math.min(s.r, 18) : s.rad * .8) : s.k === 'blink' ? (s.cut ? s.r : 14) : ['shot', 'beam', 'rain', 'hook'].includes(s.k) ? Math.min(s.r * .85, 22) : s.r * .8;   // from how far an ability makes sense
function think(a, dt) {
  const I = a.inp, p = a.pos, t = G.time; I.slam = I.flop = false; if (a.rag) { I.jump = Math.random() < .3; return; } if (a.st.dance > t) { I.x = I.z = 0; I.jump = I.sprint = false; return; } if (a.st.blind > t) { if (Math.random() < .06) { const g = rand(6.28); I.x = Math.cos(g); I.z = Math.sin(g); } return; }   // blind: stumble around
  if (!(a.gearT > t)) { a.gearT = t + rand(2, 4); a.brave = Math.random() < .13; a.alt = rand(-4, 24); arm(a);   // put on hats, eat when hurt
    for (const i of a.inv) { const w = T[i].wear; if (w && !a.worn.some(j => T[j].wear.slot === w.slot)) { a.worn = [...a.worn, i]; a.refit(); G.net.botJoined(a); break; } } const f = a.inv.findIndex(i => T[i].heal); if (a.hp < 55 && f >= 0) { const i = a.inv[f]; G.net.H({ k: 'use', t: i }, a); G.combat.eat(a, i); } }
  const foe = a.foe && G.actors.get(a.foe);
  if (foe && !foe.dead && !foe.unseen && a.foeT > t && d3(foe.pos, p) < 140) {
    const d = steer(a, { x: foe.pos.x, y: foe.pos.y, z: foe.pos.z }, 1.6, d3(foe.pos, p) > 14 && a.hp > 45 ? 1 : 0), dir = look(a, foe.pos); if (a.hp < 22 && Math.random() < .02) { a.foe = null; a.mode = null; }
    const s = specOf(T[a.held]), near = s && reach(a, s), gun = styleOf(T[a.held]);
    for (const i of a.worn) { const g = T[i].wear.slot; if (d < reach(a, specOf(T[i])) && Math.random() < .012 && !(a.gear?.[g] > t) && G.combat.special(a, dir, i)) { a.gear[g] += rand(2, 7); if (a.dead || foe.dead) return; break; } }
    if (s && d < near && !(a.spT > t) && Math.random() < .025 && G.combat.special(a, dir)) { a.hitT = t + .6; a.yaw = Math.atan2(dir.x, dir.z); a.spT += rand(1, 5); }
    if (gun.shoot && d < Math.min(gun.reach * .8, 26)) { if (d < 9) { I.x *= -.5; I.z *= -.5; } if (!(a.hitT > t) && G.combat.clear(p, foe.pos)) { const e = .05 + hyp(foe.vel.x, foe.vel.y, foe.vel.z) * .003, lead = d / gun.v, w = look(a, { x: foe.pos.x + foe.vel.x * lead * .6, y: foe.pos.y + foe.vel.y * lead * .6 + (gun.g || 0) * lead * lead / 2, z: foe.pos.z + foe.vel.z * lead * .6 }); a.hitT = t + (.5 + rand(.5)) * Math.max(.7, gun.cd) * (T[a.held].sp || 1); a.yaw = Math.atan2(w.x, w.z); a.pitch = Math.asin(clamp(w.y, -1, 1)); G.combat.swing(a, { x: w.x + rand(-e, e), y: w.y + rand(-e, e), z: w.z + rand(-e, e) }); } }   // they aim like people, not like machines
    else if (!(a.hitT > t)) { if (d < 3.2) { a.hitT = t + rand(.5, .9) * (T[a.held]?.sp || 1); G.combat.swing(a, dir); } else if (d > 8 && d < 34 && a.inv.length && Math.random() < .03) { const k = a.inv.findIndex(i => T[i].boom) >= 0 ? a.inv.findIndex(i => T[i].boom) : a.inv.findIndex(i => T[i].k === 'item' && !T[i].wear); if (k >= 0) { a.hitT = t + rand(1, 2.2); const i = a.inv[k]; dir.y += d * .006; a.yaw = Math.atan2(dir.x, dir.z); G.combat.throw(a, i, dir); arm(a); } } }
    if (p.y - foe.pos.y > 5 && Math.hypot(p.x - foe.pos.x, p.z - foe.pos.z) < 3 && Math.random() < .05) I.slam = true; return;
  } else if (a.foe) { a.foe = null; a.mode = null; }
  if (!a.mode || t > a.modeT) { if (a.mode === 'loot' && a.target) (a.bad = a.bad || new Set()).add(a.target.id); choose(a); if (a.foe) return; }
  const m = a.mode, g = a.target; if (!g && m !== 'build' && m !== 'party') { a.mode = null; return; }
  if (m === 'loot') {
    if (!W.items.has(g.id)) { a.mode = null; return; } const d = steer(a, { x: g.x, y: g.y + .6, z: g.z }, 1.2);
    if (d < 3) { if (a.inv.length < 20) { G.net.H({ k: 'take', id: g.id }, a); G.sfx('pick', p); G.fx.magic(g.x, g.y, g.z, 5, 0xfff0b0, 2); } a.mode = null; } else if (a.block && a.block.p && d < 9 && !(a.hitT > t)) { a.hitT = t + .5; G.combat.swing(a, look(a, g)); }
  } else if (m === 'build') {
    if (!a.home) return void (a.mode = null); const d = steer(a, { x: a.home.x - 8, y: 6, z: a.home.z - 8 }, 5); if (d < 22 && !(a.buildT > t)) { a.buildT = t + rand(.25, .6); const q = a.plan.shift(); if (q) { W.hostPlace(q, a.pid, a.name); a.swing = .7; a.swn++; } else a.mode = null; }
  } else if (m === 'stash') {
    if (!W.pieces.has(g.id)) { a.mode = null; return; } const d = steer(a, { x: g.x, y: Math.max(6, g.y + 6), z: g.z }, 3); if (d < 7 && !(a.buildT > t)) { a.buildT = t + .3; const k = a.inv.findIndex(i => !a.worn.includes(i)); if (k >= 0 && a.inv.length > 3 && g.c.length < 30) { G.net.H({ k: 'cput', id: g.id, t: a.inv[k] }, a); G.sfx('pick', p); } else { a.mode = null; arm(a); } }
  } else if (m === 'raid') {
    if (!W.pieces.has(g.id) || !g.c?.length) { a.mode = null; return; } const c = { x: g.x, y: g.y + .8, z: g.z }, d = steer(a, c, 1.8, d3(c, p) > 16 ? 1 : 0); if (d < 12 && Math.random() < .004) say(a, 'raid');
    if (d < 2.8 && !(a.buildT > t)) { a.buildT = t + (g.o ? 1.1 : .5); if (a.inv.length < 20) G.net.H({ k: 'cget', id: g.id, i: 0, t: g.c[0] }, a); else a.mode = null; } else if (d < 13 && !(a.hitT > t)) { const dir = look(a, c); if (W.ray({ x: p.x, y: p.y + .4, z: p.z }, dir, 3.2)?.p) { a.hitT = t + .55; G.combat.swing(a, dir); } }
  } else if (m === 'party') { I.x = I.z = 0; I.jump = I.sprint = false; if (a.grounded && !a.emote) { a.emote = 1 + Math.random() * (EMOTES.length - 1) | 0; a.emT = 0; } if (t > a.party) { a.emote = 0; a.mode = null; } }
  else { const d = steer(a, g, 5); if (d < 8) { if (Math.random() < .3) I.slam = true; a.mode = null; } }
}
