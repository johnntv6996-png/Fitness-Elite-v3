// modules/settings-page.js
// Приведено к v2 (modules/settings.js): 3 компактные карточки с инлайн-контролами
// (НЕ модалки, как было раньше):
//   1. Интерфейс — выбор темы (select) + toggle подсказок на главной.
//   2. Резервное копирование — экспорт/импорт JSON.
//   3. Система — текущий контур + сброс данных + сброс онбординга.
// Контролы живут прямо в .set-row (описание слева + контрол справа).

import { createButton } from '../ui/primitives/button.js';
import { showToast } from '../ui/primitives/toast.js';
import { Environment, ENVIRONMENTS } from '../core/environment.js';

export function createSettingsPage({
  settingsService,
  themeService,
  onboardingService,
  dataService,
  environment,
  confirmation,
  events,
  toastHost,
  onNavigate
} = {}) {
  if (!settingsService) throw new Error('SettingsPage: settingsService is required');
  if (!themeService) throw new Error('SettingsPage: themeService is required');
  if (!confirmation) throw new Error('SettingsPage: confirmation is required');
  if (!events) throw new Error('SettingsPage: events is required');
  if (!toastHost) throw new Error('SettingsPage: toastHost is required');

  const element = document.createElement('div');
  element.className = 'settings-page';

  const unsubs = [];
  let themeCardEl = null;

  function notify(message, variant = 'info') {
    if (toastHost) showToast(toastHost, message, { variant });
  }

  function renderHeader() {
    const title = document.createElement('h1');
    title.className = 'page-title';
    title.innerHTML = '<i class="ph ph-gear"></i> Настройки';
    const desc = document.createElement('p');
    desc.className = 'page-description';
    desc.textContent = 'Интерфейс, резервное копирование и система.';
    element.append(title, desc);
  }

  // === Карточка «Профиль» — имя + аватар (перенос из архива settings.js) ===
  let profileCardEl = null;

  function renderProfileCard() {
    const card = document.createElement('div');
    card.className = 'set-card';

    const h3 = document.createElement('h3');
    h3.innerHTML = '<i class="ph ph-user-circle"></i> Профиль';
    card.append(h3);

    const settings = settingsService.getSettings();
    const avatar = settings.avatar || null;

    // Превью аватара
    const preview = document.createElement('div');
    preview.className = 'avatar-preview';
    if (avatar && avatar.startsWith('data:image')) {
      const img = document.createElement('img');
      img.src = avatar;
      img.alt = 'avatar';
      preview.append(img);
    } else if (avatar) {
      const ic = document.createElement('i');
      ic.className = `ph ${avatar}`;
      preview.append(ic);
    } else {
      const ic = document.createElement('i');
      ic.className = 'ph ph-user-circle';
      preview.append(ic);
    }
    card.append(preview);

    // Кнопки аватара
    const avatarBtns = document.createElement('div');
    avatarBtns.className = 'avatar-btns';

    const uploadBtn = createButton({
      label: 'Фото', variant: 'primary', icon: 'ph-upload-simple',
      onClick: () => uploadAvatar()
    });
    avatarBtns.append(uploadBtn);

    if (avatar) {
      const iconBtn = createButton({
        label: 'Иконка', variant: 'secondary', icon: 'ph-smiley',
        onClick: () => chooseIconAvatar()
      });
      const removeBtn = createButton({
        label: 'Удалить', variant: 'danger', icon: 'ph-trash',
        onClick: () => {
          if (!confirm('Удалить аватар?')) return;
          settingsService.saveAvatar(null);
          notify('Аватар удалён');
          rerenderProfileCard();
        }
      });
      avatarBtns.append(iconBtn, removeBtn);
    }
    card.append(avatarBtns);

    // Имя
    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.className = 'input';
    nameInput.value = settings.name || '';
    nameInput.placeholder = 'Введи своё имя';
    nameInput.addEventListener('change', () => {
      settingsService.saveSettings({ name: nameInput.value.trim() });
      notify('Имя сохранено');
    });
    card.append(makeRow('Имя', 'Отображается на главном экране и в профиле', nameInput));

    // Мини-опрос после подхода (перенос из архива: disableMiniSurvey)
    const surveyOn = !settings.disableMiniSurvey;
    const switchLabel = document.createElement('label');
    switchLabel.className = 'set-switch';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = surveyOn;
    const slider = document.createElement('span');
    slider.className = 'set-slider';
    switchLabel.append(cb, slider);
    cb.addEventListener('change', () => {
      settingsService.saveSettings({ disableMiniSurvey: !cb.checked });
      notify(cb.checked ? 'Мини-опрос включён' : 'Мини-опрос отключён');
    });
    card.append(makeRow('Мини-опрос после подхода', 'Подходы помечаются с вопросами о самочувствии', switchLabel));

    profileCardEl = card;
    element.append(card);
  }

  function rerenderProfileCard() {
    const nextSibling = profileCardEl ? profileCardEl.nextSibling : null;
    if (profileCardEl) profileCardEl.remove();
    renderProfileCard();
    if (nextSibling && profileCardEl) {
      element.insertBefore(profileCardEl, nextSibling);
    }
  }

  function uploadAvatar() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = (e) => {
      const file = e.target.files[0];
      if (!file) return;
      if (file.size > 2 * 1024 * 1024) {
        notify('Файл слишком большой. Максимум 2 МБ.', 'error');
        return;
      }
      const reader = new FileReader();
      reader.onload = (ev) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const size = 200;
          canvas.width = size; canvas.height = size;
          const ctx = canvas.getContext('2d');
          const minDim = Math.min(img.width, img.height);
          const sx = (img.width - minDim) / 2;
          const sy = (img.height - minDim) / 2;
          ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);
          settingsService.saveAvatar(canvas.toDataURL('image/jpeg', 0.85));
          notify('Аватар обновлён');
          rerenderProfileCard();
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    };
    input.click();
  }

  function chooseIconAvatar() {
    const icons = [
      'ph-user-circle', 'ph-barbell', 'ph-sword', 'ph-person-simple-run',
      'ph-person-simple-bike', 'ph-person-simple-swim', 'ph-flame',
      'ph-lightning', 'ph-star', 'ph-crown', 'ph-diamond', 'ph-trophy', 'ph-rocket'
    ];
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.style.zIndex = '2100';
    const modal = document.createElement('div');
    modal.className = 'ex-modal-content';
    modal.style.maxWidth = '420px';
    modal.innerHTML = '<button class="modal-close" aria-label="Закрыть"><i class="ph ph-x"></i></button>' +
      '<h3 style="margin-top:0;color:var(--color-accent)">Выбери иконку</h3>';
    const grid = document.createElement('div');
    grid.style.cssText = 'display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:12px';
    for (const ic of icons) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'icon-pick-btn';
      b.innerHTML = `<i class="ph ${ic}"></i>`;
      b.title = ic;
      b.addEventListener('click', () => {
        settingsService.saveAvatar(ic);
        overlay.remove();
        notify('Аватар обновлён');
        rerenderProfileCard();
      });
      grid.append(b);
    }
    modal.append(grid);
    overlay.append(modal);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
    modal.querySelector('.modal-close').addEventListener('click', () => overlay.remove());
    document.body.append(overlay);
  }

  // Строка настройки: описание слева, контрол справа.
  function makeRow(labelText, subText, controlEl) {
    const row = document.createElement('div');
    row.className = 'set-row';

    const info = document.createElement('div');
    info.style.cssText = 'min-width:0';
    const label = document.createElement('div');
    label.style.cssText = 'font-weight:600;font-size:0.95em';
    label.textContent = labelText;
    info.append(label);
    if (subText) {
      const sub = document.createElement('div');
      sub.style.cssText = 'font-size:0.78em;opacity:0.65;margin-top:2px';
      sub.textContent = subText;
      info.append(sub);
    }

    const control = document.createElement('div');
    control.style.cssText = 'flex-shrink:0';
    control.append(controlEl);

    row.append(info, control);
    return row;
  }

  // === Карточка «Интерфейс» — тема (select) + toggle подсказок ===
  function renderThemeCard() {
    const card = document.createElement('div');
    card.className = 'set-card';

    const h3 = document.createElement('h3');
    h3.innerHTML = '<i class="ph ph-sliders"></i> Интерфейс';
    card.append(h3);

    // Тема оформления — select с темами. Полный менеджер (превью-точки,
    // импорт/удаление кастомных тем) живёт на отдельном экране «Стили»,
    // сюда даём лишь быстрый select + ссылку-переход.
    const themeSelect = document.createElement('select');
    themeSelect.className = 'ex-sort';
    themeSelect.style.cssText = 'min-width:150px';
    const current = themeService.getCurrentTheme();
    for (const theme of themeService.getThemes()) {
      const opt = document.createElement('option');
      opt.value = theme.id;
      opt.textContent = theme.name;
      if (theme.id === current?.id) opt.selected = true;
      themeSelect.append(opt);
    }
    themeSelect.addEventListener('change', () => {
      themeService.applyTheme(themeSelect.value);
      notify('Тема изменена');
    });
    card.append(makeRow('Тема оформления', 'Цветовая схема всего приложения', themeSelect));

    // Ссылка на полноценный менеджер стилей (импорт/удаление кастомных, превью).
    const stylesLink = createButton({
      label: 'Открыть менеджер стилей',
      variant: 'secondary',
      icon: 'ph-palette',
      onClick: () => { if (onNavigate) onNavigate('styles'); }
    });
    stylesLink.style.cssText = 'width:100%;margin-top:10px';
    card.append(stylesLink);

    // Подсказки в приложении — toggle (как в v2 .set-switch). Отключает ВСЕ
    // подсказки через body.hints-hidden + маркер .app-hint, не только на главной.
    const hintsOn = !settingsService.getSettings().disableHints;
    const switchLabel = document.createElement('label');
    switchLabel.className = 'set-switch';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = hintsOn;
    const slider = document.createElement('span');
    slider.className = 'set-slider';
    switchLabel.append(cb, slider);
    cb.addEventListener('change', () => {
      settingsService.saveSettings({ disableHints: !cb.checked });
      notify(cb.checked ? 'Подсказки включены' : 'Подсказки скрыты');
    });
    card.append(makeRow('Подсказки в приложении', 'Тултипы, справка и подсказки везде, где они есть', switchLabel));

    themeCardEl = card;
    element.append(card);
  }

  function rerenderThemeCard() {
    const nextSibling = themeCardEl ? themeCardEl.nextSibling : null;
    if (themeCardEl) themeCardEl.remove();
    renderThemeCard();
    // renderThemeCard делает element.append(card) — переносит карточку в конец.
    // Возвращаем её на прежнее место (перед тем, что шло следом), иначе при
    // смене темы карточка «Интерфейс» улетает в конец страницы.
    if (nextSibling && themeCardEl) {
      element.insertBefore(themeCardEl, nextSibling);
    }
  }

  // === Карточка «Резервное копирование» — экспорт/импорт JSON ===
  function renderBackupCard() {
    const card = document.createElement('div');
    card.className = 'set-card';

    const h3 = document.createElement('h3');
    h3.innerHTML = '<i class="ph ph-database"></i> Резервное копирование';
    card.append(h3);

    const desc = document.createElement('div');
    desc.style.cssText = 'font-size:0.85em;opacity:0.75;margin-bottom:12px;line-height:1.5';
    desc.textContent = 'Сохрани базу упражнений, план, историю и прогресс в JSON-файл или восстанови из него.';
    card.append(desc);

    const grid = document.createElement('div');
    grid.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:8px';

    const exportBtn = createButton({
      label: 'Экспорт JSON',
      variant: 'primary',
      icon: 'ph-download-simple',
      onClick: async () => {
        if (!dataService) { notify('Экспорт недоступен', 'error'); return; }
        try {
          const backup = await dataService.exportData();
          const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          const today = new Date().toISOString().slice(0, 10);
          link.download = `fitness-elite-backup-${today}.json`;
          link.click();
          URL.revokeObjectURL(url);
          notify('Резервная копия скачана', 'success');
        } catch (err) {
          notify('Не удалось экспортировать', 'error');
        }
      }
    });
    exportBtn.style.cssText = 'width:100%;min-height:48px;white-space:normal';

    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.json,application/json';
    fileInput.style.display = 'none';

    const importBtn = createButton({
      label: 'Импорт JSON',
      variant: 'secondary',
      icon: 'ph-upload-simple',
      onClick: () => fileInput.click()
    });
    importBtn.style.cssText = 'width:100%;min-height:48px;white-space:normal';

    fileInput.addEventListener('change', async () => {
      const file = fileInput.files && fileInput.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const backup = JSON.parse(text);
        const count = await dataService.importData(backup);
        notify(`Восстановлено записей: ${count}`, 'success');
      } catch (err) {
        notify('Ошибка импорта: ' + (err?.message || 'неверный файл'), 'error');
      }
      fileInput.value = '';
    });

    grid.append(exportBtn, importBtn);
    card.append(grid, fileInput);
    element.append(card);
  }

  // === Карточка «Система» — контур + сброс ===
  function renderSystemCard() {
    const card = document.createElement('div');
    card.className = 'set-card';

    const h3 = document.createElement('h3');
    h3.innerHTML = '<i class="ph ph-wrench"></i> Система';
    card.append(h3);

    // Контур работы: реальные переключатели DEV / PROD. Переключение
    // перезагружает приложение (storage-префикс меняется, данные изолированы).
    const isDev = environment ? environment.isDev : false;
    const envWrap = document.createElement('div');
    envWrap.style.cssText = 'display:flex;gap:6px;align-items:center;flex-wrap:wrap';

    const envInfo = document.createElement('span');
    envInfo.style.cssText = 'font-size:0.7em;opacity:0.6;margin-right:4px';
    envInfo.textContent = isDev ? 'сейчас: DEV' : 'сейчас: PROD';
    envWrap.append(envInfo);

    const devBtn = createButton({
      label: 'DEV',
      variant: isDev ? 'primary' : 'secondary',
      onClick: async () => {
        if (isDev) return;
        const ok = await confirmation.confirm({
          title: 'Сменить контур на DEV',
          message: 'Переключиться в песочницу (DEV)? Данные контуров изолированы. Приложение перезагрузится.',
          confirmText: 'Переключить',
          cancelText: 'Отмена'
        });
        if (ok) Environment.switchTo(ENVIRONMENTS.LOCAL_DEV);
      }
    });
    devBtn.style.cssText = 'padding:6px 12px;font-size:0.78em;min-height:auto';

    const prodBtn = createButton({
      label: 'PROD',
      variant: !isDev ? 'primary' : 'secondary',
      onClick: async () => {
        if (!isDev) return;
        const ok = await confirmation.confirm({
          title: 'Сменить контур на PROD',
          message: 'Переключиться в основной контур (PROD)? Данные контуров изолированы. Приложение перезагрузится.',
          confirmText: 'Переключить',
          cancelText: 'Отмена'
        });
        if (ok) Environment.switchTo(ENVIRONMENTS.PROD);
      }
    });
    prodBtn.style.cssText = 'padding:6px 12px;font-size:0.78em;min-height:auto';

    envWrap.append(devBtn, prodBtn);
    card.append(makeRow('Контур работы', 'DEV — песочница, PROD — основной. Данные изолированы, нужен перезапуск', envWrap));

    // Сброс данных — полная очистка (через dataService.clearAllData).
    const resetBtn = createButton({
      label: 'Очистить',
      variant: 'danger',
      icon: 'ph-trash',
      onClick: async () => {
        const ok1 = await confirmation.confirm({
          title: 'Сброс данных',
          message: 'Удалить ВСЕ данные (упражнения, план, историю, прогресс)? Это действие необратимо.',
          confirmText: 'Удалить всё',
          cancelText: 'Отмена'
        });
        if (!ok1) return;
        const ok2 = await confirmation.confirm({
          title: 'Подтверждение',
          message: 'Действительно удалить все данные без возможности восстановления?',
          confirmText: 'Да, удалить',
          cancelText: 'Отмена'
        });
        if (!ok2) return;
        try {
          await dataService.clearAllData();
          notify('Все данные очищены', 'success');
        } catch (err) {
          notify('Не удалось очистить данные', 'error');
        }
      }
    });
    resetBtn.style.cssText = 'padding:8px 14px;font-size:0.85em';
    const resetLabel = document.createElement('div');
    resetLabel.style.cssText = 'font-weight:600;font-size:0.95em;color:var(--color-danger)';
    resetLabel.textContent = 'Сброс данных';
    const resetSub = document.createElement('div');
    resetSub.style.cssText = 'font-size:0.78em;opacity:0.65;margin-top:2px';
    resetSub.textContent = 'Очистить упражнения, план, историю, прогресс';
    const resetInfo = document.createElement('div');
    resetInfo.style.cssText = 'min-width:0';
    resetInfo.append(resetLabel, resetSub);
    const resetRow = document.createElement('div');
    resetRow.className = 'set-row';
    resetRow.append(resetInfo, resetBtn);
    card.append(resetRow);

    // Пройти онбординг заново.
    const reonboardBtn = createButton({
      label: 'Сбросить',
      variant: 'secondary',
      icon: 'ph-arrow-counter-clockwise',
      onClick: async () => {
        const ok = await confirmation.confirm({
          title: 'Сброс онбординга',
          message: 'Сбросить профиль (цель, уровень, дни, имя) и пройти онбординг заново? Тренировки и дневник сохранятся.',
          confirmText: 'Сбросить',
          cancelText: 'Отмена'
        });
        if (!ok) return;
        onboardingService.reset();
        notify('Онбординг сброшен', 'success');
        if (onNavigate) onNavigate('onboarding');
      }
    });
    reonboardBtn.style.cssText = 'padding:8px 14px;font-size:0.85em';
    card.append(makeRow('Пройти онбординг заново', 'Сбросить профиль и начальный план', reonboardBtn));

    element.append(card);
  }

  // === Сборка ===
  renderHeader();
  renderProfileCard();
  renderThemeCard();
  renderBackupCard();
  renderSystemCard();

  unsubs.push(
    events.on('theme:changed', () => rerenderThemeCard()),
    events.on('theme:list-changed', () => rerenderThemeCard())
    // settings:updated намеренно НЕ перерисовывает карточку «Интерфейс»:
    // toggle подсказок управляется через body.hints-hidden (CSS) и не требует
    // перерисовки. Раньше здесь был rerenderThemeCard(), который делал
    // element.append(card) — карточка улетала в конец страницы (прыжок).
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
