// IU Arena: the entry point. It starts the ordinary game and then sets up what is particular to Arena: when to enter the room,
// ready-made phrases instead of typing, a check on every text that comes from others, and the answers for the automatic check.
import '../main.js';
import { G, hash } from '../g.js';
import { T } from '../catalog.js';
import { iu, names, newSign, saves, probe, FIRST, LAST } from './host.js';
import { room } from './peer.js';
/* global __WORDS__ */

const N = G.net, W = G.world, P = G.player, U = G.ui, $ = id => document.getElementById(id);
for (const n of G.bots.names) names.add(n);

// ---------- entering the room: with the first start, once ----------
const start = N.start, wait = (s, t) => { N.state = s; N.text = t; U.net(); };
let entered = false, tries = 0, code = '';
const enter = () => iu.join(code ? { limit: 16, code } : { limit: 16 });
N.start = () => { if (!iu?.join) return wait('alone', 'Flying with bots'); if (!entered) return wait('alone', 'Fly to join the others'); if (room.self === null) return wait('connecting', 'Looking for the others…'); start(); };
N.enter = () => { if (entered || !iu?.join) return entered; entered = true; N.start(); enter(); return true; };
room.onRoom = moved => { tries = 0; if (entered && (moved || N.state === 'offline')) start(); };
iu?.on?.('roomError', () => { if (!entered) return; const s = Math.min(30, 5 * ++tries); wait('offline', `No room yet, next try in ${s} s`); U.toast(code ? 'That world cannot be entered right now. Trying again soon' : 'The others cannot be reached right now. Trying again soon'); setTimeout(() => { if (room.self === null) { N.start(); enter(); } }, s * 1000); });
const go = G.startGame;
G.startGame = () => {
  const c = $('code').value.trim().toUpperCase(); if (c && !/^[0-9A-F]{12}$/.test(c)) { $('codeHelp').textContent = 'A code has 12 characters: 0 to 9 and A to F.'; return; }
  if (!entered) code = c; go(); if (G.playing) N.enter();
};
$('friends').onclick = () => { $('codeBox').hidden = !$('codeBox').hidden; }; $('friends').hidden = !iu?.join;
$('newCode').onclick = () => { $('code').value = iu.roomCode(); $('codeHelp').textContent = 'Give this code only to the friends you want to play with.'; };
$('go').type = 'button'; $('go').onclick = () => G.startGame();   // the frame does not allow forms, so there is no submit event
if (!document.fullscreenEnabled) { const full = G.full; G.full = (on, auto) => { if (!auto) return U.toast('Full screen is not available here'); return full(on, auto); }; }

// ---------- talking: a list instead of typing ----------
const SAY = ['Hello!', 'Follow me', 'Land here', 'Watch this', 'Nice flight', 'Help me', 'Let us build', 'Trade?', 'Thank you', 'Good game'], known = new Set([...SAY, ...G.bots.talk]);
const say = N.say, speak = i => { if (SAY[i]) say(SAY[i]); P.setUi(null); };
N.say = s => { if (SAY.includes(s)) say(s); }; U.sendChat = () => {};
SAY.forEach((s, i) => { const b = document.createElement('button'), k = document.createElement('kbd'); k.textContent = (i + 1) % 10; b.type = 'button'; b.className = 'emo'; b.append(k, s); b.onclick = () => speak(i); $('phrases').append(b); });
const show = U.show; U.show = u => { show(u); $('says').hidden = u !== 'chat'; $('chatIn').hidden = true; }; $('closeSays').onclick = () => P.setUi(null);
addEventListener('keydown', e => { if (P.ui === 'chat' && /^Digit\d$/.test(e.code)) { e.stopImmediatePropagation(); speak((+e.code[5] || 10) - 1); } }, true);
$('name').readOnly = true; $('reroll').onclick = () => { G.profile.name = $('name').value = newSign(); $('name').oninput(); };

// ---------- what others send is only shown if this game could have written it ----------
const words = new Set([...__WORDS__.split(' '), ...[...FIRST, ...LAST, ...G.bots.names, ...T.map(t => t.name)].join(' ').toLowerCase().match(/[a-z]+/g)]);
const plain = s => typeof s === 'string' && /^[\w\s.,!?'’:;()%+…-]*$/.test(s) && (s.toLowerCase().match(/[a-z]+/g) || []).every(w => words.has(w)) ? s : '';
const unpack = W.unpackP; W.unpackP = a => { const p = unpack(a); if (p?.on) p.on = N.cleanName(p.on); return p; };
const heard = G.onMsg; let received = 0;
const OWN = new Set(['add', 'rem', 'cmv', 'cset', 'brk', 'col', 'sell', 'buy', 'bank', 'born']); let due = 0;
G.onMsg = m => {
  if (m.k === 'chat' && !known.has(m.s)) return; if ((m.k === 'sys' || m.k === 'note') && !(m = { ...m, s: plain(m.s) }).s) return; if (m.k === 'back') m = { ...m, s: plain(m.s) }; if (m.k === 'kill') m = { ...m, how: plain(m.how) || 'something' };
  if (G.actors.get(typeof m.a === 'string' ? m.a : m.id)?.kind === 'net' && m.k !== 'inf') received++; heard(m); if (OWN.has(m.k)) due = due || performance.now() + 3000;   // something of value changed hands: save soon
};
setInterval(() => { if (due && performance.now() > due) { due = 0; W.save(); } }, 500);
saves.onStale = () => U.toast('This game was opened somewhere else. Progress is saved there, not here. Reload to continue here', true);

// ---------- for the automatic check of IU Arena, see host.js ----------
const sleep = n => new Promise(r => setTimeout(r, n)), mate = () => [...N.peers.values()].some(q => q.wid === N.wid && G.actors.get(q.id) && !G.actors.get(q.id).idle);
const base = () => { const l = [...W.pieces.values()].filter(p => p.o === N.pid).map(p => [p.id, p.t, p.x, p.y, p.z, p.r, p.c || 0]).sort((a, b) => a[0] < b[0] ? -1 : 1); return `v1 coins:${W.coins(N.pid)} base:${l.length} stored:${l.reduce((n, a) => n + (a[6] ? a[6].length : 0), 0)} #${hash(JSON.stringify(l))}`; };
Object.assign(probe, {
  ready: () => !!G.ready, received: () => received, progress: base,
  state: () => !G.playing ? 'title' : G.me.dead ? 'down' : P.ui ? 'menu ' + P.ui : G.me.grounded ? 'landed' : 'flying',
  save: () => { W.save(); return !saves.stale && !saves.failed; },
  join: () => { if (!G.playing) G.startGame(); return N.enter(); },
  send: async () => { for (let i = 0; i < 150 && !mate(); i++) await sleep(100); if (!mate()) return false; N.say(SAY[0]); return true; },
});
