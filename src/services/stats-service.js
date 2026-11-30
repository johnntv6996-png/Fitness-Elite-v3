// services/stats-service.js
// Рефакторинг vs v3:
// - Убран прямой trainingSetRepository — теперь только через workoutService
//   (исправление смешения слоёв).
// - getExerciseProgress фильтрует по периоду (по умолчанию — всё).
// - Добавлены weekly/monthly группировки для графиков.
// - totalVolume считается только для силовых (type !== 'cardio' && weight>0),
//   таймерные упражнения (планка) не дают объёма = 0.
// - round через math.js.

import { round } from '../core/math.js';

const PERIOD_ALL = 'all';
const PERIOD_WEEK = 'week';
const PERIOD_MONTH = 'month';

export class StatsService {
  #workoutService;
  #exerciseService;
  #nutritionService;
  #events;
  #diagnostics;

  constructor({
    workoutService,
    exerciseService,
    nutritionService,
    events,
    diagnostics
  }) {
    if (!workoutService) {
      throw new Error('StatsService: workoutService is required');
    }
    if (!exerciseService) {
      throw new Error('StatsService: exerciseService is required');
    }
    if (!nutritionService) {
      throw new Error('StatsService: nutritionService is required');
    }
    if (!events) throw new Error('StatsService: events is required');
    if (!diagnostics) throw new Error('StatsService: diagnostics is required');

    this.#workoutService = workoutService;
    this.#exerciseService = exerciseService;
    this.#nutritionService = nutritionService;
    this.#events = events;
    this.#diagnostics = diagnostics;
  }

  async getWorkoutSummary() {
    const workouts = await this.#workoutService.getWorkouts();
    const sets = await this.#workoutService.getAllSets();
    const exercises = await this.#exerciseService.getAll();
    const exerciseById = new Map(exercises.map((e) => [e.id, e]));

    const completed = workouts.filter((w) => w.status === 'completed');

    let totalVolume = 0;
    let timedSeconds = 0;
    for (const set of sets) {
      const ex = exerciseById.get(set.exerciseId);
      const isTimed = ex && (ex.type === 'cardio' || ex.type === 'static' || ex.timer > 0);
      if (isTimed && set.reps > 0) {
        // для таймерных reps хранит секунды (см. workout-flow позже)
        timedSeconds += set.reps;
      } else if (set.weight > 0 && set.reps > 0) {
        totalVolume += set.weight * set.reps;
      }
    }

    return {
      totalWorkouts: workouts.length,
      completedWorkouts: completed.length,
      totalSets: sets.length,
      totalVolume: round(totalVolume),
      timedSeconds
    };
  }

  async getExerciseProgress(period = PERIOD_ALL) {
    const exercises = await this.#exerciseService.getAll();
    const sets = await this.#workoutService.getAllSets();
    const cutoff = this.#periodCutoff(period);

    const exerciseMap = new Map(exercises.map((e) => [e.id, e]));
    const progress = new Map();

    for (const set of sets) {
      if (cutoff && set.createdAt && new Date(set.createdAt) < cutoff) continue;

      const ex = exerciseMap.get(set.exerciseId);
      const current = progress.get(set.exerciseId) || {
        exerciseId: set.exerciseId,
        exerciseName: ex?.name || 'Упражнение',
        type: ex?.type || 'strength',
        sets: 0,
        totalReps: 0,
        totalVolume: 0,
        maxWeight: 0
      };

      const weight = set.weight || 0;
      const reps = set.reps || 0;

      current.sets += 1;
      current.totalReps += reps;
      if (weight > 0 && reps > 0) {
        current.totalVolume += weight * reps;
      }
      current.maxWeight = Math.max(current.maxWeight, weight);

      progress.set(set.exerciseId, current);
    }

    return [...progress.values()]
      .map((p) => ({ ...p, totalVolume: round(p.totalVolume) }))
      .sort((a, b) => b.totalVolume - a.totalVolume);
  }

  async getNutritionSummary(date) {
    return this.#nutritionService.getDailyTotals(date);
  }

  /**
   * Группировка завершённых тренировок по неделям (последние N недель).
   * Возвращает [{ weekStart: 'YYYY-MM-DD', count, volume }, ...]
   */
  async getWeeklyWorkoutStats(weeksCount = 4) {
    const workouts = await this.#workoutService.getCompletedWorkouts();
    const sets = await this.#workoutService.getAllSets();

    const buckets = new Map();
    const today = new Date();
    for (let i = weeksCount - 1; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(d.getDate() - i * 7 - today.getDay() + 1);
      const key = this.#formatWeekStart(d);
      buckets.set(key, { weekStart: key, count: 0, volume: 0 });
    }

    const setsByWorkout = new Map();
    for (const s of sets) {
      const arr = setsByWorkout.get(s.workoutId) || [];
      arr.push(s);
      setsByWorkout.set(s.workoutId, arr);
    }

    for (const w of workouts) {
      const key = this.#formatWeekStart(new Date(w.date));
      if (!buckets.has(key)) continue;
      const bucket = buckets.get(key);
      bucket.count += 1;
      const ws = setsByWorkout.get(w.id) || [];
      for (const s of ws) {
        if (s.weight > 0 && s.reps > 0) {
          bucket.volume += s.weight * s.reps;
        }
      }
    }

    return [...buckets.values()].map((b) => ({ ...b, volume: round(b.volume) }));
  }

  /**
   * Группировка по месяцам (последние N месяцев).
   */
  async getMonthlyWorkoutStats(monthsCount = 6) {
    const workouts = await this.#workoutService.getCompletedWorkouts();

    const buckets = new Map();
    const today = new Date();
    for (let i = monthsCount - 1; i >= 0; i--) {
      const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      buckets.set(key, { month: key, count: 0 });
    }

    for (const w of workouts) {
      const key = w.date ? w.date.slice(0, 7) : null;
      if (key && buckets.has(key)) buckets.get(key).count += 1;
    }

    return [...buckets.values()];
  }

  #periodCutoff(period) {
    if (period === PERIOD_ALL) return null;
    const now = new Date();
    if (period === PERIOD_WEEK) {
      const d = new Date(now);
      d.setDate(d.getDate() - 7);
      return d;
    }
    if (period === PERIOD_MONTH) {
      const d = new Date(now);
      d.setMonth(d.getMonth() - 1);
      return d;
    }
    return null;
  }

  #formatWeekStart(date) {
    const d = new Date(date);
    const day = (d.getDay() + 6) % 7; // 0 = понедельник
    d.setDate(d.getDate() - day);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${dd}`;
  }
}

export { PERIOD_ALL, PERIOD_WEEK, PERIOD_MONTH };
