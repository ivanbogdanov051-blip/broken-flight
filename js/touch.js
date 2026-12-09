// Touch controls: left thumb moves, right thumb looks, buttons do the rest. Dragging on a button also looks around,
// so you can steer while the jet is held. Everything feeds the same inputs as keyboard and mouse.
import { G, clamp } from './g.js';
import { T } from './catalog.js';
import { BODY } from './player.js';
import { styleOf } from './moves.js';

const $ = id => document.getElementById(id), P = G.player, R = 56, stick = $('stick'), knob = stick.firstElementChild;
const on = v => { if (G.touch === v) return; G.touch = v; document.body.classList.toggle('touch', v); if (G.ready) { G.ui.describe(); letGo(); } };
const look = (dx, dy) => { const s = .0058 * G.settings.touch * (G.render.cam.fov / 75); P.yaw -= dx * s; P.pitch = clamp(P.pitch - dy * s * (G.settings.invert ? -1 : 1), -1.45, 1.45); };
const held = new Map();                                     // pointer id -> what that finger is doing
const key = (k, v) => { P.keys[k] = v; };

const ACT = {
  jet: [() => { key('Space', true); P.tapJ = true; if (G.me?.dead && G.time - G.me.deadT > 2) P.spawn(); }, () => key('Space', false)],
  boost: [() => { key('Space', true); key('ShiftLeft', true); P.tapJ = true; }, () => { key('ShiftLeft', false); if (![...held.values()].some(h => h.act === 'jet')) key('Space', false); }],
  hit: [() => { P.lmb = P.click = true; P.rep = false; P.fireT = 0; }, () => { P.lmb = false; }],
  throw: [() => { P.rmb = true; }],
  grab: [() => { key('KeyE', true); P.tapE = true; P.vacT = setTimeout(() => key('KeyF', true), 280); }, () => { clearTimeout(P.vacT); key('KeyE', false); key('KeyF', false); }],
  slam: [() => key('KeyC', true), () => key('KeyC', false)],
  limp: [() => key('KeyG', true), () => key('KeyG', false)],
  special: [() => P.special()], shop: [null, () => P.setUi('shop')], ...Object.fromEntries(BODY.map((s, i) => ['gear' + i, [() => { const t = P.wornAt(s); if (t !== undefined) P.gear(t); }]])), home: [null, () => P.home()], tp: [null, () => P.setUi('tp')],
  shape: [() => P.shape()], turn: [() => P.turn()], back: [() => P.reclaim()],
  chat: [null, () => P.setUi('chat')], emotes: [null, () => P.setUi('emote')], view: [null, () => P.view()], menu: [null, () => P.setUi('menu')],
};
const end = e => { const h = held.get(e.pointerId); if (!h) return; held.delete(e.pointerId); if (h.stick) { P.stick = null; stick.classList.remove('on'); stick.style.left = stick.style.top = knob.style.transform = ''; } if (h.act) { h.el.classList.remove('on'); ACT[h.act][1]?.(); } };
const letGo = () => { for (const id of [...held.keys()]) { const h = held.get(id); if (h.act && !ACT[h.act][0]) held.delete(id); else end({ pointerId: id }); } P.stick = null; };
const move = e => {
  const h = held.get(e.pointerId); if (!h) return; const x = e.clientX, y = e.clientY;
  if (h.stick) { let dx = x - h.x, dy = y - h.y; const l = Math.hypot(dx, dy) || 1, k = Math.min(l, R) / l; dx *= k; dy *= k; knob.style.transform = `translate(${dx}px,${dy}px)`; const m = Math.min(1, l / R); P.stick = m < .16 ? null : { x: dx / R, y: dy / R, run: l > R * .93 }; return; }
  look(x - h.x, y - h.y); h.x = x; h.y = y;
};

const view = $('view');
view.addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse') { if (!G.mobile) on(false); return; } on(true); e.preventDefault(); if (!G.playing) return; G.audioStart(); if (P.ui) { P.setUi(null); return; } try { view.setPointerCapture(e.pointerId); } catch { /* finger already up */ }
  const free = ![...held.values()].some(h => h.stick); if (free && e.clientX < innerWidth * .42) { held.set(e.pointerId, { stick: true, x: e.clientX, y: e.clientY }); stick.classList.add('on'); stick.style.left = e.clientX + 'px'; stick.style.top = e.clientY + 'px'; } else held.set(e.pointerId, { x: e.clientX, y: e.clientY });
});
for (const b of document.querySelectorAll('[data-act]')) b.addEventListener('pointerdown', e => { e.preventDefault(); G.audioStart(); try { b.setPointerCapture(e.pointerId); } catch { /* finger already up */ } held.set(e.pointerId, { act: b.dataset.act, el: b, x: e.clientX, y: e.clientY }); b.classList.add('on'); ACT[b.dataset.act][0]?.(); });
addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
addEventListener('touchstart', () => on(true), { passive: true }); addEventListener('keydown', e => { if (/^(Key[WASD]|Space)$/.test(e.code) && P.ui !== 'chat' && !/INPUT/.test(document.activeElement?.tagName)) on(false); });
for (const ev of ['gesturestart', 'dblclick']) document.addEventListener(ev, e => e.preventDefault());                // no accidental zoom
$('chatIn').addEventListener('blur', () => { if (G.touch && P.ui === 'chat') setTimeout(() => { if (P.ui === 'chat') P.setUi(null); }, 150); });

// show only the buttons that make sense right now
let was = '';
setInterval(() => {
  if (!G.touch || !G.playing || !G.me) return; const t = T[P.inv[P.sel]], p = P.target?.p, mine = p?.o === G.net.pid, build = t?.put && !(t.b && P.noPut), near = P.hint();
  const s = [build ? 'Build' : t?.wear ? (P.worn.has(P.sel) ? 'Take off' : 'Wear') : t?.heal || t?.rush ? 'Eat' : t?.cat === 'boom' ? 'Throw' : styleOf(t).shoot ? 'Shoot' : 'Hit', P.target?.it ? 'Grab' : p && near?.key?.includes('E') ? (near.key === 'Hold E' ? 'Pick lock' : near.s.startsWith('Close') ? 'Close' : 'Open') : 'Vacuum', t?.k === 'wall' ? 1 : t?.b ? 2 : 0, build && !t.b ? 1 : 0, mine ? 1 : 0, t ? 1 : 0, G.me.grounded ? 0 : 1].join('|'); if (s === was) return; was = s;
  const [hit, grab, shape, turn, back, thr, slam] = s.split('|'), b = a => document.querySelector(`[data-act=${a}]`); b('hit').textContent = hit; b('grab').textContent = grab; b('shape').hidden = shape === '0'; b('shape').textContent = shape === '2' ? (hit === 'Build' ? 'Hit instead' : 'Build instead') : 'Shape'; b('turn').hidden = turn === '0'; b('back').hidden = back === '0'; b('throw').classList.toggle('dim', thr === '0'); b('slam').classList.toggle('dim', slam === '0');
}, 120);
G.letGo = letGo; on(G.mobile);
