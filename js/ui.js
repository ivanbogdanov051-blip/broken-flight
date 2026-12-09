// HUD and menus. Player-supplied text only ever goes through textContent.
import { G, SLOTS, CHEST_SLOTS, HALF, clamp, hyp, store } from './g.js';
import { T, RCOL, RARITY, describe, skill } from './catalog.js';
import { EMOTES } from './emotes.js';
import { PATTERNS, BODY } from './player.js';
import { specOf, waitOf, FXNAME } from './moves.js';
import { stock, priceOf, worthOf, PERIOD } from './shop.js';

const $ = id => document.getElementById(id), U = G.ui = {}, W = G.world, el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const P = () => G.player; let bar = [], drag = -1;

const fill = (b, t, worn) => {                              // paint one inventory cell
  if (b.t === t && b.w === worn) return; b.t = t; b.w = worn; b.classList.toggle('worn', !!worn); b.style.setProperty('--r', t === null || t === undefined ? 'transparent' : RCOL[T[t].r]); b.title = ''; const im = b.im; if (t === null || t === undefined) { im.style.backgroundImage = ''; b.setAttribute('aria-label', 'Empty slot'); return; } b.title = `${T[t].name}\n${RARITY[T[t].r]} · ${describe(t)}\n${skill(t)}`; b.setAttribute('aria-label', T[t].name); im.style.backgroundImage = ''; G.render.icon(t, u => { if (b.t === t) im.style.backgroundImage = `url(${u})`; });
};
const cell = n => { const b = el('button', 'slot'); b.type = 'button'; b.im = b.appendChild(el('i')); if (n) b.appendChild(el('kbd', '', n)); b.t = null; return b; };

U.init = () => {
  for (let i = 0; i < SLOTS; i++) { const b = cell(i < 10 ? String((i + 1) % 10) : ''); b.tabIndex = -1; $('bar').append(b); bar.push(b); b.draggable = true; b.addEventListener('dragstart', e => { drag = i; e.dataTransfer.setData('text', i); }); b.addEventListener('dragover', e => e.preventDefault()); b.addEventListener('drop', e => { e.preventDefault(); if (drag >= 0) P().swap(drag, i); drag = -1; }); b.addEventListener('click', () => { if (P().ui === 'chest') U.put(i); else if (P().ui === 'shop') U.offer(P().inv[i], i); else if (P().ui === 'inv' && !G.touch) { if (P().sel === i) P().use(i); else P().select(i); } else if (G.touch && !P().ui) P().select(i); }); }
  EMOTES.forEach((e, i) => { if (!e) return; const b = el('button', 'emo', e.n); b.type = 'button'; if (i < 11) b.prepend(el('kbd', '', String(i % 10))); b.onclick = () => P().emote(i); $('emos').append(b); });
  BODY.forEach((s, i) => { const b = el('div', 'gear'); b.append(el('kbd', '', 'Z'), el('span')); b.hidden = true; $('gears').append(b); chips.push(b); });
  $('shopGo').onclick = U.deal; $('sellJunk').onclick = () => { const l = junk(); if (!l.length) return U.toast('You carry no common items'); for (const i of l) if (!U.sell(i)) break; };
  $('closeShop').onclick = $('closeChest').onclick = $('closeInv').onclick = () => P().setUi(null); $('putAll').onclick = () => { for (let i = 0; i < SLOTS; i++) if (P().inv[i] !== null && !P().worn.has(i)) { if (room() <= 0) break; U.put(i); } };
  $('takeAll').onclick = () => { const p = W.pieces.get(P().chest); if (!p) return; let n = P().inv.filter(x => x === null).length; const l = p.c.slice(); for (let i = l.length - 1; i >= 0 && n > 0; i--, n--) G.net.toHost({ k: 'cget', id: p.id, i, t: l[i] }); };
  $('resume').onclick = $('closeEmote').onclick = () => P().setUi(null); $('respawn').onclick = () => P().spawn();
  // settings live in both the title screen and the pause menu
  const S = G.settings; for (const r of document.querySelectorAll('[data-set]')) { const k = r.dataset.set; if (r.type === 'checkbox') r.checked = S[k]; else r.value = S[k]; r.addEventListener('input', () => { S[k] = r.type === 'checkbox' ? r.checked : r.type === 'range' ? +r.value : r.value; store.set('settings', S); document.querySelectorAll(`[data-set="${k}"]`).forEach(o => { if (o !== r) { if (o.type === 'checkbox') o.checked = S[k]; else o.value = S[k]; } }); if (k === 'quality') { G.render.scale = 1; G.render.auto = null; G.render.apply(); } if (k === 'volume') G.setVolume(); }); }
  U.synced = k => document.querySelectorAll(`[data-set="${k}"]`).forEach(o => { if (o.type === 'checkbox') o.checked = S[k]; else o.value = S[k]; });
  const pr = G.profile, sw = $('colors'), set = c => { pr.color = c; store.set('profile', pr); $('color').value = c; $('preview').style.setProperty('--c', c); for (const b of sw.children) b.setAttribute?.('aria-pressed', b.dataset.c === c); if (G.me) { G.me.color = c; G.net.sendInfo(); } };
  for (const c of ['#ffffff', '#ff5b4a', '#ff9a3a', '#ffe066', '#7ddc6f', '#5fd6c8', '#5aa8ff', '#a884ff', '#ff8ac0', '#3a3f46']) { const b = el('button', 'sw'); b.type = 'button'; b.dataset.c = c; b.style.background = c; b.setAttribute('aria-label', 'Color ' + c); b.onclick = () => set(c); sw.append(b); } $('color').oninput = e => set(e.target.value); set(pr.color);
  $('name').value = pr.name; $('name').oninput = () => { pr.name = G.net.cleanName($('name').value); store.set('profile', pr); }; $('start').onsubmit = e => { e.preventDefault(); G.startGame(); }; U.net();
};

