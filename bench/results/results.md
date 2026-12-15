# 阶段 6 结果

测量于 2026-12-15 UTC，环境为项目 Rootless Docker 镜像。

| 测量项 | 结果 | 方法 |
| --- | ---: | --- |
| 基线外部静态 PDF | 6 s | `bash bench/run_baseline.sh` |
| 改进后的完整内容包 | 9 s | `bash bench/run_improved.sh` |
| 改进后的治理检查 | 1 s | `bash bench/run_improved.sh` |
| Reader 自动演示 | 3 s | `bash bench/run_improved.sh` |
| HTML 内容包 | 2,813 bytes | 改进构建后执行 `wc -c` |
| 静态 PDF | 198,621 bytes | 改进构建后执行 `wc -c` |
| AST | 6,106 bytes | 改进构建后执行 `wc -c` |

前两个耗时不能作为加速比比较：基线只构建外部静态 PDF，而改进内容包还执行 Jupyter 预处理、knitr、HTML/AST/API/runtime 输出、多参数快照和 PDF。

Reader 自动演示通过。它覆盖内容加载、静态回退、缓存 MISS/HIT、无障碍说明、会话恢复、二维码接力、Yjs 批注合并和治理报告。

本次未测量 Lighthouse 分数、Pyodide 可交互耗时和由浏览器控制的离线刷新。为避免误导，它们未被表述为通过的指标。

部署检查：`docker compose -f docker/docker-compose.yml up -d app` 启动了一个健康的 Node Edge 进程。容器内访问 `/health` 与 `/governance/report` 均返回 HTTP 200。尽管端口已发布且容器内服务健康，本 agent 环境的宿主端口代理访问 `127.0.0.1:3000` 返回 HTTP 502；这被记录为环境代理限制，而非外部浏览器检查成功。
