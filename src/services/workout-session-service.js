// services/workout-session-service.js
// Итерация 2 (перенос из reference/modules/workout-flow.js).
//
// Проблема, которую закрывает:
// - В reference workout-flow был IIFE с прямой записью в Store.get('history')
//   и MathCore.addXP. В v3 никакого session-сервиса не было — home-page звёт
//   onStartWorkout, который никто не подключал; gamification.read #calcCurrentStreak
//   ждал массив history, который никто не писал. calcStreak возвращал 0 всегда.
//
// Контракт:
// - Хранит дневную запись тренировки в storage под ключом 'history'
//   (массив { date, dayName, exercises[], details[], skipped, xpDayAwarded }).
//   Структура совпадает с той, что ждёт calcStreak в core/math.js.
// - Не использует WorkoutService/TrainingSetRepository: дневная тренировка из
//   плана — это сессионная логика, не «тренировка в журнале» (для журнала есть
//   отдельный workouts-page). Это разные сущности: workout — запись в журнале,
//   session — прохождение плана сегодня.
// - recordSet() начисляет XP через GamificationService (addXP 5/3/0 + 15 за
//   упражнение целиком — как в reference).
// - finishDay() один раз даёт +20 XP и помечает xpDayAwarded, чтобы повторные
//   завершения не дублировали награду. Именно эта запись кормит calcStreak.
// - unskipToday() отменяет пропуск (новая функция для кнопки «Вернуться» в home).
// - getTodayRecord() — для home-page: показать прогресс done/total упражнений.

import { todayStr, getTodayIndex, getDayName } from '../core/math.js';

const HISTORY_KEY = 'history';

const SET_STATUS = Object.freeze({
  DONE: 'done',
  PARTIAL: 'partial',
  MISSED: 'missed'
});

const XP_PER_SET = Object.freeze({
  done: 5,
  partial: 3,
  missed: 0
});

export class WorkoutSessionService {
  #storage;
  #events;
  #diagnostics;
  #planService;
  #exerciseService;
  #gamificationService;

  constructor({
    storage,
    events,
    diagnostics,
    planService,
    exerciseService,
    gamificationService
  } = {}) {
    if (!storage) throw new Error('WorkoutSessionService: storage is required');
    if (!events) throw new Error('WorkoutSessionService: events is required');
    if (!diagnostics) throw new Error('WorkoutSessionService: diagnostics is required');
    if (!planService) throw new Error('WorkoutSessionService: planService is required');
    if (!exerciseService) throw new Error('WorkoutSessionService: exerciseService is required');
    if (!gamificationService) throw new Error('WorkoutSessionService: gamificationService is required');

    this.#storage = storage;
    this.#events = events;
    this.#diagnostics = diagnostics;
    this.#planService = planService;
    this.#exerciseService = exerciseService;
    this.#gamificationService = gamificationService;
  }

  /**
   * Список упражнений на сегодня из плана, обогащённый метаданными из базы
   * упражнений (description, imageUrl, inventory, timer, restTimer).
   * Асинхронный: один запрос getAll() + map по in-memory индексу.
   * @returns {Promise<Array>}
   */
  async getTodayExercises() {
    const planItems = this.#planService.getTodayPlan();
    if (!planItems.length) return [];

    const all = await this.#exerciseService.getAll();
    const dbMap = new Map(all.map((ex) => [ex.id, ex]));

    return planItems.map((item) => {
      const full = item.exId ? dbMap.get(item.exId) : null;
      const timer = full?.timer || (item.isTimer ? (item.reps || 30) : 0);
      return {
        exId: item.exId || '',
        name: full?.name || item.name || 'Упражнение',
        sets: item.sets || 3,
        reps: item.reps || 10,
        timer,
        restTimer: full?.restTimer || 60,
        description: full?.description || '',
        imageUrl: full?.imageUrl || '',
        inventory: full?.inventory || ''
      };
    });
  }

  /**
   * Создать дневную запись тренировки, если её ещё нет.
   * Вызывается из workout-flow.start() ДО первого renderExercise,
   * чтобы renderExercise увидел details[] и отрисовал точки подходов.
   * @param {Array} exercises — список упражнений (с полем sets)
   * @returns {object} today record
   */
  initTodaySession(exercises) {
    return this.#ensureTodayRecord(exercises).rec;
  }

