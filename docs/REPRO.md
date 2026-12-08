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

Build and validate it from the repository root:

```bash
docker compose -f docker/docker-compose.yml build
docker compose -f docker/docker-compose.yml run --rm app \
  /usr/local/bin/verify-living-papers-environment
```

### Actual verification result

The initial system Docker socket was inaccessible to this user. On 2026-12-08
UTC, Rootless Docker was initialized successfully instead; its user service is
active and the Docker client/server both report version 29.10.1.

Docker Hub's default route is unavailable from this rootless daemon. Direct
pulls from both `docker.m.daocloud.io` and `dockerproxy.net` succeeded for
Node 22 Bookworm (digest
`sha256:452a97b71465cc1dfb61eddf8e5f3b6f156bab7de21f37d25d8a61eaccc24844`).
The Dockerfile uses the former explicitly, avoiding a daemon-wide mirror
configuration. The first full build is currently installing the TeX/R/Chromium
packages; no tool versions are claimed as container-verified until it finishes.

