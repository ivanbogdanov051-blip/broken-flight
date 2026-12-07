// Rebuilds lib/ from node_modules. Only needed when upgrading a library.
import { build } from 'esbuild';
const o = { bundle: true, minify: true, format: 'esm', legalComments: 'eof', platform: 'browser', logLevel: 'info' };
await build({ ...o, entryPoints: ['scripts/vendor-three.mjs'], outfile: 'lib/three.js' });
await build({ ...o, stdin: { contents: "import R from '@dimforge/rapier3d-compat'; export default R;", resolveDir: '.' }, outfile: 'lib/rapier.js' });
await build({ ...o, stdin: { contents: "export { Peer } from 'peerjs';", resolveDir: '.' }, outfile: 'lib/peer.js' });
await build({ ...o, stdin: { contents: "export { ed25519 } from '@noble/curves/ed25519.js';", resolveDir: '.' }, outfile: 'lib/noble.js' });
