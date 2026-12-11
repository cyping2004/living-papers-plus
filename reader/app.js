const paper = document.querySelector('#paper');
const status = document.querySelector('#status');
const section = 'sec:intro';
let currentView = localStorage.getItem('lp-view') || (matchMedia('(max-width: 600px)').matches ? 'mobile' : 'desktop');
let sessionId = new URLSearchParams(location.search).get('session') || localStorage.getItem('lp-session');
const sessionPayload = () => ({ paperId: 'demo', paperVersion: '0.1.0', position: { nodeId: section, offset: 0 }, variables: { view: currentView }, annotations: [], device: navigator.userAgent.slice(0, 120) || 'reader' });
const save = async () => {
  if (!sessionId) { const response = await fetch('/sessions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(sessionPayload()) }); if (!response.ok) throw new Error('session creation failed'); sessionId = (await response.json()).sessionId; localStorage.setItem('lp-session', sessionId); return; }
  await fetch(`/sessions/${encodeURIComponent(sessionId)}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(sessionPayload()) });
};
const open = view => {
  currentView = view; localStorage.setItem('lp-view', view);
  paper.src = `/papers/demo/sections/${section}?view=${encodeURIComponent(view)}`;
  status.textContent = `${view} view`; save().catch(() => { status.textContent = 'Session sync unavailable'; });
};
document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => open(button.dataset.view)));
paper.addEventListener('load', () => { status.textContent = `${currentView} view loaded`; });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/reader/service-worker.js').catch(() => { status.textContent = 'Offline cache unavailable'; });
document.querySelector('#handoff').addEventListener('click', async () => { try { await save(); location.href = `/handoff/${encodeURIComponent(sessionId)}`; } catch { status.textContent = 'Could not create handoff'; } });
if (sessionId) fetch(`/sessions/${encodeURIComponent(sessionId)}`).then(response => response.ok ? response.json() : null).then(saved => { if (saved?.variables?.view) open(saved.variables.view); }).catch(() => {});
setInterval(() => save().catch(() => {}), 5000);
open(currentView);
