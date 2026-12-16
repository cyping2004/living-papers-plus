# Living Papers Plus

Living Papers Plus 是对 UIST 2023 **Living Papers** 的可运行复现，并在不修改
[`upstream/`](upstream/) 的前提下，为论文内容包实现了内容、运行支撑、终端阅读器与
治理四层外部架构。

它不仅编译一篇论文，还演示交互阅读、静态回退、跨设备接力、协作批注、离线缓存和
可验证的内容治理如何组成一个完整系统。

## 已完成能力

| 层 | 模块 | 已交付能力 |
| --- | --- | --- |
| 内容层 | [`lp-ext/`](lp-ext/) | 外部 Jupyter Python 预处理、R 图表、稳定节点 ID 与 manifest、多参数静态快照、静态 PDF 回退、离线 DOI 引用缓存；将 `bundle.js` 依赖重写到本地镜像并纳入产物哈希。 |
| 运行支撑层 | [`edge/`](edge/) | 单一 Node Edge 服务；内容哈希版本化视图缓存；SQLite 会话与治理基线；SSE 在线成员、滚动、视图/章节广播；Yjs CRDT 批注合并；二维码接力；产物（含 `bundleJs`）/锚点/AST/浏览器运行时/68 个离线依赖镜像的逐文件哈希校验；内容指纹与 HMAC 签名；基线差异与设为基线接口。 |
| 终端层 | [`reader/`](reader/) | 桌面、移动、辅助、静态四种结构不同的阅读视图；在线成员昵称与列表；跨设备滚动偏移、视图与章节同步；Yjs 批注、正文锚点高亮、JSON/Markdown 导出；Service Worker 预缓存桌面/静态与全部本地依赖；离线桌面保持交互，移动/辅助离线自动回退静态归档并可联网重试；字号/高对比/朗读；一键验证与设为基线；`/compare/` 创新点导览页。 |
| 治理层 | [`governance/`](governance/) | 产物（含可执行 JS）/HTML 锚点/AST/PDF 标签/浏览器运行时/离线依赖镜像校验；内容指纹与 HMAC-SHA256 签名；治理基线自动建立、差异对比与一键设为基线；治理面板实时展示结论、产物表、运行时详情、基线差异与 Edge 事件。

四种阅读视图不再只是同一页面的换肤，而是对应四层架构的不同终端形态：

- **桌面版**：三栏协作结构，左侧目录与四层运行状态，中间保留原论文交互脚本（经
  import map 挂载浏览器运行时），右侧批注、边缘快照与内容包治理。
- **移动版**：应用式手机框与底栏 / 底部抽屉切换目录、批注和工具；正文移除脚本，
  交互图由内容层构建期快照降级替代。
- **辅助版**：无侧栏居中阅读，顶部工具条提供字号缩放、高对比与朗读；图表说明由
  内容层按规则生成并就近插到对应图片前。
- **静态版**：归档视觉与 PDF 快照入口，展示构建期参数与来源哈希；右侧仅保留内容
  包治理面板，并可直接触发哈希、锚点与 AST 验证。

离线与协作也已形成闭环：

- **离线**：Plot / d3 / Inputs / KaTeX / highlight / htl 及字体共 68 个依赖文件镜像在
  `/reader/vendor/cdn/`，页面无外网 CDN 请求；Service Worker 预取桌面与静态视图及全部
  本地依赖。离线刷新桌面仍可操作交互图；移动 / 辅助不写入离线缓存，离线切换时直接
  显示静态归档与「离线回退」提示，联网后点击「重试当前视图」恢复。
- **协作**：同一会话通过 SSE 广播在线成员昵称 / 视图 / 章节，滚动偏移实时同步，冲突
  不覆盖的 Yjs 批注会高亮正文锚点，点击正文高亮可定位回批注，并支持 JSON / Markdown 导出。
- **治理**：`GET /papers/{id}/verify` 同时核对内容包产物（含可执行 `bundleJs`）、节点锚点 /
  AST / PDF 标签、浏览器运行时 `lp-runtime.js`、68 个离线依赖镜像、内容指纹与 HMAC-SHA256
  签名以及治理基线差异；`POST /papers/{id}/baseline` 可一键设为基线。`/compare/` 页面把
  六个创新点、四视图对照、实时运行证据与现场演示路线集中呈现。

自动化 Chromium 回归已覆盖本地依赖加载与无外网请求、桌面交互水合、批注正文高亮与
JSON/Markdown 导出、双窗口在线成员 / 滚动偏移 / 视图同步、离线桌面刷新与交互、离线
移动视图回退静态归档及联网重试、治理面板结论与设为基线、创新点导览实时证据，以及
缓存 MISS/HIT、会话恢复、二维码接力、Yjs 合并与运行时 / 离线镜像 / 签名校验。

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
2. **多视图结构**：依次选择“桌面版”“移动版”“辅助版”“静态版”。移动版展示底部
   标签与构建期快照降级；辅助版展示顶部无障碍工具条与就近图表说明，可调字号、高
   对比和朗读；静态版提供 PDF 快照、参数与产物哈希归档。
3. **构建期计算与快照**：展示论文中的 Python 单元结果 `55`，说明由真实 Jupyter
   kernel 执行；展示 `n=2,8,20` 的参数化静态图表快照。
4. **跨设备与实时协作**：点击“二维码接力”打开第二窗口或另一设备。修改昵称后两侧
   在线成员列表实时变化；切换视图、滚动正文或添加批注（可选中正文摘录）时另一侧
   跟随同步；带引号的摘录会在正文高亮，点击正文高亮定位回批注；批注支持 JSON /
   Markdown 导出。
5. **离线阅读**：切换 Offline 后刷新 Reader，桌面视图仍可水合 Plot 滑块与 Inputs
   表单；切到移动 / 辅助视图时显示“离线回退”提示并自动加载静态归档；恢复网络后
   点击“重试当前视图”回到交互视图。`/sessions`、`/health`、验证与渲染接口不会返回
   陈旧缓存。
6. **治理证据与导览**：在 Reader 点击“验证产物与运行时”或“设为基线”；打开
   `/governance/?paper=demo` 查看产物表（含 `bundleJs`）、运行时与 68 个离线依赖
   镜像校验、内容指纹 / HMAC 签名、基线差异和 Edge 事件；打开 `/compare/` 对照
   六个创新点、四种视图和实时运行证据。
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
