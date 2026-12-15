# Progress

## Stage 1 — environment

Status: complete (2026-12-08 UTC).

Completed so far:

- Created the `living-papers-plus` Git repository.
- Queried upstream `uwdata/living-papers` at
  `2d3fb6a3c583234a1e99bbfeeada139b8041b0aa`.
- Read its CI workflow: Node 20.x/22.x and Pandoc 2.19.2.
- Added the Docker image definition, Compose configuration, and a container
  verification script.

Actual commands and results:

```text
git ls-remote https://github.com/uwdata/living-papers.git HEAD
2d3fb6a3c583234a1e99bbfeeada139b8041b0aa HEAD

docker --version
Docker version 29.10.1, build c48360f

docker compose version
Docker Compose version v5.8.0

docker compose -f docker/docker-compose.yml build
permission denied while trying to connect to the docker API at
unix:///var/run/docker.sock

id
groups=... pdsl_users

ls -l /var/run/docker.sock
srw-rw---- 1 root docker ... /var/run/docker.sock

sudo -n docker version --format '{{.Server.Version}}'
sudo: a password is required

dockerd-rootless-setuptool.sh check
[INFO] Requirements are satisfied

dockerd-rootless-setuptool.sh install
[INFO] Installed docker.service successfully.
[INFO] Using CLI context "rootless"

docker version (rootless context)
Client and Server: Docker Engine 29.10.1

docker compose -f docker/docker-compose.yml build
# build definition loaded successfully
# stopped at: load metadata for docker.io/library/node:22-bookworm

docker pull docker.m.daocloud.io/library/node:22-bookworm
Status: Downloaded newer image

docker pull dockerproxy.net/library/node:22-bookworm
image ID 452a97b71465, size 1.64GB

docker compose -f docker/docker-compose.yml build
# metadata from docker.m.daocloud.io loaded successfully
# installing 195 packages (555 MB archives; TeX/R/Chromium)

docker compose -f docker/docker-compose.yml run --rm app \
  /usr/local/bin/verify-living-papers-environment
exit status: 0
node: v22.23.5
pandoc: 2.19.2
pdflatex: TeX Live 2022/Debian
bibtex: TeX Live 2022/Debian
xelatex: TeX Live 2022/Debian
knitr: 1.42
chromium: 156.0.8078.129
python: 3.11.2
```

Remaining:

- No Stage 1 blockers. Stage 2 begins by adding the upstream repository as a
  Git submodule; `upstream/` remains unmodified thereafter.

## Stage 2 — upstream reproduction

Status: complete (2026-12-10 UTC).

- Added `upstream/` as a submodule at
  `2d3fb6a3c583234a1e99bbfeeada139b8041b0aa`; no upstream files were edited.
- In the container, `npm install` completed (930 packages) and `npm run build`
  completed. `npm run test` produced 64 passing tests and one citation test
  timeout. The citation transform performs DOI and Semantic Scholar network
  lookups without a request timeout.
- Compiled all six official examples from temporary copies. Barnes–Hut, Old
  Faithful, Pyodide, and (after adding its declared R packages) Knitr passed.
  Fast KDE failed on a Semantic Scholar `ECONNRESET`; Reactive failed because
  Chromium cannot create its sandbox namespace under this Rootless Docker host.
- Added `papers/demo/demo.md` and `refs.bib`, covering local citation,
  `@doi`, cross-reference, equation, reactive binding, knitr, and output-only
  syntax. Its HTML/AST compilation reached the same DOI/Semantic Scholar
  `ECONNRESET` before output generation.
- Detailed results: `bench/baseline/results.md`.
- Verified two targeted remediations without modifying upstream: DOI/Semantic
  Scholar data can be supplied through the upstream file-cache format, and
  Chromium starts under Rootless Docker with the user-approved,
  trusted-local-only `seccomp=unconfined` service setting. Demo HTML, AST, API
  module, and knitr PNG output then generated. Its PDF still fails on the
  upstream converter's reproducible `Node has 0 width` error.

Remaining for Stage 2:

