import { BaseRepository } from './base-repository.js';

export class ProductRepository extends BaseRepository {
  constructor({ database }) {
    super({ database, storeName: 'products' });
  }

  /**
   * Найти по имени (для дедупликации при создании).
   */
  async getByName(name) {
    return this.getByIndex('name', name);
  }
}
