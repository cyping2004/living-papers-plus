# 架构说明

Living Papers Plus 将 `upstream/` 保持为只读。上游 `lpub` 编译器仍负责作者端编译；本仓库围绕其内容包补充四层运行时架构。

| 层 | 模块 | 职责 |
| --- | --- | --- |
| 内容层 | `lp-ext/` | 外部 Jupyter 预处理、稳定 ID manifest、静态 PDF 与参数快照。 |
| 运行支撑层 | `edge/` | 单一 Node 进程，提供内容包、视图、资源分发、LRU 缓存、SQLite 会话、Yjs 更新、接力和指标。 |
| 终端层 | `reader/` | 同源阅读视图、会话同步、二维码接力入口和 Service Worker 离线缓存。 |
| 治理层 | `governance/` | HTML/AST/PDF/hash 检查器，以及由 Edge 托管的指标/报告页面。 |

模块边界由 `contracts/` 固定：manifest 是不可变的内容包契约；会话与日志 schema 描述运行状态；OpenAPI 覆盖 Edge 端点。Edge 只读取内容包，绝不修改其 AST 或源稿。

## 交互与四视图结构

终端层把同一内容包的四种视图做成结构不同的阅读形态，而不是同一页面的样式变体：

| 视图 | 结构 | 架构体现 |
| --- | --- | --- |
| 桌面版 | 三栏：左目录/四层状态，中论文，右批注/快照/治理 | 内容层保留脚本与交互；Edge 经 import map 提供浏览器运行时并版本化缓存；Reader 承载协作与验证。 |
| 移动版 | 手机框 + 底栏 tabs / 底部抽屉 | 去掉脚本，交互图由内容层构建期快照降级；边缘按需分发轻量 HTML。 |
| 辅助版 | 无侧栏居中 + 顶部无障碍工具条 | 使用内容层 `altText` 就近生成图表说明；字号、高对比和朗读在终端注入。 |
| 静态版 | 归档页 + 来源哈希 + 右侧治理面板 | 内容层静态快照与 PDF 回退；治理层哈希/锚点/AST 校验结果直接展示。 |

实时协作由 Edge 端点 `GET /sessions/{sid}/events`（SSE）推送 `ready / presence / session / annotations` 事件；
每条连接携带 `clientId / name / device / view / section`，服务端在内存中维护在线成员并广播加入、离开、
视图与章节变化；Reader 通过会话 PATCH 同步视图与阅读偏移，对端收到后按章节标题与偏移滚动。
批注合并结果由 Yjs CRDT 持久化在 SQLite，Reader 将批注文本中的 `「…」` 摘录（或整条批注）高亮到正文
锚点，并支持 JSON / Markdown 导出。

内容验证通过 `GET /papers/{id}/verify` 对 HTML 锚点、AST 节点哈希、全部产物（含可执行 `bundleJs`）、
浏览器运行时 `lp-runtime.js`、68 个本地依赖镜像逐文件哈希做真实检查，并计算内容指纹与 HMAC-SHA256 签名；
`/governance/report` 复用同一结果，将指纹、产物与节点哈希与 SQLite 中的治理基线对比；首次验证自动建立基线，
`POST /papers/{id}/baseline` 可重置基线。`/compare/` 页面汇总六个创新点、四视图对照和实时验证证据。
`reader/vendor/lp-runtime.js` 是从固定上游版本打包的浏览器运行时，并通过
`window.__lpScriptChain` 与内容包中的 `d3-require` 共享脚本加载队列，避免并发 CDN
脚本互相污染全局 `define` 队列；该补丁同样记录在 `lp-ext/scripts/bundle.mjs` 中。
内容层构建时会把 `bundle.js` 与运行时的 CDN 基址重写到 `/reader/vendor/cdn/`，该目录镜像
Plot、d3、Inputs、KaTeX、highlight、htl 及字体共 68 个文件并保存哈希清单。

终端层的离线策略：Service Worker 安装时预取 Reader 外壳、桌面 / 静态视图、内容包产物与全部本地依赖；
移动 / 辅助视图不写入离线缓存。离线时桌面视图继续水合原论文脚本；切换移动 / 辅助时阅读器探测缓存，
直接加载对应章节的静态归档并显示「离线回退」提示，联网后点击「重试当前视图」恢复。会话、验证、健康检查、
指标与渲染接口始终走网络，不返回陈旧缓存。

`docker compose up` 只启动 `app` 服务。命名卷 `edge-data` 保存 SQLite 会话和 Yjs 状态。Chromium 仅在已记录的 Rootless Docker `seccomp=unconfined` 设置下处理受信任的本地编译输入。
