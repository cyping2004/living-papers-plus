const summary = document.querySelector('#summary'), logs = document.querySelector('#logs'), status = document.querySelector('#status');
const requestedPaper = new URLSearchParams(location.search).get('paper');
const reportUrl = requestedPaper ? `/governance/report?paper=${encodeURIComponent(requestedPaper)}` : '/governance/report';
const draw = async () => { try { const [report, metrics] = await Promise.all([fetch(reportUrl).then(r => r.json()), fetch('/metrics').then(r => r.json())]); summary.innerHTML = Object.entries({ '论文': `${report.title || report.paperId}@${report.version}`, '节点数': report.nodeCount, '产物数': report.artifactCount, '会话数': metrics.sessions, '缓存渲染数': metrics.cacheEntries }).map(([key, value]) => `<dt>${key}</dt><dd>${value}</dd>`).join(''); logs.textContent = JSON.stringify(metrics.logs.slice(-20), null, 2); status.textContent = '已更新'; } catch { status.textContent = '暂不可用'; } };
draw(); setInterval(draw, 5000);
