// data/database.js
// IndexedDB-обёртка с контролем жизни транзакций.
// Усиления vs v3:
// - transaction(storeName, mode, fn): fn получает (store, tx), возвращает Promise;
//   метод ждёт tx.oncomplete/onerror — репозитории больше не возвращают результат
//   раньше, чем запись реально завершится (старый баг data-service#importItems).
// - bulkPut(storeName, items): атомарная запись N элементов в одной транзакции
//   — убирает N round-trip в seed-сервисе и duplicateWorkout.
// - runMigrations(): явные шаги v1, v2... вместо одного onupgradeneeded-блока.
// - close() защищён от повторного вызова.

import { APP_CONFIG } from '../core/config.js';
import { Diagnostics } from '../core/diagnostics.js';

// Описание схемы по версиям. Каждая функция выполняется при апгрейде
// с предыдущей версии до этой. versionchange-транзакция уже открыта.
const MIGRATIONS = [
  {
    version: 1,
    upgrade(db) {
      if (!db.objectStoreNames.contains('exercises')) {
        const s = db.createObjectStore('exercises', { keyPath: 'id' });
        s.createIndex('name', 'name', { unique: false });
        s.createIndex('muscleGroup', 'muscleGroup', { unique: false });
      }
      if (!db.objectStoreNames.contains('workouts')) {
        const s = db.createObjectStore('workouts', { keyPath: 'id' });
        s.createIndex('date', 'date', { unique: false });
        s.createIndex('status', 'status', { unique: false });
      }
      if (!db.objectStoreNames.contains('trainingSets')) {
        const s = db.createObjectStore('trainingSets', { keyPath: 'id' });
        s.createIndex('workoutId', 'workoutId', { unique: false });
        s.createIndex('exerciseId', 'exerciseId', { unique: false });
      }
      if (!db.objectStoreNames.contains('products')) {
        const s = db.createObjectStore('products', { keyPath: 'id' });
        s.createIndex('name', 'name', { unique: false });
      }
      if (!db.objectStoreNames.contains('foodEntries')) {
        const s = db.createObjectStore('foodEntries', { keyPath: 'id' });
        s.createIndex('date', 'date', { unique: false });
        s.createIndex('productId', 'productId', { unique: false });
      }
    }
  }
];

export class Database {
  #db = null;
  #diagnostics;

  constructor({ diagnostics } = {}) {
    this.#diagnostics = diagnostics ?? new Diagnostics();
  }

  async open() {
    if (this.#db) return this.#db;

    return new Promise((resolve, reject) => {
      const request = indexedDB.open(
        APP_CONFIG.database.name,
        APP_CONFIG.database.version
      );

      request.onupgradeneeded = (event) => {
        const db = event.target.result;
        const oldVersion = event.oldVersion;

        this.#diagnostics.info('database', 'Upgrade needed', {
          from: oldVersion,
          to: db.version
        });

        // Применяем все миграции с oldVersion+1 до текущей
        for (const m of MIGRATIONS) {
          if (m.version > oldVersion && m.version <= db.version) {
            m.upgrade(db);
          }
        }
      };

      request.onsuccess = () => {
        this.#db = request.result;
        this.#db.onversionchange = () => {
          this.#db?.close();
          this.#db = null;
        };
        this.#diagnostics.info('database', 'Database opened', {
          name: this.#db.name,
          version: this.#db.version
        });
        resolve(this.#db);
      };

      request.onerror = () => {
        this.#diagnostics.error('database', 'Database open failed', {
          error: request.error
        });
        reject(request.error);
      };
    });
  }

  /**
   * Выполнить fn в одной транзакции над одним store.
   * fn получает (store, tx) и может вернуть Promise — метод дождётся
   * И результата fn, И завершения транзакции (oncomplete/onerror).
   *
   * Это критично: IndexedDB закрывает транзакцию, как только очередь запросов
   * опустела. Старый getStore() возвращал store «как есть» — можно было
   * начать новую операцию, когда tx уже закрыта.
   */
  async transaction(storeName, mode, fn) {
    const db = await this.open();
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);

    const txDone = new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'));
    });

    let fnResult;
    try {
      fnResult = await fn(store, tx);
    } catch (error) {
      try { tx.abort(); } catch { /* ignore */ }
      throw error;
    }

    await txDone;
    return fnResult;
  }

  /**
   * Атомарная запись N элементов в одной readwrite-транзакции.
   * Возвращает количество записанных элементов.
   */
  async bulkPut(storeName, items) {
    if (!Array.isArray(items) || items.length === 0) return 0;
    return this.transaction(storeName, 'readwrite', (store) => {
      for (const item of items) store.put(item);
      return items.length;
    });
  }

  /**
   * Атомарное удаление N ключей в одной транзакции.
   */
  async bulkDelete(storeName, keys) {
    if (!Array.isArray(keys) || keys.length === 0) return 0;
    return this.transaction(storeName, 'readwrite', (store) => {
      for (const k of keys) store.delete(k);
      return keys.length;
    });
  }

  /**
   * Очистить store полностью (только для экспорта/импорта/сброса).
   */
  async clearStore(storeName) {
    return this.transaction(storeName, 'readwrite', (store) => {
      store.clear();
      return true;
    });
  }

  async close() {
    if (!this.#db) return;
    this.#db.close();
    this.#db = null;
  }
}
