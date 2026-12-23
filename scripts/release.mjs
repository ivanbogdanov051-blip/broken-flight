// The ordinary way to release: npm run release. Builds the file for IU Arena from the same sources as the website and checks
// both. Nothing is committed or sent. Tests with a browser run one after the other, because each
// opens the whole game twice and needs a lot of memory; the ones without a browser run beside them.
import { spawn, execFileSync } from 'node:child_process'; import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..'), only = process.argv.slice(2);
execFileSync(process.execPath, ['scripts/build-arena.mjs'], { cwd: root, stdio: 'inherit' });
const jobs = [['parity', 'pc', 'menus'], ['parity', 'pc', 'episode'], ['parity', 'phone', 'menus'], ['parity', 'phone', 'episode'], ['arena-net'], ['arena-launch', 'pc'], ['arena-launch', 'phone'], ['arena-launch', 'save'], ['arena-mouse'], ['pages-smoke'], ['pages-net']].filter(j => !only.length || only.includes(j[0]));
const light = [['arena-mesh'], ['physics']].filter(j => !only.length || only.includes(j[0]));
let failed = 0; const run = ([f, ...a]) => new Promise(ok => {
  const t = Date.now(), p = spawn(process.execPath, [`qa/${f}.${f === 'physics' ? 'mjs' : 'cjs'}`, ...a], { cwd: root }), l = []; p.stdout.on('data', d => l.push(d)); p.stderr.on('data', d => l.push(d)); const stop = setTimeout(() => { l.push('\ntook longer than 5 minutes'); p.kill(); }, 300000);
  p.on('close', code => { clearTimeout(stop); if (code !== 0) failed++; console.log(`\n${code === 0 ? 'PASSED' : 'FAILED'}  ${[f, ...a].join(' ')}  ${((Date.now() - t) / 1000).toFixed(0)} s\n${Buffer.concat(l.map(x => Buffer.from(x))).toString().trim().slice(-3000)}`); ok(); });
});
await Promise.all([jobs, light].map(async l => { while (l.length) await run(l.shift()); }));
console.log(failed ? `\n${failed} FAILED: do not publish` : '\nAll passed'); process.exitCode = failed ? 1 : 0;
