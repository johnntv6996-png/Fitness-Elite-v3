// dev-panel/dev-panel.js
// Панель разработчика для Fitness Elite.
// Грузится ОТДЕЛЬНО от приложения (свой blob URL), чтобы не зависеть от его состояния.
// Функционал: файловое дерево, редактор CodeMirror 6, save (cache+FS), commit/push.
//
// API загрузчика (window.__FE):
//   listAppFiles() → [{path, sha, size}]
//   fetchSource(path) → Uint8Array (LOCAL → CACHE → GITHUB)
//   cachePut(path, bytes), cacheGet(path), cacheClear()
//   fsWriteFile(path, bytes), fsDeleteFile(path), fsList(path), fsPick(), fsSupported()
//   ghPushFiles([{path, content}], message) → commit sha
//   getGithubCfg(), setGithubCfg(), getGithubToken(), setGithubToken()
//   showBoot(), hideBoot(), setStatus(text), showModal(title, text, btns)

let panelEl = null;
let editor = null;
let editorView = null;
let currentPath = null;
let isDirty = false;
let fileTree = [];

// CodeMirror 6 грузим лениво через esm.sh CDN
const CM_CDN = 'https://esm.sh/codemirror@6.65.7';
const CM_MODULES = {
  basicSetup: 'codemirror@6.65.7/basic-setup',
  js: '@codemirror/lang-javascript@6.2.2',
  css: '@codemirror/lang-css@6.2.1',
  json: '@codemirror/lang-json@6.0.1',
};

async function loadCodeMirror(){
  if(editor) return editor;
  // импорты из правильных подпакетов (esm.sh отдаёт CORS-заголовки)
  const viewMod = await import('https://esm.sh/@codemirror/view@6.23.0');
  const stateMod = await import('https://esm.sh/@codemirror/state@6.4.0');
  const commandsMod = await import('https://esm.sh/@codemirror/commands@6.3.0');
  const langJs = await import('https://esm.sh/@codemirror/lang-javascript@6.2.2');
  const langCss = await import('https://esm.sh/@codemirror/lang-css@6.2.1');
  const langJson = await import('https://esm.sh/@codemirror/lang-json@6.0.1');
  const themeMod = await import('https://esm.sh/@codemirror/theme-one-dark@6.1.2');
  const langMod = await import('https://esm.sh/@codemirror/language@6.10.0');
  const autocompleteMod = await import('https://esm.sh/@codemirror/autocomplete@6.18.0');

  editor = {
    // из @codemirror/view
    EditorView: viewMod.EditorView,
    lineNumbers: viewMod.lineNumbers,
    highlightActiveLine: viewMod.highlightActiveLine,
    highlightActiveLineGutter: viewMod.highlightActiveLineGutter,
    highlightSpecialChars: viewMod.highlightSpecialChars,
    drawSelection: viewMod.drawSelection,
    dropCursor: viewMod.dropCursor,
    rectangularSelection: viewMod.rectangularSelection,
    crosshairCursor: viewMod.crosshairCursor,
    highlightSelectionMatches: viewMod.highlightSelectionMatches,
    keymap: viewMod.keymap,
    // из @codemirror/state
    EditorState: stateMod.EditorState,
    Compartment: stateMod.Compartment,
    // из @codemirror/language
    bracketMatching: langMod.bracketMatching,
    foldGutter: langMod.foldGutter,
    indentOnInput: langMod.indentOnInput,
    syntaxHighlighting: langMod.syntaxHighlighting,
    defaultHighlightStyle: langMod.defaultHighlightStyle,
    // из @codemirror/commands
    historyKeymap: commandsMod.historyKeymap,
    defaultKeymap: commandsMod.defaultKeymap,
    // из @codemirror/autocomplete
    closeBrackets: autocompleteMod.closeBrackets,
    autocompletion: autocompleteMod.autocompletion,
    // языки
    javascript: langJs.javascript,
    css: langCss.css,
    json: langJson.json,
    // тема
    oneDark: themeMod.oneDark,
  };
  return editor;
}

