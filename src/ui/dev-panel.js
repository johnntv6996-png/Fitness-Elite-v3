// ui/dev-panel.js
// Панель разработчика — плавающая плашка внизу справа. Видна ТОЛЬКО в DEV-контуре.
// Три вкладки (перенос + расширение из архива bootstrap.js devInterface):
//   - Система: контур, storage-префикс, объём/число ключей localStorage, очистка.
//   - Логи: живой поток диагностики (diagnostics.entries), дамп в консоль.
//   - Баги: список баг-репортов пользователя с удалением (bugReportService).
// В PROD панель не монтируется (createDevPanel возвращает null).

const PANEL_ID = 'fe-dev-panel';
const COLLAPSE_KEY = 'fe_dev_panel_collapsed';
const ACTIVE_TAB_KEY = 'fe_dev_panel_tab';

function formatBytes(n) {
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
  return (n / 1024 / 1024).toFixed(2) + ' MB';
}

function storageStats(prefix) {
  let count = 0;
  let bytes = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      if (prefix && !k.startsWith(prefix)) continue;
      count++;
      bytes += (k.length + (localStorage.getItem(k) || '').length) * 2; // UTF-16
    }
  } catch {
    // приватный режим — игнорируем
  }
  return { count, bytes };
}

const LOG_COLORS = {
  debug: 'var(--color-text-secondary)',
  info: 'var(--color-info)',
  warn: 'var(--color-warning)',
  error: 'var(--color-danger)'
};

const SEV_COLORS = {
  low: 'var(--color-success)',
  medium: 'var(--color-warning)',
  high: 'var(--color-danger)'
};

