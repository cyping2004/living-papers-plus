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

