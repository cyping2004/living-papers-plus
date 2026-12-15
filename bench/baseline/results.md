# 阶段 2 上游基线

上游 commit：`2d3fb6a3c583234a1e99bbfeeada139b8041b0aa`。

| 检查项 | 结果 | 证据 |
| --- | --- | --- |
| `npm install` | 通过 | 安装 930 个包；npm 报告 62 个 audit 漏洞 |
| `npm run build` | 通过 | Lerna 构建 `@living-papers/runtime` |
| `npm run test` | 64 通过，1 失败 | 远程解析 DOI 时，citation compiler 测试超过 10 秒超时限制 |
| Barnes–Hut | 通过 | 3 s；2 个输出文件 |
| Old Faithful | 通过 | 8 s；2 个输出文件 |
| Pyodide | 通过 | 3 s；3 个输出文件 |
| Knitr | 添加镜像依赖后通过 | 4 s；7 个输出文件 |
| Fast KDE | 失败 | Semantic Scholar/DOI 请求 `ECONNRESET`；9 个部分输出文件 |
| Reactive | 失败 | Rootless Docker Chromium namespace sandbox 限制 |

后续验证通过仅面向受信任本地输入的 Compose `seccomp=unconfined` 设置，解决了 Rootless Chromium 启动限制。通过上游 file-cache API 预置 demo DOI 缓存后，HTML、AST、API module 和 knitr PNG 产物可在不请求 Semantic Scholar 的情况下成功生成。PDF 仍受上游静态转换缺陷阻塞：LaTeX 输出 transform 截取 Observable 图表时，Puppeteer 报告 `Node has 0 width`。PNG 转换和 `hide=static` 下同样存在该错误。

外部 `lp-ext` wrapper 随后用参数匹配的 R 生成 PNG 替代该图表，并在 3.22 秒内成功生成 `demo-static.pdf`。它不修改上游，并保留源 demo 的交互 HTML 版本。

所有示例均从容器内临时副本构建。`upstream/` submodule 未被修改。

