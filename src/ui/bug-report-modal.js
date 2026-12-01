// ui/bug-report-modal.js
// Модалка баг-репорта (перенос из архива app/bug-report.js в v3-компонент).
// Форма: заголовок, описание, серьёзность. Ниже — список уже отправленных репортов
// с возможностью удаления. Использует BugReportService (storage + events), без
// window-глобалов. showToast — для уведомлений.

import { createButton } from './primitives/button.js';
import { showToast } from './primitives/toast.js';
import { SEVERITY, SEVERITY_META } from '../services/bug-report-service.js';

export function openBugReportModal({ bugReportService, toastHost } = {}) {
  if (!bugReportService) throw new Error('openBugReportModal: bugReportService is required');

  // Удаляем предыдущую, если открыта.
  const old = document.getElementById('bugReportModal');
  if (old) old.remove();

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.id = 'bugReportModal';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.style.zIndex = '2100';

  const modal = document.createElement('div');
  modal.className = 'modal';
  modal.style.maxWidth = '520px';

  const title = document.createElement('h2');
  title.className = 'modal-title';
  title.innerHTML = '<i class="ph ph-bug"></i> Баг-репорт';
  modal.append(title);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'modal-close';
  closeBtn.setAttribute('aria-label', 'Закрыть');
  closeBtn.innerHTML = '<i class="ph ph-x"></i>';
  closeBtn.addEventListener('click', closeModal);
  modal.append(closeBtn);

  const info = document.createElement('div');
  info.className = 'set-card';
  info.style.cssText = 'margin:0 0 14px 0;padding:12px 14px;display:flex;gap:10px;align-items:start';
  info.innerHTML = '<i class="ph ph-info" style="color:var(--color-accent);font-size:1.2em;margin-top:2px"></i>' +
    '<div style="font-size:0.88em">Нашёл баг? Опиши его — мы исправим!</div>';
  modal.append(info);

  // Заголовок
  const titleLabel = document.createElement('label');
  titleLabel.className = 'bug-field-label';
  titleLabel.textContent = 'Заголовок';
  const titleInput = document.createElement('input');
  titleInput.type = 'text';
  titleInput.className = 'input';
  titleInput.placeholder = 'Короткое описание проблемы';
  titleLabel.append(titleInput);
  modal.append(titleLabel);

  // Описание
  const descLabel = document.createElement('label');
  descLabel.className = 'bug-field-label';
  descLabel.textContent = 'Описание';
  const descInput = document.createElement('textarea');
  descInput.className = 'input';
  descInput.rows = 4;
  descInput.placeholder = 'Что произошло? Шаги для воспроизведения.';
  descInput.style.cssText = 'resize:vertical;font-family:inherit';
  descLabel.append(descInput);
  modal.append(descLabel);

  // Серьёзность
  const sevLabel = document.createElement('label');
  sevLabel.className = 'bug-field-label';
  sevLabel.textContent = 'Серьёзность';
  const sevSelect = document.createElement('select');
  sevSelect.className = 'input';
  for (const s of Object.values(SEVERITY)) {
    const opt = document.createElement('option');
    opt.value = s;
    opt.textContent = SEVERITY_META[s].label;
    if (s === SEVERITY.MEDIUM) opt.selected = true;
    sevSelect.append(opt);
  }
  sevLabel.append(sevSelect);
  modal.append(sevLabel);

  // Кнопки
  const actions = document.createElement('div');
  actions.style.cssText = 'display:flex;gap:10px;justify-content:flex-end;margin-top:6px';
  const cancelBtn = createButton({ label: 'Отмена', variant: 'secondary', onClick: closeModal });
  const submitBtn = createButton({
    label: 'Отправить', variant: 'primary', icon: 'ph-paper-plane-tilt',
    onClick: () => submit()
  });
  actions.append(cancelBtn, submitBtn);
  modal.append(actions);

  // Список существующих репортов
  const listWrap = document.createElement('div');
  listWrap.className = 'bug-list-wrap';
  modal.append(listWrap);
  renderReportsList(listWrap);

  overlay.append(modal);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) closeModal(); });
  document.addEventListener('keydown', onKey);
  document.body.append(overlay);
  titleInput.focus();

  function onKey(e) {
    if (e.key === 'Escape') closeModal();
  }

  function closeModal() {
    overlay.remove();
    document.removeEventListener('keydown', onKey);
  }

  function submit() {
    const title = titleInput.value.trim();
    const description = descInput.value.trim();
    if (!title || !description) {
      showToast(toastHost, 'Заполни заголовок и описание', { variant: 'error' });
      return;
    }
    try {
      bugReportService.add({ title, description, severity: sevSelect.value });
      showToast(toastHost, 'Баг-репорт сохранён! Спасибо!', { variant: 'success' });
      titleInput.value = '';
      descInput.value = '';
      sevSelect.value = SEVERITY.MEDIUM;
      renderReportsList(listWrap);
    } catch (err) {
      showToast(toastHost, 'Ошибка: ' + err.message, { variant: 'error' });
    }
  }

  function renderReportsList(container) {
    container.innerHTML = '';
    const reports = bugReportService.getAll();
    if (reports.length === 0) {
      container.innerHTML = '<div class="bug-empty"><i class="ph ph-bug"></i>Баг-репортов пока нет</div>';
      return;
    }
    const head = document.createElement('div');
    head.className = 'bug-list-head';
    head.innerHTML = `<i class="ph ph-list"></i> Мои репорты (${reports.length})`;
    container.append(head);

    for (const r of reports) {
      const meta = SEVERITY_META[r.severity] || SEVERITY_META.medium;
      const row = document.createElement('div');
      row.className = 'bug-report-row';
      row.style.borderLeftColor = meta.color;
      const top = document.createElement('div');
      top.style.cssText = 'display:flex;justify-content:space-between;align-items:start;gap:8px';
      const t = document.createElement('div');
      t.style.cssText = 'font-weight:600;flex:1';
      t.textContent = r.title;
      const del = createButton({
        variant: 'danger', icon: 'ph-trash', ariaLabel: 'Удалить репорт',
        onClick: () => {
          bugReportService.remove(r.id);
          renderReportsList(container);
        }
      });
      del.style.cssText = 'padding:4px 8px;font-size:0.75em;min-height:28px';
      top.append(t, del);
      const d = document.createElement('div');
      d.className = 'bug-report-desc';
      d.textContent = r.description;
      const foot = document.createElement('div');
      foot.className = 'bug-report-foot';
      foot.innerHTML = `<span style="color:${meta.color};font-weight:600">${meta.label}</span>` +
        `<span>${new Date(r.timestamp).toLocaleString('ru-RU')}</span>`;
      row.append(top, d, foot);
      container.append(row);
    }
  }
}
