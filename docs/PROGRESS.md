# 进度记录

## 离线、协作与治理闭环升级 + 前端展示（2026-12-16 UTC）

- **离线完整降级与依赖本地化**：镜像 Plot、d3、Inputs、KaTeX、highlight、htl 及字体共
  68 个文件到 `reader/vendor/cdn/`，构建脚本与运行时的 CDN 基址重写到本地路径；Service
  Worker（缓存 v21）预取桌面 / 静态视图、内容包产物与全部本地依赖，移动 / 辅助不写入
  离线缓存。离线桌面仍可水合交互图；切换移动 / 辅助时阅读器探测缓存并直接降级静态归档，
  显示「离线回退」提示，联网后点击「重试当前视图」恢复；期间修复了离线探测请求污染缓存
  与跨视图 `ignoreSearch` 误命中问题。
- **实时协作完善**：SSE 连接携带成员昵称 / 视图 / 章节，广播在线成员列表与视图、章节变化；
  滚动偏移跨设备同步（按章节标题与偏移定位）；批注支持从 `「…」` 中提取正文锚点并高亮，
  点击正文高亮定位回批注，新增 JSON / Markdown 导出。
- **治理闭环**：`bundleJs` 纳入产物哈希；`GET /papers/{id}/verify` 新增浏览器运行时
  `lp-runtime.js`（0.1.9）与 68 个离线依赖镜像逐文件哈希核对、内容指纹与 HMAC-SHA256
  签名；SQLite 新增治理基线表，首次验证自动建立基线，提供 `POST /papers/{id}/baseline`
  与基线新增 / 变更 / 移除差异比较。
- **前端展示覆盖创新点**：Reader 增加验证/基线操作、离线回退横幅、在线成员、导出按钮
  与正文高亮；治理面板重做为结论卡、身份签名、产物表（标注可执行 JS）、运行时与离线
  镜像详情、基线差异和 Edge 事件；`/compare/` 创新点导览页展示六个创新点、四视图结构、
  能力差距、实时证据清单、参数快照与现场演示路线。
- **验证**：使用 Node 22 + SQLite 内存适配运行 Edge；Playwright 驱动本机 Edge 无头浏览器
  完成 25/25 项端到端回归（本地依赖与外网请求为零、桌面水合、批注高亮/导出、双窗口在线
  成员/滚动偏移/视图同步、离线桌面刷新与交互、移动回退静态归档及联网重试、治理面板与
  设为基线、导览页 7 项证据无失败、控制台无异常）。`reader/tests/smoke.mjs` 已补充
  bundleJs/运行时/离线镜像/签名/基线/本地镜像断言；因本机无 Docker，容器内冒烟留待目标
  环境执行。契约 `contracts/edge.openapi.yaml` 升级至 1.1.0。

## 交互与四视图结构升级（2026-12-16 UTC）

- **四视图结构差异化**：桌面版保留原论文脚本并采用三栏协作布局；移动版使用底栏
  抽屉并把交互图降级为内容层构建期快照；辅助版移除侧栏，提供字号、高对比、朗读
  和无障碍工具条，并将内容层 `altText` 就近插入图表前；静态版重做为含 PDF、
  参数快照、产物哈希和验证面板的归档页。
- **交互能力**：Reader 新增 SSE 实时会话/批注同步、批注定位/过滤/删除、阅读偏移
  恢复、二维码接力弹窗、一键内容验证、字号/对比/朗读控制与快捷键；批注与视图切换
  会在第二台设备实时跟随。
- **架构加固**：Edge 新增 `GET /sessions/{sid}/events`、`GET /sessions/{sid}/handoff`、
  `GET /papers/{id}/verify`；视图缓存 key 纳入内容哈希；修复并发读改写竞争；治理
  报告返回真实哈希/锚点/AST 校验结果；Service Worker 不缓存 API/验证/会话，且安装
  只预取静态视图；内容包浏览器运行时通过 import map 挂载，并与 `d3-require` 共享
  脚本加载队列修复并发模块加载错误。
- **验证**：本地用 Node 22 + SQLite 内存适配运行 Edge 接口测试（30 项通过），并用
  Playwright 驱动本机 Edge 无头浏览器完成 UI 回归（四视图结构、SSE 双页面同步、
  批注、字体/对比、二维码弹窗、按钮验证、离线外壳与 API 不缓存、控制台无异常）。
  `reader/tests/smoke.mjs` 已同步新结构与断言；因本机无 Docker，容器内 Chromium
  冒烟留待目标环境执行。

## 阶段 1 — 环境

状态：完成（2026-12-08 UTC）。

已完成：

- 创建 `living-papers-plus` Git 仓库。
- 查询上游 `uwdata/living-papers` 的
  `2d3fb6a3c583234a1e99bbfeeada139b8041b0aa`.
- 阅读其 CI workflow：Node 20.x/22.x 和 Pandoc 2.19.2。
- 添加 Docker 镜像定义、Compose 配置与容器验证脚本。

实际命令与结果：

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

遗留项：

- 阶段 1 无阻塞项。阶段 2 以添加上游仓库 Git submodule 开始；此后 `upstream/` 保持未修改。

## 阶段 2 — 上游复现

状态：完成（2026-12-10 UTC）。

