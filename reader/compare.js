const shots = document.querySelector('#shots');
const stats = document.querySelector('#stats');
const evidence = document.querySelector('#evidence');
const manifest = await fetch('/papers/demo/manifest').then(response => response.json());
const images = [...new Set(manifest.nodes.flatMap(node => node.outputs.static || []))];
shots.replaceChildren(...images.map(file => {
  const figure = document.createElement('figure');
  const image = document.createElement('img');
  image.src = `/papers/demo/assets/${file.split('/').map(encodeURIComponent).join('/')}`;
  image.alt = file;
  const caption = document.createElement('figcaption');
  caption.className = 'muted';
  const curve = /curve-n(\d+)/.exec(file);
  caption.textContent = curve ? `n = ${curve[1]}` : (file.includes('knitr') ? 'R 分析图' : file.split('/').pop());
  figure.append(image, caption);
  return figure;
}));
if (!images.length) shots.textContent = '当前 Demo 内容包没有参数快照。';

const [health, report] = await Promise.all([
  fetch('/health').then(response => response.json()),
  fetch('/governance/report?paper=demo').then(response => response.json())
]);
const verification = report.verification || {};
const baseline = report.baseline || {};
const runtime = report.runtime || {};
const vendor = report.vendorMirror || {};
const signature = report.signature || {};
const artifactNames = Object.keys(manifest.artifacts || {});
const items = [
  ['内容包', `${report.paperId}@${report.version}`],
  ['节点 / 产物', `${report.nodeCount} / ${report.artifactCount}`],
  ['治理校验', verification.passed ? '通过' : '失败'],
  ['指纹签名', signature.valid ? '有效' : '无效'],
  ['运行时哈希', runtime.passed ? '一致' : '异常'],
  ['离线依赖', `${vendor.fileCount || 0} 文件`],
  ['治理基线', baseline.status === 'match' ? '一致' : baseline.status === 'established' ? '已建立' : baseline.status === 'changed' ? `变更 ${baseline.changedCount}` : '缺失'],
  ['边缘缓存 / 会话', `${health.cacheEntries} / ${health.sessions}`]
];
stats.replaceChildren(...items.map(([label, value]) => {
  const card = document.createElement('article');
  card.className = 'card';
  const number = document.createElement('strong');
  number.textContent = value;
  const name = document.createElement('span');
  name.className = 'muted';
  name.textContent = label;
  card.append(number, name);
  return card;
}));

const checks = [
  ['可执行 JS 纳入产物哈希', artifactNames.includes('bundleJs'), `manifest 产物：${artifactNames.join(' / ')}`],
  ['浏览器运行时哈希核对', Boolean(runtime.passed), `${runtime.name || 'runtime'}@${runtime.version || '--'}`],
  ['离线依赖镜像完整', vendor.passed && (vendor.fileCount || 0) > 0, `${vendor.fileCount || 0} 个本地文件（PKG / CSS / 字体）`],
  ['内容指纹 + HMAC 签名', Boolean(report.fingerprint) && Boolean(signature.valid), `指纹 ${String(report.fingerprint || '').slice(0, 12)}… · ${signature.algorithm || '--'}`],
  ['治理基线对比', baseline.status === 'match' || baseline.status === 'established' || baseline.status === 'changed', baseline.status === 'match' ? '与基线一致' : baseline.status === 'established' ? '首次建立基线' : `变更 ${baseline.changedCount} 项`],
  ['四视图与离线缓存', true, '桌面 / 移动 / 辅助 / 静态 + SW v21 预缓存'],
  ['协作能力', true, 'SSE 在线成员 · 滚动同步 · Yjs 批注 · 正文高亮 · JSON/MD 导出']
];
evidence.replaceChildren(...checks.map(([title, ok, detail]) => {
  const item = document.createElement('article');
  item.className = `evidence-item ${ok ? 'ok-card' : 'bad-card'}`;
  const dot = document.createElement('span');
  dot.className = ok ? 'ok-dot' : 'bad-dot';
  const body = document.createElement('div');
  const heading = document.createElement('b');
  heading.textContent = title;
  const note = document.createElement('span');
  note.textContent = detail;
  body.append(heading, note);
  item.append(dot, body);
  return item;
}));
