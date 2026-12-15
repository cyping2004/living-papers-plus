# Living Papers 扩展

`scripts/build-static-pdf.mjs` 是外部 PDF wrapper。它将 demo 复制到生成用暂存区，用参数匹配的 PNG 快照替换零宽的 Observable 图表，再调用未修改的上游 `lpub`。源 demo 仍保持交互 HTML 版本。
