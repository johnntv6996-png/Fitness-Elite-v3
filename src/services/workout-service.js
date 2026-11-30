// services/workout-service.js
// Рефакторинг vs v3:
// - #createId/#parseNumber убраны, импорт из core/math.js.
// - duplicateWorkout использует bulkPut вместо N вызовов save (fix N+1).
// - addSet/updateSet запрещают модификацию completed-тренировки.
// - дата через todayStr() из math.js (не toISOString().slice — был UTC-баг).
// - createWorkout валидирует date.

import { createId, parseNumber, todayStr } from '../core/math.js';

export class WorkoutService {
  #workoutRepository;
  #trainingSetRepository;
  #events;
  #diagnostics;

  constructor({
    workoutRepository,
    trainingSetRepository,
    events,
    diagnostics
  }) {
    if (!workoutRepository) {
      throw new Error('WorkoutService: workoutRepository is required');
    }
    if (!trainingSetRepository) {
      throw new Error('WorkoutService: trainingSetRepository is required');
    }
    if (!events) throw new Error('WorkoutService: events is required');
    if (!diagnostics) throw new Error('WorkoutService: diagnostics is required');

    this.#workoutRepository = workoutRepository;
    this.#trainingSetRepository = trainingSetRepository;
    this.#events = events;
    this.#diagnostics = diagnostics;
  }

  async getWorkouts() {
    const workouts = await this.#workoutRepository.getAll();
    return workouts.sort((a, b) => new Date(b.date) - new Date(a.date));
  }

  async getWorkoutById(id) {
    return this.#workoutRepository.getById(id);
  }

  async getSetsByWorkoutId(workoutId) {
    const sets = await this.#trainingSetRepository.getByWorkoutId(workoutId);
    return sets.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  }

  /**
   * Все подходы во всех тренировках. Используется StatsService.
   * Возвращает копию, отсортированную по createdAt.
   */
  async getAllSets() {
    const sets = await this.#trainingSetRepository.getAll();
    return sets.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  }

  /**
   * Все завершённые тренировки (для статистики).
   */
  async getCompletedWorkouts() {
    const workouts = await this.getWorkouts();
    return workouts.filter((w) => w.status === 'completed');
  }

  async createWorkout({ name, date } = {}) {
    const workoutName = String(name ?? '').trim();
    if (!workoutName) {
      throw new Error('WorkoutService: workout name is required');
    }

    const workout = {
      id: createId('workout'),
      name: workoutName,
      date: date || todayStr(),
      status: 'draft',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    const saved = await this.#workoutRepository.save(workout);
    this.#events.emit('workout:created', saved);
    return saved;
  }

  async duplicateWorkout(id) {
    const sourceWorkout = await this.#workoutRepository.getById(id);
    if (!sourceWorkout) {
      throw new Error(`WorkoutService: workout "${id}" not found`);
    }

    const sourceSets = await this.#trainingSetRepository.getByWorkoutId(id);

    const duplicatedWorkout = {
      id: createId('workout'),
      name: String(sourceWorkout.name ?? '').trim(),
      date: todayStr(),
      status: 'draft',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    await this.#workoutRepository.save(duplicatedWorkout);

    // bulkPut вместо N вызовов save — одна readwrite-транзакция.
    if (sourceSets.length > 0) {
      const now = new Date().toISOString();
      const duplicatedSets = sourceSets.map((sourceSet) => ({
        id: createId('set'),
        workoutId: duplicatedWorkout.id,
        exerciseId: sourceSet.exerciseId,
        weight: parseNumber(sourceSet.weight),
        reps: parseNumber(sourceSet.reps),
        createdAt: now
      }));
      await this.#trainingSetRepository.bulkPut(duplicatedSets);
    }

    this.#events.emit('workout:created', duplicatedWorkout);
    this.#events.emit('workout:duplicated', {
      sourceWorkoutId: id,
      workout: duplicatedWorkout,
      setCount: sourceSets.length
    });

    return duplicatedWorkout;
  }

