import * as Y from 'yjs';

const decode = value => Uint8Array.from(atob(value || ''), char => char.charCodeAt(0));
const encode = value => btoa(String.fromCharCode(...value));

export const createAnnotationClient = ({ sessionId, nodeId, elements }) => {
  const document = new Y.Doc();
  const annotations = document.getMap('annotations');
  const remote = Symbol('remote');
  let timer;
  const setStatus = value => { elements.status.textContent = value; };
  const render = () => {
    const values = [...annotations.values()].sort((left, right) => left.createdAt.localeCompare(right.createdAt));
    elements.list.replaceChildren(...values.map(value => {
      const item = window.document.createElement('li');
      item.textContent = value.text;
      const meta = window.document.createElement('div');
      meta.className = 'annotation-meta';
      meta.textContent = `${value.nodeId} · ${new Date(value.createdAt).toLocaleString()}`;
      item.append(meta);
      return item;
    }));
  };
  const sync = async () => {
    try {
      const response = await fetch(`/sessions/${encodeURIComponent(sessionId)}/annotations`);
      if (!response.ok) throw new Error('annotation retrieval failed');
      const { update } = await response.json();
      if (update) Y.applyUpdate(document, decode(update), remote);
      setStatus('已同步');
    } catch { setStatus('批注同步不可用'); }
  };
  const publish = async () => {
    try {
      const update = encode(Y.encodeStateAsUpdate(document));
      const response = await fetch(`/sessions/${encodeURIComponent(sessionId)}/annotations`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ update }) });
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
  sync(); setInterval(sync, 3000);
  return { document, annotations, sync };
};
