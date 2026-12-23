// Is the physics engine for Arena (plain JavaScript) really the same as the one of the web version (WebAssembly)?   node qa/physics.mjs
import assert from 'node:assert/strict'; import wasm from '../lib/rapier.js'; import js from '../lib/rapier-js.js';
const run = async R => {
  await R.init(); const w = new R.World({ x: 0, y: -22, z: 0 }); w.timestep = 1 / 60; w.createCollider(R.ColliderDesc.cuboid(200, 10, 200).setTranslation(0, -10, 0)); let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647, l = [];
  for (let i = 0; i < 150; i++) { const b = w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(rnd() * 14, 2 + rnd() * 30, rnd() * 14).setCcdEnabled(i % 9 === 0)); w.createCollider(i % 3 ? R.ColliderDesc.cuboid(.2 + rnd() * .4, .3, .4) : R.ColliderDesc.ball(.3 + rnd() * .3), b); if (i % 5 === 4) w.createImpulseJoint(R.JointData.spherical({ x: 0, y: .5, z: 0 }, { x: 0, y: -.5, z: 0 }), l.at(-1), b, true); l.push(b); }
  const t = performance.now(), rays = []; for (let i = 0; i < 400; i++) { w.step(); const h = w.castRayAndGetNormal(new R.Ray({ x: 7, y: 40, z: 7 }, { x: 0, y: -1, z: 0 }), 90, true); rays.push(h ? h.timeOfImpact : -1); }
  return { ms: (performance.now() - t) / 400, end: l.flatMap(b => { const p = b.translation(), q = b.rotation(); return [p.x, p.y, p.z, q.x, q.y, q.z, q.w]; }), rays };
};
const a = await run(wasm), b = await run(js); assert.deepEqual(b.end, a.end, 'the bodies end up in the same places'); assert.deepEqual(b.rays, a.rays, 'rays hit the same'); assert.ok(a.end.every(Number.isFinite));
console.log(`OK · 150 bodies, joints and rays, 400 steps: identical to the last digit · WebAssembly ${a.ms.toFixed(2)} ms, JavaScript ${b.ms.toFixed(2)} ms a step`);