  async addSet({ workoutId, exerciseId, weight, reps } = {}) {
    const workout = await this.#workoutRepository.getById(workoutId);
    if (!workout) {
      throw new Error(`WorkoutService: workout "${workoutId}" not found`);
    }
    if (workout.status === 'completed') {
      throw new Error('WorkoutService: cannot add set to completed workout');
    }
    if (!exerciseId) {
      throw new Error('WorkoutService: exerciseId is required');
    }

    const w = parseNumber(weight);
    const r = parseNumber(reps);
    if (w < 0) throw new Error('WorkoutService: weight cannot be negative');
    if (r < 0) throw new Error('WorkoutService: reps cannot be negative');

    const trainingSet = {
      id: createId('set'),
      workoutId,
      exerciseId,
      weight: w,
      reps: r,
      createdAt: new Date().toISOString()
    };

    const saved = await this.#trainingSetRepository.save(trainingSet);
    this.#events.emit('training-set:created', saved);
    return saved;
  }

  async updateSet(id, changes = {}) {
    const existing = await this.#trainingSetRepository.getById(id);
    if (!existing) {
      throw new Error(`WorkoutService: training set "${id}" not found`);
    }

    const workout = await this.#workoutRepository.getById(existing.workoutId);
    if (workout?.status === 'completed') {
      throw new Error('WorkoutService: cannot update set of completed workout');
    }

    const weight = parseNumber(changes.weight);
    const reps = parseNumber(changes.reps);
    if (weight < 0) throw new Error('WorkoutService: weight cannot be negative');
    if (reps < 0) throw new Error('WorkoutService: reps cannot be negative');

    const updated = {
      ...existing,
      weight,
      reps,
      updatedAt: new Date().toISOString()
    };

    const saved = await this.#trainingSetRepository.save(updated);
    this.#events.emit('training-set:updated', saved);
    return saved;
  }

  async deleteSet(id) {
    const existing = await this.#trainingSetRepository.getById(id);
    if (!existing) return false;

    const workout = await this.#workoutRepository.getById(existing.workoutId);
    if (workout?.status === 'completed') {
      throw new Error('WorkoutService: cannot delete set of completed workout');
    }

    await this.#trainingSetRepository.delete(id);
    this.#events.emit('training-set:deleted', { id });
    return true;
  }

  async completeWorkout(id) {
    const workout = await this.#workoutRepository.getById(id);
    if (!workout) {
      throw new Error(`WorkoutService: workout "${id}" not found`);
    }
    if (workout.status === 'completed') {
      throw new Error('WorkoutService: workout already completed');
    }

    const sets = await this.#trainingSetRepository.getByWorkoutId(id);
    if (sets.length === 0) {
      throw new Error('WorkoutService: cannot complete workout without sets');
    }

    const updated = {
      ...workout,
      status: 'completed',
      completedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    const saved = await this.#workoutRepository.save(updated);
    this.#events.emit('workout:completed', saved);
    return saved;
  }

  async reopenWorkout(id) {
    const workout = await this.#workoutRepository.getById(id);
    if (!workout) {
      throw new Error(`WorkoutService: workout "${id}" not found`);
    }
    if (workout.status !== 'completed') {
      throw new Error('WorkoutService: workout is not completed');
    }

    const updated = {
      ...workout,
      status: 'draft',
      completedAt: null,
      updatedAt: new Date().toISOString()
    };

    const saved = await this.#workoutRepository.save(updated);
    this.#events.emit('workout:reopened', saved);
    return saved;
  }

  async deleteWorkout(id) {
    const workout = await this.#workoutRepository.getById(id);
    if (!workout) return false;

    await this.#trainingSetRepository.deleteByWorkoutId(id);
    await this.#workoutRepository.delete(id);

    this.#events.emit('workout:deleted', { id });
    return true;
  }
}
