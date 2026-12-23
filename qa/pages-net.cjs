// The original multiplayer (direct connections, referee, shared loot), with a stand-in for PeerJS so that nobody else is contacted.
// Run with: node qa/pages-net.cjs
const assert = require('node:assert/strict'), path = require('node:path'), { spawn } = require('node:child_process'), { chromium } = require('playwright')
const ROOT = process.env.ROOT || path.join(__dirname, '..'), PORT = 8098, url = `http://localhost:${PORT}/?room=local-test`, sleep = n => new Promise(r => setTimeout(r, n))
const PEER = `
const bus = new BroadcastChannel('fake-peer'), all = new Set();
class Em { constructor() { this.h = {}; } on(e, f) { (this.h[e] = this.h[e] || []).push(f); } emit(e, ...a) { for (const f of this.h[e] || []) f(...a); } }
class Conn extends Em { constructor(me, peer, id) { super(); this.me = me; this.peer = peer; this.id = id; this.open = false; me.conns.set(id, this); }
  send(d) { bus.postMessage({ to: this.peer, k: 'data', id: this.id, d }); } close() { if (this.dead) return; this.dead = true; this.open = false; bus.postMessage({ to: this.peer, k: 'close', id: this.id }); this.emit('close'); } }
export class Peer extends Em {
  constructor(id) { super(); this.id = id; this.conns = new Map(); this.taken = false; all.add(this); bus.postMessage({ to: id, k: 'probe' }); setTimeout(() => { if (this.destroyed) return; if (this.taken) return this.emit('error', { type: 'unavailable-id', message: '' }); this.open = true; this.emit('open', id); }, 150); }
  connect(peer) { const c = new Conn(this, peer, Math.random().toString(36).slice(2)); bus.postMessage({ to: peer, k: 'connect', id: c.id, from: this.id }); return c; }
  got(m) { if (m.k === 'probe') { if (this.open) bus.postMessage({ to: this.id, k: 'taken' }); return; } if (m.k === 'taken') { if (!this.open) this.taken = true; return; } if (!this.open) return;
    if (m.k === 'connect') { const c = new Conn(this, m.from, m.id); this.emit('connection', c); c.open = true; bus.postMessage({ to: m.from, k: 'accept', id: m.id }); setTimeout(() => c.emit('open'), 0); return; }
    const c = this.conns.get(m.id); if (!c || c.dead) return; if (m.k === 'accept') { c.open = true; c.emit('open'); } else if (m.k === 'data') c.emit('data', m.d); else if (m.k === 'close') { c.dead = true; c.open = false; c.emit('close'); } }
  reconnect() {} destroy() { this.destroyed = true; this.open = false; for (const c of this.conns.values()) c.close(); all.delete(this); } }
bus.onmessage = e => { for (const p of all) if (p.id === e.data.to) p.got(e.data); };`
;(async () => {
  const server = spawn(process.execPath, [path.join(ROOT, 'scripts/serve.mjs')], { env: { ...process.env, PORT }, stdio: 'ignore' }), errors = []
  const browser = await chromium.launch({ args: ['--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows'] })
  try {
    await sleep(600); const context = await browser.newContext({ viewport: { width: 480, height: 300 }, serviceWorkers: 'block' })
    await context.route(u => u.hostname !== 'localhost', r => r.abort()); await context.route('**/lib/peer.js', r => r.fulfill({ contentType: 'text/javascript', body: PEER }))
    const open = async () => { const p = await context.newPage(); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) errors.push(m.text()) }); await p.goto(url, { timeout: 300000 }); await p.waitForFunction(() => window.G?.ready, null, { timeout: 300000 }); await p.evaluate(() => { G.settings.quality = 'low'; G.render.apply(); G.startGame() }); return p }
    const a = await open(); await sleep(1500); const b = await open()
    const wait = (p, f, what) => p.waitForFunction(f, null, { timeout: 300000 }).catch(() => { throw new Error('never happened: ' + what) })
    for (const p of [a, b]) await wait(p, () => [...G.net.peers.values()].some(q => q.wid === G.net.wid) && [...G.actors.values()].some(o => o.kind === 'net' && !o.idle), 'both in one world')
    const refs = await Promise.all([a, b].map(p => p.evaluate(() => G.auth))); assert.equal(refs.filter(Boolean).length, 1, 'exactly one referee')
    const [ref, guest] = refs[0] ? [a, b] : [b, a]
    // the guest builds its chest, stores something, and the referee sees it
    await guest.evaluate(() => { G.me.god = 1e9; G.me.noCrash = 1e9 }); await wait(guest, () => G.me.grounded && !G.me.rag, 'the guest has landed'); await sleep(1500)
    await guest.evaluate(() => {
      const t = G.player.inv[0], p = G.me.pos; let spot; for (let i = 0; i < 40 && !spot; i++) { const x = Math.round(p.x + Math.cos(i) * (1 + i / 8)), z = Math.round(p.z + Math.sin(i) * (1 + i / 8)), y = G.world.roofY(x, z, p.y + 1); if (G.world.canPlace({ cls: 'free', k: 'chest' }, x, y, z, 0)) spot = { x, y, z } }
      G.player.inv[0] = null; G.net.toHost({ k: 'place', l: [{ id: 'testchest', t, ...spot, r: 0 }] }) })
    await wait(ref, () => G.world.pieces.has('testchest'), 'the referee has the chest'); await wait(guest, () => G.world.pieces.has('testchest'), 'the guest has the chest')
    await guest.evaluate(() => { const i = G.player.inv.findIndex(t => t !== null), t = G.player.inv[i]; window.put = t; G.player.remove(i); G.net.toHost({ k: 'cput', id: 'testchest', t }) })
    await wait(ref, () => G.world.pieces.get('testchest').c.length === 1, 'the item is in the chest, in both worlds')
    await ref.evaluate(() => G.net.say('hello there')); await wait(guest, () => document.getElementById('log').textContent.includes('hello there'), 'chat arrives')
    // the referee leaves: the guest takes over and keeps the world
    await ref.evaluate(() => { for (const q of G.net.peers.values()) q.c.close() }); await ref.close(); await wait(guest, () => G.auth && ![...G.actors.values()].some(o => o.kind === 'net'), 'the guest becomes referee')
    assert.equal(await guest.evaluate(() => G.world.pieces.get('testchest').c.length), 1)
    assert.deepEqual(errors, []); console.log('OK · original multiplayer rules (stand-in for PeerJS)')
  } finally { await browser.close(); server.kill() }
})().catch(e => { console.error(e); process.exitCode = 1 })
