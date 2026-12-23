// A local imitation of IU Arena for the tests: storage, room and iu.Peer, with the same rules for scripts. It is not the real thing.
const fs = require('node:fs'), path = require('node:path')
const FILE = process.env.ARENA_HTML || path.join(__dirname, '../arena/index.html')
const CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; media-src data:; font-src data:; connect-src 'none'; worker-src 'none'; form-action 'none'; base-uri 'none'"
const FLAGS = ['--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', ...(process.platform === 'win32' && !process.env.NO_GPU ? ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] : [])]   // the real graphics card, if there is one: the same browser, only faster

// runs inside the page, before the game. __iuOut(string) carries messages to the hub below; __iuIn(message) brings them back
function harness(saved) {
  const values = new Map(Object.entries(saved)), handlers = new Map(), emit = (n, p) => { for (const f of [...handlers.get(n) || []]) f(p) }
  const qa = window.__qa = { values, blocked: '', joins: [], rev: 0, sent: [], big: 0, peers: new Map(), conns: new Map(), emit, self: null }
  addEventListener('securitypolicyviolation', e => { qa.blocked += e.violatedDirective + ' ' + e.blockedURI + '; ' })
  const out = m => { const s = JSON.stringify(m); if (m.t === 'data') { qa.sent.push(performance.now()); if (qa.sent.length > 5000) qa.sent.splice(0, 2500); qa.big = Math.max(qa.big, s.length); if (s.length > 65536) throw Error('message too long: ' + s.length) } window.parent.__iuOut(s) }
  class Em { constructor() { this.h = {} } on(e, f) { (this.h[e] = this.h[e] || []).push(f) } emit(e, ...a) { for (const f of this.h[e] || []) f(...a) } }
  class Conn extends Em { constructor(own, peer, id, o) { super(); this.own = own; this.peer = peer; this.connectionId = id; this.metadata = o?.metadata; this.label = o?.label; this.open = false; qa.conns.set(own + '|' + id, this); qa.most = Math.max(qa.most || 0, qa.conns.size) }
    send(data) { if (this.open) out({ t: 'data', to: this.peer, from: this.own, id: this.connectionId, data }) }
    close(quiet) { if (!qa.conns.delete(this.own + '|' + this.connectionId)) return; this.open = false; if (!quiet) out({ t: 'close', to: this.peer, from: this.own, id: this.connectionId }); this.emit('close') } }
  class Peer extends Em { constructor(id) { super(); if (qa.self === null) throw Error('not in a room'); if (!/^[\w.-]{1,96}$/.test(id)) throw Error('bad name ' + id); if (qa.peers.size >= 4) throw Error('more than 4 names'); this.id = id; this.open = this.destroyed = this.disconnected = false; qa.peers.set(id, this); out({ t: 'name', id }) }
    connect(peer, o) { const c = new Conn(this.id, peer, Math.random().toString(36).slice(2), o); out({ t: 'call', to: peer, from: this.id, id: c.connectionId, metadata: o?.metadata, label: o?.label }); return c }
    reconnect() {} destroy() { this.destroyed = true; this.open = false; qa.peers.delete(this.id); for (const c of [...qa.conns.values()]) if (c.own === this.id) c.close(); out({ t: 'unname', id: this.id }) } }
  window.__iuIn = l => { for (const s of l) { const m = JSON.parse(s)
    if (m.t === 'room') { qa.self = m.m.self; emit('room', m.m) } else if (m.t === 'offline') { qa.self = null; for (const c of [...qa.conns.values()]) c.close(true); for (const p of qa.peers.values()) p.open = false; qa.peers.clear(); emit('offline', {}) } else if (m.t === 'roomError') emit('roomError', m.m)
    else if (m.t === 'named') { const p = qa.peers.get(m.id); if (!p) continue; if (m.ok) { p.open = true; p.emit('open', m.id) } else { qa.peers.delete(m.id); p.emit('error', { type: 'unavailable-id', message: 'taken' }) } }
    else if (m.t === 'call') { const p = qa.peers.get(m.to); if (!p?.open) continue; const c = new Conn(m.to, m.from, m.id, m); p.emit('connection', c); c.open = true; out({ t: 'accept', to: m.from, from: m.to, id: m.id }); c.emit('open') }
    else { const c = qa.conns.get(m.to + '|' + m.id); if (!c) continue; if (m.t === 'accept') { c.open = true; c.emit('open') } else if (m.t === 'data') c.emit('data', m.data); else if (m.t === 'close') c.close(true) } } }
  window.IUArena = { gameId: 'local', playerId: 'local', Peer, storage: { getItem: k => values.get(String(k)) ?? null, setItem(k, v) { k = String(k); v = String(v); if (values.get(k) === v) return; values.set(k, v); if (values.size > 128 || JSON.stringify({ rev: 0, values: Object.fromEntries(values) }).length > 524288) throw Error('storage is full'); const rev = ++qa.rev; queueMicrotask(() => emit('saved', { rev })) }, removeItem: k => values.delete(String(k)) },
    on(n, f) { if (!handlers.has(n)) handlers.set(n, new Set()); handlers.get(n).add(f); return () => handlers.get(n).delete(f) }, roomCode: () => Array.from(crypto.getRandomValues(new Uint8Array(6)), b => b.toString(16).padStart(2, '0')).join('').toUpperCase(),
    join(o) { qa.joins.push(o || {}); out({ t: 'join', o: o || {} }) }, leave() { out({ t: 'leave' }) }, send(data) { out({ t: 'send', data }) }, sendTo(id, data) { out({ t: 'send', id, data }) } }
}