async function buildEditor(container, initialDoc){
  const cm = await loadCodeMirror();
  const langComp = new cm.Compartment();
  const themeComp = new cm.Compartment();
  // собираем только те расширения, что реально доступны (защита от разных версий пакетов)
  const extList = [
    cm.lineNumbers, cm.highlightActiveLineGutter, cm.highlightSpecialChars,
    cm.drawSelection, cm.dropCursor, cm.highlightActiveLine, cm.highlightSelectionMatches,
    cm.bracketMatching, cm.indentOnInput, cm.closeBrackets, cm.autocompletion,
    cm.rectangularSelection, cm.crosshairCursor,
  ].filter(fn => typeof fn === 'function').map(fn => fn());
  if(typeof cm.foldGutter === 'function') extList.push(cm.foldGutter({}));
  extList.push(cm.EditorState.allowMultipleSelections.of(true));
  // подсветка синтаксиса (если defaultHighlightStyle доступен)
  if(typeof cm.syntaxHighlighting === 'function' && cm.defaultHighlightStyle){
    extList.push(cm.syntaxHighlighting(cm.defaultHighlightStyle, { fallback: true }));
  }
  extList.push(
    cm.keymap.of([...cm.defaultKeymap, ...cm.historyKeymap]),
    langComp.of([]),
    themeComp.of(cm.oneDark),
    cm.EditorView.lineWrapping,
    cm.EditorView.updateListener.of(v => {
      if(v.docChanged){ isDirty = true; updateDirtyIndicator(); }
    }),
  );
  const state = cm.EditorState.create({ doc: initialDoc, extensions: extList });
  editorView = new cm.EditorView({ state, parent: container });
  editorView._langComp = langComp;
  return editorView;
}

function langForPath(path){
  if(!editor) return [];
  if(path.endsWith('.js')) return [editor.javascript()];
  if(path.endsWith('.css')) return [editor.css()];
  if(path.endsWith('.json')) return [editor.json()];
  return [];
}

function setEditorLang(path){
  if(!editorView || !editor) return;
  const langs = langForPath(path);
  editorView.dispatch({ effects: editorView._langComp.reconfigure(langs) });
}

function updateDirtyIndicator(){
  const el = panelEl.querySelector('.dp-dirty');
  if(el) el.textContent = isDirty ? '●' : '';
}

// ---------- UI панели ----------
function buildPanelHTML(){
  return `
  <div class="dp-root">
    <div class="dp-sidebar">
      <div class="dp-sidebar-header">
        <span class="dp-title">📁 Файлы</span>
        <button class="dp-btn dp-refresh" title="Обновить">↻</button>
      </div>
      <div class="dp-tree" id="dp-tree"></div>
      <div class="dp-sidebar-actions">
        <button class="dp-btn dp-new">＋ Новый файл</button>
        <button class="dp-btn dp-settings">⚙ GitHub</button>
      </div>
    </div>
    <div class="dp-main">
      <div class="dp-toolbar">
        <div class="dp-path">
          <span class="dp-dirty"></span>
          <span class="dp-path-text">(файл не выбран)</span>
        </div>
        <div class="dp-toolbar-actions">
          <button class="dp-btn dp-save" disabled>💾 Сохранить</button>
          <button class="dp-btn dp-delete" disabled>🗑 Удалить</button>
          <span class="dp-sep"></span>
          <button class="dp-btn dp-commit" disabled>⬆ Commit & Push</button>
          <span class="dp-sep"></span>
          <button class="dp-btn dp-close" title="Закрыть">✕</button>
        </div>
      </div>
      <div class="dp-editor" id="dp-editor"></div>
      <div class="dp-statusbar">
        <span class="dp-status-msg"></span>
        <span class="dp-status-info"></span>
      </div>
    </div>
  </div>`;
}

