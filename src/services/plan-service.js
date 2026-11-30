// services/plan-service.js
// Недельный план тренировок: 7 дней × exercises.
// Хранится в storage под ключом 'plan'.
// Раньше (reference) был размазан по plan.js + Store.get('plan').
// Здесь — отдельный сервис с явным контрактом и events.

import { DAY_NAMES_LIST, getTodayIndex } from '../core/math.js';

const PLAN_KEY = 'plan';

export class PlanService {
  #storage;
  #events;
  #diagnostics;

  constructor({ storage, events, diagnostics }) {
    if (!storage) throw new Error('PlanService: storage is required');
    if (!events) throw new Error('PlanService: events is required');
    if (!diagnostics) throw new Error('PlanService: diagnostics is required');

    this.#storage = storage;
    this.#events = events;
    this.#diagnostics = diagnostics;
  }

  /**
   * План из 7 дней. Если данных нет — возвращает 7 пустых дней.
   * Каждый день: { day, muscleGroup, exercises }.
   * muscleGroup — строка-подсказка («Грудь + Трицепс»), перенос из архива plan.js.
   * @returns {{day:string, muscleGroup:string, exercises:Array}[]}
   */
  getPlan() {
    const raw = this.#storage.get(PLAN_KEY);
    const plan = [];
    for (let i = 0; i < 7; i++) {
      const item = Array.isArray(raw) && raw[i] ? raw[i] : {};
      plan.push({
        day: DAY_NAMES_LIST[i],
        muscleGroup: typeof item.muscleGroup === 'string' ? item.muscleGroup : '',
        exercises: Array.isArray(item.exercises) ? item.exercises : []
      });
    }
    return plan;
  }

  savePlan(plan) {
    if (!Array.isArray(plan) || plan.length !== 7) {
      throw new Error('PlanService.savePlan: plan must be an array of 7 days');
    }
    const normalized = plan.map((day, i) => ({
      day: DAY_NAMES_LIST[i],
      muscleGroup: typeof day?.muscleGroup === 'string' ? day.muscleGroup : '',
      exercises: Array.isArray(day?.exercises) ? day.exercises : []
    }));
    this.#storage.set(PLAN_KEY, normalized);
    this.#events.emit('plan:updated', normalized);
    return normalized;
  }

  /**
   * Задать группу мышц для дня (перенос из архива: поле muscleGroup у дня).
   * @param {number} dayIdx 0..6
   * @param {string} muscleGroup
   */
  setDayMuscleGroup(dayIdx, muscleGroup) {
    this.#validateDayIdx(dayIdx);
    const plan = this.getPlan();
    plan[dayIdx].muscleGroup = String(muscleGroup ?? '');
    return this.savePlan(plan);
  }

  /**
   * Упражнения на сегодня.
   */
  getTodayPlan() {
    const plan = this.getPlan();
    return plan[getTodayIndex()].exercises;
  }

  /**
   * Добавить упражнение в день.
   * @param {number} dayIdx 0..6 (0 = Понедельник)
   * @param {{exId:string, name:string, sets:number, reps:number, isTimer?:boolean}} entry
   */
  addExercise(dayIdx, entry) {
    this.#validateDayIdx(dayIdx);
    const plan = this.getPlan();
    plan[dayIdx].exercises.push(this.#normalizeEntry(entry));
    return this.savePlan(plan);
  }

  /**
   * Обновить упражнение в дне по индексу.
   */
  updateExercise(dayIdx, exIdx, entry) {
    this.#validateDayIdx(dayIdx);
    const plan = this.getPlan();
    if (!plan[dayIdx].exercises[exIdx]) {
      throw new Error(`PlanService: exercise ${exIdx} not found in day ${dayIdx}`);
    }
    plan[dayIdx].exercises[exIdx] = this.#normalizeEntry(entry);
    return this.savePlan(plan);
  }

  /**
   * Удалить упражнение из дня.
   */
  removeExercise(dayIdx, exIdx) {
    this.#validateDayIdx(dayIdx);
    const plan = this.getPlan();
    plan[dayIdx].exercises.splice(exIdx, 1);
    return this.savePlan(plan);
  }

  /**
   * Переместить упражнение внутри дня (up/down).
   */
  moveExercise(dayIdx, exIdx, dir) {
    this.#validateDayIdx(dayIdx);
    const plan = this.getPlan();
    const list = plan[dayIdx].exercises;
    const target = exIdx + dir;
    if (target < 0 || target >= list.length) return plan;
    [list[exIdx], list[target]] = [list[target], list[exIdx]];
    return this.savePlan(plan);
  }

  #validateDayIdx(dayIdx) {
    if (!Number.isInteger(dayIdx) || dayIdx < 0 || dayIdx > 6) {
      throw new Error('PlanService: dayIdx must be 0..6');
    }
  }

  #normalizeEntry(entry) {
    if (!entry || typeof entry !== 'object') {
      throw new Error('PlanService: entry must be an object');
    }
    const sets = Math.max(1, Math.min(20, parseInt(entry.sets, 10) || 3));
    const reps = Math.max(1, Math.min(999, parseInt(entry.reps, 10) || 10));
    return {
      exId: String(entry.exId || ''),
      name: String(entry.name ?? ''),
      sets,
      reps,
      isTimer: Boolean(entry.isTimer)
    };
  }
}
