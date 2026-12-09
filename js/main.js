import { G, store, rand, pick } from './g.js';
Object.assign(G.settings, store.get('settings', {}));
G.profile = Object.assign({ name: 'Pilot' + (100 + Math.random() * 900 | 0), color: '#ffffff' }, store.get('profile', {}));
import './render.js';
import './world.js';
import './guard.js';
import './fx.js';
import './audio.js';
import { initActors, beginDraw, endDraw, drawDecoys } from './actor.js';
import './combat.js';
import './powers.js';
import './net.js';
import './bots.js';
import './player.js';
import { initView } from './view.js';
import './ui.js';
import './tpa.js';
import './touch.js';

const W = G.world, R = G.render, $ = id => document.getElementById(id), STEP = 1 / 60;
if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) window.G = G;   // for debugging on your own computer only

G.onHurt = (a, d, by) => { if (a === G.me) { if (d > 4) { G.player.shake = Math.min(2, G.player.shake + d * .03); G.sfx('hit', a.pos, .7); } } else if (a.kind === 'bot' && by) G.bots.hurt(a, by); };
G.onDeath = (a, by, how) => { G.net.toHost({ k: 'kill', by, how }, a); if (a === G.me) G.player.died(by, how); else if (a.kind === 'bot') G.bots.died(a, by); };

G.onDisarm = a => { const p = a.pos, t = a.held; if (a === G.me) { if (G.player.letGo()) G.ui.toast('It was knocked out of your hands'); } else if (a.kind === 'bot' && a.inv?.includes(t)) { W.spawnMany([{ t, x: p.x, y: p.y + .6, z: p.z, vx: rand(-6, 6), vy: 6, vz: rand(-6, 6) }], a); a.held = -1; } };

G.startGame = () => {
  if (G.playing) return; G.profile.name = G.net.cleanName($('name').value || G.profile.name); store.set('profile', G.profile);
  G.audioStart(); G.playing = true; document.body.classList.add('playing'); $('title').hidden = true; G.player.spawn(); G.ui.net();
  try { R.r.domElement.requestPointerLock()?.catch?.(() => {}); } catch { /* needs another click */ }
  if (G.settings.full ?? G.mobile) G.full(true, true);
};

// Simulation runs in fixed steps; drawing runs whenever the browser can.
let acc = 0;
function simulate(dt) {
  acc = Math.min(acc + dt, STEP * (document.hidden ? 12 : 4));
  while (acc >= STEP) {
    acc -= STEP; G.time += STEP; W.stream(); if (G.auth) G.bots.tick(STEP); if (G.me) G.player.step();
    for (const a of G.actors.values()) a.sim ? a.step(STEP) : a.netStep(STEP);
    W.w.step(); for (const a of G.actors.values()) if (a.sim) a.after(); G.combat.step(STEP); W.step();
  }
  G.lead = acc; if (G.auth) W.hostTick(dt); G.net.tick(dt);
}
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min((now - last) / 1000, .25); last = now; if (dt <= 0) return;
  simulate(dt); R.beginDyn(); G.player.camera(dt); beginDraw(); for (const a of G.actors.values()) if (a !== G.me) a.draw(dt, G.focus); drawDecoys(); G.me?.draw(dt, G.focus); endDraw(); G.player.frame(dt); G.view(dt); W.frame(); G.combat.frame(dt); R.endDyn(); G.fx.frame(dt);
  if (G.drop && G.drop.t > G.time && Math.random() < .5) { const h = rand(0, 60); G.fx.fire(G.drop.x, h, G.drop.z, 0, 4, 0, 2.2, 0xff8a2a, 1.2, 1.2); }
  R.setTime((Date.now() / 1000 % 900) / 900); R.frame(dt, G.focus); R.iconTick(); G.ui.frame(dt); R.govern(dt);
}
// A hidden tab gets no animation frames, but if it is the host the world must go on: a worker keeps time.
const clock = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),50)'], { type: 'text/javascript' })));
clock.onmessage = () => { if (!document.hidden) return; const now = performance.now(), dt = Math.min((now - last) / 1000, .25); last = now; simulate(dt); for (const it of W.awake) if (it.b.isSleeping()) { it.sl = true; W.awake.delete(it); W.mat(it); (W.slept = W.slept || []).push(it); } else W.mat(it); for (const it of W.items.values()) if (it.sl && it.on && !it.b.isSleeping()) { it.sl = false; W.awake.add(it); } };

(async () => {
  const say = s => { $('load').textContent = s; return new Promise(r => setTimeout(r, 30)); };
  try {
    await say('Mixing concrete…'); R.init($('view')); await say('Raising 200 structures…'); await W.init(); G.fx.init(); initActors(); initView(); G.focus = { x: 0, y: 10, z: 0 };
    await say('Scattering loot…'); W.load(); W.w.step(); W.refill(700); G.ui.init(); G.player.bind($('view')); G.net.start();
    setInterval(W.save, 12000); addEventListener('pagehide', W.save); document.addEventListener('visibilitychange', () => { if (document.hidden) W.save(); });
    $('load').hidden = true; $('go').disabled = false; $('go').textContent = 'Fly'; G.ready = true; last = performance.now(); requestAnimationFrame(frame);
  } catch (e) { console.error(e); $('load').textContent = 'Could not start: ' + e.message + '. The game needs WebGL 2; try turning on hardware acceleration.'; }
})();