function injectStyles(){
  if(document.getElementById('dp-styles')) return;
  const s = document.createElement('style');
  s.id = 'dp-styles';
  s.textContent = `
  .dp-overlay{position:fixed;inset:0;z-index:50000;background:rgba(0,0,0,.5);
    display:flex;flex-direction:column}
  .dp-root{flex:1;display:flex;background:#0d1117;color:#c9d1d9;min-height:0;
    font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:13px}
  .dp-sidebar{width:240px;min-width:240px;background:#161b22;border-right:1px solid #30363d;
    display:flex;flex-direction:column;overflow:hidden}
  .dp-sidebar-header{padding:10px 12px;display:flex;justify-content:space-between;align-items:center;
    border-bottom:1px solid #21262d}
  .dp-title{font-weight:600;color:#f0c674}
  .dp-tree{flex:1;overflow:auto;padding:6px 0}
  .dp-tree-item{padding:4px 12px 4px 24px;cursor:pointer;white-space:nowrap;overflow:hidden;
    text-overflow:ellipsis;font-size:12px;line-height:1.6;color:#8b949e}
  .dp-tree-item:hover{background:#21262d;color:#c9d1d9}
  .dp-tree-item.active{background:#1f6feb33;color:#58a6ff}
  .dp-tree-item.dir{color:#f0c674;font-weight:500;padding-left:12px}
  .dp-tree-item.dir::before{content:'▸ ';color:#6e7681}
  .dp-tree-item.file::before{content:'';margin-right:6px}
  .dp-sidebar-actions{padding:8px;border-top:1px solid #21262d;display:flex;flex-direction:column;gap:6px}
  .dp-main{flex:1;display:flex;flex-direction:column;min-width:0}
  .dp-toolbar{padding:8px 12px;background:#161b22;border-bottom:1px solid #30363d;
    display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}
  .dp-path{display:flex;align-items:center;gap:8px;min-width:0}
  .dp-dirty{color:#f0883e;font-weight:bold;width:12px}
  .dp-path-text{color:#8b949e;font-family:ui-monospace,monospace;font-size:12px;
    white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .dp-toolbar-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
  .dp-btn{padding:5px 10px;background:#21262d;border:1px solid #30363d;color:#c9d1d9;
    border-radius:5px;cursor:pointer;font-size:12px;font-family:inherit;white-space:nowrap}
  .dp-btn:hover:not(:disabled){background:#30363d;border-color:#8b949e}
  .dp-btn:disabled{opacity:.5;cursor:not-allowed}
  .dp-btn.primary{background:#1f6feb;border-color:#1f6feb;color:#fff}
  .dp-btn.primary:hover:not(:disabled){background:#388bfd}
  .dp-btn.danger:hover:not(:disabled){background:#da3633;border-color:#f85149}
  .dp-sep{width:1px;height:20px;background:#30363d;margin:0 4px}
  .dp-editor{flex:1;overflow:auto;min-height:0;background:#0d1117}
  .dp-editor .cm-editor{height:100%}
  .dp-editor .cm-scroller{font-family:ui-monospace,'JetBrains Mono',monospace;font-size:13px}
  .dp-statusbar{padding:4px 12px;background:#161b22;border-top:1px solid #30363d;
    display:flex;justify-content:space-between;font-size:11px;color:#6e7681}
  .dp-status-msg.ok{color:#3fb950}
  .dp-status-msg.err{color:#f85149}
  @media(max-width:640px){
    .dp-sidebar{width:160px;min-width:160px}
    .dp-toolbar{flex-direction:column;align-items:stretch}
    .dp-toolbar-actions{justify-content:space-between}
  }
  `;
  document.head.appendChild(s);
}

function setStatus(msg, cls){
  const el = panelEl.querySelector('.dp-status-msg');
  if(el){ el.textContent = msg; el.className = 'dp-status-msg '+(cls||''); }
}
function setInfo(info){
  const el = panelEl.querySelector('.dp-status-info');
  if(el) el.textContent = info;
}

// ---------- файловое дерево ----------
function groupFilesByDir(files){
  const tree = {};
  for(const f of files){
    const parts = f.path.split('/');
    let node = tree;
    for(let i=0;i<parts.length-1;i++){
      const d = parts[i];
      if(!node[d]) node[d] = { __dir: true, __children: {} };
      node = node[d].__children;
    }
    node[parts[parts.length-1]] = f.path;
  }
  return tree;
}

function renderTree(node, container, prefix, depth){
  const entries = Object.keys(node).sort((a,b) => {
    const aDir = typeof node[a] === 'object';
    const bDir = typeof node[b] === 'object';
    if(aDir !== bDir) return aDir ? -1 : 1;
    return a.localeCompare(b);
  });
  for(const key of entries){
    const val = node[key];
    if(typeof val === 'string'){
      const item = document.createElement('div');
      item.className = 'dp-tree-item file';
      if(val === currentPath) item.classList.add('active');
      item.style.paddingLeft = (12 + depth*14) + 'px';
      item.textContent = key;
      item.title = val;
      item.onclick = () => openFile(val);
      container.appendChild(item);
    } else {
      const dir = document.createElement('div');
      dir.className = 'dp-tree-item dir';
      dir.style.paddingLeft = (12 + depth*14) + 'px';
      dir.textContent = key;
      container.appendChild(dir);
      renderTree(val.__children, container, prefix+key+'/', depth+1);
    }
  }
}

async function refreshTree(){
  setStatus('загрузка списка файлов…');
  try {
    fileTree = await window.__FE.listAppFiles();
    const treeEl = panelEl.querySelector('#dp-tree');
    treeEl.innerHTML = '';
    const grouped = groupFilesByDir(fileTree);
    renderTree(grouped, treeEl, '', 0);
    setInfo(fileTree.length + ' файлов');
    setStatus('готово', 'ok');
  } catch(e){ setStatus('ошибка: '+e.message, 'err'); }
}