- Checkpoint reached. `bench/run_baseline.sh` seeds the reproducible DOI cache
  and builds the external static PDF wrapper. Browser timing, Lighthouse, and
  full offline-reader measurements are deferred to Stage 6, when the reader
  and edge service exist.

## Stage 3 — contracts

Status: complete (2026-12-10 UTC).

- Added `contracts/schema/manifest.schema.json`, `session.schema.json`, and
  `log.schema.json`, all at schema version 1.0.0.
- Added `contracts/edge.openapi.yaml` for paper, node render, session, and
  health endpoints; added a manifest example and contract changelog.
- Added the `@living-papers-plus/contracts` workspace and generated TypeScript
  declarations under `contracts/generated/` from the JSON Schema sources.

Actual commands and results:

```text
npm install
added 16 packages; audited 18 packages; 0 vulnerabilities

npm run generate:types
json2ts -i schema -o generated
generated manifest.schema.d.ts, session.schema.d.ts, log.schema.d.ts
```

## Stage 4 — four-layer implementation

Status: in progress. The first minimal end-to-end checkpoint completed on
2026-12-10 UTC; P0 foundation work continued on 2026-12-11 UTC.

- Content layer: added `@living-papers-plus/lp-ext`'s `bundle` script. It
  creates the demo HTML, AST, API module, runtime module, external static PDF,
  and a versioned `manifest.json` in `bundles/demo/0.1.0/`. Its temporary
  interactive source disables the upstream static screenshot hint; the
  unmodified source paper and `upstream/` remain untouched. The PDF is produced
  by the existing external static replacement wrapper, which avoids the
  reproducible zero-width Observable screenshot failure.
- Governance layer: added `@living-papers-plus/governance`'s JSON CLI check.
  It checks every manifest node has a generated HTML anchor and AST evidence,
  and that all artifact hashes have the contract's SHA-256 format.
- Runtime layer: added the single-process Node edge server. It serves
  `/health`, `GET /papers/demo/manifest`, and the desktop section route from
  the read-only content bundle. Compose exposes it on port 3000.
- Reader layer: added the minimal reader shell, which embeds the Edge desktop
  section view. `reader/tests/smoke.mjs` starts Edge and uses Playwright with
  the image's Chromium to confirm that iframe loads the demo section.

Actual commands and results:

```text
docker compose -f docker/docker-compose.yml run --rm --user node app \
  npm --workspace @living-papers-plus/lp-ext run bundle -- \
  papers/demo/demo.md bundles/demo/0.1.0
Created html, ast, api, runtime, and demo-static.pdf outputs
Created content bundle /workspace/bundles/demo/0.1.0

docker compose -f docker/docker-compose.yml run --rm app \
  npm --workspace @living-papers-plus/governance run check -- bundles/demo/0.1.0
{"paperId":"demo","version":"0.1.0","checkedNodes":4,"passed":true,"failures":[]}

docker compose -f docker/docker-compose.yml run --rm --user node app \
  npm --workspace @living-papers-plus/reader run test:smoke
edge listening on 3000
reader smoke test passed
```

Security boundary: Chromium-related compilation and the Playwright smoke test
run as the container's unprivileged `node` user. The Compose service retains
the user-approved `seccomp=unconfined` setting solely because Rootless Docker
otherwise blocks Chromium's namespace sandbox. It is for trusted local paper
inputs only, not an Internet-facing sandbox for untrusted submissions.

Remaining for Stage 4:

- P0 mainline is complete. Remaining Stage 4 work is P1/P2: on-demand
  interactive conversion rather than static-only snapshots, assistive alt-text
  generation, Pyodide worker/preload behavior, and the governance dashboard.

### P0 foundation update (2026-12-11 UTC)

- Replaced the demo-specific node list with an AST walk. Author labels produce
  IDs such as `sec:intro`, `fig:curve`, and `eqn:curve`; unlabeled nodes use
  type + AST structural path + a content-hash prefix. The manifest stores the
  full component hash and only associates a static image with the figure whose
  AST actually contains that image.
- Extended governance to hash-check each emitted artifact, resolve and hash
  each AST path, and extract PDF text with `pdftotext` to check section/figure/
  equation labels. Added `poppler-utils` to the image in a small follow-on
  layer so the existing TeX/Chromium/Pandoc layer remains cached.
