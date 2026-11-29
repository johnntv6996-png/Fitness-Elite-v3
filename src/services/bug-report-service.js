// services/bug-report-service.js
// Баг-репорты пользователя: заголовок, описание, серьёзность. Хранятся в storage
// (ключ 'bug_reports'). Перенос логики из архива app/bug-report.js в v3-сервис:
// вместо localStorage напрямую — Storage с префиксом контура, вместо window-глобалов
// — класс с событиями и диагностикой.

const STORAGE_KEY = 'bug_reports';

export const SEVERITY = Object.freeze({
  LOW: 'low',
  MEDIUM: 'medium',
  HIGH: 'high'
});

export const SEVERITY_META = Object.freeze({
  low: { label: 'Низкая', color: 'var(--color-success)' },
  medium: { label: 'Средняя', color: 'var(--color-warning)' },
  high: { label: 'Высокая', color: 'var(--color-danger)' }
});

export class BugReportService {
  #storage;
  #events;
  #diagnostics;

  constructor({ storage, events, diagnostics } = {}) {
    if (!storage) throw new Error('BugReportService: storage is required');
    if (!events) throw new Error('BugReportService: events is required');
    if (!diagnostics) throw new Error('BugReportService: diagnostics is required');
    this.#storage = storage;
    this.#events = events;
    this.#diagnostics = diagnostics;
  }

  getAll() {
    const list = this.#storage.get(STORAGE_KEY);
    return Array.isArray(list) ? list : [];
  }

  /**
   * Добавить баг-репорт.
   * @param {{title:string, description:string, severity?:string}} input
   */
  add({ title, description, severity = SEVERITY.MEDIUM } = {}) {
    const t = String(title || '').trim();
    const d = String(description || '').trim();
    if (!t || !d) {
      throw new Error('BugReportService: title and description are required');
    }
    const sev = Object.values(SEVERITY).includes(severity) ? severity : SEVERITY.MEDIUM;

    const report = {
      id: 'bug_' + Date.now() + '_' + Math.random().toString(16).slice(2, 6),
      title: t,
      description: d,
      severity: sev,
      status: 'new',
      timestamp: Date.now(),
      createdAt: new Date().toISOString()
    };

    const list = this.getAll();
    list.unshift(report);
    this.#storage.set(STORAGE_KEY, list);

    this.#diagnostics.warn('bug-report', 'New bug report', { id: report.id, severity: sev });
    this.#events.emit('bug-report:added', report);
    this.#events.emit('bug-report:changed', { count: list.length });
    return report;
  }

  remove(id) {
    const list = this.getAll();
    const next = list.filter((r) => r.id !== id);
    if (next.length === list.length) return false;
    this.#storage.set(STORAGE_KEY, next);
    this.#events.emit('bug-report:changed', { count: next.length });
    return true;
  }

  clearAll() {
    this.#storage.set(STORAGE_KEY, []);
    this.#events.emit('bug-report:changed', { count: 0 });
  }

  getCount() {
    return this.getAll().length;
  }
}
