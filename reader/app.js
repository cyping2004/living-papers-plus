const paper = document.querySelector('#paper');
const status = document.querySelector('#status');
const section = 'sec:intro';
let currentView = localStorage.getItem('lp-view') || (matchMedia('(max-width: 600px)').matches ? 'mobile' : 'desktop');
const open = view => {
  currentView = view; localStorage.setItem('lp-view', view);
  paper.src = `/papers/demo/sections/${section}?view=${encodeURIComponent(view)}`;
  status.textContent = `${view} view`;
};
document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => open(button.dataset.view)));
paper.addEventListener('load', () => { status.textContent = `${currentView} view loaded`; });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/reader/service-worker.js').catch(() => { status.textContent = 'Offline cache unavailable'; });
open(currentView);
