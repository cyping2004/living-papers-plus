import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const input = process.argv[2] || 'bundles/demo/0.1.0';
const bundle = path.isAbsolute(input) ? input : path.join(projectRoot, input);
const manifest = JSON.parse(await readFile(path.join(bundle, 'manifest.json')));
const html = await readFile(path.join(bundle, manifest.artifacts.html.path), 'utf8');
const ast = JSON.parse(await readFile(path.join(bundle, manifest.artifacts.ast.path), 'utf8'));
const sha = value => createHash('sha256').update(value).digest('hex');
const isHash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
let pdfText = '', pdfError;
try { pdfText = execFileSync('pdftotext', [path.join(bundle, manifest.artifacts.pdf.path), '-'], { encoding: 'utf8' }); } catch (error) { pdfError = error.message; }
const artifactFailures = [];
for (const [name, artifact] of Object.entries(manifest.artifacts)) {
  if (!isHash(artifact.hash)) { artifactFailures.push(`${name}: invalid content hash`); continue; }
  try { if (sha(await readFile(path.join(bundle, artifact.path))) !== artifact.hash) artifactFailures.push(`${name}: hash does not match file`); } catch { artifactFailures.push(`${name}: missing file`); }
}
const astAt = pointer => pointer.split('/').filter(Boolean).reduce((value, part) => value?.[part], ast);
const failures = [
  ...manifest.nodes.flatMap(n => [html.includes(`data-lp-id="${n.id}"`) ? null : `${n.id}: missing HTML anchor`, sha(JSON.stringify(astAt(n.outputs.ast.path))) === n.contentHash ? null : `${n.id}: missing or changed AST node`, n.outputs.pdf?.label && !pdfText.includes(n.outputs.pdf.label) ? `${n.id}: missing PDF label ${n.outputs.pdf.label}` : null].filter(Boolean)),
  ...artifactFailures,
  ...(pdfError ? [`pdf: extraction failed: ${pdfError}`] : [])
];
const report = { paperId: manifest.paperId, version: manifest.version, checkedNodes: manifest.nodes.length, passed: failures.length === 0, failures };
console.log(JSON.stringify(report, null, 2)); process.exitCode = report.passed ? 0 : 1;
