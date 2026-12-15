const paper = document.querySelector('#paper');
const status = document.querySelector('#status');
const section = 'sec:intro';
const requestedView = new URLSearchParams(location.search).get('view');
const validView = value => ['desktop', 'mobile', 'assistive', 'static'].includes(value);
let currentView = validView(requestedView) ? requestedView : (localStorage.getItem('lp-view') || (matchMedia('(max-width: 600px)').matches ? 'mobile' : 'desktop'));
let sessionId = new URLSearchParams(location.search).get('session') || localStorage.getItem('lp-session');
const sessionPayload = () => ({ paperId: 'demo', paperVersion: '0.1.0', position: { nodeId: section, offset: 0 }, variables: { view: currentView }, annotations: [], device: navigator.userAgent.slice(0, 120) || 'reader' });
const save = async () => {
  if (!sessionId) { const response = await fetch('/sessions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(sessionPayload()) }); if (!response.ok) throw new Error('session creation failed'); sessionId = (await response.json()).sessionId; localStorage.setItem('lp-session', sessionId); return; }
  await fetch(`/sessions/${encodeURIComponent(sessionId)}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(sessionPayload()) });
};
const open = view => {
  currentView = view; localStorage.setItem('lp-view', view);
  paper.src = `/papers/demo/sections/${section}?view=${encodeURIComponent(view)}`;
  status.textContent = `${view} 视图`; save().catch(() => { status.textContent = '会话同步不可用'; });
};
document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => open(button.dataset.view)));
paper.addEventListener('load', () => { status.textContent = `${currentView} 视图已加载`; });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/reader/service-worker.js', { scope: '/' }).catch(() => { status.textContent = '离线缓存不可用'; });
document.querySelector('#handoff').addEventListener('click', async () => { try { await save(); location.href = `/handoff/${encodeURIComponent(sessionId)}`; } catch { status.textContent = '无法创建接力链接'; } });
setInterval(() => save().catch(() => {}), 5000);
const boot = async () => {
  if (sessionId) {
    const response = await fetch(`/sessions/${encodeURIComponent(sessionId)}`);
    const saved = response.ok ? await response.json() : null;
    if (saved?.variables?.view) currentView = saved.variables.view;
  }
  try { await save(); } catch { status.textContent = '会话同步不可用，正在使用本地缓存'; }
  open(currentView);
  const { createAnnotationClient } = await import('/reader/annotation-client.js');
  createAnnotationClient({ sessionId, nodeId: () => section, elements: {
    input: document.querySelector('#annotation-text'), add: document.querySelector('#annotation-add'),
    list: document.querySelector('#annotation-list'), status: document.querySelector('#annotation-status')
  } });
};
boot().catch(() => { status.textContent = '阅读器初始化失败'; });
