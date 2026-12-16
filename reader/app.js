const $ = selector => document.querySelector(selector);
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const storage = {
  get(key, fallback = null) { try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(key, value); } catch { /* private mode */ } },
  remove(key) { try { localStorage.removeItem(key); } catch { /* private mode */ } }
};

const paper = $('#paper');
const status = $('#status');
const viewNote = $('#view-note');
const anchor = $('#annotation-anchor');
const governance = $('#governance');
const viewCopy = {
  desktop: '桌面版：三栏协作结构——左侧目录与四层状态，中间保留原论文交互脚本，右侧实时批注、边缘快照与内容验证。',
  mobile: '移动版：应用式底栏切换目录 / 批注 / 工具；正文去掉脚本，交互图自动降级为内容层构建期快照。',
  assistive: '辅助版：无侧栏沉浸阅读，顶部工具条支持字号、高对比与朗读，图表说明贴近对应图片。',
  static: '静态版：归档结构给出 PDF、参数快照与内容包来源，右侧集中做哈希、锚点与 AST 验证。'
};
const viewLabels = { desktop: '桌面交互', mobile: '窄屏接力', assistive: '语义辅助', static: '静态归档' };
const viewLabel = value => viewLabels[value] || value;
const params = new URLSearchParams(location.search);
const requestedPaper = params.get('paper');
const requestedView = params.get('view');
const validView = value => ['desktop', 'mobile', 'assistive', 'static'].includes(value);
let currentView = validView(requestedView) ? requestedView : (storage.get('lp-view') || (matchMedia('(max-width: 600px)').matches ? 'mobile' : 'desktop'));
if (!validView(currentView)) currentView = 'desktop';
let sessionId = params.get('session') || storage.get('lp-session');
let paperId = requestedPaper || 'demo';
let paperVersion = '0.1.0';
let manifestData = null;
let paperTitle = '';
let section = 'sec:intro';
let sections = [];
let shotNode = null;
let shotValues = [];
let findQuery = '';
let findRanges = [];
let findIndex = 0;
let scrollLock = 0;
let boundDoc = null;
let pendingOffset = 0;
let lastSaved = '';
let lastPaperUrl = '';
let lastScrollSnapshot = '';
let eventSource = null;
let annotationClient = null;
let liveState = '未连接';
let lastCacheHeaders = { cache: '--', fallback: 'none', version: '' };
let verifying = false;
let speaking = false;
let swReady = false;
let a11yScale = Math.min(1.8, Math.max(0.85, Number(storage.get('lp-a11y-scale', '1')) || 1));
let a11yContrast = storage.get('lp-a11y-contrast') === '1';
const clientId = globalThis.crypto?.randomUUID?.() || `client-${Math.random().toString(36).slice(2)}`;
let clientName = storage.get('lp-client-name') || `读者-${clientId.slice(0, 4)}`;
let presenceClients = [];
let offlineFallback = false;
let annotationEntries = [];
let verifyCache = null;
let saveTimer;

const setStatus = text => { if (status) status.textContent = text; };
const paperDocument = () => paper.contentDocument;
const paperWindow = () => paper.contentWindow;

const updateSessionPill = () => {
  const pill = $('#pill-session');
  if (!pill) return;
  pill.textContent = sessionId ? `会话 ${sessionId.slice(0, 8)}` : '会话未建立';
  pill.dataset.state = sessionId ? 'ok' : 'warn';
};
const updateOfflinePill = () => {
  const pill = $('#pill-offline');
  if (!pill) return;
  if (navigator.onLine) {
    pill.hidden = true;
    pill.textContent = '离线模式';
  } else {
    pill.hidden = false;
    pill.textContent = offlineFallback ? '离线回退静态' : '离线模式';
  }
};
const updatePresenceUI = () => {
  const clients = presenceClients.length ? presenceClients : [{ clientId, name: clientName, view: currentView, section }];
  const others = clients.filter(item => item.clientId !== clientId);
  const pill = $('#pill-presence');
  if (pill) {
    pill.textContent = clients.length > 1 ? `在线 ${clients.length} 人 · 协作者 ${others.length}` : '在线 1 人';
    pill.dataset.state = clients.length > 1 ? 'ok' : '';
    pill.title = `${clients.map(item => `${item.name}${item.clientId === clientId ? '（我）' : ''} · ${viewLabel(item.view)}${item.section ? ` · ${item.section}` : ''}`).join('\n')}\n点击修改显示昵称`;
  }
  const list = $('#presence-list');
  if (list) list.textContent = `在线成员：${clients.map(item => `${item.name}${item.clientId === clientId ? '（我）' : ''}·${viewLabel(item.view)}`).join('，')}`;
  updateEdgeLayers();
};
const updateEdgeLayers = () => {
  const cachePill = $('#pill-cache');
  if (cachePill) {
    cachePill.textContent = `边缘 ${lastCacheHeaders.cache} · 回退 ${lastCacheHeaders.fallback}`;
    cachePill.dataset.state = lastCacheHeaders.fallback === 'static' ? 'warn' : 'ok';
  }
  const edge = $('#layer-edge');
  if (edge) edge.textContent = `缓存 ${lastCacheHeaders.cache} · 回退 ${lastCacheHeaders.fallback} · ${liveState} · 在线 ${Math.max(1, presenceClients.length)} 人`;
};
const setLiveState = (state, label) => {
  liveState = label;
  const pill = $('#pill-live');
  if (pill) { pill.textContent = label; pill.dataset.state = state; }
  updateEdgeLayers();
};
const updateLayerReader = () => {
  const layer = $('#layer-reader');
  if (!layer) return;
  const swLabel = navigator.serviceWorker?.controller ? '离线 shell 已接管' : (swReady ? '离线缓存就绪' : '离线注册中');
  const fallbackLabel = offlineFallback ? ' · 离线回退静态' : '';
  layer.textContent = `${currentView} 视图 · ${swLabel}${fallbackLabel}`;
};
const updateStageMeta = () => {
  const meta = $('#stage-meta');
  if (meta) meta.textContent = `${paperId}@${paperVersion} · ${currentView} 视图 · 当前节点 ${section}`;
};

