// modules/dev-page.js
// Экран «Панель разработчика» — по образцу визуал/dev panel part1-3.
//
// Пять сворачиваемых блоков-аккордеона:
//   0. «Состояние системы» — контур (DEV/PROD) + переключатель, storage-статистика,
//      переключатель «Показывать имена компонентов».
//   1. «Управление модулями» — список модулей (имя/описание/версия/статус,
//      кнопка удаления), поле ввода GitHub-URL, кнопки «Очистить кэш» и
//      «Проверить обновления».
//   2. «Системные логи» — консоль с потоком диагностики + «Очистить» и «Скопировать».
//   3. «Баг-репорты» — список/пустое состояние + «Очистить баг репорты».
//   4. «Экспорт диагностики» — скачать логи/баги одним JSON-файлом.
//
// Доступна ВСЕГДА (не только в DEV-контуре) — пользователь явно просил пункт в
// сайдбаре всегда, чтобы проверять обновления с телефона на любой сборке.
// Деструктивные действия в PROD дополнительно подтверждаются.

import { showToast } from '../ui/primitives/toast.js';
import { checkForUpdates, compareVersions } from '../core/update-checker.js';
import { Environment, ENVIRONMENTS } from '../core/environment.js';

const GITHUB_KEY = 'fe_dev_github_url';
const SHOW_NAMES_KEY = 'fe_dev_show_component_names';

