// All sounds are synthesised; there are no audio files.
import { G, clamp, rand, hyp } from './g.js';
let ac, out, noise, jetG, jetF, windG, windF, last = {};
G.audioStart = () => {
  if (ac) { ac.resume(); return; } const X = window.AudioContext || window.webkitAudioContext; if (!X) return; ac = new X();
  const comp = ac.createDynamicsCompressor(); comp.threshold.value = -16; out = ac.createGain(); out.connect(comp); comp.connect(ac.destination);
  noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const loop = (type, f, Q) => { const s = ac.createBufferSource(); s.buffer = noise; s.loop = true; const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = Q; const g = ac.createGain(); g.gain.value = 0; s.connect(b); b.connect(g); g.connect(out); s.start(); return [g, b]; };
  [jetG, jetF] = loop('lowpass', 500, 1.5); [windG, windF] = loop('bandpass', 700, .6); G.setVolume();
};
G.setVolume = () => { if (out) out.gain.value = G.settings.volume; };
G.audioFrame = (jet, boost, speed) => { if (!ac) return; const t = ac.currentTime; jetG.gain.setTargetAtTime(jet ? (boost ? .34 : .2) : 0, t, .05); jetF.frequency.setTargetAtTime(boost ? 1500 : 620, t, .08); const k = clamp((speed - 12) / 55, 0, 1); windG.gain.setTargetAtTime(k * .3, t, .12); windF.frequency.setTargetAtTime(400 + k * 1500, t, .1); };
const N = (vol, pan, dur, type, f0, f1, Q = 1, delay = 0) => { const t = ac.currentTime + delay, s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise; b.type = type; b.Q.value = Q; b.frequency.setValueAtTime(f0, t); b.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0008, t + dur); s.connect(b); b.connect(g); g.connect(pan); s.start(t, rand(1)); s.stop(t + dur); };
const O = (vol, pan, dur, type, f0, f1, delay = 0) => { const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0008, t + dur); o.connect(g); g.connect(pan); o.start(t); o.stop(t + dur); };
const S = {
  boom: (v, p) => { N(v, p, 1.3, 'lowpass', 1400, 50); O(v, p, .8, 'sine', 110, 28); N(v * .5, p, .12, 'highpass', 1800, 900); },
  break: (v, p) => { N(v * .7, p, .35, 'lowpass', 2600, 160); O(v * .5, p, .16, 'triangle', 170, 50); for (let i = 0; i < 4; i++) N(v * .3, p, .07, 'bandpass', rand(400, 1600), 300, 3, rand(.05, .4)); },
  glass: (v, p) => { for (let i = 0; i < 8; i++) O(v * .13, p, rand(.08, .35), 'sine', rand(2200, 6200), rand(1800, 5000), rand(.22)); N(v * .4, p, .25, 'highpass', 4200, 2600); },
  metal: (v, p) => { for (const f of [210, 347, 561, 904]) O(v * .2, p, rand(.3, .8), 'triangle', f * rand(.9, 1.1), f * .95); N(v * .5, p, .12, 'bandpass', 2400, 600, 1); },
  rumble: (v, p) => { N(v * .9, p, 3, 'lowpass', 260, 60); for (let i = 0; i < 9; i++) N(v * .35, p, .2, 'lowpass', rand(500, 1400), 100, 1, rand(2.4)); },
  hit: (v, p) => { N(v * .6, p, .1, 'lowpass', 1800, 200); O(v * .6, p, .14, 'sine', 190, 50); }, crash: (v, p) => { N(v * .9, p, .35, 'lowpass', 1300, 80); O(v * .8, p, .28, 'sine', 120, 32); },
  swing: (v, p) => N(v * .3, p, .18, 'bandpass', 500, 1900, 1.5), throw: (v, p) => N(v * .4, p, .25, 'bandpass', 900, 300, 1.2), jump: (v, p) => O(v * .2, p, .14, 'sine', 180, 420), step: (v, p) => N(v * .1, p, .05, 'lowpass', 700, 150),
  pick: (v, p) => { O(v * .16, p, .09, 'triangle', 620, 760); O(v * .16, p, .12, 'triangle', 930, 1180, .06); }, build: (v, p) => { O(v * .35, p, .1, 'triangle', 240, 110); N(v * .35, p, .08, 'lowpass', 1500, 300); O(v * .2, p, .1, 'triangle', 480, 340, .06); },
  coin: (v, p) => { O(v * .18, p, .08, 'square', 990, 990); O(v * .18, p, .3, 'square', 1320, 1310, .08); },
  warp: (v, p) => { O(v * .3, p, .45, 'sine', 240, 1500); O(v * .2, p, .5, 'triangle', 480, 2400, .06); N(v * .3, p, .5, 'bandpass', 600, 4000, 2); },
  door: (v, p) => { N(v * .25, p, .22, 'bandpass', 350, 700, 6); O(v * .25, p, .08, 'triangle', 130, 70, .18); }, zap: (v, p) => { O(v * .2, p, .2, 'sawtooth', 1500, 90); N(v * .4, p, .16, 'highpass', 3000, 1200); }, shot: (v, p) => { N(v * .5, p, .12, 'lowpass', 3200, 260); O(v * .3, p, .08, 'square', 260, 70); },
  spring: (v, p) => { O(v * .4, p, .32, 'triangle', 130, 620); O(v * .2, p, .4, 'sine', 260, 940, .04); }, eat: (v, p) => { for (let i = 0; i < 3; i++) N(v * .3, p, .07, 'bandpass', 900, 400, 2, i * .11); }, wear: (v, p) => { N(v * .25, p, .12, 'bandpass', 1200, 500); O(v * .2, p, .2, 'triangle', 420, 840, .05); },
  alarm: (v, p) => { for (let i = 0; i < 3; i++) { O(v * .16, p, .16, 'square', 880, 860, i * .3); O(v * .16, p, .14, 'square', 660, 650, i * .3 + .15); } }, death: (v, p) => { O(v * .4, p, .9, 'sawtooth', 320, 40); N(v * .5, p, .5, 'lowpass', 900, 80); }, no: (v, p) => O(v * .16, p, .16, 'square', 160, 110), chat: (v, p) => O(v * .12, p, .08, 'sine', 900, 1100), lock: (v, p) => N(v * .25, p, .04, 'bandpass', 3000, 2000, 5), drop: (v, p) => { O(v * .2, p, .5, 'triangle', 520, 780); O(v * .2, p, .7, 'triangle', 780, 1040, .2); }, sonic: (v, p) => { O(v * .6, p, .5, 'sine', 90, 30); N(v * .6, p, .6, 'lowpass', 2400, 100); },
};
G.sfx = (name, pos, vol = 1) => {
  if (!ac || ac.state !== 'running') return; const now = ac.currentTime; if (now - (last[name] || -1) < .035) return; let v = vol, pn = 0;
  if (pos && G.render.cam) { const c = G.render.cam, dx = pos.x - c.position.x, dy = pos.y - c.position.y, dz = pos.z - c.position.z, d = hyp(dx, dy, dz); v *= 1 / (1 + (d / 18) ** 1.5); if (v < .02) return; const m = c.matrixWorld.elements; pn = clamp((dx * m[0] + dy * m[1] + dz * m[2]) / (d + 3), -.8, .8); }
  last[name] = now; const p = ac.createStereoPanner(); p.pan.value = pn; p.connect(out); S[name](v, p); setTimeout(() => p.disconnect(), 3600);
};