// the rooms: who is where, who has which name
class Hub {
  constructor() { this.c = new Set(); this.names = new Map(); this.rooms = new Map(); this.n = 0; this.log = []; this.keep = false }
  to(c, m) { (c.box = c.box || []).push(JSON.stringify(m)); if (!c.due) { c.due = true; setTimeout(async () => { c.due = false; const l = c.box; c.box = []; await c.frame.evaluate(l => window.__iuIn(l), l).catch(() => {}) }, 4) } }
  tell(room) { const l = this.rooms.get(room) || [], players = l.map(c => ({ id: c.self })); for (const c of l) this.to(c, { t: 'room', m: { self: c.self, players, host: players[0].id, mode: 'default', limit: 16 } }) }
  got(c, s) {
    const m = JSON.parse(s); if (this.keep) this.log.push({ c, m });
    if (m.t === 'join') { if (c.room) return; let k = m.o.code ? 'code-' + m.o.code : null; if (!k) for (let i = 0; !k; i++) if ((this.rooms.get('open-' + i) || []).length < 16) k = 'open-' + i; const l = this.rooms.get(k) || []; if (l.length >= 16) return this.to(c, { t: 'roomError', m: { code: 4013 } }); this.rooms.set(k, l); l.push(c); c.room = k; c.self = 'p' + (++this.n) + 'x' + Math.random().toString(16).slice(2, 8); return this.tell(k) }
    if (m.t === 'name') { const k = c.room + '/' + m.id, ok = !this.names.has(k); if (ok) this.names.set(k, c); return this.to(c, { t: 'named', id: m.id, ok }) } if (m.t === 'unname') { if (this.names.get(c.room + '/' + m.id) === c) this.names.delete(c.room + '/' + m.id); return }
    if (m.to) { const d = this.names.get(c.room + '/' + m.to); if (d) this.to(d, m) }
  }
  drop(c) { const k = c.room; if (!k) return; c.room = null; for (const [n, d] of [...this.names]) if (d === c) this.names.delete(n); const l = this.rooms.get(k).filter(d => d !== c); this.rooms.set(k, l); if (l.length) this.tell(k) }
  offline(c) { this.drop(c); this.to(c, { t: 'offline' }) }
  back(c) { this.got(c, JSON.stringify({ t: 'join', o: {} })) }
}

// debug: the same file with one line added at its end, so that a test can look inside. Without it the file is used exactly as it is
const file = () => fs.readFileSync(FILE, 'utf8')
async function open(browser, hub, { saved = {}, phone = false, viewport, errors = [], html = file() } = {}) {
  viewport = viewport || (phone ? { width: 390, height: 844 } : { width: 1280, height: 720 }); const ctx = await browser.newContext({ viewport, hasTouch: phone, isMobile: phone, serviceWorkers: 'block', offline: true }), page = await ctx.newPage(), c = { page, ctx, errors }
  page.setDefaultTimeout(60000); page.on('pageerror', e => errors.push(e.stack || e.message)); page.on('console', m => { if (m.type() === 'error' || /bad message/.test(m.text())) errors.push(m.text()) }); await ctx.route('**/*', r => { errors.push('network ' + r.request().url()); return r.abort() })
  await page.exposeFunction('__iuOut', s => { hub?.got(c, s) })
  const setup = `<meta http-equiv="Content-Security-Policy" content="${CSP}"><script>(${harness})(${JSON.stringify(saved).replaceAll('<', '\\u003c')})</script>`
  // same origin, unlike in Arena, only so that the page outside can carry the messages
  await page.setContent('<meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0"><iframe sandbox="allow-scripts allow-pointer-lock allow-same-origin" style="border:0;width:100vw;height:100vh;display:block"></iframe>')
  const [frame] = await Promise.all([page.waitForEvent('framenavigated', { predicate: f => f.url() === 'about:srcdoc' }), page.locator('iframe').evaluate((el, h) => { el.srcdoc = h }, html.replace(/<head\b[^>]*>/i, h => h + setup))])
  c.frame = frame; hub?.c.add(c); c.ev = (f, a) => frame.evaluate(f, a); c.saved = () => c.ev(() => Object.fromEntries(__qa.values)); c.call = k => c.ev(k => IUArenaTest[k](), k)
  c.until = (f, what, a, ms = 40000) => frame.waitForFunction(f, a, { timeout: ms, polling: 100 }).catch(() => { throw new Error('never happened: ' + what) }); c.close = async () => { hub?.drop(c); await ctx.close() }; return c
}
// the bundle keeps the game in a closure. This copy for tests hands it out with one more statement at the very end; nothing else is changed
const inside = html => { const name = html.match(/([\w$]+)=\{VERSION:\d+,/)?.[1], i = html.lastIndexOf('})();'); if (!name || i < 0) throw Error('no place for the test hook'); return html.slice(0, i) + `;globalThis.G=${name};` + html.slice(i) }
module.exports = { open, Hub, FLAGS, CSP, file, harness, inside }
