// Turns the physics engine in lib/rapier.js from WebAssembly into ordinary JavaScript, for IU Arena: lib/rapier-js.js.
// It is the same engine with the same numbers, only slower. Takes a few minutes; only needed after upgrading Rapier.
// Run with: npm run vendor:physics
import { execFileSync } from 'node:child_process'; import { transform } from 'esbuild';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rapier-')), at = p => path.join(tmp, p);
let glue = fs.readFileSync(path.join(root, 'lib/rapier.js'), 'utf8'); const b64 = glue.match(/"([A-Za-z0-9+/=]{1000000,})"/)[1];
if (!process.argv[2]) { fs.writeFileSync(at('r.wasm'), Buffer.from(b64, 'base64')); execFileSync(process.execPath, [path.join(root, 'node_modules/binaryen/bin/wasm2js'), at('r.wasm'), '--all-features', '-O2', '-o', at('r.js')], { stdio: 'inherit', maxBuffer: 1e9 }); }
const MOST = 1024;                                         // pages of 64 KiB: 64 MiB
let pages, js = fs.readFileSync(process.argv[2] || at('r.js'), 'utf8');
const swap = (s, re, to) => { if (!re.test(s)) throw new Error('not found: ' + re); return s.replace(re, to); };
js = swap(js, /^import \* as (\S+) from '\.\/rapier_wasm3d_bg\.js';/m, (_, n) => `const asm = imports => { const ${n} = imports['./rapier_wasm3d_bg.js'];`);
js = js.replace(/^export var \w+ = \w+\.\w+;\n?/gm, '') + '\nreturn retasmFunc; };\n';
// One block of memory from the start, instead of a new one each time it grows: browsers run this several times faster when the
// views on it never change. The system only hands out what is really used.
js = swap(js, /new ArrayBuffer\((\d{6,})\);/, (_, n) => { pages = n / 65536; return `new ArrayBuffer(${MOST * 65536});`; });
js = swap(js, /function __wasm_memory_size\(\) \{[^}]*\}/, `var pages = ${pages}; function __wasm_memory_size() { return pages; }`);
js = swap(js, /function __wasm_memory_grow\(pagesToAdd\) \{[\s\S]*?\n  return -1;\n \}/, `function __wasm_memory_grow(n) { n = n | 0; var old = pages; if (n < 0 || old + n > ${MOST}) return -1; pages = old + n; return old; }`);
js = js.replace(/^ var (HEAP\w+|Math_\w+|buffer|fimport\$\d+|FUNCTION_TABLE) = /gm, ' const $1 = ');
glue = swap(glue, /"[A-Za-z0-9+/=]{1000000,}"/, '""'); glue = swap(glue, /(\w)=fetch\(\1\)/, '$1=null'); glue = swap(glue, /console\.warn\("`WebAssembly[^"]*",\w+\)/, '0');   // the engine is built in: nothing to decode, nothing to load
const shim = 'const WebAssembly = { Instance: class {}, instantiate: async (_, imports) => ({ instance: { exports: asm(imports) } }) };\n';
const out = await transform(js + shim + glue, { minify: true, format: 'esm', target: 'es2022', legalComments: 'none', charset: 'ascii' });
fs.writeFileSync(path.join(root, 'lib/rapier-js.js'), out.code); fs.rmSync(tmp, { recursive: true, force: true }); console.log('lib/rapier-js.js', (out.code.length / 1048576).toFixed(2), 'MiB');
