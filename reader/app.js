const paper = document.querySelector('#paper');
const status = document.querySelector('#status');
const viewNote = document.querySelector('#view-note');
const anchor = document.querySelector('#annotation-anchor');
const governance = document.querySelector('#governance');
const viewCopy = {
  desktop: '桌面版保留原论文版式和交互脚本。滑块仍在本页计算。',
  mobile: '移动版收成窄屏卡片，并去掉脚本。原来的交互位置显示「交互已关闭」。',
  assistive: '辅助版加大字号和对比度，把图表说明放到正文前面。',
  static: '静态版单独打开归档页，提供 PDF 和构建期已经算好的图片。'
};
const params = new URLSearchParams(location.search);
const requestedPaper = params.get('paper');
const requestedView = params.get('view');
const validView = value => ['desktop', 'mobile', 'assistive', 'static'].includes(value);
let currentView = validView(requestedView) ? requestedView : (localStorage.getItem('lp-view') || (matchMedia('(max-width: 600px)').matches ? 'mobile' : 'desktop'));
let sessionId = params.get('session') || localStorage.getItem('lp-session');
let paperId = requestedPaper || 'demo';
let section = 'sec:intro';
const sessionPayload = () => ({ paperId, paperVersion: '0.1.0', position: { nodeId: section, offset: 0 }, variables: { view: currentView }, annotations: [], device: navigator.userAgent.slice(0, 120) || 'reader' });
const save = async () => {
  if (!sessionId) { const response = await fetch('/sessions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(sessionPayload()) }); if (!response.ok) throw new Error('session creation failed'); sessionId = (await response.json()).sessionId; localStorage.setItem('lp-session', sessionId); return; }
  await fetch(`/sessions/${encodeURIComponent(sessionId)}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(sessionPayload()) });
};
const showPaper = () => {
  anchor.textContent = section;
  governance.href = `/governance/?paper=${encodeURIComponent(paperId)}`;
  document.querySelectorAll('[data-paper]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.paper === paperId)));
};
const loadPaper = async () => {
  const response = await fetch(`/papers/${encodeURIComponent(paperId)}/manifest`);
  if (!response.ok) throw new Error('manifest missing');
  const manifest = await response.json();
  section = manifest.nodes.find(node => node.type === 'section')?.id || section;
  showPaper();
};
const open = view => {
  currentView = view; localStorage.setItem('lp-view', view);
  document.body.dataset.view = view;
  document.querySelectorAll('[data-view]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.view === view)));
  if (viewNote) viewNote.textContent = viewCopy[view] || '';
  paper.title = `${paperId} · ${view}`;
  paper.src = `/papers/${encodeURIComponent(paperId)}/sections/${encodeURIComponent(section)}?view=${encodeURIComponent(view)}`;
  status.textContent = `${paperId} · ${view} 视图`; save().catch(() => { status.textContent = '会话同步不可用'; });
};
document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => open(button.dataset.view)));
document.querySelectorAll('[data-paper]').forEach(button => button.addEventListener('click', () => { location.href = `/?paper=${encodeURIComponent(button.dataset.paper)}`; }));
paper.addEventListener('load', () => { status.textContent = `${paperId} · ${currentView} 视图已加载`; });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/reader/service-worker.js', { scope: '/' }).catch(() => { status.textContent = '离线缓存不可用'; });
document.querySelector('#handoff').addEventListener('click', async () => { try { await save(); location.href = `/handoff/${encodeURIComponent(sessionId)}`; } catch { status.textContent = '无法创建接力链接'; } });
setInterval(() => save().catch(() => {}), 5000);
const boot = async () => {
  let saved = null;
  if (sessionId) { const response = await fetch(`/sessions/${encodeURIComponent(sessionId)}`); saved = response.ok ? await response.json() : null; if (!saved) sessionId = null; }
  if (requestedPaper) {
    paperId = requestedPaper;
    if (saved && saved.paperId !== requestedPaper) { sessionId = null; localStorage.removeItem('lp-session'); saved = null; }
  } else if (saved?.paperId) paperId = saved.paperId;
  if (saved?.variables?.view && validView(saved.variables.view)) currentView = saved.variables.view;
  try { await loadPaper(); } catch { status.textContent = '论文内容包不可用'; return; }
  if (saved?.position?.nodeId) section = saved.position.nodeId;
  showPaper();
  try { await save(); } catch { status.textContent = '会话同步不可用，正在使用本地缓存'; }
  open(currentView);
  const { createAnnotationClient } = await import('/reader/annotation-client.js');
  createAnnotationClient({ sessionId, nodeId: () => section, elements: {
    input: document.querySelector('#annotation-text'), add: document.querySelector('#annotation-add'),
    list: document.querySelector('#annotation-list'), status: document.querySelector('#annotation-status')
  } });
};
boot().catch(() => { status.textContent = '阅读器初始化失败'; });
