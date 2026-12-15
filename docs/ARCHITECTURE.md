# 架构说明

Living Papers Plus 将 `upstream/` 保持为只读。上游 `lpub` 编译器仍负责作者端编译；本仓库围绕其内容包补充四层运行时架构。

| 层 | 模块 | 职责 |
| --- | --- | --- |
| 内容层 | `lp-ext/` | 外部 Jupyter 预处理、稳定 ID manifest、静态 PDF 与参数快照。 |
| 运行支撑层 | `edge/` | 单一 Node 进程，提供内容包、视图、资源分发、LRU 缓存、SQLite 会话、Yjs 更新、接力和指标。 |
| 终端层 | `reader/` | 同源阅读视图、会话同步、二维码接力入口和 Service Worker 离线缓存。 |
| 治理层 | `governance/` | HTML/AST/PDF/hash 检查器，以及由 Edge 托管的指标/报告页面。 |

模块边界由 `contracts/` 固定：manifest 是不可变的内容包契约；会话与日志 schema 描述运行状态；OpenAPI 覆盖 Edge 端点。Edge 只读取内容包，绝不修改其 AST 或源稿。

`docker compose up` 只启动 `app` 服务。命名卷 `edge-data` 保存 SQLite 会话和 Yjs 状态。Chromium 仅在已记录的 Rootless Docker `seccomp=unconfined` 设置下处理受信任的本地编译输入。
