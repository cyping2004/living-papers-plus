const $ = selector => document.querySelector(selector);
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const requestedPaper = new URLSearchParams(location.search).get('paper');
const paperId = requestedPaper || 'demo';
const reportUrl = requestedPaper ? `/governance/report?paper=${encodeURIComponent(requestedPaper)}` : '/governance/report';
const badge = (kind, text) => `<span class="badge ${kind}">${esc(text)}</span>`;
const shortHash = value => `${String(value || '').slice(0, 12)}…`;
const timeText = value => value ? new Date(value).toLocaleString() : '--';

const drawCards = report => {
  const verification = report.verification || {};
  const baseline = report.baseline || {};
  const signature = report.signature || {};
  const runtime = report.runtime || {};
  const vendor = report.vendorMirror || {};
  const baselineText = baseline.status === 'match' ? '一致' : baseline.status === 'established' ? '首次建立' : baseline.status === 'changed' ? `变更 ${baseline.changedCount} 项` : '缺失';
  const cards = [
    ['治理验证', verification.passed ? '通过' : '失败', verification.passed ? '全部检查一致' : `${verification.failures?.length || 0} 项失败`],
    ['产物哈希', `${verification.checkedArtifacts || report.artifactCount || 0} 个`, '含 bundleJs 可执行脚本'],
    ['节点锚点', `${verification.checkedNodes || report.nodeCount || 0} 个`, 'HTML + AST + PDF 标签'],
    ['浏览器运行时', runtime.passed ? '一致' : '异常', `${runtime.name || 'runtime'}@${runtime.version || '--'}`],
    ['离线依赖镜像', `${vendor.fileCount || 0} 个文件`, vendor.passed ? '哈希全部一致' : '存在异常'],
    ['内容指纹签名', signature.valid ? '有效' : '无效', signature.algorithm || '--'],
    ['治理基线', baselineText, baseline.matches ? '无内容漂移' : baseline.status === 'established' ? '已记录当前指纹' : '存在基线差异'],
    ['边缘缓存 / 会话', `${report.cacheEntries ?? '--'} / ${report.sessions ?? '--'}`, '运行状态']
  ];
  const cardsEl = $('#cards');
  cardsEl.innerHTML = cards.map(([label, value, hint]) => `<article class="stat"><span>${esc(label)}</span><strong>${esc(value)}</strong><span>${esc(hint)}</span></article>`).join('');
};

const drawIdentity = report => {
  const signature = report.signature || {};
  const verification = report.verification || {};
  const rows = {
    '论文内容包': `${report.paperId}@${report.version} · ${report.title || ''}`,
    '当前内容指纹': String(report.fingerprint || ''),
    'HMAC 签名': String(signature.value || ''),
    '签名算法 / 密钥标识': `${signature.algorithm || '--'} · ${signature.keyId || '--'}`,
    '签名校验': signature.valid ? badge('ok', '有效') : badge('bad', '无效'),
    '验证时间': timeText(verification.checkedAt)
  };
  $('#identity').innerHTML = Object.entries(rows).map(([key, value]) => `<dt>${esc(key)}</dt><dd>${key.includes('指纹') || key.includes('签名') && key !== '签名校验' ? `<code>${esc(value)}</code>` : value}</dd>`).join('');
};

const drawArtifacts = (report, manifest) => {
  const verification = report.verification || {};
  const failures = verification.failures || [];
  const artifacts = Object.entries(manifest?.artifacts || {});
  $('#artifact-rows').innerHTML = artifacts.map(([name, artifact]) => {
    const failed = failures.some(item => item.startsWith(`${name}:`));
    const status = failed ? badge('bad', '异常') : verification.passed ? badge('ok', '一致') : badge('neutral', '待核对');
    return `<tr><td><code>${esc(name)}</code>${name === 'bundleJs' ? ' <span class="badge neutral">可执行 JS</span>' : ''}</td><td><code>${esc(artifact.path)}</code></td><td><code>${esc(shortHash(artifact.hash))}</code></td><td>${status}</td></tr>`;
  }).join('') || `<tr><td colspan="4">内容包没有产物记录。</td></tr>`;
  const runtime = report.runtime || {};
  $('#runtime-detail').innerHTML = `<h3>浏览器运行时 · @living-papers/runtime</h3><dl>
    <dt>版本 / 文件</dt><dd><code>${esc(runtime.version || '--')} · ${esc(runtime.file || '/reader/vendor/lp-runtime.js')}</code></dd>
    <dt>期望哈希</dt><dd><code>${esc(runtime.expectedHash || '--')}</code></dd>
    <dt>实际哈希</dt><dd><code>${esc(runtime.actualHash || '--')}</code> ${runtime.passed ? badge('ok', '一致') : badge('bad', '异常')}</dd>
    <dt>体积 / 依赖前缀</dt><dd>${esc(runtime.bytes ?? '--')} bytes · <code>${esc(runtime.cdnBase || '/reader/vendor/cdn/')}</code></dd>
    <dt>上游提交</dt><dd><code>${esc(String(runtime.upstreamCommit || '').slice(0, 12))}</code></dd>
  </dl>`;
  const vendor = report.vendorMirror || {};
  $('#vendor-detail').innerHTML = `<h3>离线依赖镜像 · /reader/vendor/cdn/</h3><p style="margin:0;font-size:.84rem">${vendor.passed ? badge('ok', '全部一致') : badge('bad', '存在异常')} 已校验 ${esc(vendor.fileCount || 0)} 个本地依赖文件（Plot、d3、Inputs、KaTeX、highlight、htl 及字体），离线桌面交互无需访问外部 CDN。${vendor.failures?.length ? `<br><code>${esc(vendor.failures.slice(0, 3).join('；'))}</code>` : ''}</p>`;
};