export function createDevPanel({ environment, diagnostics, events, bugReportService } = {}) {
  if (!environment || !environment.isDev) return null;

  const old = document.getElementById(PANEL_ID);
  if (old) old.remove();

  const panel = document.createElement('div');
  panel.id = PANEL_ID;
  panel.className = 'fe-dev-panel';
  panel.setAttribute('role', 'status');
  panel.setAttribute('aria-label', 'Панель разработчика');

  const collapsed = (() => {
    try { return localStorage.getItem(COLLAPSE_KEY) === '1'; } catch { return false; }
  })();
  if (collapsed) panel.classList.add('is-collapsed');

  const initialTab = (() => {
    try { return localStorage.getItem(ACTIVE_TAB_KEY) || 'system'; } catch { return 'system'; }
  })();

  // === Шапка ===
  const header = document.createElement('div');
  header.className = 'fe-dev-panel__head';
  header.innerHTML = '<i class="ph ph-bug-beetle"></i> <span>DEV</span>';

  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'fe-dev-panel__toggle';
  toggle.title = collapsed ? 'Развернуть' : 'Свернуть';
  toggle.innerHTML = collapsed ? '<i class="ph ph-caret-up"></i>' : '<i class="ph ph-caret-down"></i>';
  toggle.addEventListener('click', () => {
    const isColl = panel.classList.toggle('is-collapsed');
    toggle.innerHTML = isColl ? '<i class="ph ph-caret-up"></i>' : '<i class="ph ph-caret-down"></i>';
    try { localStorage.setItem(COLLAPSE_KEY, isColl ? '1' : '0'); } catch {}
  });
  header.append(toggle);
  panel.append(header);

  // === Вкладки ===
  const tabsBar = document.createElement('div');
  tabsBar.className = 'fe-dev-tabs';
  const tabs = [
    { id: 'system', label: 'Система', icon: 'ph-gauge' },
    { id: 'logs', label: 'Логи', icon: 'ph-scroll' },
    { id: 'bugs', label: 'Баги', icon: 'ph-bug' }
  ];
  for (const t of tabs) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'fe-dev-tab' + (t.id === initialTab ? ' is-active' : '');
    b.dataset.tab = t.id;
    b.innerHTML = `<i class="ph ${t.icon}"></i> ${t.label}`;
    b.addEventListener('click', () => selectTab(t.id));
    tabsBar.append(b);
  }
  panel.append(tabsBar);

  // === Контейнер содержимого ===
  const content = document.createElement('div');
  content.className = 'fe-dev-panel__body';
  panel.append(content);

  let activeTab = initialTab;
  let logTimer = null;

  function selectTab(id) {
    activeTab = id;
    try { localStorage.setItem(ACTIVE_TAB_KEY, id); } catch {}
    panel.querySelectorAll('.fe-dev-tab').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.tab === id);
    });
    renderContent();
  }

  function renderContent() {
    clearInterval(logTimer);
    logTimer = null;
    content.innerHTML = '';
    if (activeTab === 'system') renderSystem();
    else if (activeTab === 'logs') renderLogs();
    else if (activeTab === 'bugs') renderBugs();
  }

  // --- Вкладка «Система» ---
  function renderSystem() {
    const prefix = environment.storagePrefix;
    const stats = storageStats(prefix);
    const envLabel = environment.isDev ? 'DEV (песочница)' : 'PROD';

    const sysInfo = document.createElement('div');
    sysInfo.innerHTML = `
      <div class="fe-dev-row"><span>Контур</span><strong>${envLabel}</strong></div>
      <div class="fe-dev-row"><span>Prefix</span><code>${prefix}</code></div>
      <div class="fe-dev-row"><span>Ключей</span><strong class="js-keys">${stats.count}</strong></div>
      <div class="fe-dev-row"><span>Объём</span><strong class="js-bytes">${formatBytes(stats.bytes)}</strong></div>
    `;
    content.append(sysInfo);

    const actions = document.createElement('div');
    actions.className = 'fe-dev-actions';

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'fe-dev-btn fe-dev-btn--danger';
    clearBtn.innerHTML = '<i class="ph ph-trash"></i> Очистить контур';
    clearBtn.title = 'Удалить все ключи текущего контура из localStorage';
    clearBtn.addEventListener('click', () => {
      if (!confirm(`Удалить все ключи с префиксом «${prefix}»? Это сбросит данные DEV-контура.`)) return;
      try {
        const keys = [];
        for (let i = localStorage.length - 1; i >= 0; i--) {
          const k = localStorage.key(i);
          if (k && k.startsWith(prefix)) keys.push(k);
        }
        keys.forEach((k) => localStorage.removeItem(k));
        location.reload();
      } catch (e) {
        // eslint-disable-next-line no-console
        console.error('[DEV] clear failed', e);
      }
    });
    actions.append(clearBtn);
    content.append(actions);

    // Обновление счётчиков при storage:changed.
    if (events && typeof events.on === 'function') {
      events.on('storage:changed', updateSysCounters);
    }
  }

  function updateSysCounters() {
    const stats = storageStats(environment.storagePrefix);
    const k = content.querySelector('.js-keys');
    const b = content.querySelector('.js-bytes');
    if (k) k.textContent = stats.count;
    if (b) b.textContent = formatBytes(stats.bytes);
  }

  // --- Вкладка «Логи» ---
  function renderLogs() {
    const logsBar = document.createElement('div');
    logsBar.className = 'fe-dev-actions';

    const dumpBtn = document.createElement('button');
    dumpBtn.type = 'button';
    dumpBtn.className = 'fe-dev-btn';
    dumpBtn.innerHTML = '<i class="ph ph-terminal"></i> В консоль';
    dumpBtn.title = 'Дамп всех логов в консоль';
    dumpBtn.addEventListener('click', () => {
      const logs = diagnostics ? diagnostics.entries : [];
      // eslint-disable-next-line no-console
      console.group('%c[DEV] Диагностика (' + logs.length + ')', 'color:#d4af37;font-weight:bold');
      logs.forEach((l) => console.log(`[${l.level}] [${l.scope}] ${l.message}`, l.data));
      console.groupEnd();
    });

    const clearLogBtn = document.createElement('button');
    clearLogBtn.type = 'button';
    clearLogBtn.className = 'fe-dev-btn';
    clearLogBtn.innerHTML = '<i class="ph ph-eraser"></i> Очистить';
    clearLogBtn.title = 'Очистить записи диагностики';
    clearLogBtn.addEventListener('click', () => {
      if (diagnostics && typeof diagnostics.clear === 'function') {
        diagnostics.clear();
        renderLogsList();
      }
    });
    logsBar.append(dumpBtn, clearLogBtn);
    content.append(logsBar);

    const list = document.createElement('div');
    list.className = 'fe-dev-logs';
    content.append(list);
    renderLogsList(list);

    // Живой поток — обновляем список каждые 1.5с.
    logTimer = setInterval(() => renderLogsList(list), 1500);
  }

  function renderLogsList(list) {
    const el = list || content.querySelector('.fe-dev-logs');
    if (!el) return;
    const logs = diagnostics ? diagnostics.entries : [];
    const recent = logs.slice(-50).reverse();
    if (recent.length === 0) {
      el.innerHTML = '<div class="fe-dev-empty">Логов пока нет</div>';
      return;
    }
    el.innerHTML = recent.map((l) => {
      const color = LOG_COLORS[l.level] || LOG_COLORS.info;
      const time = new Date(l.timestamp).toLocaleTimeString('ru-RU');
      return `<div class="fe-dev-log"><span class="fe-dev-log__time">${time}</span>` +
        `<span class="fe-dev-log__level" style="color:${color}">${l.level}</span>` +
        `<span class="fe-dev-log__msg">${escapeHtml(l.scope)}: ${escapeHtml(l.message)}</span></div>`;
    }).join('');
  }

  // --- Вкладка «Баги» ---
  function renderBugs() {
    if (!bugReportService) {
      content.innerHTML = '<div class="fe-dev-empty">Сервис баг-репортов недоступен</div>';
      return;
    }
    const reports = bugReportService.getAll();
    const head = document.createElement('div');
    head.className = 'fe-dev-bugs-head';
    head.innerHTML = `<span>Репортов: <strong>${reports.length}</strong></span>`;
    if (reports.length > 0) {
      const clearAll = document.createElement('button');
      clearAll.type = 'button';
      clearAll.className = 'fe-dev-btn fe-dev-btn--danger';
      clearAll.innerHTML = '<i class="ph ph-trash"></i> Все';
      clearAll.title = 'Удалить все баг-репорты';
      clearAll.addEventListener('click', () => {
        if (!confirm('Удалить ВСЕ баг-репорты?')) return;
        bugReportService.clearAll();
        renderBugs();
      });
      head.append(clearAll);
    }
    content.append(head);

    if (reports.length === 0) {
      content.insertAdjacentHTML('beforeend', '<div class="fe-dev-empty"><i class="ph ph-bug"></i> Баг-репортов нет</div>');
      return;
    }

    const list = document.createElement('div');
    list.className = 'fe-dev-bugs';
    for (const r of reports) {
      const color = SEV_COLORS[r.severity] || SEV_COLORS.medium;
      const row = document.createElement('div');
      row.className = 'fe-dev-bug-row';
      row.style.borderLeftColor = color;
      const top = document.createElement('div');
      top.className = 'fe-dev-bug-top';
      const t = document.createElement('span');
      t.className = 'fe-dev-bug-title';
      t.textContent = r.title;
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'fe-dev-btn fe-dev-btn--danger fe-dev-bug-del';
      del.innerHTML = '<i class="ph ph-trash"></i>';
      del.title = 'Удалить репорт';
      del.addEventListener('click', () => {
        bugReportService.remove(r.id);
        renderBugs();
      });
      top.append(t, del);
      const meta = document.createElement('div');
      meta.className = 'fe-dev-bug-meta';
      meta.innerHTML = `<span style="color:${color};font-weight:600">${r.severity}</span>` +
        `<span>${new Date(r.timestamp).toLocaleString('ru-RU')}</span>`;
      row.append(top, meta);
      list.append(row);
    }
    content.append(list);
  }

  function escapeHtml(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  selectTab(activeTab);
  document.body.append(panel);

  return {
    element: panel,
    destroy() {
      clearInterval(logTimer);
      panel.remove();
    }
  };
}