// ---------- операции с файлами ----------
async function openFile(path){
  if(isDirty && !confirm('Несохранённые изменения будут потеряны. Продолжить?')) return;
  currentPath = path;
  panelEl.querySelector('.dp-path-text').textContent = path;
  setStatus('загрузка '+path+'…');
  try {
    const bytes = await window.__FE.fetchSource(path);
    const text = new TextDecoder().decode(bytes);
    if(!editorView){
      await buildEditor(panelEl.querySelector('#dp-editor'), text);
    } else {
      editorView.dispatch({ changes: { from:0, to:editorView.state.doc.length, insert:text } });
    }
    setEditorLang(path);
    isDirty = false; updateDirtyIndicator();
    panelEl.querySelector('.dp-save').disabled = false;
    panelEl.querySelector('.dp-delete').disabled = false;
    // обновим активный класс в дереве
    panelEl.querySelectorAll('.dp-tree-item').forEach(el => el.classList.remove('active'));
    setInfo(path+' · ' + text.length + ' символов');
    setStatus('открыт', 'ok');
    // обновим active в дереве
    refreshTree();
  } catch(e){ setStatus('ошибка открытия: '+e.message, 'err'); }
}

async function saveFile(){
  if(!currentPath || !editorView) return;
  const text = editorView.state.doc.toString();
  const bytes = new TextEncoder().encode(text);
  setStatus('сохранение…');
  try {
    // 1. в кэш (всегда)
    await window.__FE.cachePut(currentPath, bytes);
    // 2. в локальную папку (если выбрана)
    if(window.__FE.getDirHandle()){
      try { await window.__FE.fsWriteFile(currentPath, bytes); }
      catch(e){ setStatus('кэш сохранён, FS ошибка: '+e.message, 'err'); }
    }
    isDirty = false; updateDirtyIndicator();
    panelEl.querySelector('.dp-commit').disabled = false;
    setStatus('сохранено в ' + (window.__FE.getDirHandle() ? 'кэш + локальную папку' : 'кэш'), 'ok');
  } catch(e){ setStatus('ошибка сохранения: '+e.message, 'err'); }
}

async function deleteFile(){
  if(!currentPath) return;
  if(!confirm('Удалить файл '+currentPath+'?\n(из кэша' + (window.__FE.getDirHandle()?' и локальной папки':'') + '. На GitHub не повлияет, пока не закоммитишь.)')) return;
  setStatus('удаление…');
  try {
    // точечное удаление из кэша
    await window.__FE.cacheDelete(currentPath);
    if(window.__FE.getDirHandle()){
      try { await window.__FE.fsDeleteFile(currentPath); } catch(e){}
    }
    currentPath = null;
    if(editorView){ editorView.dispatch({ changes:{from:0,to:editorView.state.doc.length,insert:''} }); }
    panelEl.querySelector('.dp-path-text').textContent = '(файл не выбран)';
    panelEl.querySelector('.dp-save').disabled = true;
    panelEl.querySelector('.dp-delete').disabled = true;
    setStatus('удалён (локально). Не забудь commit чтобы удалить на GitHub.', 'ok');
    refreshTree();
  } catch(e){ setStatus('ошибка удаления: '+e.message, 'err'); }
}

async function newFile(){
  const path = prompt('Путь к новому файлу (например, src/modules/my-page.js):');
  if(!path) return;
  if(fileTree.some(f => f.path === path)){ setStatus('файл уже существует', 'err'); return; }
  // создаём пустой файл в кэше
  await window.__FE.cachePut(path, new TextEncoder().encode(''));
  if(window.__FE.getDirHandle()){
    try { await window.__FE.fsWriteFile(path, new TextEncoder().encode('')); } catch(e){}
  }
  await refreshTree();
  await openFile(path);
}

async function commitAndPush(){
  const cfg = window.__FE.getGithubCfg();
  if(!cfg){ showGithubSettings(); return; }
  if(!window.__FE.getGithubToken()){ showGithubSettings('Нужен токен для push'); return; }
  // собираем изменения: все файлы в кэше (предполагаем что кэш = рабочий набор)
  const message = prompt('Сообщение коммита:', 'Изменения из dev-panel');
  if(!message) return;
  setStatus('подготовка коммита…');
  try {
    const allFiles = await window.__FE.listAppFiles();
    const changes = [];
    for(const f of allFiles){
      const bytes = await window.__FE.cacheGet(f.path);
      if(bytes){
        // путь относительно cfg.path
        let relPath = f.path;
        if(cfg.path && relPath.startsWith(cfg.path+'/')) relPath = relPath.slice(cfg.path.length+1);
        changes.push({ path: relPath, content: new TextDecoder().decode(bytes) });
      }
    }
    if(changes.length === 0){ setStatus('нет файлов для коммита', 'err'); return; }
    setStatus('push ' + changes.length + ' файлов…');
    const sha = await window.__FE.ghPushFiles(changes, message);
    setStatus('закоммичено: ' + sha.slice(0,8), 'ok');
    setInfo('commit ' + sha.slice(0,8));
  } catch(e){ setStatus('ошибка коммита: '+e.message, 'err'); }
}