- Expanded Edge into the single Node runtime process: it now hosts Reader
  assets, versioned content assets, all four requested view modes, an in-memory
  bounded LRU render cache, static-PDF fallback, request logs at `/metrics`,
  static-image node rendering, and validated `POST/GET/PATCH` session
  endpoints backed by Node 22's built-in `node:sqlite`. Compose stores those
  sessions in the named `edge-data` volume at `/data/sessions.sqlite`; the
  unprivileged browser smoke test explicitly uses an isolated `/tmp` database
  due to Rootless Docker volume ownership on first mount.
- Replaced the Reader shell with same-origin desktop/mobile/assistive/static
  controls and a Service Worker that caches the reader shell plus static view.
  The Playwright smoke test now verifies Reader loading, cache MISS then HIT,
  and session creation/restoration.

Actual commands and results:

```text
docker compose -f docker/docker-compose.yml build
# First attempt: GitHub Pandoc download interrupted (curl exit 18).
# Retried after moving poppler-utils to the follow-on layer: success.

docker compose -f docker/docker-compose.yml run --rm --user node app \
  npm --workspace @living-papers-plus/lp-ext run bundle -- \
  papers/demo/demo.md bundles/demo/0.1.0
Created html, ast, api, runtime, and demo-static.pdf outputs

docker compose -f docker/docker-compose.yml run --rm app \
  npm --workspace @living-papers-plus/governance run check -- bundles/demo/0.1.0
{"paperId":"demo","version":"0.1.0","checkedNodes":5,"passed":true,"failures":[]}

docker compose -f docker/docker-compose.yml run --rm --user node app \
  npm --workspace @living-papers-plus/reader run test:smoke
edge listening on 3000
reader smoke test passed
```

The Node SQLite module emits an experimental-feature warning on Node 22.23.5;
the dependency-free implementation is covered by the smoke test but should be
revisited if its API changes in a future Node release.

### P1/P2 update (2026-12-15 UTC)

- P1: The content bundle now derives a rules-based figure description from its
  caption and emits it as `outputs.assistive.altText`. The assistive Edge view
  exposes that description with an accessible label. Added an Edge-hosted
  governance page at `/governance/`; it presents current bundle metadata plus
  cache, session, and recent-request telemetry from `/governance/report` and
  `/metrics`.
- P2: The external static-PDF wrapper produces snapshots for the interactive
  quadratic figure at `n = 2`, `8`, and `20`, embeds all three in the static
  PDF, and records the three files in the content manifest. It does not modify
  upstream or the source paper.
- Not implemented: dynamic Pyodide worker/preload and dynamic browser
  screenshot conversion. The demo has no Pyodide component, while the upstream
  screenshot converter still reproduces its zero-width-node failure. Edge
  therefore returns declared static snapshots with an explicit fallback header.

Actual commands and results:

```text
npm run generate:types
generated manifest.schema.d.ts

docker compose -f docker/docker-compose.yml run --rm --user node app \
  npm --workspace @living-papers-plus/lp-ext run bundle -- \
  papers/demo/demo.md bundles/demo/0.1.0
Created html, ast, api, runtime, static multi-parameter PNGs, and demo-static.pdf

docker compose -f docker/docker-compose.yml run --rm app \
  npm --workspace @living-papers-plus/governance run check -- bundles/demo/0.1.0
{"paperId":"demo","version":"0.1.0","checkedNodes":5,"passed":true,"failures":[]}

docker compose -f docker/docker-compose.yml run --rm --user node app \
  npm --workspace @living-papers-plus/reader run test:smoke
reader smoke test passed
# Includes alt-text/assistive view, three snapshots, and governance-report assertions.
```

### P0 completion update (2026-12-11 UTC)

- Added `GET /handoff/{sid}`. It retrieves a persisted session and returns an
  actual SVG QR code that encodes the same-origin Reader restore URL. The Reader
  creates/restores a session, polls every five seconds, PATCHes view state, and
  exposes a “Continue on device” control that opens the handoff page.
