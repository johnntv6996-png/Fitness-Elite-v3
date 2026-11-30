// data/repositories/base-repository.js
// Базовый CRUD над IndexedDB-store.
// Все 5 репозиториев v3 дублировали ~50 строк идентичного getAll/getById/save/delete
// через new Promise + onsuccess/onerror. Здесь этот код один раз.
//
// Контракт database: метод transaction(storeName, mode, fn) ждёт И результат fn,
// И завершение транзакции (oncomplete/onerror).

export class BaseRepository {
  #database;
  #storeName;

  constructor({ database, storeName }) {
    if (!database) {
      throw new Error(`${this.constructor.name}: database is required`);
    }
    if (!storeName) {
      throw new Error(`${this.constructor.name}: storeName is required`);
    }
    this.#database = database;
    this.#storeName = storeName;
  }

  get database() { return this.#database; }
  get storeName() { return this.#storeName; }

  async getAll() {
    return this.#database.transaction(this.#storeName, 'readonly', (store) => {
      return this.#requestAsPromise(store.getAll());
    });
  }

  async getById(id) {
    return this.#database.transaction(this.#storeName, 'readonly', (store) => {
      return this.#requestAsPromise(store.get(id));
    });
  }

  /**
   * Найти все записи по индексу. Например: getByIndex('workoutId', workoutId).
   */
  async getByIndex(indexName, value) {
    return this.#database.transaction(this.#storeName, 'readonly', (store) => {
      const index = store.index(indexName);
      return this.#requestAsPromise(index.getAll(value));
    });
  }

  async save(entity) {
    return this.#database.transaction(this.#storeName, 'readwrite', (store) => {
      store.put(entity);
      return entity;
    });
  }

  /**
   * Атомарная запись N элементов (используется seed-сервисом, duplicateWorkout).
   */
  async bulkPut(items) {
    if (!Array.isArray(items) || items.length === 0) return 0;
    return this.#database.transaction(this.#storeName, 'readwrite', (store) => {
      for (const item of items) store.put(item);
      return items.length;
    });
  }

  async delete(id) {
    return this.#database.transaction(this.#storeName, 'readwrite', (store) => {
      store.delete(id);
      return true;
    });
  }

  /**
   * Атомарное удаление N ключей в одной транзакции (fix N+1 из deleteByWorkoutId).
   */
  async bulkDelete(ids) {
    if (!Array.isArray(ids) || ids.length === 0) return 0;
    return this.#database.transaction(this.#storeName, 'readwrite', (store) => {
      for (const id of ids) store.delete(id);
      return ids.length;
    });
  }

  /**
   * Удалить все записи, у которых indexName === value, в одной транзакции.
   * Старый deleteByWorkoutId делал N+1 (getByWorkoutId + цикл delete) — здесь 1 tx.
   */
  async deleteByIndex(indexName, value) {
    return this.#database.transaction(this.#storeName, 'readwrite', (store, tx) => {
      return new Promise((resolve, reject) => {
        const index = store.index(indexName);
        const cursorReq = index.openCursor(IDBKeyRange.only(value));
        let count = 0;
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (cursor) {
            cursor.delete();
            count++;
            cursor.continue();
          } else {
            resolve(count);
          }
        };
        cursorReq.onerror = () => reject(cursorReq.error);
      });
    });
  }

  async clear() {
    return this.#database.transaction(this.#storeName, 'readwrite', (store) => {
      store.clear();
      return true;
    });
  }

  #requestAsPromise(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result ?? null);
      request.onerror = () => reject(request.error);
    });
  }
}
