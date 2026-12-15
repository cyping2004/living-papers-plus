# Living Papers Plus

Living Papers Plus 是对 UIST 2023 **Living Papers** 的可运行复现，并在不修改
[`upstream/`](upstream/) 的前提下，为论文内容包实现了内容、运行支撑、终端阅读器与
治理四层外部架构。

它不仅编译一篇论文，还演示交互阅读、静态回退、跨设备接力、协作批注、离线缓存和
可验证的内容治理如何组成一个完整系统。

## 已完成能力

| 层 | 模块 | 已交付能力 |
| --- | --- | --- |
| 内容层 | [`lp-ext/`](lp-ext/) | 外部 Jupyter Python 预处理、R 图表、稳定节点 ID 与 manifest、多参数静态快照、静态 PDF 回退、离线 DOI 引用缓存。 |
| 运行支撑层 | [`edge/`](edge/) | 单一 Node Edge 服务；资源与视图分发；LRU 缓存；SQLite 会话；Yjs CRDT 批注合并；二维码接力；静态渲染回退与指标接口。 |
| 终端层 | [`reader/`](reader/) | 桌面、移动、辅助、静态四种阅读视图；会话恢复；跨设备接力；浏览器端协作批注；Service Worker 离线缓存。 |
| 治理层 | [`governance/`](governance/) | HTML/AST/PDF 锚点与产物哈希检查；manifest 完整性验证；由 Edge 托管的治理报告页面。 |

自动化 Chromium 回归已覆盖 Reader 加载、缓存 MISS/HIT、静态回退、图表辅助说明、
会话恢复、二维码接力、Yjs 批注合并、跨页面批注同步、离线 Reader 外壳和治理报告。

## 快速启动

前提：已安装并可使用 Rootless Docker。首次使用需要构建开发镜像。

```bash
docker compose -f docker/docker-compose.yml build

docker compose -f docker/docker-compose.yml run --rm --user node app \
  npm --workspace @living-papers-plus/lp-ext run bundle -- \
  papers/demo/demo.md bundles/demo/0.1.0

docker compose -f docker/docker-compose.yml up -d app
```

在服务器本机浏览器访问 `http://127.0.0.1:3000/`。从个人电脑访问服务器时，可建立
本地 SSH 隧道（将主机名替换为自己的服务器地址）：

```bash
ssh -N -L 3000:127.0.0.1:3000 username@server
```

然后在个人电脑浏览器访问 `http://127.0.0.1:3000/`。隧道运行期间不要关闭该终端；
演示结束后按 `Ctrl+C` 停止它。

## 八分钟演示流程

1. **论文复现**：打开 Reader，展示论文正文、交互图表、引用与交叉引用。说明上游
   编译器保持不变，新增能力完全位于仓库外部四层。
2. **多视图阅读**：依次选择“桌面版”“移动版”“辅助版”“静态版”。辅助版展示按
   规则生成的图表说明；静态版提供 PDF 回退，不会因动态图不可用而白屏。
3. **构建期计算与快照**：展示论文中的 Python 单元结果 `55`，说明由真实 Jupyter
   kernel 执行；展示 `n=2,8,20` 的参数化静态图表快照。
4. **跨设备与协作**：点击“在另一设备继续阅读”，在第二个浏览器窗口、无痕窗口或
   另一设备打开二维码中的会话链接。回到原页面添加协作批注；另一页面会同步显示该
   批注。Yjs 合并保证不同设备的更新不会互相覆盖。
5. **离线阅读**：先访问静态版，等待缓存完成；在浏览器开发者工具的 Network 面板切换
   Offline 后刷新 Reader，Service Worker 会提供已缓存的 Reader 外壳和静态资源。
6. **治理证据**：打开 `http://127.0.0.1:3000/governance/`，展示内容版本、节点数量、
   缓存、会话和治理检查信息。
7. **自动化验证**：运行下方命令，出现 `reader smoke test passed` 即表明关键流程不是
   手工偶然演示。

```bash
docker compose -f docker/docker-compose.yml run --rm --user node app \
  npm --workspace @living-papers-plus/reader run test:demo
```

## 已验证的量化结果

测量环境为项目 Rootless Docker 镜像。

| 测量项 | 当前结果 |
| --- | ---: |
| 基线外部静态 PDF 构建 | 6 s |
| 改进后的完整内容包构建 | 9 s |
| 治理检查 | 1 s |
| Reader 自动演示 | 3 s |
| HTML 内容包 | 2,813 bytes |
| 静态 PDF | 198,621 bytes |
| AST | 6,106 bytes |

前两项构建耗时不能直接组成“加速比”：基线只构建外部静态 PDF；改进构建还包含 Jupyter
预处理、knitr、HTML/AST/API/runtime 输出、多参数快照与 PDF。

Lighthouse 12.8.2 对静态回退 Reader 的诊断结果为：性能 99、无障碍 94、最佳实践 96、
SEO 90；FCP 0.8 s、LCP 0.9 s、TTI 3.4 s、TBT 100 ms、CLS 0.019。

> Lighthouse 运行仍报告页面加载可能未在时限内完成，因为交互 Reader 的 iframe 会等待
> 上游交互依赖。因此该组分数仅用于诊断和优化，不应被表述为严格、可横向比较的正式
> 性能结论。

## 完整报告

- [开发总进度与阶段结论](docs/PROGRESS.md)
- [四层架构说明](docs/ARCHITECTURE.md)
- [环境与上游复现说明](docs/REPRO.md)
- [详细演示脚本](docs/DEMO.md)
- [构建、自动化验证与测评结果](bench/results/results.md)

## 安全与边界

- `upstream/` 保持未修改；所有扩展均位于外部层。
- Compose 为 Rootless Docker 上受信任的本地 Chromium 编译配置了
  `seccomp=unconfined`。不要将该服务暴露给公网，也不要用于编译不可信输入。
- `edge-data` 命名卷持久化阅读会话与 Yjs 状态；停止服务不会自动删除它。