// ---------- panels ----------
U.show = u => { document.body.dataset.ui = u || ''; $('chest').hidden = u !== 'chest'; $('shop').hidden = u !== 'shop'; $('menu').hidden = u !== 'menu'; $('emote').hidden = u !== 'emote'; $('tp').hidden = u !== 'tp'; $('invHelp').hidden = u !== 'inv'; $('chatIn').hidden = u !== 'chat'; if (u === 'chat') { $('chatIn').value = ''; setTimeout(() => $('chatIn').focus(), 0); } else document.activeElement?.blur?.(); if (u === 'chest') U.chest(); if (u === 'shop') { pick = null; shown = -1; U.shop(); } if (u === 'tp') G.tpa.list(); };
U.sendChat = () => G.net.say($('chatIn').value);
const room = () => { const p = W.pieces.get(P().chest); return p ? CHEST_SLOTS - p.c.length : 0; };
U.put = i => { const t = P().inv[i], p = W.pieces.get(P().chest); if (t === null || !p) return; if (room() <= 0) return U.toast('This chest is full (30 slots)'); P().remove(i); G.net.toHost({ k: 'cput', id: p.id, t }); if (!G.auth) G.sfx('pick'); };
let cc = [];
U.chest = () => { const p = W.pieces.get(P().chest); if (!p) return P().setUi(null); $('chestTitle').textContent = p.o === G.net.pid ? 'Your chest' : p.on ? `${p.on}'s chest` : 'Abandoned chest'; $('chestInfo').textContent = `${p.c.length}/30 slots, worth ${W.value(p)}`; if (!cc.length) for (let i = 0; i < CHEST_SLOTS; i++) { const b = cell(); b.onclick = () => { const q = W.pieces.get(P().chest), t = q?.c[i]; if (t === undefined) return; if (P().free() < 0) return U.toast('Your 20 slots are full'); G.net.toHost({ k: 'cget', id: q.id, i, t }); }; $('chestGrid').append(b); cc.push(b); } cc.forEach((b, i) => fill(b, p.c[i] ?? null)); };
U.chestChanged = p => { if (P()?.ui === 'chest' && P().chest === p.id) U.chest(); };
// ---------- shop ----------
let pick = null, shown = -1, offers = [], chips = [];        // pick: { t, i }: an offer, or slot i of my own
const junk = () => P().inv.map((t, i) => i).filter(i => { const t = T[P().inv[i]]; return t && t.k === 'item' && t.r === 0 && !P().worn.has(i); });
const coins = () => W.coins(G.net.pid), closed = () => { const w = G.combat.homeWait(G.me); if (w.s) U.toast(w.why.replace(/\. .*/, `. The shop opens for you in ${w.s} s`)); return !!w.s; };
U.coins = () => { put($('coins'), `${coins()} coins`); if (P()?.ui === 'shop') U.shop(); };
U.shop = () => {
  const n = Math.floor(Date.now() / PERIOD), c = coins(), left = Math.ceil(((n + 1) * PERIOD - Date.now()) / 1000); put($('shopCoins'), `${c} coins`); put($('shopTime'), `New offers in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
  if (!offers.length) for (let i = 0; i < stock(n).length; i++) { const b = cell(); b.append(el('em')); b.onclick = () => U.offer(b.t); $('shopGrid').append(b); offers.push(b); }
  if (shown !== n) { shown = n; stock(n).forEach((t, i) => { fill(offers[i], t); put(offers[i].lastChild, String(priceOf(t))); }); } for (const b of offers) { b.classList.toggle('poor', priceOf(b.t) > c); b.classList.toggle('sel', !!pick && pick.i === undefined && pick.t === b.t); }
  if (pick?.i !== undefined && P().inv[pick.i] !== pick.t) pick = null; const go = $('shopGo'), t = pick && T[pick.t]; put($('shopName'), t ? t.name : 'Pick something'); $('shopName').style.color = t ? RCOL[t.r] : ''; put($('shopInfo'), t ? [describe(pick.t), skill(pick.t)].filter(Boolean).join('. ') : 'Click an offer to buy it, or one of your own things below to sell it.'); go.hidden = !t;
  if (t) { const mine = pick.i !== undefined; put(go, mine ? `Sell for ${worthOf(pick.t)}` : `Buy for ${priceOf(pick.t)}`); go.disabled = !mine && priceOf(pick.t) > c; } const v = junk().reduce((s, i) => s + worthOf(P().inv[i]), 0); put($('sellJunk'), v ? `Sell all common items (${v})` : 'Sell all common items');
};
U.offer = (t, i) => { if (t === null || t === undefined) return; pick = { t, i }; U.shop(); };
U.sell = i => { if (closed()) return false; const t = P().remove(i); G.net.toHost({ k: 'sell', t }); return true; };
U.deal = () => { if (!pick) return; if (pick.i !== undefined) { if (U.sell(pick.i)) pick = null; return U.shop(); } if (closed()) return; if (P().free() < 0) return U.toast('Your 20 slots are full'); G.net.toHost({ k: 'buy', t: pick.t }); };
U.sold = t => { G.sfx('coin'); const e = el('div', '', `+ ${worthOf(t)} coins`); e.style.color = '#ffd24a'; gain(e); };
const gain = e => { $('gains').append(e); setTimeout(() => e.remove(), 2200); while ($('gains').children.length > 6) $('gains').firstChild.remove(); };
U.slots = () => { if (P().ui === 'shop') U.shop(); const p = P(); bar.forEach((b, i) => { fill(b, p.inv[i], p.worn.has(i)); b.classList.toggle('sel', i === p.sel); }); U.describe(); };
U.describe = () => { const p = P(), t = p.inv[p.sel]; $('itSkill').textContent = t === null ? '' : skill(t); $('itName').textContent = t === null ? '' : T[t].name; $('itName').style.color = t === null ? '' : RCOL[T[t].r]; $('itInfo').textContent = t === null ? '' : describe(t) + (T[t].k === 'wall' ? (G.touch ? ` · ${PATTERNS[p.pat]}` : ` · ${PATTERNS[p.pat]} (B) · rotate (R)`) : T[t].b ? (p.noPut ? ' · now: hit' : ' · now: build') + (G.touch ? '' : ' (B)') : ''); };
U.gained = t => { const e = el('div', '', '+ ' + T[t].name); e.style.color = RCOL[T[t].r]; gain(e); };
let toastT; U.toast = (s, bad) => { const e = $('toast'); e.textContent = s; e.className = 'on' + (bad ? ' bad' : ''); clearTimeout(toastT); toastT = setTimeout(() => { e.className = ''; }, bad ? 5000 : 3800); };
U.chat = (n, s, c) => { const d = el('div'); if (n) { const b = el('b', '', n); b.style.color = c === '#3a3f46' ? '#aab' : c; d.append(b, ' '); } else d.className = 'sys'; d.append(s); $('log').append(d); while ($('log').children.length > 8) $('log').firstChild.remove(); setTimeout(() => d.classList.add('old'), 9000); if (n) G.sfx('chat'); };
U.feed = m => { const v = G.actors.get(m.id); if (!v) return; const d = el('div'), k = m.by && G.actors.get(m.by); if (k) { const b = el('b', '', k.name); b.style.color = k.color; d.append(b, ' got '); } const b = el('b', '', v.name); b.style.color = v.color; d.append(b, k ? ` with ${String(m.how).slice(0, 60)}` : ` was killed by ${String(m.how).slice(0, 60)}`); $('feed').append(d); while ($('feed').children.length > 4) $('feed').firstChild.remove(); setTimeout(() => d.remove(), 6500); };
U.marker = (d, p, what) => { const m = $('cross'); m.classList.remove('hit'); void m.offsetWidth; m.classList.add('hit'); if (!d || !p) return; const v = G.render.cam.position.clone().set(p.x, p.y + 1, p.z).project(G.render.cam); if (v.z > 1) return; const e = el('div', 'dmg', String(Math.round(d))); e.style.left = (v.x * .5 + .5) * innerWidth + (Math.random() * 30 - 15) + 'px'; e.style.top = (-v.y * .5 + .5) * innerHeight + 'px'; if (what) e.append(el('small', '', what)); document.body.append(e); setTimeout(() => e.remove(), 800); };
U.dead = (s, n) => { $('dead').hidden = !s; if (s) { $('deadHow').textContent = s; $('deadLoot').textContent = n ? `${n} item${n > 1 ? 's' : ''} fell to the floor. Loot in chests is safe.` : 'You had nothing to lose.'; } };
U.net = () => { const N = G.net, n = N.online(), b = [...G.actors.values()].filter(a => a.kind === 'bot').length, on = N.state === 'online', s = on ? `${n} online · ${b} bots` : N.text || 'Connecting…'; for (const i of ['net', 'netTitle']) { const e = $(i); if (e) { e.textContent = s; e.dataset.s = on ? 'on' : N.state; } } };

// ---------- per frame ----------
const map = () => {
  const c = $('map'), x = c.getContext('2d'), S = c.width, R = 130, k = S / 2 / R, a = G.me, px = a.pos.x, pz = a.pos.z, to = (wx, wz) => { const dx = wx - px, dz = wz - pz, s = Math.sin(P().yaw), o = Math.cos(P().yaw); return [S / 2 - (dx * o - dz * s) * k, S / 2 - (dx * s + dz * o) * k]; };
  x.clearRect(0, 0, S, S); x.save(); x.beginPath(); x.arc(S / 2, S / 2, S / 2 - 2, 0, 7); x.clip(); x.fillStyle = 'rgba(30,33,37,.78)'; x.fillRect(0, 0, S, S); x.strokeStyle = '#ff8a2a'; x.lineWidth = 3; x.beginPath(); for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) x.lineTo(...to(i * HALF, j * HALF)); x.closePath(); x.stroke();
  x.fillStyle = 'rgba(160,168,178,.5)'; for (const s of W.structs) { if (Math.abs(s.x - px) > R * 1.5 || Math.abs(s.z - pz) > R * 1.5) continue; x.beginPath(); for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) x.lineTo(...to(s.x + i * s.w * .4, s.z + j * s.d * .4)); x.fill(); }
  for (const it of W.items.values()) if (T[it.t].r > 1 && Math.abs(it.x - px) < R && Math.abs(it.z - pz) < R) { const [u, v] = to(it.x, it.z); x.fillStyle = RCOL[T[it.t].r]; x.fillRect(u - 1.5, v - 1.5, 3, 3); }
  const mark = (wx, wz, col, r) => { let [u, v] = to(wx, wz); const dx = u - S / 2, dy = v - S / 2, l = Math.hypot(dx, dy), m = S / 2 - 10; if (l > m) { u = S / 2 + dx / l * m; v = S / 2 + dy / l * m; } x.fillStyle = col; x.strokeStyle = '#111'; x.lineWidth = 2; x.beginPath(); x.rect(u - r, v - r, r * 2, r * 2); x.fill(); x.stroke(); };
  for (const p of W.chestsOf(G.net.pid)) mark(p.x, p.z, '#ffd24a', 5); if (G.drop && G.drop.t > G.time) mark(G.drop.x, G.drop.z, '#ff7a1a', 6);
  for (const o of G.actors.values()) { if (o === a || o.dead || o.unseen || hyp(o.pos.x - px, 0, o.pos.z - pz) > R) continue; const [u, v] = to(o.pos.x, o.pos.z); x.fillStyle = o.color; x.strokeStyle = '#111'; x.lineWidth = 2; x.beginPath(); x.arc(u, v, o.kind === 'bot' ? 4 : 6, 0, 7); x.fill(); x.stroke(); } x.restore(); x.fillStyle = '#fff'; x.strokeStyle = '#111'; x.lineWidth = 2; x.beginPath(); x.moveTo(S / 2, S / 2 - 9); x.lineTo(S / 2 + 7, S / 2 + 7); x.lineTo(S / 2 - 7, S / 2 + 7); x.closePath(); x.fill(); x.stroke();
};
const board = () => { const m = new Map(); for (const p of W.frees) if (p.o && T[p.t].k === 'chest') { const e = m.get(p.o) || { n: p.on, v: 0, me: p.o === G.net.pid }; e.v += W.value(p); m.set(p.o, e); } const l = [...m.values()].filter(e => e.v || e.me).sort((a, b) => b.v - a.v), b = $('ranks'); b.replaceChildren(); l.forEach((e, i) => { if (i > 4 && !e.me) return; const r = el('li', e.me ? 'me' : ''); r.append(el('span', '', `${i + 1}. ${e.n}`), el('span', '', String(e.v))); b.append(r); }); $('board').hidden = !l.length; };
const put = (e, s) => { if (e.textContent !== s) e.textContent = s; };
const fit = (e, n, px, w) => { if (e.textContent === n) return; put(e, n); e.style.fontSize = Math.min(px, w / .6 / Math.max(...n.split(/[ -]/).map(s => s.length))) + 'px'; };   // long words still fit their round button
const gears = a => {                                        // abilities of what I wear
  const next = P().nextGear(); BODY.forEach((slot, i) => { const t = P().wornAt(slot), b = chips[i], q = document.querySelector(`[data-act=gear${i}]`); b.hidden = q.hidden = t === undefined; if (t === undefined) return; const s = specOf(T[t]), k = clamp(((a.gear?.[slot] || 0) - G.time) / waitOf(a, T[t]), 0, 1); put(b.lastChild, s.name); fit(q.firstElementChild, s.name, 10.5, 46); b.firstChild.hidden = t !== next; for (const e of [b, q]) { e.style.setProperty('--k', k); e.classList.toggle('wait', k > 0); } });
};
const moves = a => {                                                                               // special attack and way home: ready, or how long until they are
  const s = specOf(T[a.held]), k = s ? clamp((a.spT - G.time || 0) / waitOf(a, T[a.held]), 0, 1) : 0, b = document.querySelector('[data-act=special]'); $('spec').hidden = !s || !!G.touch; b.hidden = !s; if (s) { put($('specN'), s.name); fit(b.firstElementChild, s.name, 12, 56); for (const e of [$('spec'), b]) { e.style.setProperty('--k', k); e.classList.toggle('wait', k > 0); } }
  const own = W.chestsOf(G.net.pid).length, w = own ? G.combat.homeWait(a).s : 0, h = $('home'), hb = document.querySelector('[data-act=home]'); h.hidden = !own || !!G.touch; h.classList.toggle('wait', w > 0); put($('homeN'), w ? `Go to chest in ${w} s` : 'Go to chest'); hb.hidden = !own; hb.classList.toggle('dim', w > 0); put(hb, w ? `${w} s` : 'Home');
};
const BAD = { burn: 'burn', poison: 'poison', slow: 'slow', glue: 'sticky', shock: 'shock', rust: 'rust', blind: 'blind', dizzy: 'dizzy', heavy: 'heavy', float: 'float', stop: 'stop', dance: 'dance' }, GOOD = { rush: 'fast', glide: 'gliding', hover: 'rising' }; let fxWas = '';
const status = a => {                                       // what is happening to me, good and bad
  const t = G.time, l = []; for (const k in BAD) if (a.st[k] > t) l.push('-' + FXNAME[BAD[k]]); for (const k in GOOD) if (a.st[k] > t) l.push(GOOD[k]); if (a.rageT > t) l.push('raging'); if (a.shieldT > t) l.push('shielded'); if (a.hideT > t) l.push('invisible'); if (a.asT > t) l.push('disguised');
  const s = a.dead ? '' : l.join(); if (s !== fxWas) { fxWas = s; $('fx').replaceChildren(...(s ? l : []).map(x => el('span', x[0] === '-' ? 'bad' : '', x.replace('-', '')))); }
};
let tm = 0, tb = 0; U.frame = dt => {
  const a = G.me; if (!a || !G.playing) return; $('hp').style.transform = `scaleX(${clamp(a.hp / 100, 0, 1)})`; $('hp').dataset.low = a.hp < 30; $('hpN').textContent = Math.ceil(Math.max(0, a.hp)); $('en').style.transform = `scaleX(${a.energy})`; const sp = hyp(a.vel.x, a.vel.y, a.vel.z); $('spd').textContent = Math.round(sp * 3.6);
  const h = P().ui ? null : P().hint(), e = $('hint'); e.hidden = !h; if (h) { $('hintK').textContent = h.key || ''; $('hintK').hidden = !h.key || G.touch; $('hintS').textContent = h.s + (h.x && !G.touch ? '   (X to take it back)' : ''); $('hintS').style.color = h.c !== undefined ? RCOL[h.c] : ''; $('hintP').style.width = (h.k || h.hp || 0) * 100 + '%'; }
  if ((tm -= dt) < 0) { tm = .1; map(); moves(a); gears(a); status(a); G.tpa.frame(); } $('blind').style.opacity = a.dead ? 0 : clamp((a.st.blind - G.time || 0) * 1.2, 0, .97); if ((tb -= dt) < 0) { tb = 1; board(); U.net(); U.coins(); if (P().ui === 'tp') G.tpa.list(); } if (a.dead) $('respawn').disabled = G.time - a.deadT < 2;
};

// ---------- full screen ----------
const doc = document, root = doc.documentElement, isFull = () => !!(doc.fullscreenElement || doc.webkitFullscreenElement), can = !!(root.requestFullscreen || root.webkitRequestFullscreen), app = navigator.standalone || matchMedia(G.mobile ? '(display-mode: standalone), (display-mode: fullscreen)' : '(display-mode: fullscreen)').matches;   // app: already fills the screen
G.full = async (on = !isFull(), auto) => {                  // auto: not asked for by a button, so it does not change the preference
  if (!can) { if (!auto) U.toast('This browser has no full screen. On an iPhone: tap Share, then "Add to Home Screen", and open the game from there'); return; }
  if (!auto) { G.settings.full = on; store.set('settings', G.settings); }
  try {
    if (!on) { const locked = !!doc.pointerLockElement; if (locked) P().expect = true; if (isFull()) await (doc.exitFullscreen || doc.webkitExitFullscreen).call(doc); if (locked && !P().ui) setTimeout(() => { P().expect = false; if (!doc.pointerLockElement && !P().ui) try { G.render.r.domElement.requestPointerLock()?.catch?.(() => {}); } catch { /* the next click does it */ } }, 250); return; }   // leaving also frees the mouse: catch it again
    if (!isFull()) await (root.requestFullscreen || root.webkitRequestFullscreen).call(root, { navigationUI: 'hide' });
    if (G.mobile) await screen.orientation?.lock?.('landscape'); else await navigator.keyboard?.lock?.(['Escape']);   // Esc opens the menu instead of leaving full screen; holding it still leaves
  } catch { /* refused by the browser */ }
};
const label = () => { for (const b of doc.querySelectorAll('[data-full]')) { b.textContent = isFull() ? 'Leave full screen' : 'Full screen'; b.hidden = app; } };
for (const b of doc.querySelectorAll('[data-full]')) b.onclick = () => G.full(); for (const e of ['fullscreenchange', 'webkitfullscreenchange']) doc.addEventListener(e, label); label();
