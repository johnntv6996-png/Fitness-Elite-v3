import { BaseRepository } from './base-repository.js';

export class FoodEntryRepository extends BaseRepository {
  constructor({ database }) {
    super({ database, storeName: 'foodEntries' });
  }

  /**
   * Все записи о питании за конкретный день (YYYY-MM-DD).
   */
  async getByDate(date) {
    return this.getByIndex('date', date);
  }

  /**
   * Все записи для конкретного продукта (для проверки ссылочной целостности
   * перед удалением продукта).
   */
  async getByProductId(productId) {
    return this.getByIndex('productId', productId);
  }
}
