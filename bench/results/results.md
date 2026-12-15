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

### Lighthouse 诊断性测量

在同一 Rootless Docker 镜像中，以 Lighthouse 12.8.2 的移动端默认模拟条件审计
`http://127.0.0.1:3000/?view=static`。为避开宿主代理，Edge 和 Chromium 均在同一
临时容器内运行，Chromium 使用 `--headless=new --no-sandbox --disable-dev-shm-usage`。

| 分类 | 分数 |
| --- | ---: |
| 性能 | 99 |
| 无障碍 | 94 |
| 最佳实践 | 96 |
| SEO | 90 |

核心诊断值：FCP 0.8 s、LCP 0.9 s、Speed Index 0.8 s、TTI 3.4 s、TBT 100 ms、CLS
0.019。原始 JSON 报告保存在本地 `bench/results/lighthouse-reader-static.json`，但被
Git 忽略，避免将约 418 KB 的自动生成文件纳入提交。

**重要限制：**该次运行即使将加载上限提高到 60 秒，仍收到 Lighthouse 的“页面加载
未在时限内完成，结果可能不完整”警告。因此这些分数只能用于当前静态回退 Reader 的
诊断与问题定位，不能用于对外宣称或与其他环境做严格排名。交互 Reader 的 iframe 会
等待上游交互依赖，是此限制的主要待解决原因。

前两个耗时不能作为加速比比较：基线只构建外部静态 PDF，而改进内容包还执行 Jupyter 预处理、knitr、HTML/AST/API/runtime 输出、多参数快照和 PDF。

Reader 自动演示通过。它覆盖内容加载、静态回退、缓存 MISS/HIT、无障碍说明、会话恢复、二维码接力、Yjs 批注合并和治理报告。

Pyodide 可交互耗时仍未测量。Lighthouse 已完成一次诊断性运行，但由于上述完整性告警，
未被表述为正式通过指标。

部署检查：`docker compose -f docker/docker-compose.yml up -d app` 启动了一个健康的 Node Edge 进程。容器内访问 `/health` 与 `/governance/report` 均返回 HTTP 200。尽管端口已发布且容器内服务健康，本 agent 环境的宿主端口代理访问 `127.0.0.1:3000` 返回 HTTP 502；这被记录为环境代理限制，而非外部浏览器检查成功。
