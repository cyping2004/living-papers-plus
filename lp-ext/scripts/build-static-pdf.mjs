import { execFileSync } from 'node:child_process';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [sourceArg = 'papers/demo/demo.md', outputArg = 'bundles/demo/static-pdf'] = process.argv.slice(2);
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const projectPath = value => path.isAbsolute(value) ? value : path.join(projectRoot, value);
const source = projectPath(sourceArg);
const output = projectPath(outputArg);
const staging = path.join(output, '.lp-ext-static-source');
const lpub = process.env.LPUB || path.join(projectRoot, 'upstream/node_modules/.bin/lpub');

await mkdir(staging, { recursive: true });
await cp(path.join(path.dirname(source), 'refs.bib'), path.join(staging, 'refs.bib'));

const rFile = path.join(staging, 'curve.R');
const pngFile = path.join(staging, 'curve-n8.png');
await writeFile(rFile, [
  `png(${JSON.stringify(pngFile)}, width = 800, height = 480)`,
  'x <- 0:8',
  "plot(x, x^2, type = 'b', col = 'steelblue', xlab = 'x', ylab = expression(x^2), main = 'Static snapshot (n = 8)')",
  'dev.off()'
].join('\n'));
execFileSync('Rscript', [rFile], { stdio: 'inherit' });

let markdown = await readFile(source, 'utf8');
markdown = markdown.replace(/output:\n[\s\S]*?transforms:/, `output:\n  latex:\n    convert:\n      format: png\ntransforms:`);
markdown = markdown.replace(/``` js \{ hide=true \}[\s\S]*?::: figure \{#curve hide=static\}[\s\S]*?:::\n/, [
  '::: figure {#curve}',
  '![Static quadratic curve at n = 8.](curve-n8.png)',
  '| Static replacement for the interactive quadratic curve.',
  ':::',
  ''
].join('\n'));
markdown = markdown.replace(/``` r \{ bind="coef" \}[\s\S]*?```\n\nThe fitted intercept is `js coef\[1\]`\./, 'The fitted intercept is available in the interactive HTML edition.');
await writeFile(path.join(staging, 'demo-static.md'), markdown);

execFileSync(lpub, [
  '--no-html', '--no-ast',
  '--outputDir', output,
  '--cacheDir', path.join(path.dirname(source), '.cache'),
  '--tempDir', path.join(staging, '.temp'),
  path.join(staging, 'demo-static.md')
], { stdio: 'inherit' });
