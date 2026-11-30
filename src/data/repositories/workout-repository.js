import { BaseRepository } from './base-repository.js';

export class WorkoutRepository extends BaseRepository {
  constructor({ database }) {
    super({ database, storeName: 'workouts' });
  }

  /**
   * Тренировки по статусу ('planned'|'in_progress'|'completed').
   * Индекс status был создан в database.js, но в v3 не использовался.
   */
  async getByStatus(status) {
    return this.getByIndex('status', status);
  }

  /**
   * Тренировки по дате (YYYY-MM-DD).
   */
  async getByDate(date) {
    return this.getByIndex('date', date);
  }
}
