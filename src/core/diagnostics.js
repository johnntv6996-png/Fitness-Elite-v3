export const LOG_LEVELS = Object.freeze({
  DEBUG: 'debug',
  INFO: 'info',
  WARN: 'warn',
  ERROR: 'error'
});

export class Diagnostics {
  #entries;
  #maxEntries;
  #enabled;

  constructor({ maxEntries = 200, enabled = true } = {}) {
    this.#entries = [];
    this.#maxEntries = maxEntries;
    this.#enabled = enabled;
  }

  get entries() {
    return [...this.#entries];
  }

  debug(scope, message, data = {}) {
    this.#add(LOG_LEVELS.DEBUG, scope, message, data);
  }

  info(scope, message, data = {}) {
    this.#add(LOG_LEVELS.INFO, scope, message, data);
  }

  warn(scope, message, data = {}) {
    this.#add(LOG_LEVELS.WARN, scope, message, data);
  }

  error(scope, message, data = {}) {
    this.#add(LOG_LEVELS.ERROR, scope, message, data);
  }

  clear() {
    this.#entries = [];
  }

  #add(level, scope, message, data) {
    if (!this.#enabled) return;

    const entry = {
      id: `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
      timestamp: new Date().toISOString(),
      level,
      scope,
      message,
      data
    };

    this.#entries.push(entry);

    if (this.#entries.length > this.#maxEntries) {
      this.#entries.shift();
    }

    this.#print(entry);
  }

  #print(entry) {
    const prefix = `[FE][${entry.level.toUpperCase()}][${entry.scope}]`;

    if (entry.level === LOG_LEVELS.ERROR) {
      console.error(prefix, entry.message, entry.data);
      return;
    }

    if (entry.level === LOG_LEVELS.WARN) {
      console.warn(prefix, entry.message, entry.data);
      return;
    }

    console.log(prefix, entry.message, entry.data);
  }
}