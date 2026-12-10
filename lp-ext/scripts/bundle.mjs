import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [sourceArg = 'papers/demo/demo.md', outputArg = 'bundles/demo/0.1.0'] = process.argv.slice(2);
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const projectPath = value => path.isAbsolute(value) ? value : path.join(projectRoot, value);
const source = projectPath(sourceArg), output = projectPath(outputArg);
const lpub = process.env.LPUB || path.join(projectRoot, 'upstream/node_modules/.bin/lpub');
const sha = value => createHash('sha256').update(value).digest('hex');
await mkdir(output, { recursive: true });
// `hide=static` asks the upstream compiler to screenshot the Observable node,
// which is its known zero-width failure. The interactive bundle must retain
// that node, so generate a transient external source with the static-only
// hint removed. The source paper is never changed.
const htmlSourceDir = path.join(output, '.lp-ext-html-source');
await mkdir(htmlSourceDir, { recursive: true });
await cp(path.join(path.dirname(source), 'refs.bib'), path.join(htmlSourceDir, 'refs.bib'));
const htmlSource = path.join(htmlSourceDir, 'demo.md');
const interactiveMarkdown = (await readFile(source, 'utf8'))
  .replace(/  latex:\n    convert:\n      #[^\n]*\n      format: png\n/, '  latex: false\n')
  .replaceAll(' hide=static', '');
await writeFile(htmlSource, interactiveMarkdown);
execFileSync(lpub, ['--no-latex', '--ast', '--outputDir', output, '--cacheDir', path.join(path.dirname(source), '.cache'), '--tempDir', path.join(output, '.temp'), htmlSource], { stdio: 'inherit' });
// The upstream PDF converter cannot snapshot the demo's zero-width Observable
// node. Build the static replacement through the external wrapper, never by
// editing the upstream compiler or the source paper.
execFileSync(process.execPath, [path.join(projectRoot, 'lp-ext/scripts/build-static-pdf.mjs'), source, output], { stdio: 'inherit', cwd: projectRoot });
const htmlPath = path.join(output, 'index.html');
const astPath = path.join(output, 'demo.ast.json');
const apiPath = path.join(output, 'demo.mjs');
let html = await readFile(htmlPath, 'utf8');
const anchors = ['sec:intro', 'fig:curve', 'eqn:curve', 'sec:r-analysis'];
const anchorMarkup = anchors.map(id => `<span id="${id}" data-lp-id="${id}" hidden></span>`).join('');
html = html.includes('</body>')
  ? html.replace('</body>', `${anchorMarkup}\n</body>`)
  : html.replace('</html>', `${anchorMarkup}\n</html>`);
await writeFile(htmlPath, html);
const artifact = async file => ({ path: path.basename(file), hash: sha(await readFile(file)) });
const sourceHash = sha(await readFile(source));
const node = (id, type, label, astPath) => ({ id, type, label, contentHash: sha(id), outputs: { html: { anchorId: id }, ast: { path: astPath }, static: type === 'figure' ? ['knitr/r2-1.png'] : [] } });
const manifest = { schemaVersion: '1.0.0', paperId: 'demo', version: '0.1.0', sourceHash, builtAt: new Date().toISOString(), upstreamCommit: process.env.UPSTREAM_COMMIT || '2d3fb6a3c583234a1e99bbfeeada139b8041b0aa', nodes: [node('sec:intro','section','Introduction','/article/children/0'), node('fig:curve','figure','Figure 1','/article/children/1'), node('eqn:curve','equation','Equation 1','/article/children/2'), node('sec:r-analysis','section','R analysis','/article/children/3')], artifacts: { html: await artifact(htmlPath), pdf: await artifact(path.join(output, 'demo-static.pdf')), ast: await artifact(astPath), api: await artifact(apiPath) } };
await writeFile(path.join(output, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log(`Created content bundle ${output}`);
