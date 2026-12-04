// core/storage.js
// Замена Core.storage из reference (обёртка над localStorage с префиксом ft_).
// Отличия от reference:
// - ES-модуль + класс, ключи с тем же префиксом 'ft_' — данные
//   пользователей reference подхватываются без миграции.
// - get() возвращает копию (structuredClone), чтобы мутации результата
//   не портили данные между чтениями.
// - set/remove эмитят 'storage:changed' через EventBus.

export class Storage {
  #prefix;
  #driver;
  #diagnostics;
  #events;

  constructor({ prefix = 'ft_', driver, events, diagnostics } = {}) {
    if (!prefix) throw new Error('Storage: prefix is required');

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

  /** Список ключей (без префикса), хранящихся в этом хранилище. */
  keys() {
    const result = [];
    try {
      for (let i = 0; i < this.#driver.length; i++) {
        const fullKey = this.#driver.key(i);
        if (fullKey && fullKey.startsWith(this.#prefix)) {
          result.push(fullKey.slice(this.#prefix.length));
        }
      }
    } catch (error) {
      this.#error('keys', this.#prefix, error);
    }
    return result;
  }

  /** Полное имя ключа с префиксом (для экспорта/импорта). */
  fullKey(key) {
    return this.#key(key);
  }

  get prefix() {
    return this.#prefix;
  }

  #key(key) {
    return this.#prefix + key;
  }

  #clone(value) {
    try {
      return structuredClone(value);
    } catch {
      return JSON.parse(JSON.stringify(value));
    }
  }

  #emitChange(key, value) {
    if (this.#events) {
      this.#events.emit('storage:changed', { key, fullKey: this.#key(key), value });
    }
  }

  #error(op, fullKey, error) {
    if (this.#diagnostics) {
      this.#diagnostics.error('storage', `Storage ${op} error: ${fullKey}`, {
        op,
        key: fullKey,
        error: error?.message ?? String(error)
      });
    } else {
      console.error(`[FE][Storage] ${op} error for ${fullKey}:`, error);
    }
  }
}
