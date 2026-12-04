// ui/bug-report-modal.js
// Перенос app/bug-report.js (модалка BugReport) из reference.
// Форма: заголовок, описание, серьёзность + список сохранённых репортов.
// Отличия: обработчики через addEventListener (вместо inline onclick),
// сервис передаётся параметром.

import { escapeHtml } from '../core/utils.js';

export function openBugReportModal({ bugReportService, notify } = {}) {
  if (!bugReportService) throw new Error('bugReportModal: bugReportService is required');

  const old = document.getElementById('bugReportModal');
  if (old) old.remove();

  const reports = bugReportService.getAll();

  const modal = document.createElement('div');
  modal.className = 'ex-modal';
  modal.id = 'bugReportModal';
  modal.style.zIndex = '2100';

  const content = document.createElement('div');
  content.className = 'ex-modal-content';
  content.style.maxWidth = '500px';

  content.innerHTML =
    '<button id="bugCloseBtn" style="float:right;background:transparent;border:none;color:var(--text-secondary);font-size:1.5em;cursor:pointer" aria-label="Закрыть"><i class="ph ph-x"></i></button>' +
    '<h2 style="font-family:var(--font-display);color:var(--accent-gold);margin-top:0;display:flex;align-items:center;gap:10px"><i class="ph ph-bug"></i> Баг-репорт</h2>' +
    '<div style="background:var(--accent-gold-dim);border:1px solid var(--border-gold);border-radius:10px;padding:12px 16px;margin-bottom:16px;font-size:0.9em;display:flex;align-items:start;gap:10px">' +
      '<i class="ph ph-info" style="color:var(--accent-gold);font-size:1.2em;margin-top:2px"></i>' +
      '<div>Нашёл баг? Опиши его — мы исправим!</div>' +
    '</div>' +
    '<div style="margin-bottom:12px"><label style="display:block;margin-bottom:6px;font-weight:600;font-size:0.9em">Заголовок:</label>' +
      '<input type="text" id="bugTitle" placeholder="Короткое описание проблемы" style="width:100%;padding:10px;background:var(--bg-primary);border:1px solid var(--border-subtle);border-radius:8px;color:var(--text-primary);font-size:1em"></div>' +
    '<div style="margin-bottom:12px"><label style="display:block;margin-bottom:6px;font-weight:600;font-size:0.9em">Описание:</label>' +
      '<textarea id="bugDescription" rows="4" placeholder="Что произошло?" style="width:100%;padding:10px;background:var(--bg-primary);border:1px solid var(--border-subtle);border-radius:8px;color:var(--text-primary);font-size:1em;resize:vertical;font-family:var(--font-primary)"></textarea></div>' +
    '<div style="margin-bottom:16px"><label style="display:block;margin-bottom:6px;font-weight:600;font-size:0.9em">Серьёзность:</label>' +
      '<select id="bugSeverity" style="width:100%;padding:10px;background:var(--bg-primary);border:1px solid var(--border-subtle);border-radius:8px;color:var(--text-primary);font-size:1em">' +
        '<option value="low">🟢 Низкая</option>' +
        '<option value="medium" selected>🟡 Средняя</option>' +
        '<option value="high">🔴 Высокая</option>' +
      '</select></div>' +
    '<div style="display:flex;gap:10px;justify-content:flex-end">' +
      '<button class="btn btn-secondary" id="bugCancelBtn">Отмена</button>' +
      '<button class="btn btn-primary" id="bugSubmitBtn"><i class="ph ph-paper-plane-tilt"></i> Отправить</button>' +
    '</div>' +
    bugReportService.renderReportsInModal(reports);

  modal.append(content);
  document.body.append(modal);

  const close = () => modal.remove();
  content.querySelector('#bugCloseBtn').onclick = close;
  content.querySelector('#bugCancelBtn').onclick = close;
  modal.onclick = (e) => { if (e.target === modal) close(); };

  content.querySelector('#bugSubmitBtn').onclick = () => {
    const titleEl = content.querySelector('#bugTitle');
    const descEl = content.querySelector('#bugDescription');
    const sevEl = content.querySelector('#bugSeverity');
    if (!titleEl || !descEl || !sevEl) return;

    const title = titleEl.value.trim();
    const description = descEl.value.trim();

    if (!title || !description) {
      notify?.warn('Заполни заголовок и описание');
      return;
    }

    bugReportService.add({ title, description, severity: sevEl.value });
    close();
    notify?.success('Баг-репорт сохранён! Спасибо!');
  };

  // Удаление репорта из списка в модалке
  content.querySelectorAll('[data-bug-delete]').forEach((btn) => {
    btn.onclick = () => {
      if (!confirm('Удалить этот репорт?')) return;
      bugReportService.removeAt(Number(btn.dataset.bugDelete));
      close();
      openBugReportModal({ bugReportService, notify });
    };
  });
}