export function createDevPage({
  environment,
  diagnostics,
  events,
  bugReportService,
  moduleRegistry,
  toastHost
} = {}) {
  if (!environment) {
    throw new Error('DevPage: environment is required');
  }

  const element = document.createElement('div');
  element.className = 'dev-page';

  const unsubs = [];
  // Состояние свёрнутости блоков (по умолчанию все развёрнуты).
  const collapsed = { system: false, modules: false, logs: false, bugs: false, export: true };

  // PROD-контур: деструктивные действия требуют дополнительного подтверждения.
  const isProd = environment.isProd;

  function notify(message, variant = 'info') {
    showToast(toastHost, message, { variant });
  }

  /** Дополнительное подтверждение для опасных действий в PROD. */
  async function confirmDanger(title, message) {
    if (!isProd) return window.confirm(`${title}\n\n${message}`);
    // В PROD — двойное подтверждение через window.confirm.
    const ok1 = window.confirm(`⚠️ ВНИМАНИЕ (PROD-контур)\n\n${title}\n\n${message}`);
    if (!ok1) return false;
    return window.confirm('Точно продолжить? Это действие необратимо.');
  }

  // === Заголовок страницы + бейдж контура ===
  const titleRow = document.createElement('div');
  titleRow.className = 'dev-page-title-row';

  const title = document.createElement('h1');
  title.className = 'page-title dev-page-title';
  title.innerHTML = '<i class="ph ph-wrench"></i> Панель разработчика';

  const envBadge = document.createElement('span');
  envBadge.className = 'dev-env-badge' + (isProd ? ' is-prod' : ' is-dev');
  envBadge.innerHTML = `<i class="ph ${isProd ? 'ph-shield-check' : 'ph-flask'}"></i> ${environment.current.toUpperCase()}`;
  titleRow.append(title, envBadge);
  element.append(titleRow);

  // === Общий конструктор аккордеон-блока ===
  function buildAccordion({ key, icon, titleText, badge = null }) {
    const section = document.createElement('div');
    section.className = 'dev-section' + (collapsed[key] ? ' collapsed' : '');

    const head = document.createElement('div');
    head.className = 'dev-section-head';
    head.setAttribute('role', 'button');
    head.setAttribute('tabindex', '0');
    head.setAttribute('aria-expanded', String(!collapsed[key]));
    head.innerHTML = `
      <i class="ph ${icon}"></i>
      <span class="dev-section-title">${titleText}</span>
      ${badge ? `<span class="dev-section-badge">${badge}</span>` : ''}
      <i class="ph dev-section-caret ${collapsed[key] ? 'ph-caret-down' : 'ph-caret-up'}"></i>
    `;
    const caret = head.querySelector('.dev-section-caret');

    const toggle = () => {
      collapsed[key] = !collapsed[key];
      section.classList.toggle('collapsed', collapsed[key]);
      caret.className = `ph dev-section-caret ${collapsed[key] ? 'ph-caret-down' : 'ph-caret-up'}`;
      head.setAttribute('aria-expanded', String(!collapsed[key]));
    };
    head.addEventListener('click', toggle);
    head.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); }
    });

    const body = document.createElement('div');
    body.className = 'dev-section-body';
    section.append(head, body);
    return { section, body };
  }

  // =========================================================
  // Блок 0. «Состояние системы»
  // =========================================================
  function buildSystemBlock() {
    const { section, body } = buildAccordion({
      key: 'system', icon: 'ph-gauge', titleText: 'Состояние системы'
    });

    // --- Контур (DEV/PROD) с переключателем ---
    const envRow = document.createElement('div');
    envRow.className = 'dev-sys-row';

    const envLabel = document.createElement('div');
    envLabel.className = 'dev-sys-label';
    envLabel.innerHTML = '<i class="ph ph-flask"></i> Контур работы';
    envRow.append(envLabel);

    const envToggle = document.createElement('div');
    envToggle.className = 'dev-env-toggle';

    const devBtn = document.createElement('button');
    devBtn.type = 'button';
    devBtn.className = 'dev-env-btn' + (environment.isDev ? ' is-active' : '');
    devBtn.textContent = 'DEV';
    devBtn.addEventListener('click', async () => {
      if (environment.isDev) return;
      const ok = await confirmDanger('Сменить контур на DEV', 'Данные контуров изолированы. Приложение перезагрузится.');
      if (ok) Environment.switchTo(ENVIRONMENTS.LOCAL_DEV);
    });

    const prodBtn = document.createElement('button');
    prodBtn.type = 'button';
    prodBtn.className = 'dev-env-btn' + (environment.isProd ? ' is-active' : '');
    prodBtn.textContent = 'PROD';
    prodBtn.addEventListener('click', async () => {
      if (environment.isProd) return;
      const ok = await confirmDanger('Сменить Контур на PROD', 'Данные контуров изолированы. Приложение перезагрузится.');
      if (ok) Environment.switchTo(ENVIRONMENTS.PROD);
    });

    envToggle.append(devBtn, prodBtn);
    envRow.append(envToggle);
    body.append(envRow);

    // --- Storage статистика ---
    const statsRow = document.createElement('div');
    statsRow.className = 'dev-sys-stats';
    function renderStats() {
      const { count, bytes } = storageStats(environment.storagePrefix);
      statsRow.innerHTML = `
        <div class="dev-sys-stat"><span>Prefix</span><code>${environment.storagePrefix}</code></div>
        <div class="dev-sys-stat"><span>Ключей</span><strong>${count}</strong></div>
        <div class="dev-sys-stat"><span>Объём</span><strong>${formatBytes(bytes)}</strong></div>
      `;
    }
    renderStats();
    body.append(statsRow);

    // --- Переключатель «Показывать имена компонентов» ---
    const namesRow = document.createElement('div');
    namesRow.className = 'dev-sys-row';

    const namesLabel = document.createElement('div');
    namesLabel.className = 'dev-sys-label';
    namesLabel.innerHTML = '<i class="ph ph-tag"></i> Имена компонентов';
    const namesHint = document.createElement('div');
    namesHint.className = 'dev-sys-hint';
    namesHint.textContent = 'Показывает плашку с именем на каждом компоненте';
    namesLabel.append(namesHint);
    namesRow.append(namesLabel);

    const namesSwitch = document.createElement('label');
    namesSwitch.className = 'dev-switch';

    const namesCheckbox = document.createElement('input');
    namesCheckbox.type = 'checkbox';
    try { namesCheckbox.checked = localStorage.getItem(SHOW_NAMES_KEY) === '1'; } catch { namesCheckbox.checked = false; }
    namesCheckbox.addEventListener('change', () => {
      const on = namesCheckbox.checked;
      try { localStorage.setItem(SHOW_NAMES_KEY, on ? '1' : '0'); } catch {}
      document.body.classList.toggle('ce-show-names', on);
      notify(on ? 'Имена компонентов включены' : 'Имена компонентов выключены');
    });
    // Применить состояние при загрузке.
    document.body.classList.toggle('ce-show-names', namesCheckbox.checked);

    const namesSlider = document.createElement('span');
    namesSlider.className = 'dev-switch-slider';
    namesSwitch.append(namesCheckbox, namesSlider);
    namesRow.append(namesSwitch);
    body.append(namesRow);

    return section;
  }

  // =========================================================
  // Блок 1. «Управление модулями»
  // =========================================================
  function buildModulesBlock() {
    const { section, body } = buildAccordion({
      key: 'modules', icon: 'ph-cube', titleText: 'Управление модулями'
    });

    const list = document.createElement('div');
    list.className = 'dev-module-list';
    body.append(list);

    function renderModules() {
      list.innerHTML = '';
      const mods = moduleRegistry ? moduleRegistry.list() : [];
      for (const m of mods) {
        const card = document.createElement('div');
        card.className = 'dev-module-card' + (m.loaded ? ' loaded' : ' disabled');

        const meta = document.createElement('div');
        meta.className = 'dev-module-meta';
        const nm = document.createElement('div');
        nm.className = 'dev-module-name';
        nm.textContent = m.name;
        const ds = document.createElement('div');
        ds.className = 'dev-module-desc';
        ds.textContent = m.description;
        const ver = document.createElement('div');
        ver.className = 'dev-module-ver';
        ver.innerHTML = `<span class="dev-module-version">v${m.version}</span>` +
          ` <span class="dev-module-sep">·</span> ` +
          `<span class="dev-module-status">${m.status}</span>`;
        meta.append(nm, ds, ver);
        card.append(meta);

        // Кнопка действия: удалить (если загружен) / восстановить (если отключён).
        // Ядро защищено — кнопка удаления отсутствует.
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'dev-module-btn' + (m.loaded ? ' is-danger' : ' is-restore');
        btn.title = m.loaded ? 'Удалить модуль' : 'Восстановить модуль';
        btn.innerHTML = m.loaded
          ? '<i class="ph ph-trash"></i>'
          : '<i class="ph ph-arrow-counter-clockwise"></i>';
        btn.addEventListener('click', async () => {
          if (m.loaded) {
            if (moduleRegistry.isProtected(m.id)) {
              notify('Ядро нельзя удалить', 'error');
              return;
            }
            const ok = await confirmDanger(`Удалить модуль «${m.name}»`, 'Модуль будет помечен отключённым до перезагрузки.');
            if (!ok) return;
            moduleRegistry.remove(m.id);
            notify(`Модуль «${m.name}» удалён`, 'success');
            renderModules();
          } else {
            moduleRegistry.restore(m.id);
            notify(`Модуль «${m.name}» восстановлен`, 'success');
            renderModules();
          }
        });
        card.append(btn);

        list.append(card);
      }
    }
    renderModules();

    // --- Поле ввода GitHub-URL + кнопки «Очистить кэш» / «Проверить обновления» ---
    const ghWrap = document.createElement('div');
    ghWrap.className = 'dev-github-wrap';

    const ghLabel = document.createElement('div');
    ghLabel.className = 'dev-github-label';
    ghLabel.innerHTML = '<i class="ph ph-github-logo"></i> Репозиторий обновлений';
    ghWrap.append(ghLabel);

    const ghInput = document.createElement('input');
    ghInput.type = 'url';
    ghInput.className = 'dev-github-input';
    ghInput.placeholder = 'https://github.com/user/repo или user/repo';
    ghInput.value = (typeof localStorage !== 'undefined' && localStorage.getItem(GITHUB_KEY)) || '';
    ghInput.addEventListener('change', () => {
      try { localStorage.setItem(GITHUB_KEY, ghInput.value.trim()); } catch {}
    });
    ghWrap.append(ghInput);

    const ghActions = document.createElement('div');
    ghActions.className = 'dev-github-actions';

    const checkBtn = document.createElement('button');
    checkBtn.type = 'button';
    checkBtn.className = 'dev-action-btn is-accent';
    checkBtn.innerHTML = '<i class="ph ph-arrows-clockwise"></i> Проверить обновления';
    checkBtn.addEventListener('click', () => checkUpdates(ghInput.value.trim()));

    const clearCacheBtn = document.createElement('button');
    clearCacheBtn.type = 'button';
    clearCacheBtn.className = 'dev-action-btn is-danger';
    clearCacheBtn.innerHTML = '<i class="ph ph-trash"></i> Очистить кэш';
    clearCacheBtn.addEventListener('click', clearCache);

    ghActions.append(checkBtn, clearCacheBtn);
    ghWrap.append(ghActions);

    // --- Результат проверки обновлений ---
    const ghResult = document.createElement('div');
    ghResult.className = 'dev-update-result';
    ghResult.id = 'dev-update-result';
    ghWrap.append(ghResult);

    body.append(ghWrap);
    return section;
  }

  async function checkUpdates(url) {
    const resultEl = document.getElementById('dev-update-result');
    if (resultEl) {
      resultEl.innerHTML = '<div class="dev-update-loading"><i class="ph ph-circle-notch"></i> Проверка обновлений…</div>';
    }

    if (!url) {
      notify('Укажите ссылку на GitHub-репозиторий', 'error');
      if (resultEl) resultEl.innerHTML = '<div class="dev-update-error">Укажите ссылку на репозиторий</div>';
      return;
    }

    diagnostics?.info('modules', 'Checking updates from GitHub', { url });
    notify('Проверка обновлений…');

    // Текущая версия приложения — из localStorage (поле fe_app_version) или '0.0.0'.
    let currentVersion = '0.0.0';
    try { currentVersion = localStorage.getItem('fe_app_version') || '0.0.0'; } catch {}

    try {
      const result = await checkForUpdates(url, currentVersion);

      if (result.error) {
        if (resultEl) resultEl.innerHTML = `<div class="dev-update-error"><i class="ph ph-warning"></i> ${escapeHtml(result.error)}</div>`;
        notify(result.error, 'error');
        diagnostics?.warn('modules', 'Update check error', { error: result.error });
        return;
      }

      const html = renderUpdateResult(result);
      if (resultEl) resultEl.innerHTML = html;
      if (result.hasUpdate) {
        notify(`Доступно обновление: ${result.latestVersion}`, 'success');
        diagnostics?.info('modules', 'Update available', { current: result.currentVersion, latest: result.latestVersion });
      } else {
        notify(`У вас последняя версия${result.latestVersion ? ` (${result.latestVersion})` : ''}`, 'info');
        diagnostics?.info('modules', 'Up to date', { current: result.currentVersion, latest: result.latestVersion });
      }
    } catch (err) {
      diagnostics?.warn('modules', 'Update check failed', { error: err.message });
      const msg = 'Не удалось проверить обновления: ' + err.message;
      if (resultEl) resultEl.innerHTML = `<div class="dev-update-error"><i class="ph ph-warning"></i> ${escapeHtml(msg)}</div>`;
      notify(msg, 'error');
    }
  }

  function renderUpdateResult(r) {
    const parts = [];
    parts.push('<div class="dev-update-info">');

    if (r.latestVersion) {
      const cmp = compareVersions(r.latestVersion, r.currentVersion);
      const statusIcon = r.hasUpdate ? 'ph-arrow-up' : 'ph-check-circle';
      const statusText = r.hasUpdate ? 'Доступно обновление' : 'Актуальная версия';
      const statusClass = r.hasUpdate ? 'is-update' : 'is-actual';
      parts.push(`<div class="dev-update-status ${statusClass}"><i class="ph ${statusIcon}"></i> ${statusText}</div>`);
      parts.push('<div class="dev-update-versions">');
      parts.push(`<div><span>Текущая:</span><strong>${escapeHtml(r.currentVersion || '—')}</strong></div>`);
      parts.push(`<div><span>Последняя:</span><strong>${escapeHtml(r.latestVersion)}</strong></div>`);
      parts.push('</div>');
    }

    if (r.repo) {
      parts.push(`<div class="dev-update-repo"><i class="ph ph-github-logo"></i> ${escapeHtml(r.repo.owner)}/${escapeHtml(r.repo.repo)}</div>`);
    }

    if (r.release) {
      parts.push(`<div class="dev-update-release">`);
      parts.push(`<a href="${escapeAttr(r.release.url)}" target="_blank" rel="noopener"><i class="ph ph-tag"></i> ${escapeHtml(r.release.tag || r.release.name)}</a>`);
      if (r.release.publishedAt) {
        const d = new Date(r.release.publishedAt).toLocaleDateString('ru-RU');
        parts.push(`<span class="dev-update-date">${d}</span>`);
      }
      parts.push('</div>');
    }

    parts.push(`<div class="dev-update-source">Источник: ${escapeHtml(r.source === 'none' ? 'недоступен' : r.source)}</div>`);
    parts.push('</div>');
    return parts.join('');
  }

  function clearCache() {
    confirmDanger('Очистить кэш приложения', `Будут удалены все ключи localStorage с префиксом «${environment.storagePrefix}» (кроме настроек GitHub-URL). Данные будут потеряны.`)
      .then((ok) => {
        if (!ok) return;
        const prefix = environment.storagePrefix;
        try {
          const keys = [];
          for (let i = localStorage.length - 1; i >= 0; i--) {
            const k = localStorage.key(i);
            if (k && k.startsWith(prefix) && k !== GITHUB_KEY) keys.push(k);
          }
          keys.forEach((k) => localStorage.removeItem(k));
          diagnostics?.info('system', 'Cache cleared', { prefix, removed: keys.length });
          notify(`Кэш очищен (${keys.length} ключей). Перезагрузка…`, 'success');
          setTimeout(() => location.reload(), 800);
        } catch (e) {
          notify('Ошибка очистки: ' + e.message, 'error');
        }
      });
  }

  // =========================================================
  // Блок 2. «Системные логи»
  // =========================================================
  let logTimer = null;
  function buildLogsBlock() {
    const { section, body } = buildAccordion({
      key: 'logs', icon: 'ph-terminal-window', titleText: 'Системные логи'
    });

    const actions = document.createElement('div');
    actions.className = 'dev-log-actions';

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'dev-action-btn';
    copyBtn.innerHTML = '<i class="ph ph-copy"></i> Скопировать';
    copyBtn.addEventListener('click', copyLogs);

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'dev-action-btn is-danger';
    clearBtn.innerHTML = '<i class="ph ph-eraser"></i> Очистить';
    clearBtn.addEventListener('click', () => {
      diagnostics?.clear();
      renderLogList();
      notify('Логи очищены');
    });
    actions.append(copyBtn, clearBtn);
    body.append(actions);

    const console = document.createElement('div');
    console.className = 'dev-log-console';
    body.append(console);

    function renderLogList() {
      const logs = diagnostics ? diagnostics.entries : [];
      if (logs.length === 0) {
        console.innerHTML = '<div class="dev-log-empty">Логов пока нет</div>';
        return;
      }
      const recent = logs.slice(-100);
      console.innerHTML = recent.map((l) => {
        const time = new Date(l.timestamp).toLocaleTimeString('ru-RU');
        const levelCls = `dev-log-level dev-log-level--${l.level}`;
        return `<div class="dev-log-line">` +
          `<span class="dev-log-time">[${time}]</span>&nbsp;` +
          `<span class="${levelCls}">${l.level}</span>&nbsp;` +
          `<span class="dev-log-scope">${escapeHtml(l.scope)}</span>&nbsp;` +
          `<span class="dev-log-msg">${escapeHtml(l.message)}</span></div>`;
      }).join('');
      console.scrollTop = console.scrollHeight;
    }
    renderLogList();
    // Живой поток логов.
    logTimer = setInterval(renderLogList, 1500);

    function copyLogs() {
      const logs = diagnostics ? diagnostics.entries : [];
      const text = logs.map((l) => {
        const time = new Date(l.timestamp).toLocaleTimeString('ru-RU');
        return `[${time}] [${l.level}] [${l.scope}] ${l.message}`;
      }).join('\n');
      if (!text) { notify('Логи пусты'); return; }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(
          () => notify('Логи скопированы', 'success'),
          () => fallbackCopy(text)
        );
      } else {
        fallbackCopy(text);
      }
    }
    function fallbackCopy(text) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.append(ta);
      ta.select();
      try { document.execCommand('copy'); notify('Логи скопированы', 'success'); }
      catch { notify('Не удалось скопировать', 'error'); }
      ta.remove();
    }

    return section;
  }

  // =========================================================
  // Блок 3. «Баг-репорты»
  // =========================================================
  function buildBugsBlock() {
    const { section, body } = buildAccordion({
      key: 'bugs', icon: 'ph-bug-beetle', titleText: 'Баг-репорты'
    });

    const content = document.createElement('div');
    content.className = 'dev-bugs-content';
    body.append(content);

    function renderBugs() {
      content.innerHTML = '';
      const reports = bugReportService ? bugReportService.getAll() : [];

      if (reports.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'dev-bugs-empty';
        empty.innerHTML = '<i class="ph ph-bug-beetle"></i><div>Баг-репортов пока нет</div>';
        content.append(empty);
      } else {
        const list = document.createElement('div');
        list.className = 'dev-bugs-list';
        for (const r of reports) {
          const row = document.createElement('div');
          row.className = 'dev-bug-row';
          const sevColor = { low: 'var(--color-success)', medium: 'var(--color-warning)', high: 'var(--color-danger)' }[r.severity] || 'var(--color-warning)';
          row.style.borderLeftColor = sevColor;
          row.innerHTML = `
            <div class="dev-bug-top">
              <span class="dev-bug-title">${escapeHtml(r.title)}</span>
              <span class="dev-bug-sev" style="color:${sevColor}">${r.severity}</span>
            </div>
            <div class="dev-bug-date">${new Date(r.timestamp).toLocaleString('ru-RU')}</div>
          `;
          list.append(row);
        }
        content.append(list);
      }

      // Кнопка «Очистить баг репорты» — внизу, видна всегда (как на макете).
      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'dev-action-btn is-danger dev-bugs-clear';
      clearBtn.innerHTML = '<i class="ph ph-trash"></i> Очистить баг репорты';
      clearBtn.disabled = reports.length === 0;
      clearBtn.addEventListener('click', async () => {
        const ok = await confirmDanger('Удалить все баг-репорты', `Будет удалено ${reports.length} репортов. Действие необратимо.`);
        if (!ok) return;
        bugReportService.clearAll();
        notify('Баг-репорты очищены', 'success');
        renderBugs();
      });
      content.append(clearBtn);
    }
    renderBugs();

    // Подписка на добавление репорта — обновляем список.
    if (events && typeof events.on === 'function') {
      unsubs.push(events.on('bug-report:added', renderBugs));
    }

    return section;
  }

  // =========================================================
  // Блок 4. «Экспорт диагностики»
  // =========================================================
  function buildExportBlock() {
    const { section, body } = buildAccordion({
      key: 'export', icon: 'ph-export', titleText: 'Экспорт диагностики'
    });

    const hint = document.createElement('div');
    hint.className = 'dev-export-hint';
    hint.innerHTML = '<i class="ph ph-info"></i> Скачать все логи и баг-репорты одним JSON-файлом для пересылки разработчику.';
    body.append(hint);

    const actions = document.createElement('div');
    actions.className = 'dev-github-actions';

    const exportBtn = document.createElement('button');
    exportBtn.type = 'button';
    exportBtn.className = 'dev-action-btn is-accent';
    exportBtn.innerHTML = '<i class="ph ph-download-simple"></i> Скачать JSON';
    exportBtn.addEventListener('click', exportDiagnostics);

    actions.append(exportBtn);
    body.append(actions);

    return section;
  }

  function exportDiagnostics() {
    const logs = diagnostics ? diagnostics.entries : [];
    const bugs = bugReportService ? bugReportService.getAll() : [];
    const payload = {
      exportedAt: new Date().toISOString(),
      environment: {
        current: environment.current,
        isDev: environment.isDev,
        storagePrefix: environment.storagePrefix,
        userAgent: navigator.userAgent,
        platform: navigator.platform,
        language: navigator.language
      },
      stats: {
        logsCount: logs.length,
        bugsCount: bugs.length,
        storage: storageStats(environment.storagePrefix)
      },
      logs,
      bugs
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fe-diagnostics-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`;
    document.body.append(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    notify('Диагностика экспортирована', 'success');
  }

  // --- утилиты ---
  function escapeHtml(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function escapeAttr(s) {
    return String(s ?? '').replace(/"/g, '&quot;');
  }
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
        bytes += (k.length + (localStorage.getItem(k) || '').length) * 2;
      }
    } catch {
      // приватный режим
    }
    return { count, bytes };
  }

  // === Сборка страницы ===
  element.append(
    buildSystemBlock(),
    buildModulesBlock(),
    buildLogsBlock(),
    buildBugsBlock(),
    buildExportBlock()
  );

  return {
    element,
    destroy() {
      if (logTimer) clearInterval(logTimer);
      for (const unsub of unsubs) {
        if (typeof unsub === 'function') unsub();
      }
      element.remove();
    }
  };
}
