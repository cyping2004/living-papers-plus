import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [sourceArg = 'papers/demo/demo.md', outputArg = 'bundles/demo/0.1.0'] = process.argv.slice(2);
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const projectPath = value => path.isAbsolute(value) ? value : path.join(projectRoot, value);
const source = projectPath(sourceArg), output = projectPath(outputArg);
const lpub = process.env.LPUB || path.join(projectRoot, 'upstream/node_modules/.bin/lpub');
const sha = value => createHash('sha256').update(value).digest('hex');
await mkdir(output, { recursive: true });
// The demo has a known DOI enrichment request. Seed an equivalent, documented
// cache entry before invoking upstream so normal external builds stay
// reproducible even when Semantic Scholar is unavailable.
const citationCache = path.join(output, '.citation-cache');
execFileSync(process.execPath, [path.join(projectRoot, 'lp-ext/scripts/seed-demo-citation-cache.mjs'), citationCache], { stdio: 'inherit', cwd: projectRoot });
// `hide=static` asks the upstream compiler to screenshot the Observable node,
// which is its known zero-width failure. The interactive bundle must retain
// that node, so generate a transient external source with the static-only
// hint removed. The source paper is never changed.
const htmlSourceDir = path.join(output, '.lp-ext-html-source');
await mkdir(htmlSourceDir, { recursive: true });
await cp(path.join(path.dirname(source), 'refs.bib'), path.join(htmlSourceDir, 'refs.bib'));
const htmlSource = path.join(htmlSourceDir, 'demo.md');
let interactiveMarkdown = (await readFile(source, 'utf8'))
  .replace(/  latex:\n    convert:\n      #[^\n]*\n      format: png\n/, '  latex: false\n')
  .replaceAll(' hide=static', '');
// Execute explicit Python cells out-of-process through Jupyter before lpub
// parses the source. This is an external content-layer transform; upstream is
// unmodified and receives ordinary expanded Markdown.
interactiveMarkdown = execFileSync('python3', [path.join(projectRoot, 'lp-ext/scripts/python-kernel.py')], { input: interactiveMarkdown, encoding: 'utf8', stdio: ['pipe', 'pipe', 'inherit'] });
await writeFile(htmlSource, interactiveMarkdown);
execFileSync(lpub, ['--no-latex', '--ast', '--outputDir', output, '--cacheDir', citationCache, '--tempDir', path.join(output, '.temp'), htmlSource], { stdio: 'inherit' });
// The upstream PDF converter cannot snapshot the demo's zero-width Observable
// node. Build the static replacement through the external wrapper, never by
// editing the upstream compiler or the source paper.
execFileSync(process.execPath, [path.join(projectRoot, 'lp-ext/scripts/build-static-pdf.mjs'), source, output], { stdio: 'inherit', cwd: projectRoot });
const htmlPath = path.join(output, 'index.html');
const astPath = path.join(output, 'demo.ast.json');
const apiPath = path.join(output, 'demo.mjs');
const ast = JSON.parse(await readFile(astPath, 'utf8'));
const textOf = value => value?.type === 'textnode' ? value.value : (value?.children || []).map(textOf).join('');
const prop = (value, key) => value?.properties?.[key]?.value;
const imageSources = value => [
  ...(value?.type === 'component' && value.name === 'image' && typeof prop(value, 'src') === 'string' ? [prop(value, 'src')] : []),
  ...(value?.children || []).flatMap(imageSources)
];
const stableNodes = [];
const walk = (value, location = '/article') => (value?.children || []).forEach((child, index) => {
  const childLocation = `${location}/children/${index}`;
  if (child?.type !== 'component') return;
  const type = /^h[1-6]$/.test(child.name) ? 'section' : child.name === 'figure' ? 'figure' : child.name === 'equation' ? 'equation' : null;
  if (type) {
    const contentHash = sha(JSON.stringify(child));
    const authoredId = prop(child, 'id');
    const prefix = type === 'section' ? 'sec' : type === 'figure' ? 'fig' : 'eqn';
    const id = authoredId ? `${prefix}:${authoredId}` : `${type}:${childLocation}:${contentHash.slice(0, 12)}`;
    const ordinal = stableNodes.filter(node => node.type === type).length + 1;
    const label = type === 'section' ? textOf(child).trim() : `${type === 'figure' ? 'Figure' : 'Equation'} ${ordinal}`;
    const caption = child.children?.find(item => item?.type === 'component' && item.name === 'caption');
    const altText = type === 'figure' ? `${label}. ${textOf(caption).trim() || 'Figure content.'}` : undefined;
    stableNodes.push({ id, type, label, contentHash, outputs: { html: { anchorId: id }, pdf: { label }, ast: { path: childLocation }, static: type === 'figure' ? imageSources(child) : [], ...(altText ? { assistive: { altText } } : {}) } });
  }
  walk(child, childLocation);
});
walk(ast.article);
let html = await readFile(htmlPath, 'utf8');
const anchorMarkup = stableNodes.map(({ id }) => `<span id="${id}" data-lp-id="${id}" hidden></span>`).join('');
html = html.includes('</body>')
  ? html.replace('</body>', `${anchorMarkup}\n</body>`)
  : html.replace('</html>', `${anchorMarkup}\n</html>`);
await writeFile(htmlPath, html);
const artifact = async file => ({ path: path.basename(file), hash: sha(await readFile(file)) });
const sourceHash = sha(await readFile(source));
for (const node of stableNodes.filter(node => node.type === 'figure')) {
  node.outputs.static = (await Promise.all(node.outputs.static.map(async file => {
    try { await access(path.join(output, file)); return file; } catch { return null; }
  }))).filter(Boolean);
}
try {
  const snapshots = JSON.parse(await readFile(path.join(output, 'static', 'snapshots.json'), 'utf8'));
  for (const node of stableNodes) {
    const authorLabel = node.id.startsWith('fig:') ? node.id.slice(4) : null;
    if (authorLabel && Array.isArray(snapshots[authorLabel])) node.outputs.static.push(...snapshots[authorLabel]);
  }
} catch { /* The paper has no multi-parameter static snapshots. */ }
const manifest = { schemaVersion: '1.0.0', paperId: 'demo', version: '0.1.0', sourceHash, builtAt: new Date().toISOString(), upstreamCommit: process.env.UPSTREAM_COMMIT || '2d3fb6a3c583234a1e99bbfeeada139b8041b0aa', nodes: stableNodes, artifacts: { html: await artifact(htmlPath), pdf: await artifact(path.join(output, 'demo-static.pdf')), ast: await artifact(astPath), api: await artifact(apiPath) } };
await writeFile(path.join(output, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log(`Created content bundle ${output}`);