const drawBaseline = report => {
  const baseline = report.baseline || {};
  const statusBadge = baseline.status === 'match' ? badge('ok', '与基线一致') : baseline.status === 'established' ? badge('neutral', '首次建立基线') : baseline.status === 'changed' ? badge('warn', `变更 ${baseline.changedCount || 0} 项`) : badge('bad', '基线缺失');
  $('#baseline-summary').innerHTML = `${statusBadge}<span>当前指纹与基线比对${baseline.matches ? '一致，未发现内容漂移' : baseline.status === 'established' ? '：首次验证自动记录为基线' : '：检测到内容变化'}</span>`;
  const rows = {
    '基线建立时间': timeText(baseline.baselineCreatedAt),
    '基线指纹': String(baseline.baselineFingerprint || '--'),
    '当前指纹': String(report.fingerprint || '--'),
    '源稿哈希变化': baseline.sourceHashChanged ? '是' : '否'
  };
  $('#baseline-detail').innerHTML = Object.entries(rows).map(([key, value]) => `<dt>${esc(key)}</dt><dd>${key.includes('指纹') && value !== '--' ? `<code>${esc(value)}</code>` : esc(value)}</dd>`).join('');
  const changesEl = $('#baseline-changes');
  if (baseline.status === 'changed') {
    const chips = [];
    if (baseline.sourceHashChanged) chips.push(`<span class="chip changed">sourceHash 变化</span>`);
    for (const [label, group] of [['产物', baseline.artifacts], ['节点', baseline.nodes]]) {
      for (const [status, cls] of [['changed', 'changed'], ['added', 'added'], ['removed', 'removed']]) {
        for (const name of group?.[status] || []) chips.push(`<span class="chip ${cls}">${esc(label)} ${status === 'changed' ? '变更' : status === 'added' ? '新增' : '移除'} ${esc(name)}</span>`);
      }
    }
    changesEl.innerHTML = `<div class="chips">${chips.join('') || '<span class="chip">仅版本元数据变化</span>'}</div>`;
  } else {
    changesEl.innerHTML = `<div class="chips"><span class="chip added">${baseline.status === 'established' ? '已记录当前指纹、产物与节点哈希作为基线' : '无新增 / 变更 / 移除项'}</span></div>`;
  }
};

const drawEvents = metrics => {
  const logs = (metrics.logs || []).slice(-24).reverse();
  $('#events').innerHTML = logs.map(item => `<div class="event"><time>${esc(item.timestamp ? new Date(item.timestamp).toLocaleTimeString() : '--')}</time><span class="path">${esc(item.request || '--')}</span><span>${esc(item.view || '--')}</span><span>${item.cacheHit ? badge('ok', 'HIT') : badge('neutral', 'MISS')}</span><span>${esc(item.durationMs ?? '--')} ms</span></div>`).join('') || '<p style="margin:0;color:#52616b">暂无请求事件。</p>';
};

const draw = async () => {
  try {
    const [reportResponse, metricsResponse, manifestResponse] = await Promise.all([fetch(reportUrl, { cache: 'no-store' }), fetch('/metrics', { cache: 'no-store' }), fetch(`/papers/${encodeURIComponent(paperId)}/manifest`, { cache: 'no-store' })]);
    if (!reportResponse.ok) throw new Error('report unavailable');
    const report = await reportResponse.json();
    const metrics = metricsResponse.ok ? await metricsResponse.json() : { logs: [], sessions: 0, cacheEntries: 0 };
    const manifest = manifestResponse.ok ? await manifestResponse.json() : null;
    report.sessions = metrics.sessions;
    report.cacheEntries = metrics.cacheEntries;
    const verification = report.verification || {};
    const baseline = report.baseline || {};
    const verdict = $('#verdict');
    verdict.textContent = verification.passed ? (baseline.status === 'changed' ? '治理验证通过 · 检测到基线差异' : '治理验证通过') : '治理验证失败';
    verdict.style.color = verification.passed ? (baseline.status === 'changed' ? '#9a6200' : '#1d6f5f') : '#b42318';
    $('#verdict-detail').textContent = verification.passed
      ? `产物、锚点、AST、运行时与离线镜像全部一致；签名${report.signature?.valid ? '有效' : '无效'}；${baseline.status === 'match' ? '与治理基线一致' : baseline.status === 'established' ? '已建立首个基线' : '相对基线有变化'}。`
      : `失败项：${(verification.failures || []).join('；')}`;
    $('#status').textContent = `已更新 · 校验时间 ${verification.checkedAt ? new Date(verification.checkedAt).toLocaleTimeString() : '--'}`;
    drawCards(report);
    drawIdentity(report);
    drawArtifacts(report, manifest);
    drawBaseline(report);
    drawEvents(metrics);
  } catch (error) {
    $('#status').textContent = `暂不可用：${error.message}`;
  }
};

$('#reverify').addEventListener('click', async () => {
  const button = $('#reverify');
  button.disabled = true;
  $('#status').textContent = '正在重新验证…';
  await draw();
  button.disabled = false;
});
$('#set-baseline').addEventListener('click', async () => {
  const button = $('#set-baseline');
  button.disabled = true;
  try {
    const response = await fetch(`/papers/${encodeURIComponent(paperId)}/baseline`, { method: 'POST' });
    if (!response.ok) throw new Error('设置基线失败');
    $('#status').textContent = '已把当前内容指纹记录为新的治理基线';
    await draw();
  } catch (error) { $('#status').textContent = error.message; }
  finally { button.disabled = false; }
});
draw();
setInterval(draw, 5000);
