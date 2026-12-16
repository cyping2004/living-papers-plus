import * as Y from 'yjs';

const decode = value => Uint8Array.from(atob(value || ''), char => char.charCodeAt(0));
const encode = value => {
  let binary = '';
  const chunk = 0x8000;
  for (let index = 0; index < value.length; index += chunk) binary += String.fromCharCode(...value.subarray(index, index + chunk));
  return btoa(binary);
};

export const createAnnotationClient = ({ sessionId, nodeId, elements, onNavigate, onCount, onEntries }) => {
  const document = new Y.Doc();
  const annotations = document.getMap('annotations');
  const remote = Symbol('remote');
  const sid = () => (typeof sessionId === 'function' ? sessionId() : sessionId);
  let timer;
  let syncing = false;
  const setStatus = value => { if (elements.status) elements.status.textContent = value; };
  const entries = () => [...annotations.entries()]
    .map(([key, value]) => ({ key, ...value }))
    .sort((left, right) => String(left.createdAt || '').localeCompare(String(right.createdAt || '')));
  const render = () => {
    const all = entries();
    const filtered = Boolean(elements.filter?.checked);
    const current = nodeId();
    const values = filtered ? all.filter(item => item.nodeId === current) : all;
    if (onCount) onCount(values.length, all.length);
    else if (elements.count) elements.count.textContent = filtered ? `${values.length}/${all.length}` : String(all.length);
    onEntries?.(all);
    elements.list.replaceChildren(...values.map(value => {
      const item = window.document.createElement('li');
      item.dataset.nodeId = value.nodeId;
      item.dataset.annotationKey = value.key;
      const text = window.document.createElement('span');
      text.className = 'annotation-text';
      text.textContent = value.text;
      const meta = window.document.createElement('div');
      meta.className = 'annotation-meta';
      meta.textContent = `${value.nodeId} · ${new Date(value.createdAt).toLocaleString()}`;
      const actions = window.document.createElement('div');
      actions.className = 'note-actions';
      const locate = window.document.createElement('button');
      locate.type = 'button';
      locate.textContent = '定位节点';
      locate.addEventListener('click', () => onNavigate?.(value.nodeId));
      const remove = window.document.createElement('button');
      remove.type = 'button';
      remove.textContent = '删除';
      remove.addEventListener('click', () => { annotations.delete(value.key); });
      actions.append(locate, remove);
      item.append(text, meta, actions);
      return item;
    }));
  };
  const sync = async () => {
    const active = sid();
    if (!active || syncing) return;
    syncing = true;
    try {
      const response = await fetch(`/sessions/${encodeURIComponent(active)}/annotations`);
      if (!response.ok) throw new Error('annotation retrieval failed');
      const { update } = await response.json();
      if (update) Y.applyUpdate(document, decode(update), remote);
      setStatus('已同步');
    } catch { setStatus('批注同步不可用'); } finally { syncing = false; }
  };
  const publish = async () => {
    const active = sid();
    if (!active) { setStatus('会话不可用，批注未保存'); return; }
    try {
      const update = encode(Y.encodeStateAsUpdate(document));
      const response = await fetch(`/sessions/${encodeURIComponent(active)}/annotations`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ update }) });
      if (!response.ok) throw new Error('annotation publish failed');
      const merged = await response.json();
      Y.applyUpdate(document, decode(merged.update), remote);
      setStatus('已保存');
    } catch { setStatus('批注保存失败；将于下次变更重试'); }
  };
  annotations.observe(render);
  document.on('update', (_update, origin) => {
    if (origin === remote) return;
    clearTimeout(timer); timer = setTimeout(publish, 150);
  });
  elements.add.addEventListener('click', () => {
    const text = elements.input.value.trim();
    if (!text) return;
    annotations.set(globalThis.crypto.randomUUID(), { nodeId: nodeId(), text, createdAt: new Date().toISOString() });
    elements.input.value = '';
  });
  elements.filter?.addEventListener('change', render);
  render();
  sync(); setInterval(sync, 3000);
  return { document, annotations, sync, publish, render, entries };
};
