#!/usr/bin/env bash
set -euo pipefail

started=$(date +%s)
docker compose -f docker/docker-compose.yml run --rm app \
  node bench/baseline/seed-demo-citation-cache.mjs papers/demo/.cache
docker compose -f docker/docker-compose.yml run --rm app \
  node lp-ext/scripts/build-static-pdf.mjs papers/demo/demo.md bundles/demo/static-pdf
elapsed=$(( $(date +%s) - started ))
printf 'baseline_static_pdf_elapsed_seconds=%s\n' "$elapsed"
