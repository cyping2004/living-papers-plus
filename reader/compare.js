const shots = document.querySelector('#shots');
const stats = document.querySelector('#stats');
const manifest = await fetch('/papers/demo/manifest').then(response => response.json());
const images = [...new Set(manifest.nodes.flatMap(node => node.outputs.static || []))];
shots.replaceChildren(...(images.length ? images : []).map(file => {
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
const items = [
  ['内容包', `${report.paperId}@${report.version}`],
  ['节点 / 产物', `${report.nodeCount} / ${report.artifactCount}`],
  ['边缘缓存', String(health.cacheEntries)],
  ['阅读会话', String(health.sessions)]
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
