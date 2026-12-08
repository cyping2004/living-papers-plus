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

Not yet runnable on this host. On 2026-12-08 UTC, the build command reached the
local Docker client but failed before building because this user cannot access
`/var/run/docker.sock` (the socket belongs to group `docker`, which is not in
the current user's groups). An attempted non-interactive `sudo docker` command
also required a password. No tool versions are claimed as container-verified.

After Docker access is granted, rerun the two commands above and replace this
section with their literal output.