- The node render endpoint now validates `format` and JSON `params`; its LRU
  key includes content identity, format, and parameters. For currently bundled
  static figures it returns the content-layer image and explicitly reports the
  `static` fallback. Dynamic Playwright conversion remains P1.
- Expanded the Service Worker install cache from one static section to the
  manifest, every declared artifact, every declared static image, and each
  section’s static view. This makes the current bundled paper available for
  offline fallback after its first successful install.
- Updated the Edge OpenAPI contract and contract changelog in the same change.

Actual additional verification:

```text
docker compose -f docker/docker-compose.yml run --rm --user node app \
  npm --workspace @living-papers-plus/reader run test:smoke
reader smoke test passed
# Includes QR SVG handoff, persisted session restore, and static-render
# parameter cache MISS then HIT assertions.
```

## Stage 5 — selected highlights

Status: first two user-selected highlights complete (2026-12-15 UTC).

- Python compile-time execution: added an external `lp-ext` preprocessor that
  recognizes only explicit `python { exec=true }` fences, executes them in a
  real Jupyter `python3` kernel through `jupyter_client`, and passes the
  resulting Markdown to the unmodified upstream compiler. It supports text and
  PNG display output; kernel errors fail the build rather than silently using
  Pyodide. The demo's Python cell evaluates to `55`, which appears in both the
  generated HTML and AST. Docker now includes `python3-ipykernel`,
  `python3-jupyter-client`, and `python3-matplotlib`.
- Cross-device handoff and collaborative annotations: sessions already have a
  QR handoff URL. Added SQLite-persisted `Yjs` document updates at
  `GET/POST /sessions/{sid}/annotations`. Updates merge as CRDT state rather
  than overwriting JSON, and test annotations are anchored to manifest node IDs
  `sec:intro` and `fig:curve`.
- The browser Reader continues polling/PATCHing its session state; a full
  browser-side Yjs editing widget is deferred, while the Edge API and durable
  CRDT merge path are available for that UI.

Actual commands and results:

```text
docker compose -f docker/docker-compose.yml build
success; installed ipykernel, jupyter-client, and matplotlib in the follow-on layer

docker compose -f docker/docker-compose.yml run --rm --user node app \
  npm --workspace @living-papers-plus/lp-ext run bundle -- \
  papers/demo/demo.md bundles/demo/0.1.0
success; Jupyter kernel executed the demo Python cell before lpub compilation

docker compose -f docker/docker-compose.yml run --rm --user node app \
  npm --workspace @living-papers-plus/reader run test:smoke
reader smoke test passed
# Two independent Yjs docs merged into the same persisted session annotation state.
```

## Stage 6 — evaluation and demonstration

Status: complete (2026-12-15 UTC), with unmeasured metrics explicitly noted.

- Added `bench/run_improved.sh`, which rebuilds the full content bundle, runs
  governance, runs the automated Reader demo, and records elapsed time and
  artifact sizes in `bench/results/improved.json`.
- Added `bench/results/results.md` with the current baseline/improved results
  and scope caveats; added `docs/ARCHITECTURE.md` and `docs/DEMO.md`.
- Added `reader`'s `test:demo` entry point, backed by the end-to-end smoke flow
  that validates Reader/UI delivery, cache behavior, static fallbacks,
  accessibility text, sessions, QR handoff, Yjs merge, and governance report.
- Verified `docker compose up -d app` creates one Edge service and its in-
  container `/health` and `/governance/report` endpoints return HTTP 200.

Actual results:

```text
bash bench/run_baseline.sh
baseline_static_pdf_elapsed_seconds=6

bash bench/run_improved.sh
bundleElapsedSeconds=9
governanceElapsedSeconds=1
readerDemoElapsedSeconds=3
htmlBytes=2813
pdfBytes=198621
astBytes=6106

docker compose -f docker/docker-compose.yml exec -T app \
  node -e "fetch('http://127.0.0.1:3000/health') ..."
200 {"ok":true,"cacheEntries":0,"sessions":0}
```

Not measured: Lighthouse, Pyodide interactive timing, and browser-controlled
offline refresh. The agent environment's host-side proxy returned 502 for the
published port while the service was healthy inside the container; this is
documented in `bench/results/results.md`.

