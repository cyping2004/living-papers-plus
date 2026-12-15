import { rollup } from '../../upstream/node_modules/rollup/dist/es/rollup.js';
import { nodeResolve } from '../../upstream/node_modules/@rollup/plugin-node-resolve/dist/es/index.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bundle = await rollup({ input: path.join(root, 'src/annotations.mjs'), plugins: [nodeResolve({ modulePaths: [path.join(root, '..', 'node_modules')] })] });
await bundle.write({ file: path.join(root, 'annotation-client.js'), format: 'es' });
await bundle.close();
