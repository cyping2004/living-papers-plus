# 八分钟演示脚本

前提：先构建一次 demo 内容包。

```bash
docker compose -f docker/docker-compose.yml run --rm --user node app \
  npm --workspace @living-papers-plus/lp-ext run bundle -- \
  papers/demo/demo.md bundles/demo/0.1.0
docker compose -f docker/docker-compose.yml up
```

在浏览器中打开 `http://localhost:3000/`。

1. 展示桌面版论文及其交互滑块、引用和交叉引用。
2. 选择 **Mobile**、**Assistive** 和 **Static**。静态视图链接到生成的 PDF；辅助视图展示按规则生成的图表说明。
3. 选择 **Continue on device**。扫描 SVG 二维码或在第二台设备打开链接，恢复同一阅读会话。
4. 打开 `http://localhost:3000/governance/`，展示内容版本、缓存、会话数量及近期回退/缓存事件。
5. 首次加载后断开浏览器网络并重新访问静态章节：Service Worker 已缓存 manifest 声明的资源与静态视图。
6. 编辑 `papers/demo/demo.md` 后重新构建；展示 Jupyter 结果、多参数 PDF 快照（`n=2,8,20`）和重新生成的 manifest。

演示前自动化检查：

```bash
docker compose -f docker/docker-compose.yml run --rm --user node app \
  npm --workspace @living-papers-plus/reader run test:demo
```

自动化流程验证 Reader 加载、缓存 miss/hit、会话持久化、二维码接力、Yjs 批注合并、静态渲染回退、无障碍说明和治理报告。