  /**
   * Дневная запись тренировки (создаётся при первом обращении, мутирует history).
   * @returns {{history:Array, rec:object}}
   */
  #ensureTodayRecord(exercises) {
    const today = todayStr();
    const dayName = getDayName(getTodayIndex());
    const history = this.#storage.get(HISTORY_KEY) || [];
    let rec = history.find((r) => r && r.date === today);

    if (!rec) {
      rec = {
        date: today,
        dayName,
        exercises: [],
        details: [],
        skipped: false,
        xpDayAwarded: false
      };
      history.push(rec);
    }

    if (!Array.isArray(rec.details)) rec.details = [];
    for (let i = 0; i < exercises.length; i++) {
      if (!rec.details[i]) {
        rec.details[i] = {
          exId: exercises[i].exId,
          name: exercises[i].name,
          sets: new Array(exercises[i].sets).fill(null),
          xpAwarded: false
        };
      }
    }

    this.#storage.set(HISTORY_KEY, history);
    return { history, rec };
  }

  getTodayRecord() {
    const today = todayStr();
    const history = this.#storage.get(HISTORY_KEY) || [];
    return history.find((r) => r && r.date === today) || null;
  }

  /**
   * Прогресс на сегодня: сколько упражнений полностью завершено / всего.
   */
  getTodayProgress() {
    const rec = this.getTodayRecord();
    if (!rec || !Array.isArray(rec.details) || !rec.details.length) {
      return { done: 0, total: 0, setsDone: 0, setsTotal: 0 };
    }
    let done = 0;
    let setsDone = 0;
    let setsTotal = 0;
    for (const det of rec.details) {
      const sets = Array.isArray(det.sets) ? det.sets : [];
      setsTotal += sets.length;
      const filled = sets.filter(Boolean).length;
      setsDone += filled;
      if (sets.length > 0 && filled === sets.length) done += 1;
    }
    return { done, total: rec.details.length, setsDone, setsTotal };
  }

  /**
   * Идём ли тренировку сегодня (есть детали и не skipped и не завершена).
   */
  isTodayInProgress() {
    const rec = this.getTodayRecord();
    if (!rec || rec.skipped || rec.xpDayAwarded) return false;
    return Array.isArray(rec.details) && rec.details.some((d) =>
      Array.isArray(d.sets) && d.sets.some(Boolean)
    );
  }

  /**
   * Записать результат подхода: 'done' | 'partial' | 'missed'.
   * Начисляет XP за подход и (один раз) за упражнение целиком.
   * Возвращает обновлённую сессию для UI.
   * @returns {{rec:object, exerciseDone:boolean, dayFinished:boolean, sessionXpDelta:number}}
   */
  recordSet(exIdx, setIdx, status) {
    // status должен быть одним из значений SET_STATUS ('done'|'partial'|'missed'),
    // не ключом. Проверяем через Object.values.
    const validValues = Object.values(SET_STATUS);
    if (!validValues.includes(status)) {
      throw new Error(`WorkoutSessionService: invalid status "${status}"`);
    }
    const validStatus = status;

    const exercises = this.#planService.getTodayPlan();
    if (!exercises[exIdx]) {
      throw new Error(`WorkoutSessionService: exercise ${exIdx} not in today plan`);
    }

    // Берём exercises с метаданными (нужно для имени в XP-reason и для sets count).
    // getTodayExercises async, но для записи подхода важны только plan-данные;
    // используем plan-данные напрямую, чтобы recordSet оставался синхронным
    // (UI не ждёт лишнего запроса при каждом клике по сету).
    const ex = {
      exId: exercises[exIdx].exId || '',
      name: exercises[exIdx].name || 'Упражнение',
      sets: exercises[exIdx].sets || 3
    };
    if (setIdx < 0 || setIdx >= ex.sets) {
      throw new Error(`WorkoutSessionService: setIdx ${setIdx} out of range (sets=${ex.sets})`);
    }

    const ctx = this.#ensureTodayRecord(exercises.map((it) => ({
      exId: it.exId || '',
      name: it.name || 'Упражнение',
      sets: it.sets || 3
    })));
    const det = ctx.rec.details[exIdx];
    if (!det) {
      throw new Error(`WorkoutSessionService: details for exercise ${exIdx} not initialized`);
    }

    det.sets[setIdx] = validStatus;

    let sessionXpDelta = 0;
    const setXp = XP_PER_SET[validStatus];
    if (setXp > 0) {
      this.#gamificationService.addXP(setXp, `Подход: ${ex.name}`);
      sessionXpDelta += setXp;
    }

    const exerciseDone = this.#isExerciseDone(ctx.rec, exIdx);
    if (exerciseDone && !det.xpAwarded) {
      det.xpAwarded = true;
      if (!ctx.rec.exercises.includes(ex.exId)) ctx.rec.exercises.push(ex.exId);
      this.#gamificationService.addXP(15, `Упражнение: ${ex.name}`);
      sessionXpDelta += 15;
    }

    this.#storage.set(HISTORY_KEY, ctx.history);
    this.#events.emit('session:set-recorded', { exIdx, setIdx, status });

    const dayFinished = this.#isDayFinished(ctx.rec, exercises.length);
    if (dayFinished) {
      this.finishDay();
    }

    return { rec: ctx.rec, exerciseDone, dayFinished, sessionXpDelta };
  }

  /**
   * Завершить дневную тренировку: один раз даёт +20 XP, помечает xpDayAwarded.
   * Idempotent: повторные вызовы не дублируют награду.
   */
  finishDay() {
    const today = todayStr();
    const history = this.#storage.get(HISTORY_KEY) || [];
    const rec = history.find((r) => r && r.date === today);
    if (!rec) return false;
    if (rec.xpDayAwarded) return true;

    rec.xpDayAwarded = true;
    rec.skipped = false;
    this.#storage.set(HISTORY_KEY, history);

    this.#gamificationService.recordWorkoutCompleted();
    this.#events.emit('session:day-finished', { date: today });
    this.#diagnostics.info('session', 'Day finished', { date: today });
    return true;
  }

  /**
   * Отменить пропуск сегодняшнего дня (для кнопки «Вернуться» в home).
   * Удаляет skipped-флаг из дневной записи и снимает skipToday-эффект в
   * gamification (streak восстановится при следующем finishDay).
   * @returns {boolean} true если был пропуск и отменён
   */
  unskipToday() {
    const today = todayStr();
    const history = this.#storage.get(HISTORY_KEY) || [];
    const rec = history.find((r) => r && r.date === today);
    if (!rec || !rec.skipped) return false;

    rec.skipped = false;
    this.#storage.set(HISTORY_KEY, history);

    // Убираем today из skippedDates в gamification-state.
    const gamState = this.#gamificationService.getState();
    if (Array.isArray(gamState.skippedDates) && gamState.skippedDates.includes(today)) {
      // Прямой путь: повторно сохранить state без today в skippedDates.
      // GamificationService.skipToday нельзя «отыграть назад», поэтому пишем
      // через storage.set + emit, чтобы UI получил актуальное состояние.
      // Это безопасно: skippedDates — только для отображения «пропущен» в home.
      this.#storage.set('gamification', {
        ...gamState,
        skippedDates: gamState.skippedDates.filter((d) => d !== today)
      });
      this.#events.emit('gamification:updated', this.#gamificationService.getState());
    }

    this.#events.emit('session:unskipped', { date: today });
    return true;
  }

  /**
   * Перезапустить сегодняшнюю сессию: очистить details, обнулить xpDayAwarded.
   * Используется при кнопке «Начать заново» в summary. XP, уже начисленные за
   // подходы, НЕ возвращаем (это было бы обманом пользователя).
   */
  resetTodaySession() {
    const today = todayStr();
    const history = this.#storage.get(HISTORY_KEY) || [];
    const idx = history.findIndex((r) => r && r.date === today);
    if (idx === -1) return false;

    history[idx] = {
      ...history[idx],
      details: [],
      exercises: [],
      xpDayAwarded: false,
      skipped: false
    };
    this.#storage.set(HISTORY_KEY, history);
    this.#events.emit('session:reset', { date: today });
    return true;
  }

  #isExerciseDone(rec, exIdx) {
    const det = rec.details[exIdx];
    if (!det || !Array.isArray(det.sets) || det.sets.length === 0) return false;
    return det.sets.every(Boolean);
  }

  #isDayFinished(rec, totalExercises) {
    if (!rec || !Array.isArray(rec.details)) return false;
    if (rec.details.length < totalExercises) return false;
    return rec.details.every((_, i) => this.#isExerciseDone(rec, i));
  }
}

export { SET_STATUS as WORKOUT_SET_STATUS };
