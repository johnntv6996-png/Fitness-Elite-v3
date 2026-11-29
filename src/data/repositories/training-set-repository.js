import { BaseRepository } from './base-repository.js';

export class TrainingSetRepository extends BaseRepository {
  constructor({ database }) {
    super({ database, storeName: 'trainingSets' });
  }

  /**
   * Все подходы тренировки.
   */
  async getByWorkoutId(workoutId) {
    return this.getByIndex('workoutId', workoutId);
  }

  /**
   * Все подходы для упражнения (по истории).
   */
  async getByExerciseId(exerciseId) {
    return this.getByIndex('exerciseId', exerciseId);
  }

  /**
   * Удалить все подходы тренировки в одной транзакции.
   * Старая реализация делала N+1: getByWorkoutId + цикл delete,
   * каждый delete открывал свою readwrite-транзакцию.
   */
  async deleteByWorkoutId(workoutId) {
    return this.deleteByIndex('workoutId', workoutId);
  }
}
