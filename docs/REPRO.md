# 复现说明

## 环境（阶段 1）

环境镜像定义在 `docker/Dockerfile`。应用源码被有意保留在镜像之外：后续阶段挂载仓库，并从同一镜像运行唯一的 `edge` Node 进程。

兼容性依据上游仓库 commit `2d3fb6a3c583234a1e99bbfeeada139b8041b0aa`（查询于 2026-12-08 UTC）确定。其 GitHub Actions workflow 测试 Node 20.x 与 22.x，并安装 Pandoc 2.19.2。本项目选择 Node 22 LTS 并固定 Pandoc 2.19.2。

镜像还提供：

- 带有 `pdflatex`、`bibtex`、`xelatex` 和中文支持的 TeX Live；
- R 以及 Debian `r-cran-knitr` 包；
- Chromium 及 Puppeteer 预期的浏览器路径；
- Python 3、`pip` 和 `venv`。

Compose `app` 服务设置 `seccomp=unconfined`，仅用于让 Chromium 在此主机的 Rootless Docker 配置下创建 namespace sandbox。它只适用于受信任的本地编译输入；不要将此服务用于不可信代码或暴露到互联网的工作负载。

在仓库根目录构建并验证：

```bash
docker compose -f docker/docker-compose.yml build
docker compose -f docker/docker-compose.yml run --rm app \
  /usr/local/bin/verify-living-papers-environment
```

## 上游复现（阶段 2）

上游 submodule 固定在 `2d3fb6a3c583234a1e99bbfeeada139b8041b0aa`。安装和 runtime 构建已在容器中成功。上游测试套件有一项失败：citation compiler 测试在 DOI/Semantic Scholar 查询进行时于 10 秒后超时。六个官方示例中有四个成功编译；两个失败已记录在 `bench/baseline/results.md`，原因分别是外部 Semantic Scholar 访问和 Rootless Docker 的 Chromium namespace 限制。

后者限制通过 Compose seccomp 设置解决，仅限受信任的本地编译。可用 `node bench/baseline/seed-demo-citation-cache.mjs papers/demo/.cache` 将 DOI 数据写入上游兼容 file cache。demo 随后会输出 HTML、AST 和 API 产物，但其 Observable 图表仍会触发上游 PDF 静态转换错误（`Node has 0 width`）。

外部 wrapper `node lp-ext/scripts/build-static-pdf.mjs` 在不改动上游的前提下解决该问题：它只将 PDF 版本中的动态图表替换为 R 生成的 PNG。于 2026-12-10 UTC，它在 3.22 秒内成功生成 `bundles/demo/static-pdf/demo-static.pdf`。

### 实际验证结果

最初系统 Docker socket 对该用户不可访问。2026-12-08 UTC 改为成功初始化 Rootless Docker；其用户服务已激活，Docker client/server 均报告版本 29.10.1。

Docker Hub 默认路径无法从该 Rootless daemon 使用。`docker.m.daocloud.io` 和 `dockerproxy.net` 均成功拉取 Node 22 Bookworm（digest `sha256:452a97b71465cc1dfb61eddf8e5f3b6f156bab7de21f37d25d8a61eaccc24844`）。Dockerfile 显式使用前者，并为大体积 TeX/R 安装使用带有限重试/超时设置的清华 Debian mirror。

2026-12-08 UTC，`docker compose -f docker/docker-compose.yml build` 成功构建 `docker-app:latest`。最终缓存 script layer 重建前，其 image ID 为 `sha256:6f3966b52edbc7ca42e142ac4db6cab1d2e6771e4a425d1627ee6d86a698fbaf`，大小为 4,331,851,998 bytes。验证命令以 exit status 0 完成并输出：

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

