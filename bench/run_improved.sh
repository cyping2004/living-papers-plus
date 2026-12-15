#!/usr/bin/env bash
set -euo pipefail

mkdir -p bench/results
started=$(date +%s)
docker compose -f docker/docker-compose.yml run --rm --user node app \
  npm --workspace @living-papers-plus/lp-ext run bundle -- \
  papers/demo/demo.md bundles/demo/0.1.0
bundle_elapsed=$(( $(date +%s) - started ))

started=$(date +%s)
docker compose -f docker/docker-compose.yml run --rm app \
  npm --workspace @living-papers-plus/governance run check -- bundles/demo/0.1.0
governance_elapsed=$(( $(date +%s) - started ))

started=$(date +%s)
docker compose -f docker/docker-compose.yml run --rm --user node app \
  npm --workspace @living-papers-plus/reader run test:demo
reader_elapsed=$(( $(date +%s) - started ))

html_bytes=$(wc -c < bundles/demo/0.1.0/index.html)
pdf_bytes=$(wc -c < bundles/demo/0.1.0/demo-static.pdf)
ast_bytes=$(wc -c < bundles/demo/0.1.0/demo.ast.json)
cat > bench/results/improved.json <<EOF
{
  "bundleElapsedSeconds": ${bundle_elapsed},
  "governanceElapsedSeconds": ${governance_elapsed},
  "readerDemoElapsedSeconds": ${reader_elapsed},
  "htmlBytes": ${html_bytes},
  "pdfBytes": ${pdf_bytes},
  "astBytes": ${ast_bytes}
}
EOF
cat bench/results/improved.json
