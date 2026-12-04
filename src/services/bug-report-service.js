// services/bug-report-service.js
// Перенос app/bug-report.js (BugReport) из reference в сервис.
// Репорты хранятся в localStorage (ft_bug_reports, до 50 штук).
// Отличия: ES-модуль, DI, обработчики через addEventListener,
// рендер списка — чистая функция (возвращает HTML-строку).

import { escapeHtml } from '../core/utils.js';

const STORAGE_KEY = 'bug_reports'; // ft_bug_reports
const MAX_REPORTS = 50;

export class BugReportService {
  #storage;
  #events;
  #diagnostics;
  #notify;

  constructor({ storage, events, diagnostics, notify } = {}) {
    if (!storage) throw new Error('BugReportService: storage is required');
    this.#storage = storage;
    this.#events = events ?? null;
    this.#diagnostics = diagnostics ?? null;
    this.#notify = notify ?? null;
  }

  getAll() {
    const list = this.#storage.get(STORAGE_KEY);
    return Array.isArray(list) ? list : [];
  }

  #save(list) {
    this.#storage.set(STORAGE_KEY, (list || []).slice(0, MAX_REPORTS));
    this.#events?.emit('bugreports:changed', { count: (list || []).length });
  }

  add({ title, description, severity = 'medium' }) {
    if (!title || !description) return null;
    const reports = this.getAll();
    reports.unshift({
      id: `bug_${Date.now()}`,
      title: String(title),
      description: String(description),
      severity,
      timestamp: Date.now(),
      status: 'new'
    });
    this.#save(reports);
    this.#diagnostics?.warn('bug-report', `Баг-репорт: ${title}`, {});
    return reports[0];
  }

  removeAt(idx) {
    const reports = this.getAll();
    if (idx < 0 || idx >= reports.length) return false;
    reports.splice(idx, 1);
    this.#save(reports);
    return true;
  }

  clearAll() {
    this.#storage.remove(STORAGE_KEY);
    this.#events?.emit('bugreports:changed', { count: 0 });
  }

  /* ---------- Рендер (чистые функции) ---------- */

  severityColor(sev) {
    if (sev === 'high') return 'var(--accent-error)';
    if (sev === 'medium') return 'var(--accent-warning)';
    return 'var(--accent-success)';
  }

  severityLabel(sev) {
    if (sev === 'high') return 'Высокая';
    if (sev === 'medium') return 'Средняя';
    return 'Низкая';
  }

  /** HTML-список репортов для модалки (полные описания). */
  renderReportsInModal(reports) {
    if (!reports.length) return '';
    let html = '<div style="margin-top:20px;border-top:1px solid var(--border-subtle);padding-top:16px">';
    html += `<h3 style="color:var(--accent-gold);font-family:var(--font-display);margin-bottom:12px;display:flex;align-items:center;gap:8px"><i class="ph ph-list"></i> Мои репорты (${reports.length})</h3>`;
    reports.forEach((r, i) => {
      const color = this.severityColor(r.severity);
      html += `<div style="background:var(--bg-card);border-radius:10px;padding:12px;margin-bottom:8px;border-left:3px solid ${color}">`;
      html += '<div style="display:flex;justify-content:space-between;align-items:start;margin-bottom:6px">';
      html += `<div style="font-weight:600;color:var(--text-primary);flex:1">${escapeHtml(r.title)}</div>`;
      html += `<button class="btn btn-danger" data-bug-delete="${i}" style="padding:4px 8px;font-size:0.75em;margin-left:8px"><i class="ph ph-trash"></i></button>`;
      html += '</div>';
      html += `<div style="font-size:0.8em;opacity:0.7;margin-bottom:6px">${escapeHtml(r.description)}</div>`;
      html += '<div style="font-size:0.75em;opacity:0.6;display:flex;justify-content:space-between">';
      html += `<span style="color:${color};font-weight:600">${this.severityLabel(r.severity)}</span>`;
      html += `<span>${new Date(r.timestamp).toLocaleString('ru-RU')}</span>`;
      html += '</div></div>';
    });
    html += '</div>';
    return html;
  }

  /** HTML-список репортов для dev-страницы (короткие описания). */
  renderReportsList(reports) {
    if (!reports.length) {
      return '<div style="text-align:center;padding:30px;opacity:0.6"><i class="ph ph-bug" style="font-size:2em;color:var(--accent-gold);margin-bottom:10px;display:block"></i>Баг-репортов пока нет</div>';
    }
    let html = '';
    reports.forEach((r, i) => {
      const color = this.severityColor(r.severity);
      const desc = r.description || '';
      const short = desc.length > 100 ? desc.substring(0, 100) + '...' : desc;
      html += `<div class="module-item" style="border-left:3px solid ${color}">`;
      html += `<div style="flex:1"><div style="font-weight:600;font-size:1.05em">${escapeHtml(r.title)}</div>`;
      html += `<div class="text-small" style="margin-top:4px">${escapeHtml(short)}</div>`;
      html += `<div class="text-small" style="margin-top:4px"><span style="color:${color};font-weight:600">${this.severityLabel(r.severity)}</span> · ${new Date(r.timestamp).toLocaleString('ru-RU')}</div></div>`;
      html += `<button class="btn btn-danger" data-bug-delete="${i}" style="padding:8px 14px"><i class="ph ph-trash"></i></button></div>`;
    });
    return html;
  }
}
