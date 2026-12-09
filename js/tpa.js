// Teleport requests: ask another player if you may come to them. Only a yes moves you, and the referee checks that
// it was really asked, really answered, and that you are not running from a fight or with stolen loot (net.js).
// Names only ever go through textContent.
import { G, hyp } from './g.js';

const $ = id => document.getElementById(id), el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const TP = G.tpa = { queue: [], wait: 0 }, WAIT = 20, now = () => performance.now() / 1000;          // seconds they have to answer

const others = () => [...G.actors.values()].filter(a => a !== G.me && !a.idle);
TP.open = () => TP.queue.length > 0;

// ---------- asking ----------
TP.ask = id => {
  const a = G.me, b = G.actors.get(id), no = s => { G.sfx('no'); G.ui.toast(s); }; if (!a || !b || b.idle) return no('That player has left');
  if (a.dead) return no('You are not alive'); if (b.dead) return no(`${b.name} is not alive right now`); const w = G.combat.homeWait(a); if (w.s > 0) return no(w.why);
  if (TP.wait > G.time) return no(`Still waiting for ${TP.who}. Try again in ${Math.ceil(TP.wait - G.time)} s`);
  TP.wait = G.time + 9; TP.who = b.name; G.net.toHost({ k: 'tpa', to: id }); G.player.setUi(null); G.ui.toast(`Asked ${b.name}. Waiting for an answer…`); G.sfx('pick');
};
TP.list = () => {                                           // the panel: everyone you could ask
  const l = $('tpList'), me = G.me?.pos, rows = others().sort((a, b) => (a.kind === 'bot') - (b.kind === 'bot') || a.name.localeCompare(b.name)); l.replaceChildren();
  if (!rows.length) { l.append(el('li', 'none', 'Nobody else is here right now.')); return; }
  for (const a of rows) {
    const li = el('li'), dot = el('i'), d = me ? Math.round(hyp(a.pos.x - me.x, a.pos.y - me.y, a.pos.z - me.z)) : 0, go = el('button', '', 'Ask'); dot.style.background = a.color; go.type = 'button'; go.disabled = a.dead; go.onclick = () => TP.ask(a.id);
    li.append(dot, el('b', '', a.name), el('small', '', a.dead ? 'knocked out' : `${a.kind === 'bot' ? 'bot · ' : ''}${d} m`), go); l.append(li);
  }
};

// ---------- being asked ----------
const show = () => { const q = TP.queue[0], box = $('tpq'); box.hidden = !q; if (q) $('tpqS').textContent = `${q.n} wants to teleport to you`; };
TP.asked = m => {
  if (typeof m.from !== 'string' || !G.actors.has(m.from)) return; TP.queue = TP.queue.filter(q => q.from !== m.from).slice(-4); TP.queue.push({ from: m.from, n: G.net.cleanName(m.n), t: now() + WAIT }); show(); G.sfx('door');
};
TP.answer = yes => { const q = TP.queue.shift(); if (q) { G.net.toHost({ k: 'tpy', from: q.from, y: yes ? 1 : 0 }); G.sfx(yes ? 'warp' : 'no'); } show(); };
const expire = () => { if (TP.queue.length && TP.queue[0].t < now()) TP.answer(false); else if (TP.queue.length && !G.actors.has(TP.queue[0].from)) { TP.queue.shift(); show(); } };
setInterval(expire, 1000);                                  // real time, so it also runs while the game is paused in a hidden tab
TP.frame = () => { expire(); const k = $('tpk'); if (k) k.hidden = !!G.touch || !others().length; };   // no answer counts as no

$('tpYes').onclick = () => TP.answer(true); $('tpNo').onclick = () => TP.answer(false); $('closeTp').onclick = () => G.player.setUi(null);
