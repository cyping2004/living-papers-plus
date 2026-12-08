# Progress

## Stage 1 — environment

Status: in progress.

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
```

Remaining:

- Blocked: rootless Docker cannot resolve the Docker Hub metadata for the Node
  base image. The build was tried both with and without the optional remote
  Dockerfile frontend, so the remaining issue is registry/network access.
- Build the image and record actual tool versions from the verification
  container once a registry connection or mirror is available.
- Commit the completed Stage 1 environment definition.

