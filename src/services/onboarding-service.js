// services/onboarding-service.js
// Итерация 2 (перенос из reference/modules/onboarding.js).
//
// Проблема, которую закрывает:
// - В reference onboarding был IIFE + Store.get('onboarding') + App.define.
//   В v3 такого сервиса не было — SettingsService хранил только { name },
//   и не было ни профиля (goal/level/equipment/daysPerWeek), ни флага completed.
//   Home-page не мог редиректить на онбординг, а plan-page не знал стартового плана.
//
// Контракт:
// - Профиль и флаг onboarding хранятся в storage под ключом 'onboarding'
//   (отдельный ключ, не 'settings' — онбординг是一次овый ввод, не настройки).
// - complete() генерирует дефолтный план на неделю через PlanService
//   (раньше в reference этого не было — план был пустой и пользователь шёл на home).
// - isCompleted() используется guard'ом в main.js для редиректа #onboarding.
// - getProfile() — публичный API для home/settings, чтобы показать имя/цель/уровень.

import { DAY_NAMES_LIST } from '../core/math.js';

const ONBOARDING_KEY = 'onboarding';

export const ONBOARDING_GOALS = Object.freeze([
  { id: 'lose_weight', label: 'Похудеть', icon: 'ph-person-simple-run' },
  { id: 'gain_muscle', label: 'Набрать массу', icon: 'ph-barbell' },
  { id: 'maintain', label: 'Поддерживать форму', icon: 'ph-heart' },
  { id: 'endurance', label: 'Развить выносливость', icon: 'ph-lightning' },
  { id: 'mobility', label: 'Растяжка и тонус', icon: 'ph-person-simple-stretching' }
]);

export const ONBOARDING_LEVELS = Object.freeze([
  { id: 'beginner', label: 'Новичок', description: 'Мало опыта или только начинаю' },
  { id: 'intermediate', label: 'Средний', description: 'Тренируюсь регулярно' },
  { id: 'advanced', label: 'Продвинутый', description: 'Есть опыт и понимание техники' }
]);

export const ONBOARDING_EQUIPMENT = Object.freeze([
  { id: 'none', label: 'Без инвентаря', icon: 'ph-person' },
  { id: 'dumbbells', label: 'Гантели', icon: 'ph-dumbbell' },
  { id: 'bands', label: 'Резинки', icon: 'ph-link' },
  { id: 'gym', label: 'Тренажёрный зал', icon: 'ph-buildings' },
  { id: 'full', label: 'Полный набор', icon: 'ph-package' }
]);

export const ONBOARDING_FREQUENCY = Object.freeze([
  { id: 2, label: '2 дня в неделю' },
  { id: 3, label: '3 дня в неделю' },
  { id: 4, label: '4 дня в неделю' },
  { id: 5, label: '5 дней в неделю' },
  { id: 6, label: '6 дней в неделю' }
]);

const DEFAULT_PROFILE = Object.freeze({
  goal: '',
  level: 'beginner',
  equipment: [],
  daysPerWeek: 3,
  name: '',
  completed: false
});

export class OnboardingService {
  #storage;
  #events;
  #diagnostics;
  #planService;

  constructor({ storage, events, diagnostics, planService } = {}) {
    if (!storage) throw new Error('OnboardingService: storage is required');
    if (!events) throw new Error('OnboardingService: events is required');
    if (!diagnostics) throw new Error('OnboardingService: diagnostics is required');
    if (!planService) throw new Error('OnboardingService: planService is required');

    this.#storage = storage;
    this.#events = events;
    this.#diagnostics = diagnostics;
    this.#planService = planService;
  }

  /**
   * Текущий профиль + флаг completed.
   * @returns {{goal:string, level:string, equipment:string[], daysPerWeek:number, name:string, completed:boolean}}
   */
  getProfile() {
    const stored = this.#storage.get(ONBOARDING_KEY) || {};
    return {
      ...DEFAULT_PROFILE,
      ...stored,
      equipment: Array.isArray(stored.equipment) ? stored.equipment : [],
      daysPerWeek: Number(stored.daysPerWeek) || 3
    };
  }

  isCompleted() {
    return Boolean(this.getProfile().completed);
  }

  /**
   * Сохранить промежуточные ответы (по мере прохождения шагов).
   * Не отмечает как completed.
   */
  saveDraft(changes = {}) {
    const current = this.getProfile();
    const next = {
      ...current,
      ...this.#sanitize(changes),
      completed: false,
      updatedAt: new Date().toISOString()
    };
    this.#storage.set(ONBOARDING_KEY, next);
    this.#events.emit('onboarding:updated', next);
    return next;
  }

  /**
   * Завершить онбординг: сохранить профиль + имя + completed=true,
   * сгенерировать дефолтный недельный план (если план пустой).
   * @param {{goal:string, level:string, equipment:string[], daysPerWeek:number, name?:string}} answers
   */
  complete(answers = {}) {
    const sanitized = this.#sanitize(answers);
    const profile = {
      ...this.getProfile(),
      ...sanitized,
      completed: true,
      completedAt: new Date().toISOString()
    };
    this.#storage.set(ONBOARDING_KEY, profile);
    this.#events.emit('onboarding:completed', profile);
    this.#events.emit('onboarding:updated', profile);

    this.#seedDefaultPlan(profile.daysPerWeek);

    this.#diagnostics.info('onboarding', 'Onboarding completed', {
      goal: profile.goal,
      level: profile.level,
      daysPerWeek: profile.daysPerWeek
    });
    return profile;
  }

  /**
   * Сбросить онбординг (для тестов / кнопки «пройти заново» в settings).
   */
  reset() {
    this.#storage.remove(ONBOARDING_KEY);
    this.#events.emit('onboarding:reset', null);
    this.#events.emit('onboarding:updated', { ...DEFAULT_PROFILE });
  }

  /**
   * Заполнить дефолтный недельный план: daysPerWeek равномерно распределённых
   * тренировочных дней (Пн, Ср, Пт для 3 дней и т.д.). План заполняется только
   * если текущий план пустой — не перетираем пользовательские настройки.
   */
  #seedDefaultPlan(daysPerWeek) {
    const current = this.#planService.getPlan();
    const hasAny = current.some((d) => d.exercises && d.exercises.length > 0);
    if (hasAny) return;

    const n = Math.max(1, Math.min(6, Number(daysPerWeek) || 3));
    // Шаг для равномерного распределения: 7/n, берём целые индексы дней.
    const trainingDays = new Set();
    for (let i = 0; i < n; i++) {
      const idx = Math.floor((i * 7) / n);
      trainingDays.add(idx);
    }

    const plan = DAY_NAMES_LIST.map((day, idx) => ({
      day,
      exercises: trainingDays.has(idx)
        ? [{ exId: '', name: 'Свободная тренировка', sets: 3, reps: 10, isTimer: false }]
        : []
    }));

    this.#planService.savePlan(plan);
  }

  #sanitize(input) {
    const out = {};
    if (input.goal != null) out.goal = String(input.goal);
    if (input.level != null) out.level = String(input.level);
    if (Array.isArray(input.equipment)) {
      out.equipment = input.equipment.map(String).filter(Boolean);
    }
    if (input.daysPerWeek != null) {
      const n = Number(input.daysPerWeek);
      out.daysPerWeek = Number.isFinite(n) ? Math.max(1, Math.min(7, Math.round(n))) : 3;
    }
    if (input.name != null) out.name = String(input.name).slice(0, 60);
    if (typeof input.completed === 'boolean') out.completed = input.completed;
    return out;
  }
}
