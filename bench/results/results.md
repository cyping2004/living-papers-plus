# Stage 6 results

Measured on 2026-12-15 UTC in the project Rootless Docker image.

| Measurement | Result | Method |
| --- | ---: | --- |
| Baseline external static PDF | 6 s | `bash bench/run_baseline.sh` |
| Improved full content bundle | 9 s | `bash bench/run_improved.sh` |
| Improved governance check | 1 s | `bash bench/run_improved.sh` |
| Reader automated demo | 3 s | `bash bench/run_improved.sh` |
| HTML bundle | 2,813 bytes | `wc -c` after improved build |
| Static PDF | 198,621 bytes | `wc -c` after improved build |
| AST | 6,106 bytes | `wc -c` after improved build |

The first two timings are not a speedup comparison: baseline builds only the
external static PDF, while the improved bundle runs Jupyter preprocessing,
knitr, HTML/AST/API/runtime output, multi-parameter snapshots, and PDF.

The automated Reader demo passed. It covers content loading, static fallback,
cache MISS/HIT, accessibility text, session restoration, QR handoff, Yjs
annotation merge, and governance reporting.

Lighthouse scores, Pyodide interactive timing, and a browser-controlled
offline refresh were not measured in this run. They are intentionally omitted
rather than represented as passing metrics.

Deployment check: `docker compose -f docker/docker-compose.yml up -d app`
started one healthy Node Edge process. Its `/health` and `/governance/report`
returned HTTP 200 from inside the container. This agent environment's host-port
proxy returned HTTP 502 for `127.0.0.1:3000` despite the published port and
healthy in-container service; this is recorded as an environment proxy
limitation, not a successful external-browser check.
