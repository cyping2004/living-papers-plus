import { readFile } from 'node:fs/promises'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const input = process.argv[2] || 'bundles/demo/0.1.0';
const bundle = path.isAbsolute(input) ? input : path.join(projectRoot, input);
const manifest = JSON.parse(await readFile(path.join(bundle, 'manifest.json')));
const html = await readFile(path.join(bundle, manifest.artifacts.html.path), 'utf8');
const ast = await readFile(path.join(bundle, manifest.artifacts.ast.path), 'utf8');
const isHash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const failures = [
  ...manifest.nodes.flatMap(n => [html.includes(`data-lp-id="${n.id}"`) ? null : `${n.id}: missing HTML anchor`, ast.includes(n.label) || ast.includes(n.id.split(':')[1]) ? null : `${n.id}: missing AST evidence`].filter(Boolean)),
  ...Object.entries(manifest.artifacts).flatMap(([name, artifact]) => isHash(artifact.hash) ? [] : [`${name}: invalid content hash`])
];
const report = { paperId: manifest.paperId, version: manifest.version, checkedNodes: manifest.nodes.length, passed: failures.length === 0, failures };
console.log(JSON.stringify(report, null, 2)); process.exitCode = report.passed ? 0 : 1;
