// core/storage.js
// JSON-обёртка над localStorage с префиксом.
// Усиления vs v3:
// - has() ловит исключения (как get/set/remove).
// - добавлены keys() и clear() — нужны для экспорта/импорта данных.
// - set/remove эмитят 'storage:changed' с {key, fullKey, value?} через переданный
//   events — сервисы больше не дублируют этот emit, а просто слушают шину.
// - get() возвращает копию (structuredClone) чтобы мутации результата не портили кэш.

export class Storage {
  #prefix;
  #driver;
  #diagnostics;
  #events;

  constructor({ prefix, driver, events, diagnostics } = {}) {
    if (!prefix) {
      throw new Error('Storage: prefix is required');
    }

    this.#prefix = prefix;
    this.#driver = driver ?? window.localStorage;
    this.#events = events ?? null;
    this.#diagnostics = diagnostics ?? null;
  }

  get(key) {
    const fullKey = this.#key(key);

    try {
      const raw = this.#driver.getItem(fullKey);
      if (raw === null) return null;

      const parsed = JSON.parse(raw);
      return this.#clone(parsed);
    } catch (error) {
      this.#error('get', fullKey, error);
      return null;
    }
  }

  set(key, value) {
    const fullKey = this.#key(key);

    try {
      this.#driver.setItem(fullKey, JSON.stringify(value));
      this.#emitChange(key, value);
      return true;
    } catch (error) {
      this.#error('set', fullKey, error);
      return false;
    }
  }

  remove(key) {
    const fullKey = this.#key(key);

    try {
      this.#driver.removeItem(fullKey);
      this.#emitChange(key, null);
      return true;
    } catch (error) {
      this.#error('remove', fullKey, error);
      return false;
    }
  }

  has(key) {
    try {
      return this.#driver.getItem(this.#key(key)) !== null;
    } catch (error) {
      this.#error('has', this.#key(key), error);
      return false;
    }
  }

  /**
   * Список ключей (без префикса), хранящихся в этом хранилище.
   */
  keys() {
    try {
      const out = [];
      for (let i = 0; i < this.#driver.length; i++) {
        const fullKey = this.#driver.key(i);
        if (typeof fullKey === 'string' && fullKey.startsWith(this.#prefix)) {
          out.push(fullKey.slice(this.#prefix.length));
        }
      }
      return out;
    } catch (error) {
      this.#error('keys', this.#prefix, error);
      return [];
    }
  }

  /**
   * Полностью очистить ключи этого хранилища (только с текущим префиксом).
   */
  clear() {
    try {
      const keys = this.keys();
      for (const k of keys) {
        this.#driver.removeItem(this.#key(k));
        this.#emitChange(k, null);
      }
      return true;
    } catch (error) {
      this.#error('clear', this.#prefix, error);
      return false;
    }
  }

  #key(key) {
    return `${this.#prefix}${key}`;
  }

  #clone(value) {
    if (value === null || typeof value !== 'object') return value;
    try {
      return structuredClone(value);
    } catch {
      // structuredClone падает на функциях/DOM-узлах; для JSON-данных не актуально,
      // но на всякий случай — JSON-круг.
      return JSON.parse(JSON.stringify(value));
    }
  }

  #emitChange(key, value) {
    if (!this.#events) return;
    this.#events.emit('storage:changed', { key, value });
  }

  #error(operation, key, error) {
    if (!this.#diagnostics) {
      // eslint-disable-next-line no-console
      console.error(`[FE][Storage] ${operation} failed: ${key}`, error);
      return;
    }

    this.#diagnostics.error('storage', `Storage ${operation} failed`, {
      key,
      error: error?.message ?? String(error)
    });
  }
}
