# 八分钟演示脚本

前提：先构建一次 demo 内容包。

```bash
docker compose -f docker/docker-compose.yml run --rm --user node app \
  npm --workspace @living-papers-plus/lp-ext run bundle -- \
  papers/demo/demo.md bundles/demo/0.1.0
docker compose -f docker/docker-compose.yml up
```

在浏览器中打开 `http://localhost:3000/`。

1. 展示桌面版三栏结构：左栏目录与四层运行状态，中间论文、交互滑块与交叉引用，右栏批注、在线成员、边缘快照和治理面板。确认无外网 CDN 请求（依赖来自 `/reader/vendor/cdn/`）。
2. 选择 **移动版**：展示底部标签切换目录/批注/工具，以及交互图自动降级为构建期快照。选择 **辅助版**：展示无侧栏布局、字号调节、高对比和朗读，以及就近插入的图表说明。选择 **静态版**：归档页给出 PDF 快照、参数快照与产物哈希。
3. 点击「二维码接力」或在第二窗口打开会话链接，可点击在线人数修改昵称；两侧在线成员、视图、章节与滚动偏移实时同步。在正文选中文字点「摘录到批注」，带 `「…」` 的摘录会在正文高亮，对端同步高亮，点击高亮定位回批注；演示「导出 JSON / 导出 Markdown」。
4. 点击「验证产物与运行时」展示 5 个产物（含 `bundleJs`）、节点锚点、运行时 `@living-papers/runtime`、68 个离线依赖、SHA-256 指纹与 HMAC 签名；点击「设为基线」。打开 `/governance/?paper=demo` 查看治理面板的产物表、运行时 / 离线镜像详情、基线差异与 Edge 事件；打开 `/compare/` 展示六个创新点、四视图对照、实时证据与演示路线。
5. 在浏览器开发者工具切换 Offline 后刷新 Reader：桌面视图仍可水合交互图并操作滑块 / 表单；切到移动或辅助视图时出现「离线回退」提示并自动显示静态归档，恢复网络后点击「重试当前视图」回到交互视图。会话、健康检查、验证和渲染接口不返回陈旧缓存。
6. 编辑 `papers/demo/demo.md` 后重新构建；展示 Jupyter 结果、多参数 PDF 快照（`n=2,8,20`）和重新生成的 manifest。

演示前自动化检查：

```bash
docker compose -f docker/docker-compose.yml run --rm --user node app \
  npm --workspace @living-papers-plus/reader run test:demo
```

自动化流程验证 Reader 加载与四视图结构、本地依赖加载、批注高亮与导出、SSE 在线成员/滚动/视图同步、离线桌面水合与移动视图自动回退及联网重试、缓存 miss/hit、构建期快照降级、辅助设置、静态归档验证、会话持久化、二维码接力、Yjs 批注合并、运行时 / 离线镜像 / 签名 / 基线治理校验和治理报告。
