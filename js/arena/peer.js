// The lines between players inside a room of IU Arena. The build puts this file in the place of lib/peer.js, so net.js runs
// the same way here as on the web: everybody is connected to everybody, and one browser is the referee.
// iu.Peer carries the lines. This file only packs: what is said within a moment travels together, an old position is replaced
// by the newer one instead of waiting in a queue, and big things (the whole world, for a newcomer) are cut into numbered parts.
import { iu } from './host.js';

const PART = 16000, MOST = 6e6, LATEST = /^\{"k":"(st|S|hb)"/;
class Events { constructor() { this.h = {}; } on(e, f) { (this.h[e] = this.h[e] || []).push(f); return this; } emit(e, ...a) { for (const f of this.h[e] || []) f(...a); } }

// ---------- the room ----------
export const room = { self: null, ids: [], onRoom: null };
const nameOf = id => /^[\w.-]{1,40}$/.test(id) ? id : 'x' + Array.from(new TextEncoder().encode(id), b => b.toString(16).padStart(2, '0')).join('').slice(0, 60);
const peers = new Set(), lines = new Set();
if (iu?.on) {
  iu.on('room', m => { if (typeof m?.self !== 'string') return; const moved = room.self !== m.self; room.self = m.self; room.ids = (Array.isArray(m.players) ? m.players : []).map(p => p?.id).filter(i => typeof i === 'string').slice(0, 16); room.onRoom?.(moved); });
  iu.on('offline', () => { room.self = null; room.ids = []; for (const l of [...lines]) l.cut(); for (const p of [...peers]) p.emit('error', { type: 'network', message: 'offline' }); });
}

// ---------- one line ----------
const period = () => lines.size < 3 ? 66 : lines.size < 9 ? 100 : 150;     // milliseconds between two packets on a line
class Line extends Events {
  constructor(c) {
    super(); this.c = c; this.peer = c.peer; this.open = false; this.q = []; this.parts = []; this.at = -1e9; this.no = 0; this.in = null; lines.add(this);
    c.on('open', () => this.up()); c.on('data', d => this.got(d)); c.on('close', () => this.cut()); c.on('error', () => this.cut()); if (c.open) queueMicrotask(() => this.up());
  }
  up() { if (this.open || this.dead) return; this.open = true; this.emit('open'); }
  send(s) {
    const m = s.match(LATEST); if (m) { const i = this.q.findIndex(o => o.startsWith(m[0])); if (i >= 0) this.q.splice(i, 1); }
    this.q.push(s); if (!this.soon) { this.soon = true; queueMicrotask(() => { this.soon = false; this.flush(); }); }
  }
  flush(now) {
    if (this.dead || !this.open || !(this.q.length || this.parts.length) || (!now && performance.now() - this.at < period())) return; this.at = performance.now();
    if (!this.parts.length) { const s = this.q.join('\n'); this.q = []; if (s.length <= PART) return this.c.send(s); const n = Math.ceil(s.length / PART), no = ++this.no; for (let i = 0; i < n; i++) this.parts.push(`~${no}.${i}.${n}~${s.slice(i * PART, (i + 1) * PART)}`); }
    for (const p of this.parts.splice(0, 2)) this.c.send(p);
  }
  got(d) {
    if (typeof d !== 'string' || !d) return; if (d[0] === '~') {
      const m = d.slice(0, 40).match(/^~(\d+)\.(\d+)\.(\d+)~/); if (!m) return; const [no, i, n] = m.slice(1).map(Number); if (i === 0 && n * PART <= MOST) this.in = { no, n, l: [] }; const e = this.in;
      if (!e || e.no !== no || e.n !== n || e.l.length !== i) { this.in = null; return; } e.l.push(d.slice(m[0].length)); if (e.l.length < n) return; this.in = null; d = e.l.join('');
    }
    for (const s of d.split('\n')) if (!this.dead) this.emit('data', s);
  }
  cut() { if (this.dead) return; this.dead = true; this.open = false; lines.delete(this); this.emit('close'); }
  close() { if (this.dead) return; if (!this.parts.length) try { this.flush(true); } catch { /* closing */ } this.cut(); try { this.c.close(); } catch { /* closed */ } }
}
setInterval(() => { for (const l of [...lines]) try { l.flush(); } catch { l.cut(); } }, 20);

// ---------- the same face as PeerJS, as far as net.js needs it ----------
export class Peer extends Events {
  static room = { self: () => nameOf(room.self), others: () => room.ids.filter(i => i !== room.self).map(nameOf) };
  constructor(id) {
    super(); this.id = id; this.open = this.destroyed = this.disconnected = false; peers.add(this);
    try { const p = this.p = new iu.Peer(id); p.on('open', () => { this.open = true; this.disconnected = false; this.emit('open', id); }); p.on('connection', c => this.emit('connection', new Line(c))); p.on('disconnected', () => { this.disconnected = true; this.emit('disconnected'); }); p.on('error', e => this.emit('error', { type: e?.type || 'unknown', message: String(e?.message || '') })); }
    catch (e) { queueMicrotask(() => this.emit('error', { type: 'network', message: String(e?.message || '') })); }
  }
  connect(id) { return new Line(this.p.connect(id, { metadata: {}, label: 'game' })); }
  reconnect() { this.p?.reconnect(); }
  destroy() { if (this.destroyed) return; this.destroyed = true; this.open = false; peers.delete(this); this.p?.destroy(); }
}
