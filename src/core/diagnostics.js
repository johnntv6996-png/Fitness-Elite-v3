// core/diagnostics.js
// Замена app/logger.js из reference: журнал событий с уровнями.
// Пишет в консоль браузера и хранит последние записи в памяти
// (для экрана «Разработчику» и баг-репортов).

export const LOG_LEVELS = Object.freeze({
  DEBUG: 'debug',
  INFO: 'info',
  WARN: 'warn',
  ERROR: 'error'
});

export class Diagnostics {
  #entries = [];
  #maxEntries;
  #enabled;

  constructor({ maxEntries = 500, enabled = true } = {}) {
    this.#maxEntries = maxEntries;
    this.#enabled = enabled;
  }

  get entries() {
    return [...this.#entries];
  }

  // Совместимость со старым API Logger.log(message, type).
  log(message, type = 'info') {
    const level = ['debug', 'info', 'warn', 'error'].includes(type) ? type : 'info';
    this.#add(level, 'app', String(message), {});
  }

  debug(scope, message, data = {}) { this.#add(LOG_LEVELS.DEBUG, scope, message, data); }
  info(scope, message, data = {}) { this.#add(LOG_LEVELS.INFO, scope, message, data); }
  warn(scope, message, data = {}) { this.#add(LOG_LEVELS.WARN, scope, message, data); }
  error(scope, message, data = {}) { this.#add(LOG_LEVELS.ERROR, scope, message, data); }

  clear() {
    this.#entries = [];
  }

  #add(level, scope, message, data) {
    if (!this.#enabled) return;

    const timestamp = new Date().toLocaleTimeString();
    const entry = {
      id: `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
      timestamp,
      at: new Date().toISOString(),
      level,
      scope,
      message: String(message),
      data
    };

    this.#entries.push(entry);
    if (this.#entries.length > this.#maxEntries) this.#entries.shift();

    // Дублируем в консоль браузера (F12) — как Logger в reference.
    const line = `[${timestamp}] [${scope}] ${message}`;
    if (level === 'error') console.error(line, data);
    else if (level === 'warn') console.warn(line, data);
    else console.log(line, data);
  }
}
