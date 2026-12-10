# Reproduction notes

## Environment (stage 1)

The environment image is defined in `docker/Dockerfile`. It deliberately keeps
the application source outside the image: later stages mount the repository and
run the one `edge` Node process from the same image.

Compatibility was determined from the upstream repository at commit
`2d3fb6a3c583234a1e99bbfeeada139b8041b0aa` (queried 2026-12-08 UTC). Its
GitHub Actions workflow tests Node 20.x and 22.x and installs Pandoc 2.19.2.
This project selects Node 22 LTS and pins Pandoc 2.19.2.

The image additionally provides:

- TeX Live with `pdflatex`, `bibtex`, `xelatex`, and Chinese-language support;
- R and the Debian `r-cran-knitr` package;
- Chromium plus the browser path expected by Puppeteer;
- Python 3, `pip`, and `venv`.

The Compose `app` service sets `seccomp=unconfined` only to let Chromium create
its namespace sandbox under this host's Rootless Docker configuration. It is
appropriate only for trusted local compilation inputs; do not use this service
for untrusted code or as an internet-exposed workload.

Build and validate it from the repository root:

```bash
docker compose -f docker/docker-compose.yml build
docker compose -f docker/docker-compose.yml run --rm app \
  /usr/local/bin/verify-living-papers-environment
```

## Upstream reproduction (stage 2, in progress)

The upstream submodule is pinned at
`2d3fb6a3c583234a1e99bbfeeada139b8041b0aa`. Installation and the runtime
build succeeded in the container. The upstream test suite had one failure: the
compiler citation test timed out after 10 seconds while its DOI/Semantic
Scholar lookup was in flight. Four of six official examples compiled; the two
failures are documented in `bench/baseline/results.md` and stem from external
Semantic Scholar access and Rootless Docker's Chromium namespace restriction.

The latter restriction is resolved for trusted local compilation via the
Compose seccomp setting. DOI data can be seeded in the upstream-compatible file
cache by `node bench/baseline/seed-demo-citation-cache.mjs papers/demo/.cache`.
The demo then emits HTML, AST, and API artifacts but still exposes an upstream
PDF static-conversion error (`Node has 0 width`) for its Observable figure.

The external wrapper `node lp-ext/scripts/build-static-pdf.mjs` resolves this
without changing upstream: it replaces only the PDF-edition dynamic figure
with an R-generated PNG. On 2026-12-10 UTC it generated
`bundles/demo/static-pdf/demo-static.pdf` successfully in 3.22 seconds.

### Actual verification result

The initial system Docker socket was inaccessible to this user. On 2026-12-08
UTC, Rootless Docker was initialized successfully instead; its user service is
active and the Docker client/server both report version 29.10.1.

Docker Hub's default route is unavailable from this rootless daemon. Direct
pulls from both `docker.m.daocloud.io` and `dockerproxy.net` succeeded for
Node 22 Bookworm (digest
`sha256:452a97b71465cc1dfb61eddf8e5f3b6f156bab7de21f37d25d8a61eaccc24844`).
The Dockerfile uses the former explicitly and uses the Tsinghua Debian mirror
with bounded retry/timeout settings for the large TeX/R installation.

On 2026-12-08 UTC, `docker compose -f docker/docker-compose.yml build` built
`docker-app:latest` successfully. Its image ID was
`sha256:6f3966b52edbc7ca42e142ac4db6cab1d2e6771e4a425d1627ee6d86a698fbaf` and
its size was 4,331,851,998 bytes before the final cached script-layer rebuild.
The verification command completed with exit status 0 and printed:

```text
v22.23.5
pandoc 2.19.2
Compiled with pandoc-types 1.22.2.1, texmath 0.12.5.2, skylighting 0.13,
pdfTeX 3.141592653-2.6-1.40.24 (TeX Live 2022/Debian)
BibTeX 0.99d (TeX Live 2022/Debian)
XeTeX 3.141592653-2.6-0.999994 (TeX Live 2022/Debian)
knitr 1.42
Chromium 156.0.8078.129 built on Debian GNU/Linux 12 (bookworm)
Python 3.11.2
```

