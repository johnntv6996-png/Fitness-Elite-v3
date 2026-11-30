// services/data-service.js
// Экспорт / импорт / очистка всех stores.
// Усиления vs v3:
// - Использует новые database.transaction/bulkPut/clearStore вместо прямого
//   getStore — больше нет бага «store.put без ожидания onsuccess».
// - Валидация схемы бэкапа: проверяет app, type, version и что data — объект.
// - importItems: items без id пропускаются с предупреждением, а не молча.
// - bulkPut атомарен на store (одна readwrite-транзакция), а не N запросов.
//
// НЕ реализует откат при частичной ошибке: IndexedDB-транзакции по одному store
// атомарны, но跨-store откат в IndexedDB вручную — оставлено на будущую версию
// (см. PROJECT_RULES: один шаг — одна цель).

const BACKUP_APP = 'FITNESS_ELITE_V3';
const BACKUP_TYPE = 'full_backup';
const BACKUP_VERSION = 1;
const STORES = Object.freeze([
  'exercises',
  'workouts',
  'trainingSets',
  'products',
  'foodEntries'
]);

export class DataService {
  #database;
  #events;
  #diagnostics;

  constructor({ database, events, diagnostics }) {
    if (!database) {
      throw new Error('DataService: database is required');
    }
    if (!events) {
      throw new Error('DataService: events is required');
    }
    if (!diagnostics) {
      throw new Error('DataService: diagnostics is required');
    }

    this.#database = database;
    this.#events = events;
    this.#diagnostics = diagnostics;
  }

  async exportData() {
    const data = {};
    for (const storeName of STORES) {
      data[storeName] = await this.#getAll(storeName);
    }

    return {
      app: BACKUP_APP,
      type: BACKUP_TYPE,
      version: BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      data
    };
  }

  async importData(backup) {
    this.#validateBackup(backup);

    const data = backup.data ?? {};
    let totalImported = 0;

    for (const storeName of STORES) {
      const items = Array.isArray(data[storeName]) ? data[storeName] : [];
      const cleaned = this.#filterValidItems(storeName, items);
      await this.#database.clearStore(storeName);
      const written = await this.#database.bulkPut(storeName, cleaned);
      totalImported += written;
    }

    this.#events.emit('data:imported', {
      at: new Date().toISOString(),
      count: totalImported
    });

    return totalImported;
  }

  async clearAllData() {
    for (const storeName of STORES) {
      await this.#database.clearStore(storeName);
    }

    this.#events.emit('data:cleared', {
      at: new Date().toISOString()
    });

    return true;
  }

  #validateBackup(backup) {
    if (!backup || typeof backup !== 'object') {
      throw new Error('DataService: invalid backup file (not an object)');
    }
    if (backup.app !== BACKUP_APP) {
      throw new Error(`DataService: unsupported backup app "${backup.app}"`);
    }
    if (backup.type !== BACKUP_TYPE) {
      throw new Error(`DataService: unsupported backup type "${backup.type}"`);
    }
    if (typeof backup.version !== 'number' || backup.version > BACKUP_VERSION) {
      throw new Error(`DataService: unsupported backup version ${backup.version}`);
    }
    if (backup.data != null && typeof backup.data !== 'object') {
      throw new Error('DataService: backup.data must be an object');
    }
  }

  #filterValidItems(storeName, items) {
    const valid = [];
    let skipped = 0;
    for (const item of items) {
      if (!item || typeof item !== 'object' || !item.id) {
        skipped++;
        continue;
      }
      valid.push(item);
    }
    if (skipped > 0) {
      this.#diagnostics.warn(
        'data-service',
        'Skipped invalid items during import',
        { store: storeName, skipped }
      );
    }
    return valid;
  }

  async #getAll(storeName) {
    return this.#database.transaction(storeName, 'readonly', (store) => {
      return new Promise((resolve, reject) => {
        const req = store.getAll();
        req.onsuccess = () => resolve(req.result ?? []);
        req.onerror = () => reject(req.error);
      });
    });
  }
}