function showGithubSettings(warn){
  const cfg = window.__FE.getGithubCfg() || { owner:'', repo:'', branch:'main', path:'' };
  window.__FE.showModal('Настройка GitHub',
    (warn?'<div style="color:#f85149;margin-bottom:8px">'+warn+'</div>':'')+
    `Репозиторий (публичный для скачивания, токен для push).<br>
     <div style="text-align:left">
     <label style="display:block;margin:6px 0">Owner: <input id="gh-owner" value="${cfg.owner}" style="width:100%;background:#0d1117;color:#c9d1d9;border:1px solid #30363d;border-radius:4px;padding:6px"></label>
     <label style="display:block;margin:6px 0">Repo: <input id="gh-repo" value="${cfg.repo}" style="width:100%;background:#0d1117;color:#c9d1d9;border:1px solid #30363d;border-radius:4px;padding:6px"></label>
     <label style="display:block;margin:6px 0">Branch: <input id="gh-branch" value="${cfg.branch}" style="width:100%;background:#0d1117;color:#c9d1d9;border:1px solid #30363d;border-radius:4px;padding:6px"></label>
     <label style="display:block;margin:6px 0">Подпапка: <input id="gh-path" value="${cfg.path}" style="width:100%;background:#0d1117;color:#c9d1d9;border:1px solid #30363d;border-radius:4px;padding:6px"></label>
     <label style="display:block;margin:6px 0">Token: <input id="gh-token" value="${window.__FE.getGithubToken()}" type="password" style="width:100%;background:#0d1117;color:#c9d1d9;border:1px solid #30363d;border-radius:4px;padding:6px"></label>
     </div>`,
    [
      { label: 'Сохранить', primary: true, onClick: () => {
        const c = {
          owner: document.getElementById('gh-owner').value.trim(),
          repo: document.getElementById('gh-repo').value.trim(),
          branch: (document.getElementById('gh-branch').value.trim()||'main'),
          path: document.getElementById('gh-path').value.trim(),
        };
        window.__FE.setGithubCfg(c);
        const tok = document.getElementById('gh-token').value.trim();
        if(tok) window.__FE.setGithubToken(tok);
        setStatus('GitHub настроен', 'ok');
      }},
      { label: 'Отмена', onClick: () => {} },
      { label: 'Выбрать локальную папку', onClick: async () => {
        try { await window.__FE.fsPick(); setStatus('локальная папка выбрана', 'ok'); }
        catch(e){ setStatus('не удалось выбрать папку: '+e.message, 'err'); }
      }},
    ]);
}

// ---------- open/close ----------
async function open(){
  if(panelEl){ panelEl.style.display = 'flex'; return; }
  injectStyles();
  panelEl = document.createElement('div');
  panelEl.className = 'dp-overlay';
  panelEl.innerHTML = buildPanelHTML();
  document.body.appendChild(panelEl);
  // обработчики
  panelEl.querySelector('.dp-close').onclick = close;
  panelEl.querySelector('.dp-refresh').onclick = refreshTree;
  panelEl.querySelector('.dp-new').onclick = newFile;
  panelEl.querySelector('.dp-settings').onclick = () => showGithubSettings();
  panelEl.querySelector('.dp-save').onclick = saveFile;
  panelEl.querySelector('.dp-delete').onclick = deleteFile;
  panelEl.querySelector('.dp-commit').onclick = commitAndPush;
  // ESC закрывает
  document.addEventListener('keydown', e => { if(e.key==='Escape' && panelEl && panelEl.style.display!=='none') close(); });
  await refreshTree();
  setStatus('панель разработчика готова', 'ok');
}

function close(){
  if(panelEl) panelEl.style.display = 'none';
}

// экспорт
window.__FE_DEV = {
  open, close,
  isOpen: () => panelEl && panelEl.style.display !== 'none',
  // программный доступ (тесты/автоматизация)
  openFile, saveFile, refreshTree, newFile, deleteFile, commitAndPush,
  getEditorView: () => editorView,
  getCurrentPath: () => currentPath,
  isDirty: () => isDirty,
};
console.log('[dev-panel] загружен');