const headingFor = node => {
  const doc = paperDocument();
  if (!doc || !node) return null;
  const bare = node.id.replace(/^sec:/, '');
  const byId = doc.getElementById(bare);
  if (byId && /^H\d$/.test(byId.tagName)) return byId;
  const label = node.label.trim().toLowerCase();
  return [...doc.querySelectorAll('h1,h2,h3')].find(heading => heading.textContent.trim().toLowerCase() === label) || null;
};
const paintOutline = () => {
  const outline = $('#outline');
  if (!outline) return;
  if (outline.childElementCount !== sections.length) {
    outline.replaceChildren(...sections.map(node => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.section = node.id;
      button.textContent = node.label;
      button.addEventListener('click', () => goToSection(node));
      return button;
    }));
  }
  outline.querySelectorAll('button').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.section === section)));
};
const showPaper = () => {
  anchor.textContent = section;
  governance.href = `/governance/?paper=${encodeURIComponent(paperId)}`;
  document.querySelectorAll('button[data-paper]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.paper === paperId)));
  paintOutline();
  const positionMeta = $('#position-meta');
  if (positionMeta) positionMeta.textContent = `当前节点：${section}`;
  updateStageMeta();
};
const currentOffset = () => {
  const win = paperWindow();
  const doc = paperDocument();
  const node = sections.find(item => item.id === section);
  const heading = headingFor(node);
  if (!win || !doc || !heading) return 0;
  const root = doc.scrollingElement || doc.documentElement;
  const scrollTop = root?.scrollTop || 0;
  const headingTop = heading.getBoundingClientRect().top + scrollTop;
  return Math.max(0, Math.round(scrollTop - headingTop));
};
const updateProgress = () => {
  const doc = paperDocument();
  const root = doc?.scrollingElement || doc?.documentElement;
  const bar = $('#progress-bar');
  const label = $('#progress-text');
  if (!root || !bar) return;
  const max = root.scrollHeight - root.clientHeight;
  const ratio = max > 0 ? Math.min(1, Math.max(0, root.scrollTop / max)) : 0;
  bar.style.transform = `scaleX(${ratio})`;
  if (label) label.textContent = `阅读进度 ${Math.round(ratio * 100)}%`;
};
const sectionFromScroll = () => {
  const win = paperWindow();
  if (!win) return null;
  const line = 96;
  let current = null;
  for (const node of sections) {
    const heading = headingFor(node);
    if (!heading) continue;
    if (heading.getBoundingClientRect().top <= line) current = node;
  }
  return current;
};
const onPaperScroll = () => {
  updateProgress();
  const quote = $('#quote');
  if (quote) quote.hidden = true;
  if (performance.now() < scrollLock) return;
  const current = sectionFromScroll();
  if (current && current.id !== section) { section = current.id; showPaper(); }
  const snapshot = `${section}:${currentOffset()}`;
  if (snapshot !== lastScrollSnapshot) { lastScrollSnapshot = snapshot; saveSoon(); }
};
const goToSection = node => {
  const doc = paperDocument();
  const bare = node.id.replace(/^sec:/, '');
  const heading = doc?.getElementById(bare) || [...(doc?.querySelectorAll('h1,h2,h3') || [])].find(item => item.textContent.trim().toLowerCase() === node.label.trim().toLowerCase());
  section = node.id;
  pendingOffset = 0;
  showPaper();
  if (currentView === 'mobile') setMobileTab('read');
  if (!heading) { open(currentView); return; }
  scrollLock = performance.now() + 900;
  heading.scrollIntoView({ behavior: 'smooth', block: 'start' });
  saveSoon();
};
const clearFind = () => {
  findQuery = '';
  findRanges = [];
  findIndex = 0;
  const win = paperWindow();
  win?.CSS?.highlights?.delete('lp-find');
  win?.CSS?.highlights?.delete('lp-find-active');
  const count = $('#find-count');
  if (count) count.textContent = '回车查找。Ctrl+F 也会打开这里。';
};
const paintFind = () => {
  const doc = paperDocument();
  const win = paperWindow();
  const count = $('#find-count');
  if (!doc || !win) return;
  win.CSS?.highlights?.delete('lp-find');
  win.CSS?.highlights?.delete('lp-find-active');
  if (!findRanges.length) { if (count) count.textContent = findQuery ? '没有匹配' : '回车查找。Ctrl+F 也会打开这里。'; return; }
  const range = findRanges[findIndex];
  if (win.CSS?.highlights && win.Highlight) {
    win.CSS.highlights.set('lp-find', new win.Highlight(...findRanges));
    win.CSS.highlights.set('lp-find-active', new win.Highlight(range));
  }
  if (count) count.textContent = `${findRanges.length} 处，当前第 ${findIndex + 1} 处`;
  scrollLock = performance.now() + 700;
  (range.startContainer.parentElement || doc.body).scrollIntoView({ behavior: 'smooth', block: 'center' });
};
const runFind = (query, step) => {
  const doc = paperDocument();
  if (!doc?.body) return;
  const nextQuery = query.trim();
  if (!nextQuery) { clearFind(); return; }
  if (nextQuery.toLowerCase() !== findQuery) {
    findQuery = nextQuery.toLowerCase();
    findRanges = [];
    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT, { acceptNode: node => node.parentElement?.closest('script,style') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    while (walker.nextNode()) {
      const value = walker.currentNode.nodeValue || '';
      const lower = value.toLowerCase();
      let from = 0;
      while (from < lower.length) {
        const at = lower.indexOf(findQuery, from);
        if (at < 0) break;
        const range = doc.createRange();
        range.setStart(walker.currentNode, at);
        range.setEnd(walker.currentNode, at + findQuery.length);
        findRanges.push(range);
        from = at + findQuery.length;
      }
    }
    findIndex = 0;
  } else if (findRanges.length) findIndex = (findIndex + step + findRanges.length) % findRanges.length;
  paintFind();
};
const showCite = (text, x, y) => {
  const card = $('#cite-card');
  $('#cite-card-text').textContent = text || '这篇引用没有本地条目。';
  const frame = paper.getBoundingClientRect();
  card.hidden = false;
  card.style.left = `${Math.max(12, Math.min(window.innerWidth - 360, frame.left + x))}px`;
  card.style.top = `${Math.max(12, frame.top + y + 14)}px`;
};
const openLightbox = image => {
  const lightbox = $('#lightbox');
  const target = $('#lightbox-image');
  target.src = image.currentSrc || image.src;
  target.alt = image.alt || '放大的图';
  lightbox.hidden = false;
};
const flash = element => {
  element.classList.add('lp-flash');
  setTimeout(() => element.classList.remove('lp-flash'), 1200);
};
const onPaperClick = event => {
  const doc = paperDocument();
  if (!doc) return;
  const annotationMark = event.target.closest?.('mark.lp-annotation-mark');
  if (annotationMark) {
    flash(annotationMark);
    setStatus(`协作批注：${annotationMark.dataset.annotationText || annotationMark.textContent || ''}`);
    const item = [...document.querySelectorAll('#annotation-list li')].find(row => row.dataset.annotationKey === annotationMark.dataset.annotationKey);
    item?.scrollIntoView({ block: 'nearest' });
    return;
  }
  const cite = event.target.closest?.('cite-ref') || event.target.closest?.('.cite-list')?.querySelector('cite-ref');
  const link = event.target.closest?.('a[href^="#"]');
  const cross = event.target.closest?.('cross-ref');
  if (cite || (link && (link.getAttribute('href') || '').startsWith('#ref'))) {
    event.preventDefault();
    const index = Number(cite?.getAttribute('index'));
    const href = link?.getAttribute('href');
    const item = (href && doc.querySelector(href)) || (index ? doc.querySelector(`ol.references li:nth-child(${index})`) : null);
    showCite(item?.innerText || cite?.getAttribute('key') || '', event.clientX, event.clientY);
    return;
  }
  if (cross?.getAttribute('xref')) {
    const xref = CSS.escape(cross.getAttribute('xref'));
    const type = cross.getAttribute('type');
    const target = type === 'fig' ? doc.querySelector(`figure#${xref}`) : type === 'eqn' ? doc.querySelector(`tex-equation#${xref}`) : doc.getElementById(cross.getAttribute('xref'));
    if (target) { event.preventDefault(); scrollLock = performance.now() + 700; target.scrollIntoView({ behavior: 'smooth', block: 'center' }); flash(target); }
    return;
  }
  if (link && !link.closest('.references')) {
    const target = doc.getElementById(decodeURIComponent((link.getAttribute('href') || '').slice(1)));
    if (target) { event.preventDefault(); scrollLock = performance.now() + 700; target.scrollIntoView({ behavior: 'smooth', block: 'center' }); flash(target); }
    return;
  }
  const image = event.target.closest?.('img');
  if (image && image.naturalWidth > 48) openLightbox(image);
};
const onSelect = () => {
  const doc = paperDocument();
  const quote = $('#quote');
  const selection = doc?.getSelection?.();
  const text = selection?.toString().replace(/\s+/g, ' ').trim() || '';
  if (!selection || selection.isCollapsed || text.length < 2 || text.length > 500) { quote.hidden = true; return; }
  const rect = selection.getRangeAt(0).getBoundingClientRect();
  const frame = paper.getBoundingClientRect();
  quote.hidden = false;
  quote.style.left = `${Math.max(8, Math.min(window.innerWidth - 130, frame.left + rect.left + 8))}px`;
  quote.style.top = `${Math.max(8, Math.min(window.innerHeight - 48, frame.top + rect.bottom + 8))}px`;
  quote.dataset.quote = text;
};
const closeFloaters = () => {
  ['#quote', '#lightbox', '#cite-card'].forEach(selector => { const element = $(selector); if (element) element.hidden = true; });
};
const navigateToNode = nodeId => {
  const doc = paperDocument();
  if (!doc) return;
  if (sections.some(node => node.id === nodeId)) {
    const target = sections.find(node => node.id === nodeId);
    goToSection(target);
    return;
  }
  let element = null;
  if (nodeId.startsWith('fig:') || nodeId.startsWith('eqn:')) element = doc.getElementById(nodeId.slice(4));
  if (!element) element = doc.querySelector(`[id="${CSS.escape(nodeId)}"]`);
  if (!element) { setStatus(`未找到节点 ${nodeId}`); return; }
  scrollLock = performance.now() + 800;
  element.scrollIntoView({ behavior: 'smooth', block: 'center' });
  flash(element);
};

const escapeRegExp = value => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const annotationAnchor = text => {
  const raw = String(text || '');
  const quoted = /「([^」]{2,500})」/.exec(raw);
  const cleaned = (quoted ? quoted[1] : raw).replace(/[「」]/g, '').trim();
  if (cleaned.length < 2 || cleaned.length > 500) return null;
  return { text: cleaned, source: cleaned.split(/\s+/).map(escapeRegExp).join('\\s+') };
};
const applyAnnotationHighlights = entries => {
  const doc = paperDocument();
  if (!doc?.body) return;
  doc.querySelectorAll('mark.lp-annotation-mark').forEach(mark => {
    const parent = mark.parentNode;
    if (!parent) return;
    parent.replaceChild(doc.createTextNode(mark.textContent || ''), mark);
    parent.normalize();
  });
  const patterns = (entries || []).map(entry => {
    const anchor = annotationAnchor(entry.text);
    return anchor ? { key: entry.key, text: anchor.text, source: anchor.source } : null;
  }).filter(Boolean);
  if (!patterns.length) return;
  for (const entry of patterns) {
    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT, {
      acceptNode: node => {
        const parent = node.parentElement;
        if (!parent || parent.closest('script,style,noscript,textarea,input,select,mark.lp-annotation-mark')) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    const targets = [];
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const value = node.nodeValue || '';
      if (!value.trim()) continue;
      const regex = new RegExp(entry.source, 'gi');
      const matches = [];
      let match;
      while ((match = regex.exec(value))) {
        if (match[0]) matches.push({ at: match.index, length: match[0].length });
        if (!match[0]) regex.lastIndex += 1;
      }
      if (matches.length) targets.push({ node, matches });
    }
    for (const { node, matches } of targets) {
      for (const { at, length } of matches.sort((left, right) => right.at - left.at)) {
        try {
          const range = doc.createRange();
          range.setStart(node, at);
          range.setEnd(node, at + length);
          const mark = doc.createElement('mark');
          mark.className = 'lp-annotation-mark';
          mark.dataset.annotationKey = entry.key;
          mark.dataset.annotationText = entry.text;
          mark.title = `协作批注：${entry.text}`;
          mark.setAttribute('role', 'mark');
          range.surroundContents(mark);
        } catch { /* the node was split by an earlier annotation */ }
      }
    }
  }
};
const downloadFile = (name, type, content) => {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
const exportAnnotations = format => {
  if (!annotationEntries.length) { setStatus('暂无可导出的批注'); return; }
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  if (format === 'md') {
    const lines = [
      '# 协作批注导出', '',
      `- 论文：${paperId}@${paperVersion}`,
      `- 会话：${sessionId || '未建立'}`,
      `- 导出时间：${new Date().toLocaleString()}`,
      `- 批注数：${annotationEntries.length}`, '',
      ...annotationEntries.flatMap((item, index) => [`## ${index + 1}. ${item.nodeId}`, '', String(item.text || ''), '', `> 创建时间：${new Date(item.createdAt).toLocaleString()}`, ''])
    ];
    downloadFile(`annotations-${paperId}-${stamp}.md`, 'text/markdown;charset=utf-8', lines.join('\n'));
  } else {
    const payload = {
      schemaVersion: '1.0.0', paperId, paperVersion, sessionId,
      exportedAt: new Date().toISOString(),
      annotations: annotationEntries.map(({ nodeId, text, createdAt }) => ({ nodeId, text, createdAt }))
    };
    downloadFile(`annotations-${paperId}-${stamp}.json`, 'application/json;charset=utf-8', JSON.stringify(payload, null, 2));
  }
  setStatus(`已导出 ${annotationEntries.length} 条批注（${format.toUpperCase()}）`);
};

const applyAssistiveSettings = () => {
  const scaleVal = $('#a11y-scale-val');
  if (scaleVal) scaleVal.textContent = `${Math.round(a11yScale * 100)}%`;
  const contrastBtn = $('#a11y-contrast');
  if (contrastBtn) contrastBtn.setAttribute('aria-pressed', String(a11yContrast));
  const doc = paperDocument();
  if (!doc?.documentElement) return;
  doc.documentElement.style.setProperty('--lp-font-scale', String(a11yScale));
  doc.body?.classList.toggle('lp-contrast', a11yContrast);
};
const setA11yStatus = text => { const node = $('#a11y-status'); if (node) node.textContent = text; };
const updateSpeakButton = () => {
  const button = $('#a11y-speak');
  if (!button) return;
  button.textContent = speaking ? '停止朗读' : '朗读本节';
  button.setAttribute('aria-pressed', String(speaking));
};
const stopSpeaking = () => {
  if (window.speechSynthesis) window.speechSynthesis.cancel();
  if (speaking) { speaking = false; updateSpeakButton(); setA11yStatus('已停止'); }
};
const toggleSpeak = () => {
  const synth = window.speechSynthesis;
  if (!synth || typeof SpeechSynthesisUtterance === 'undefined') { setA11yStatus('当前浏览器不支持朗读'); return; }
  if (speaking) { stopSpeaking(); return; }
  const doc = paperDocument();
  const node = sections.find(item => item.id === section) || sections[0];
  const heading = headingFor(node);
  if (!doc || !heading) { setA11yStatus('未找到当前章节'); return; }
  const parts = [heading.textContent || ''];
  let element = heading.nextElementSibling;
  while (element && !/^H[12]$/.test(element.tagName)) {
    const text = (element.innerText || element.textContent || '').replace(/\s+/g, ' ').trim();
    if (text) parts.push(text);
    element = element.nextElementSibling;
  }
  const text = parts.join('。').replace(/。+/g, '。').trim();
  if (!text) { setA11yStatus('本节没有可朗读文本'); return; }
  try {
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = /[\u4e00-\u9fff]/.test(text) ? 'zh-CN' : 'en-US';
    utterance.onend = () => { speaking = false; updateSpeakButton(); setA11yStatus('朗读完成'); };
    utterance.onerror = () => { speaking = false; updateSpeakButton(); setA11yStatus('朗读不可用'); };
    speaking = true;
    updateSpeakButton();
    setA11yStatus('正在朗读本节…');
    synth.speak(utterance);
  } catch {
    speaking = false;
    updateSpeakButton();
    setA11yStatus('朗读不可用');
  }
};

const bindDocument = () => {
  const doc = paperDocument();
  const win = paperWindow();
  if (!doc?.body || !win || doc === boundDoc) return;
  boundDoc = doc;
  clearFind();
  if (!doc.getElementById('lp-reader-style')) {
    const style = doc.createElement('style');
    style.id = 'lp-reader-style';
    style.textContent = '::highlight(lp-find){background-color:#ffe08a}::highlight(lp-find-active){background-color:#e8a317;color:#1a1408}mark.lp-annotation-mark{background:#ffe8a3;border-bottom:2px solid #b97c00;color:inherit;padding:0 .04em;border-radius:2px;cursor:pointer}mark.lp-annotation-mark:hover{background:#ffd66b}.lp-flash{outline:3px solid #e8a317;outline-offset:4px;transition:outline-color .2s}';
    doc.head?.append(style);
  }
  win.addEventListener('scroll', onPaperScroll, { passive: true });
  doc.addEventListener('selectionchange', onSelect);
  doc.addEventListener('click', onPaperClick);
  win.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') { event.preventDefault(); $('#find-text').focus(); }
    if (event.key === 'Escape') closeFloaters();
  });
  const heading = headingFor(sections.find(node => node.id === section));
  if (heading) {
    scrollLock = performance.now() + 700;
    heading.scrollIntoView({ block: 'start' });
    if (pendingOffset > 0) {
      try {
        const root = doc.scrollingElement || doc.documentElement;
        const top = heading.getBoundingClientRect().top + (root?.scrollTop || 0) + pendingOffset;
        win.scrollTo(0, Math.max(0, top - 8));
      } catch { /* offset restore is best effort */ }
    }
  }
  pendingOffset = 0;
  applyAssistiveSettings();
  applyAnnotationHighlights(annotationEntries);
  updateProgress();
  updateStageMeta();
};

const setMobileTab = tab => {
  document.body.dataset.mobileTab = tab;
  document.querySelectorAll('button[data-mobile-tab]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.mobileTab === tab)));
};
const updateLayerVerify = (state, text) => {
  const pill = $('#pill-verify');
  if (pill) { pill.textContent = text; pill.dataset.state = state; }
  const layer = $('#layer-governance');
  if (layer) layer.textContent = text;
};

const baselineSummary = baseline => {
  if (!baseline) return '无基线';
  if (baseline.status === 'established') return '已自动建立首个基线';
  if (baseline.status === 'match') return '与基线一致';
  if (baseline.status === 'changed') {
    const parts = [];
    if (baseline.sourceHashChanged) parts.push('源稿哈希变化');
    for (const [label, group] of [['产物', baseline.artifacts], ['节点', baseline.nodes]]) {
      for (const status of ['added', 'changed', 'removed']) {
        for (const name of group?.[status] || []) parts.push(`${label}${status === 'added' ? '新增' : status === 'removed' ? '删除' : '变更'} ${name}`);
      }
    }
    return `相对基线变化 ${baseline.changedCount} 项：${parts.slice(0, 6).join('；')}${parts.length > 6 ? '…' : ''}`;
  }
  return '基线缺失';
};
const renderVerifyFacts = report => {
  const facts = $('#verify-facts');
  if (!facts) return;
  const signature = report.signature || {};
  const runtime = report.runtime || {};
  const vendor = report.vendorMirror || {};
  const baseline = report.baseline || {};
  const rows = [
    ['内容指纹', `${String(report.fingerprint || '').slice(0, 16)}…`],
    ['签名', `${signature.algorithm || '--'} · ${signature.valid ? '有效' : '无效'} · ${signature.keyId || ''}`],
    ['浏览器运行时', `${runtime.name || 'runtime'}@${runtime.version || '--'} · ${runtime.passed ? '哈希一致' : '异常'}`],
    ['离线依赖镜像', `${vendor.fileCount || 0} 个文件 · ${vendor.passed ? '哈希一致' : '异常'}`],
    ['治理基线', baseline.status === 'established' ? '首次建立' : baseline.status === 'match' ? '与基线一致' : baseline.status === 'changed' ? `变更 ${baseline.changedCount || 0} 项` : '缺失']
  ];
  facts.innerHTML = rows.map(([key, value]) => `<dt>${esc(key)}</dt><dd>${esc(value)}</dd>`).join('');
};
const applyVerifyReport = (report, cached = false) => {
  verifyCache = report;
  const baseline = report.baseline || {};
  const baselineLabel = baseline.status === 'established' ? '治理通过 · 基线已建立' : baseline.status === 'changed' ? `治理通过 · 基线变更 ${baseline.changedCount || 0}` : report.passed ? '治理通过 · 基线一致' : `治理失败 ${report.failures?.length || 0}`;
  if (report.passed) updateLayerVerify(baseline.status === 'changed' ? 'warn' : 'ok', cached ? `${baselineLabel}（缓存）` : baselineLabel);
  else updateLayerVerify('bad', baselineLabel);
  const result = $('#verify-result');
  if (result) {
    const summary = `${report.checkedArtifacts} 个产物哈希（含 bundleJs）、${report.checkedNodes} 个节点锚点与 AST、运行时 ${report.runtime?.name || 'runtime'}@${report.runtime?.version || '--'}、离线依赖 ${report.vendorMirror?.fileCount || 0} 文件`;
    const baseText = baselineSummary(baseline);
    result.textContent = report.passed
      ? `${cached ? '上次验证通过' : '已通过'}：${summary}；签名${report.signature?.valid ? '有效' : '无效'}；${baseText}（${new Date(report.checkedAt).toLocaleTimeString()}）。`
      : `失败：${(report.failures || []).join('；')}`;
  }
  renderVerifyFacts(report);
};
const runVerify = async () => {
  if (verifying) return;
  verifying = true;
  const button = $('#verify-btn');
  if (button) { button.disabled = true; button.dataset.busy = 'true'; }
  const result = $('#verify-result');
  updateLayerVerify('warn', '治理验证中…');
  if (result) result.textContent = '正在核对产物哈希、运行时、离线依赖、HTML 锚点、AST 与治理基线…';
  try {
    const response = await fetch(`/papers/${encodeURIComponent(paperId)}/verify`);
    if (!response.ok) throw new Error('verify failed');
    const report = await response.json();
    storage.set(`lp-verify-${paperId}`, JSON.stringify(report));
    applyVerifyReport(report);
  } catch {
    let cached = null;
    try { cached = JSON.parse(storage.get(`lp-verify-${paperId}`, 'null')); } catch { cached = null; }
    if (cached) applyVerifyReport(cached, true);
    else { updateLayerVerify('bad', '治理不可用'); if (result) result.textContent = '验证接口不可用（离线时仍可阅读缓存内容）'; }
  } finally {
    verifying = false;
    if (button) { button.disabled = false; button.dataset.busy = 'false'; }
  }
};
const setBaseline = async () => {
  const button = $('#baseline-panel-btn');
  if (button) button.disabled = true;
  try {
    const response = await fetch(`/papers/${encodeURIComponent(paperId)}/baseline`, { method: 'POST' });
    if (!response.ok) throw new Error('baseline failed');
    setStatus('已将当前内容指纹记录为治理基线');
    await runVerify();
  } catch {
    setStatus('离线或接口不可用，无法更新基线');
  } finally {
    if (button) button.disabled = false;
  }
};

const showSnapshot = async (n, button) => {
  const chips = $('#edge-chips');
  chips.querySelectorAll('button').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
  const edgeCache = $('#edge-cache');
  const response = await fetch(`/papers/${encodeURIComponent(paperId)}/nodes/${encodeURIComponent(shotNode.id)}/render?format=png&params=${encodeURIComponent(JSON.stringify({ n: Number(n) }))}`);
  if (!response.ok) { if (edgeCache) edgeCache.textContent = '边缘快照不可用'; return; }
  const image = $('#edge-image');
  if (image.src.startsWith('blob:')) URL.revokeObjectURL(image.src);
  image.src = URL.createObjectURL(await response.blob());
  image.alt = `n = ${n} 的构建期快照`;
  if (edgeCache) edgeCache.textContent = `n = ${n} · 边缘缓存 ${response.headers.get('x-lp-cache') || '--'} · 回退 ${response.headers.get('x-lp-fallback') || 'static'}`;
};
const setupSnapshots = () => {
  const panel = $('#edge-shot');
  shotValues = (shotNode?.outputs.static || []).map(file => /curve-n(\d+)/.exec(file)?.[1]).filter(Boolean);
  if (!shotValues.length) { panel.hidden = true; return; }
  panel.hidden = false;
  const chips = $('#edge-chips');
  chips.replaceChildren(...shotValues.map((n, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = `n = ${n}`;
    button.addEventListener('click', () => showSnapshot(n, button).catch(() => { const edgeCache = $('#edge-cache'); if (edgeCache) edgeCache.textContent = '边缘快照不可用'; }));
    if (index === 0) showSnapshot(n, button).catch(() => { const edgeCache = $('#edge-cache'); if (edgeCache) edgeCache.textContent = '边缘快照不可用'; });
    return button;
  }));
};

const renderPaperFacts = () => {
  const facts = $('#paper-facts');
  if (!facts || !manifestData) return;
  const artifacts = manifestData.artifacts || {};
  const staticCount = new Set((manifestData.nodes || []).flatMap(node => node.outputs?.static || [])).size;
  const rows = [
    ['论文', `${manifestData.paperId} @ ${manifestData.version}`],
    ['节点', `${manifestData.nodes?.length || 0} 个 · 静态输出 ${staticCount}`],
    ['产物', `${Object.keys(artifacts).length} 个（${Object.keys(artifacts).join(' / ')}）`],
    ['构建时间', String(manifestData.builtAt || '').replace('T', ' ').replace(/\.\d+Z$/, ' UTC')],
    ['上游提交', String(manifestData.upstreamCommit || '').slice(0, 12)],
    ['源稿哈希', `${String(manifestData.sourceHash || '').slice(0, 16)}…`]
  ];
  facts.innerHTML = rows.map(([key, value]) => `<dt>${esc(key)}</dt><dd>${esc(value)}</dd>`).join('');
  const pdfLink = $('#pdf-link');
  if (pdfLink && artifacts.pdf?.path) pdfLink.href = `/papers/${encodeURIComponent(paperId)}/assets/${String(artifacts.pdf.path).split('/').map(encodeURIComponent).join('/')}`;
};

const loadPaper = async () => {
  const response = await fetch(`/papers/${encodeURIComponent(paperId)}/manifest`);
  if (!response.ok) throw new Error('manifest missing');
  manifestData = await response.json();
  paperVersion = manifestData.version || '0.1.0';
  sections = manifestData.nodes.filter(node => node.type === 'section');
  shotNode = manifestData.nodes.find(node => (node.outputs.static || []).some(file => /curve-n\d+/.test(file))) || null;
  section = sections[0]?.id || section;
  paperTitle = manifestData.title || (paperId === 'demo' ? 'Living Papers Plus Demo' : paperId);
  document.title = `${paperTitle} · Living Papers Plus`;
  const titleNode = $('#paper-title');
  if (titleNode) titleNode.textContent = paperTitle;
  paper.title = paperTitle;
  renderPaperFacts();
  const layerContent = $('#layer-content');
  if (layerContent) layerContent.textContent = `${paperId}@${paperVersion} · ${manifestData.nodes.length} 节点 · schema ${manifestData.schemaVersion || '1.0.0'}`;
  showPaper();
  setupSnapshots();
};

const sessionPayload = () => ({ paperId,
  paperVersion,
  position: { nodeId: section, offset: currentOffset() },
  variables: { view: currentView, clientId, clientName },
  annotations: [],
  device: navigator.userAgent.slice(0, 120) || 'reader'
});
const save = async (force = false) => {
  if (!paperId || !manifestData) return;
  const payload = sessionPayload();
  const serialized = JSON.stringify(payload);
  if (!force && sessionId && serialized === lastSaved) return;
  if (!sessionId) {
    const response = await fetch('/sessions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: serialized });
    if (!response.ok) throw new Error('session creation failed');
    const created = await response.json();
    sessionId = created.sessionId;
    lastSaved = serialized;
    storage.set('lp-session', sessionId);
    updateSessionPill();
    connectEvents();
    return;
  }
  const response = await fetch(`/sessions/${encodeURIComponent(sessionId)}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: serialized });
  if (!response.ok) throw new Error('session update failed');
  lastSaved = serialized;
};
const saveSoon = () => {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { save().catch(() => { setStatus('会话同步不可用，正在使用本地缓存'); }); }, 300);
};
const applyRemoteScroll = offset => {
  const win = paperWindow();
  const doc = paperDocument();
  const node = sections.find(item => item.id === section);
  const heading = headingFor(node);
  if (!win || !doc || !heading) { pendingOffset = offset; return; }
  const root = doc.scrollingElement || doc.documentElement;
  const headingTop = heading.getBoundingClientRect().top + (root?.scrollTop || 0);
  const top = Math.max(0, headingTop + Math.max(0, offset));
  scrollLock = performance.now() + 900;
  lastScrollSnapshot = `${section}:${offset}`;
  try { win.scrollTo(0, top); } catch { /* ignore scroll failure */ }
  updateProgress();
};
const applyRemoteSession = saved => {
  if (!saved || saved.sessionId !== sessionId || saved.variables?.clientId === clientId || saved.paperId !== paperId) return;
  const remoteView = saved.variables?.view;
  const remoteSection = saved.position?.nodeId;
  const remoteOffset = Number.isFinite(saved.position?.offset) ? Math.max(0, saved.position.offset) : 0;
  let layoutChanged = false;
  if (validView(remoteView) && remoteView !== currentView) { currentView = remoteView; layoutChanged = true; }
  if (remoteSection && remoteSection !== section && sections.some(node => node.id === remoteSection)) { section = remoteSection; layoutChanged = true; }
  if (layoutChanged) {
    pendingOffset = remoteOffset;
    showPaper();
    open(currentView, { skipSave: true });
    setStatus('已同步协作者的视图与阅读位置');
    return;
  }
  if (boundDoc && Math.abs(remoteOffset - currentOffset()) > 8) {
    applyRemoteScroll(remoteOffset);
    setStatus('已同步协作者的滚动位置');
  }
};
const connectEvents = (force = false) => {
  if (!sessionId || typeof EventSource === 'undefined') return;
  if (!force && eventSource && eventSource.__sessionId === sessionId) return;
  if (eventSource) eventSource.close();
  const eventUrl = new URL(`/sessions/${encodeURIComponent(sessionId)}/events`, location.origin);
  eventUrl.searchParams.set('clientId', clientId);
  eventUrl.searchParams.set('name', clientName);
  eventUrl.searchParams.set('device', String(navigator.userAgentData?.platform || navigator.platform || 'Web').slice(0, 40));
  eventUrl.searchParams.set('view', currentView);
  eventUrl.searchParams.set('section', section);
  const source = new EventSource(`${eventUrl.pathname}${eventUrl.search}`);
  source.__sessionId = sessionId;
  eventSource = source;
  setLiveState('warn', '实时连接中…');
  source.onopen = () => setLiveState('ok', '实时已连接');
  source.onerror = () => { setLiveState('warn', '实时重连中'); presenceClients = []; updatePresenceUI(); };
  source.addEventListener('ready', event => {
    setLiveState('ok', '实时已连接');
    try {
      const data = JSON.parse(event.data);
      if (Array.isArray(data.clients)) { presenceClients = data.clients; updatePresenceUI(); }
    } catch { /* ignore malformed event */ }
  });
  source.addEventListener('presence', event => {
    try {
      const data = JSON.parse(event.data);
      if (data.sessionId !== sessionId || !Array.isArray(data.clients)) return;
      const previous = presenceClients.length;
      presenceClients = data.clients;
      updatePresenceUI();
      if (previous !== presenceClients.length) setStatus(`在线 ${presenceClients.length} 人：${presenceClients.map(item => item.name).join('、')}`);
    } catch { /* ignore malformed event */ }
  });
  source.addEventListener('session', event => { try { applyRemoteSession(JSON.parse(event.data)); } catch { /* ignore malformed event */ } });
  source.addEventListener('annotations', () => { annotationClient?.sync?.(); });
};

const probeEdge = async () => {
  if (!lastPaperUrl || !navigator.onLine) return;
  try {
    const response = await fetch(lastPaperUrl, { cache: 'no-store' });
    if (!response.ok) return;
    lastCacheHeaders = {
      cache: response.headers.get('x-lp-cache') || '--',
      fallback: response.headers.get('x-lp-fallback') || 'none',
      version: response.headers.get('x-lp-content-version') || ''
    };
    updateEdgeLayers();
  } catch { /* offline: keep cached headers */ }
};

let openToken = 0;
const OFFLINE_CACHE = 'living-papers-plus-v21';
const cacheHasUrl = async url => {
  if (!('caches' in window)) return false;
  try {
    const cache = await caches.open(OFFLINE_CACHE);
    return Boolean(await cache.match(url));
  } catch { return false; }
};
const applyOfflineFallbackNotice = () => {
  const bannerEl = $('#fallback-banner');
  if (bannerEl) {
    bannerEl.hidden = !offlineFallback;
    if (offlineFallback) {
      const detail = $('#fallback-detail');
      if (detail) detail.textContent = `当前离线或缓存中没有「${viewLabel(currentView)}」视图，已自动回退为静态归档（构建期快照与 PDF）。联网后点击重试即可恢复。`;
    }
  }
  updateOfflinePill();
  updateLayerReader();
  updateEdgeLayers();
};
const open = (view, options = {}) => {
  const token = ++openToken;
  currentView = view;
  offlineFallback = false;
  const bannerEl = $('#fallback-banner');
  if (bannerEl) bannerEl.hidden = true;
  storage.set('lp-view', view);
  document.body.dataset.view = view;
  if (view !== 'assistive') stopSpeaking();
  if (view === 'mobile') setMobileTab('read');
  document.querySelectorAll('button[data-view]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.view === view)));
  if (viewNote) viewNote.textContent = viewCopy[view] || '';
  updateOfflinePill();
  updateLayerReader();
  updateStageMeta();
  updatePresenceUI();
  paper.title = `${paperTitle} · ${view}`;
  const requestedUrl = `/papers/${encodeURIComponent(paperId)}/sections/${encodeURIComponent(section)}?view=${encodeURIComponent(view)}`;
  lastCacheHeaders = { cache: '--', fallback: view === 'static' ? 'static' : 'none', version: '' };
  lastScrollSnapshot = '';
  updateEdgeLayers();
  setStatus(`${paperTitle} · ${view} 视图`);
  if (!options.skipSave) save().catch(() => { setStatus('会话同步不可用，正在使用本地缓存'); });
  if (navigator.onLine || view === 'static') {
    lastPaperUrl = requestedUrl;
    paper.src = requestedUrl;
    return;
  }
  (async () => {
    const exactCached = await cacheHasUrl(requestedUrl);
    if (token !== openToken) return;
    if (exactCached) { lastPaperUrl = requestedUrl; paper.src = requestedUrl; return; }
    const staticUrl = `/papers/${encodeURIComponent(paperId)}/sections/${encodeURIComponent(section)}?view=static`;
    const staticCached = await cacheHasUrl(staticUrl);
    if (token !== openToken) return;
    offlineFallback = staticCached;
    applyOfflineFallbackNotice();
    lastPaperUrl = offlineFallback ? staticUrl : requestedUrl;
    paper.src = lastPaperUrl;
    if (offlineFallback) setStatus(`离线回退：${viewLabel(view)}视图 → 静态归档`);
  })();
};

const openHandoff = async () => {
  try {
    await save(true);
    if (!sessionId) throw new Error('no session');
    const response = await fetch(`/sessions/${encodeURIComponent(sessionId)}/handoff`);
    if (!response.ok) throw new Error('handoff unavailable');
    const { target, page, svg } = await response.json();
    const holder = $('#handoff-svg');
    holder.innerHTML = svg;
    const link = $('#handoff-link');
    link.href = target;
    link.textContent = target;
    const pageLink = $('#handoff-page-link');
    pageLink.href = page || `/handoff/${encodeURIComponent(sessionId)}`;
    const modal = $('#handoff-modal');
    modal.hidden = false;
    $('#handoff-close').focus();
  } catch { setStatus('无法创建接力链接'); }
};
const closeHandoff = () => { const modal = $('#handoff-modal'); if (modal) modal.hidden = true; };

const initAnnotations = async () => {
  const { createAnnotationClient } = await import('/reader/annotation-client.js');
  annotationClient = createAnnotationClient({
    sessionId: () => sessionId,
    nodeId: () => section,
    elements: {
      input: $('#annotation-text'), add: $('#annotation-add'), list: $('#annotation-list'),
      status: $('#annotation-status'), filter: $('#only-section'), count: $('#annotation-count')
    },
    onNavigate: navigateToNode,
    onCount: (shown, total) => {
      const count = $('#annotation-count');
      if (count) count.textContent = shown === total ? String(total) : `${shown}/${total}`;
    },
    onEntries: entries => {
      annotationEntries = entries;
      applyAnnotationHighlights(entries);
    }
  });
};

document.querySelectorAll('button[data-view]').forEach(button => button.addEventListener('click', () => {
  if (button.dataset.view === currentView) return;
  open(button.dataset.view);
}));
document.querySelectorAll('button[data-paper]').forEach(button => button.addEventListener('click', () => { location.href = `/?paper=${encodeURIComponent(button.dataset.paper)}`; }));
document.querySelectorAll('button[data-mobile-tab]').forEach(button => button.addEventListener('click', () => setMobileTab(button.dataset.mobileTab)));
paper.addEventListener('load', () => {
  const renderedView = paperDocument()?.querySelector('meta[name="lp-view"]')?.content || '';
  offlineFallback = currentView !== 'static' && renderedView === 'static';
  applyOfflineFallbackNotice();
  setStatus(offlineFallback ? `离线回退：${viewLabel(currentView)}视图 → 静态归档` : `${paperTitle} · ${currentView} 视图已加载`);
  bindDocument();
  probeEdge();
});
$('#fallback-retry').addEventListener('click', () => {
  if (!navigator.onLine) { setStatus('当前仍离线：继续显示静态归档'); return; }
  setStatus(`正在重试加载${viewLabel(currentView)}视图…`);
  open(currentView, { skipSave: true });
});
$('#pill-presence').addEventListener('click', () => {
  const next = window.prompt('显示昵称（协作在线列表与其他设备可见）', clientName);
  if (!next || !next.trim()) return;
  clientName = next.trim().slice(0, 32);
  storage.set('lp-client-name', clientName);
  updatePresenceUI();
  save(true).catch(() => {});
  connectEvents(true);
});
$('#annotation-export-json').addEventListener('click', () => exportAnnotations('json'));
$('#annotation-export-md').addEventListener('click', () => exportAnnotations('md'));
$('#baseline-panel-btn').addEventListener('click', setBaseline);
$('#find').addEventListener('submit', event => { event.preventDefault(); runFind($('#find-text').value, 1); });
$('#find-prev').addEventListener('click', () => runFind($('#find-text').value, -1));
$('#quote').addEventListener('click', () => {
  const input = $('#annotation-text');
  const quoted = `「${$('#quote').dataset.quote || ''}」`;
  input.value = input.value.trim() ? `${input.value.trim()}\n${quoted}\n` : `${quoted}\n`;
  input.focus();
  $('#quote').hidden = true;
});
$('#cite-card-close').addEventListener('click', () => { $('#cite-card').hidden = true; });
$('#lightbox').addEventListener('click', event => { if (event.target.id === 'lightbox' || event.target.id === 'lightbox-close') $('#lightbox').hidden = true; });
$('#edge-image').addEventListener('click', () => { const image = $('#edge-image'); if (image.naturalWidth > 48) openLightbox(image); });
$('#edge-locate').addEventListener('click', () => { if (shotNode) navigateToNode(shotNode.id); });
$('#handoff').addEventListener('click', openHandoff);
$('#handoff-close').addEventListener('click', closeHandoff);
$('#handoff-modal').addEventListener('click', event => { if (event.target.id === 'handoff-modal') closeHandoff(); });
$('#handoff-copy').addEventListener('click', async () => {
  const text = $('#handoff-link').textContent;
  try { await navigator.clipboard.writeText(text); setStatus('会话链接已复制'); }
  catch { setStatus('请手动复制会话链接'); }
});
$('#verify-btn').addEventListener('click', runVerify);
$('#verify-panel-btn').addEventListener('click', runVerify);
$('#a11y-font-dec').addEventListener('click', () => {
  a11yScale = Math.max(0.85, Number((a11yScale - 0.1).toFixed(2)));
  storage.set('lp-a11y-scale', String(a11yScale));
  applyAssistiveSettings();
  setA11yStatus(`字号 ${Math.round(a11yScale * 100)}%`);
});
$('#a11y-font-inc').addEventListener('click', () => {
  a11yScale = Math.min(1.8, Number((a11yScale + 0.1).toFixed(2)));
  storage.set('lp-a11y-scale', String(a11yScale));
  applyAssistiveSettings();
  setA11yStatus(`字号 ${Math.round(a11yScale * 100)}%`);
});
$('#a11y-contrast').addEventListener('click', () => {
  a11yContrast = !a11yContrast;
  storage.set('lp-a11y-contrast', a11yContrast ? '1' : '0');
  applyAssistiveSettings();
  setA11yStatus(a11yContrast ? '已开启高对比' : '已恢复默认配色');
});
$('#a11y-speak').addEventListener('click', toggleSpeak);
window.addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') { event.preventDefault(); $('#find-text').focus(); }
  if (event.key === 'Escape') { closeFloaters(); closeHandoff(); }
  if (event.altKey && ['1', '2', '3', '4'].includes(event.key)) {
    event.preventDefault();
    open(['desktop', 'mobile', 'assistive', 'static'][Number(event.key) - 1]);
  }
});
window.addEventListener('online', () => {
  updateOfflinePill();
  setStatus(offlineFallback ? '网络已恢复，点击「重试当前视图」恢复交互阅读' : '网络已恢复');
  save().catch(() => {});
  if (eventSource && eventSource.readyState === EventSource.CLOSED && sessionId) connectEvents(true);
});
window.addEventListener('offline', () => { updateOfflinePill(); updateLayerReader(); setStatus('离线模式：桌面视图与静态归档可直接从本地缓存读取'); });
window.addEventListener('beforeunload', () => { eventSource?.close(); });
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/reader/service-worker.js?v=21', { scope: '/' })
    .then(() => navigator.serviceWorker.ready)
    .then(() => { swReady = true; updateLayerReader(); })
    .catch(() => { setStatus('离线缓存不可用'); });
  navigator.serviceWorker.addEventListener?.('controllerchange', updateLayerReader);
}
setInterval(() => { if (navigator.onLine) save().catch(() => {}); }, 8000);
updateOfflinePill();
updatePresenceUI();

const boot = async () => {
  let saved = null;
  if (sessionId) {
    let keepSession = false;
    try {
      const response = await fetch(`/sessions/${encodeURIComponent(sessionId)}`);
      saved = response.ok ? await response.json() : null;
    } catch { saved = null; keepSession = !navigator.onLine; }
    if (!saved && !keepSession) { sessionId = null; storage.remove('lp-session'); }
  }
  if (requestedPaper) {
    paperId = requestedPaper;
    if (saved && saved.paperId !== requestedPaper) { sessionId = null; storage.remove('lp-session'); saved = null; }
  } else if (saved?.paperId) paperId = saved.paperId;
  if (saved?.variables?.view && validView(saved.variables.view)) currentView = saved.variables.view;
  try { await loadPaper(); } catch { setStatus('论文内容包不可用'); return; }
  if (saved?.position?.nodeId && sections.some(node => node.id === saved.position.nodeId)) section = saved.position.nodeId;
  pendingOffset = saved?.position?.offset || 0;
  showPaper();
  updateSessionPill();
  try { await save(true); } catch { setStatus('会话同步不可用，正在使用本地缓存'); }
  updateSessionPill();
  open(currentView, { skipSave: true });
  await initAnnotations();
  connectEvents();
  try {
    const cachedVerify = JSON.parse(storage.get(`lp-verify-${paperId}`, 'null'));
    if (cachedVerify) applyVerifyReport(cachedVerify, true);
  } catch { /* ignore an invalid cached verification */ }
  runVerify();
};
boot().catch(() => { setStatus('阅读器初始化失败'); });
