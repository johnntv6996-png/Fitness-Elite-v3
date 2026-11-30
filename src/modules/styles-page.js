// modules/styles-page.js
// Экран «Стили» — по образцу целевого макета (визуал/styles page part1-2):
//   • Заголовок «Стили» с иконкой палитры.
//   • Две сворачиваемые секции-аккордеона:
//       — «Встроенные (N)» — список вшитых тем;
//       — «Мои стили (N)» — кастомные темы (с кнопками экспорт/удаление),
//         либо пустое состояние «Нет пользовательских стилей. Загрузи стиль
//         из файла ниже.»
//     Шапка секции: иконка + название + счётчик + шеврон (caret-up/caret-down).
//   • У активной темы справа — круглая иконка-галочка (check-circle).
//   • Зона импорта (dashed drop-area) + скрытый file input.
//   • Живое превью: мини-копия главной (уровень + XP-бар, метрики-стрип из 4).
//     Превью красится вместе с темой через data-style на body.

import { showToast } from '../ui/primitives/toast.js';

export function createStylesPage({
  themeService,
  settingsService,
  gamificationService,
  events,
  toastHost
} = {}) {
  if (!themeService) throw new Error('StylesPage: themeService is required');
  if (!events) throw new Error('StylesPage: events is required');
  if (!toastHost) throw new Error('StylesPage: toastHost is required');

  const element = document.createElement('div');
  element.className = 'styles-page';

  const unsubs = [];
  // Состояние свёрнутости секций (по умолчанию обе развёрнуты, как на макете).
  const collapsed = { builtin: false, custom: false };

  function notify(message, variant = 'info') {
    showToast(toastHost, message, { variant });
  }

  function renderHeader() {
    const title = document.createElement('h1');
    title.className = 'page-title';
    title.innerHTML = '<i class="ph ph-palette"></i> Стили';
    const desc = document.createElement('p');
    desc.className = 'page-description';
    desc.textContent = 'Выбери тему приложения или загрузи свою. Превью обновляется сразу.';
    element.append(title, desc);
  }

  // === Аккордеон-секция ===
  function renderSection({ key, icon, title, items }) {
    const section = document.createElement('div');
    section.className = 'styles-section' + (collapsed[key] ? ' collapsed' : '');

    // Шапка секции: иконка + название + счётчик + шеврон.
    const head = document.createElement('div');
    head.className = 'styles-section-head';
    head.setAttribute('role', 'button');
    head.setAttribute('tabindex', '0');
    head.setAttribute('aria-expanded', String(!collapsed[key]));

    const headIcon = document.createElement('i');
    headIcon.className = `ph ${icon}`;

    const titleEl = document.createElement('span');
    titleEl.className = 'styles-section-title';
    titleEl.textContent = title;

    const countEl = document.createElement('span');
    countEl.className = 'styles-section-count';
    countEl.textContent = `(${items.length})`;

    const caret = document.createElement('i');
    caret.className = 'ph styles-section-caret ' + (collapsed[key] ? 'ph-caret-down' : 'ph-caret-up');

    head.append(headIcon, titleEl, countEl, caret);

    const toggle = () => {
      collapsed[key] = !collapsed[key];
      section.classList.toggle('collapsed', collapsed[key]);
      caret.className = 'ph styles-section-caret ' + (collapsed[key] ? 'ph-caret-down' : 'ph-caret-up');
      head.setAttribute('aria-expanded', String(!collapsed[key]));
    };
    head.addEventListener('click', toggle);
    head.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); }
    });

    section.append(head);

    // Тело секции.
    const body = document.createElement('div');
    body.className = 'styles-section-body';

    if (items.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'styles-empty';
      empty.innerHTML = `
        <i class="ph ph-folder-open"></i>
        <div class="styles-empty-title">Нет пользовательских стилей.</div>
        <div class="styles-empty-hint">Загрузи стиль из файла ниже.</div>
      `;
      body.append(empty);
    } else {
      const list = document.createElement('div');
      list.className = 'style-list';
      for (const theme of items) {
        list.append(buildStyleItem(theme));
      }
      body.append(list);
    }

    section.append(body);
    return section;
  }

  function buildStyleItem(theme) {
    const current = themeService.getCurrentTheme();
    const isActive = theme.id === current;

    const item = document.createElement('div');
    item.className = 'style-item' + (isActive ? ' active' : '');
    item.setAttribute('role', 'button');
    item.setAttribute('tabindex', '0');
    item.setAttribute('aria-pressed', String(isActive));

    // Превью-точки.
    const colors = (Array.isArray(theme.colors) && theme.colors.length)
      ? theme.colors.slice(0, 3)
      : ['#888', '#666', '#444'];
    const dots = document.createElement('div');
    dots.className = 'preview-dots';
    for (const c of colors) {
      const d = document.createElement('div');
      d.className = 'preview-dot';
      d.style.background = c;
      dots.append(d);
    }

    const info = document.createElement('div');
    info.className = 'info';
    const nm = document.createElement('div');
    nm.className = 'name';
    nm.textContent = theme.name;
    const ds = document.createElement('div');
    ds.className = 'desc';
    ds.textContent = theme.description || (theme.custom ? 'Пользовательский стиль' : '');
    info.append(nm, ds);

    item.append(dots, info);

    if (theme.custom) {
      const actions = document.createElement('div');
      actions.className = 'actions';

      if (isActive) {
        const check = document.createElement('i');
        check.className = 'ph ph-check-circle style-check';
        actions.append(check);
      }

      const expBtn = document.createElement('button');
      expBtn.type = 'button';
      expBtn.className = 'icon-btn';
      expBtn.title = 'Экспорт';
      expBtn.setAttribute('aria-label', `Экспортировать тему ${theme.name}`);
      expBtn.innerHTML = '<i class="ph ph-download-simple"></i>';
      expBtn.addEventListener('click', (e) => { e.stopPropagation(); exportThemeUI(theme.id); });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'icon-btn';
      delBtn.title = 'Удалить';
      delBtn.setAttribute('aria-label', `Удалить тему ${theme.name}`);
      delBtn.innerHTML = '<i class="ph ph-trash"></i>';
      delBtn.addEventListener('click', (e) => { e.stopPropagation(); deleteThemeUI(theme.id, theme.name); });

      actions.append(expBtn, delBtn);
      item.append(actions);
    } else if (isActive) {
      const check = document.createElement('i');
      check.className = 'ph ph-check-circle style-check';
      item.append(check);
    }

    const apply = () => {
      themeService.applyTheme(theme.id);
      notify(`Стиль: ${theme.name}`);
    };
    item.addEventListener('click', apply);
    item.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); apply(); }
    });

    return item;
  }

  function renderSections() {
    const all = themeService.getThemes();
    const builtin = all.filter((t) => !t.custom);
    const custom = all.filter((t) => t.custom);

    const wrap = document.createElement('div');
    wrap.className = 'styles-sections';

    wrap.append(renderSection({ key: 'builtin', icon: 'ph-package', title: 'Встроенные', items: builtin }));
    wrap.append(renderSection({ key: 'custom', icon: 'ph-user', title: 'Мои стили', items: custom }));

    element.append(wrap);
  }

  // === Импорт темы (dashed drop-area + скрытый input) ===
  function renderImportArea() {
    const wrap = document.createElement('div');
    wrap.className = 'import-area';
    wrap.setAttribute('role', 'button');
    wrap.setAttribute('tabindex', '0');
    wrap.innerHTML = `
      <i class="ph ph-upload-simple"></i>
      <div class="title">Загрузить стиль из файла</div>
      <div class="hint">JSON с полями id, name, css</div>
    `;

    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.style.display = 'none';

    const trigger = () => input.click();
    wrap.addEventListener('click', trigger);
    wrap.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); trigger(); }
    });

    wrap.addEventListener('dragover', (e) => { e.preventDefault(); wrap.classList.add('drag'); });
    wrap.addEventListener('dragleave', () => wrap.classList.remove('drag'));
    wrap.addEventListener('drop', (e) => {
      e.preventDefault();
      wrap.classList.remove('drag');
      const f = e.dataTransfer?.files?.[0];
      if (f) importThemeFile(f);
    });

    input.addEventListener('change', () => {
      const f = input.files && input.files[0];
      if (f) importThemeFile(f);
      input.value = '';
    });

    element.append(wrap, input);
  }

  function importThemeFile(file) {
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const data = JSON.parse(ev.target.result);
        const arr = Array.isArray(data) ? data : [data];
        let imported = 0;
        const errors = [];
        for (const item of arr) {
          if (!item || !item.id || !item.name || !item.css) {
            errors.push('нужны поля id, name, css');
            continue;
          }
          if (!/^[a-z0-9_-]+$/i.test(item.id)) {
            errors.push(`id "${item.id}" недопустим`);
            continue;
          }
          try {
            themeService.saveCustomTheme(item);
            imported++;
          } catch (err) {
            errors.push(err.message);
          }
        }
        if (imported > 0) {
          notify(`Импортировано стилей: ${imported}`, 'success');
        } else {
          notify('Не импортировано: ' + (errors[0] || 'неверный формат'), 'error');
        }
      } catch (err) {
        notify('Ошибка JSON: ' + err.message, 'error');
      }
    };
    reader.onerror = () => notify('Не удалось прочитать файл', 'error');
    reader.readAsText(file);
  }

  function exportThemeUI(id) {
    const t = themeService.getCustomThemes().find((x) => x.id === id);
    if (!t) return;
    const payload = JSON.stringify({
      id: t.id, name: t.name, description: t.description, colors: t.colors, css: t.css
    }, null, 2);
    const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `style-${t.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Стиль экспортирован', 'success');
  }

  function deleteThemeUI(id, name) {
    if (!confirm(`Удалить стиль «${name}»?`)) return;
    const ok = themeService.deleteCustomTheme(id);
    if (ok) notify('Стиль удалён', 'success');
  }

  // === Живое превью: уровень + XP-бар + метрики-стрип ===
  function renderPreview() {
    const label = document.createElement('div');
    label.className = 'section-label';
    label.textContent = 'Предпросмотр';

    const wrap = document.createElement('div');
    wrap.className = 'styles-preview';

    const lvl = gamificationService ? (gamificationService.getState().level || 1) : 1;
    const xp = gamificationService ? (gamificationService.getState().xp || 0) : 0;
    const need = gamificationService ? gamificationService.xpForLevel(lvl) : 100;
    const pct = need > 0 ? Math.min(100, Math.round((xp / need) * 100)) : 0;
    const streak = gamificationService ? (gamificationService.getState().streak || 0) : 0;
    const workouts = gamificationService ? (gamificationService.getState().workoutsCompleted || 0) : 0;

    const cardLvl = document.createElement('div');
    cardLvl.className = 'card sp-card';
    cardLvl.innerHTML = `
      <div class="sp-lvl-top">
        <div class="sp-lvl-left">
          <i class="ph ph-star"></i>
          <div class="sp-lvl-num">${lvl}</div>
          <div class="sp-lvl-label">уровень</div>
        </div>
        <div class="sp-xp">XP <strong>${xp}</strong><span> / ${need}</span></div>
      </div>
      <div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div>
    `;
    wrap.append(cardLvl);

    const metrics = document.createElement('div');
    metrics.className = 'metrics-row';
    metrics.innerHTML = `
      <div class="metric-mini"><div class="val">${streak}</div><div class="lbl">🔥 стрик</div></div>
      <div class="metric-mini"><div class="val">${workouts}</div><div class="lbl">💪 трен.</div></div>
      <div class="metric-mini"><div class="val">${xp}</div><div class="lbl">⚡ XP</div></div>
      <div class="metric-mini"><div class="val">${lvl}</div><div class="lbl">⭐ ур.</div></div>
    `;
    wrap.append(metrics);

    label.append(wrap);
    element.append(label);
  }

  // Полная перерисовка экрана (при смене темы / изменении списка кастомных).
  // Состояние свёрнутости хранится в замыкании collapsed, поэтому не теряется.
  // ВАЖНО: очищаем element целиком, иначе при множественных theme:changed
  // (переключение тем подряд) старые секции/превью накапливаются в DOM.
  function rerenderAll() {
    element.innerHTML = '';
    renderHeader();
    renderSections();
    renderImportArea();
    renderPreview();
  }

  // === Сборка ===
  renderHeader();
  renderSections();
  renderImportArea();
  renderPreview();

  unsubs.push(
    events.on('theme:changed', () => rerenderAll()),
    events.on('theme:list-changed', () => rerenderAll())
  );

  return {
    element,
    destroy() {
      for (const unsub of unsubs) {
        if (typeof unsub === 'function') unsub();
      }
      element.remove();
    }
  };
}