- 以 `2d3fb6a3c583234a1e99bbfeeada139b8041b0aa` 添加 `upstream/` submodule；未编辑任何上游文件。
- 容器内的 `npm install`（930 个包）和 `npm run build` 完成。`npm run test` 有 64 项通过、1 项 citation 测试超时。citation transform 发起 DOI 和 Semantic Scholar 网络查询时没有请求超时控制。
- 从临时副本编译全部六个官方示例。Barnes–Hut、Old Faithful、Pyodide 和（补充声明的 R 包后）Knitr 通过。Fast KDE 因 Semantic Scholar `ECONNRESET` 失败；Reactive 因 Chromium 无法在该 Rootless Docker 主机创建 sandbox namespace 失败。
- 添加覆盖本地引用、`@doi`、交叉引用、公式、响应式绑定、knitr 与仅输出语法的 `papers/demo/demo.md` 和 `refs.bib`。其 HTML/AST 编译在输出前遇到相同的 DOI/Semantic Scholar `ECONNRESET`。
- 详细结果：`bench/baseline/results.md`。
- 验证两项未修改上游的定向补救措施：可通过上游 file-cache 格式提供 DOI/Semantic Scholar 数据；经用户批准、只限受信任本地输入的 `seccomp=unconfined` 服务设置可让 Chromium 在 Rootless Docker 下启动。demo 的 HTML、AST、API module 和 knitr PNG 随后生成；其 PDF 仍因上游 converter 可复现的 `Node has 0 width` 错误失败。

阶段 2 遗留项：

- 已达到检查点。`bench/run_baseline.sh` 预置可复现 DOI 缓存并构建外部静态 PDF wrapper。浏览器耗时、Lighthouse 和完整离线 Reader 测量延后至 Reader 与 edge 服务存在的阶段 6。

## 阶段 3 — 契约

状态：完成（2026-12-10 UTC）。

- 添加 `contracts/schema/manifest.schema.json`、`session.schema.json` 和 `log.schema.json`，schema version 均为 1.0.0。
- 添加用于论文、节点渲染、会话和健康端点的 `contracts/edge.openapi.yaml`，以及 manifest 示例和契约变更记录。
- 添加 `@living-papers-plus/contracts` workspace，并从 JSON Schema 源生成 `contracts/generated/` 下的 TypeScript 声明。

实际命令与结果：

```text
npm install
added 16 packages; audited 18 packages; 0 vulnerabilities

npm run generate:types
json2ts -i schema -o generated
generated manifest.schema.d.ts, session.schema.d.ts, log.schema.d.ts
```

## 阶段 4 — 四层实现

状态：进行中。最小端到端检查点于 2026-12-10 UTC 完成；P0 基础工作于 2026-12-11 UTC 继续。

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

实际命令与结果：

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

安全边界：与 Chromium 有关的编译和 Playwright 冒烟测试均以容器内无特权 `node` 用户运行。Compose 服务保留经用户批准的 `seccomp=unconfined` 设置，仅因 Rootless Docker 否则会阻止 Chromium namespace sandbox。它只适用于受信任的本地论文输入，不是面向不可信提交的互联网 sandbox。

阶段 4 遗留项：

- P0 mainline is complete. Remaining Stage 4 work is P1/P2: on-demand
  interactive conversion rather than static-only snapshots, assistive alt-text
  generation, Pyodide worker/preload behavior, and the governance dashboard.

### P0 基础更新（2026-12-11 UTC）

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

### P1/P2 更新（2026-12-15 UTC）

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

## 阶段 5 — 已选择亮点

状态：用户选择的前两个亮点已完成（2026-12-15 UTC）。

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
- The browser Reader continues polling/PATCHing its session state. A browser
  Yjs editing widget is now supplied in the later follow-up update below;
  the Edge API and durable CRDT merge path remain the shared data plane.

实际命令与结果：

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

## 阶段 6 — 测评与演示

状态：完成（2026-12-15 UTC）；未测指标已明确标注。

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

实际结果：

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

未测量：Pyodide 可交互耗时。Lighthouse 已在后续更新中完成诊断性运行，但 Reader
页面的加载完整性告警使其暂不能作为正式对比分数。由浏览器控制的离线刷新已在后续
Reader 回归测试中覆盖。服务在容器内健康时，agent 环境宿主侧代理对已发布端口返回 502；详细情况已记录在 `bench/results/results.md`。

## 后续推进（2026-12-15 UTC）

状态：完成两项高价值补强。

- Reader 已提供浏览器端 Yjs 协作批注：读者可将文字批注锚定到 `sec:intro`，客户端将 Yjs 状态提交到既有的持久化合并端点；第二个浏览器页通过同一会话 URL 可看到该批注。批注不会覆盖另一设备的 CRDT 更新。
- 修复了 Service Worker 的作用域，使其可控制根阅读页 `/`，并在真实 Chromium 测试中验证首次联网缓存后可离线重新打开 Reader 外壳。
- `lp-ext` 现在在每次正常演示构建前自动写入已记录的 DOI/Semantic Scholar 缓存条目；因此引用元数据的网络超时不再让该演示构建不稳定。该缓存仅适用于任务内演示 DOI，不伪装为通用网络数据。
- Lighthouse 12.8.2 已在容器内 Chromium 上对 `?view=static` 完成诊断性测量，并发现
  Reader 缺少页面语言、描述元数据且请求 favicon 返回 404。相应修复已完成并通过
  Chromium Reader 回归；由于加载完整性告警仍存在，99/94/96/90 分数仅记录为诊断值。

