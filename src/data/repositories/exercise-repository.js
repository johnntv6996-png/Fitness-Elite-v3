import { BaseRepository } from './base-repository.js';

export class ExerciseRepository extends BaseRepository {
  constructor({ database }) {
    super({ database, storeName: 'exercises' });
  }

  /**
   * Найти упражнения по группе мышц (индекс muscleGroup).
   */
  async getByMuscleGroup(muscleGroup) {
    return this.getByIndex('muscleGroup', muscleGroup);
  }

  /**
   * Найти по имени (индекс name). Не unique — возвращает массив.
   */
  async getByName(name) {
    return this.getByIndex('name', name);
  }
}
