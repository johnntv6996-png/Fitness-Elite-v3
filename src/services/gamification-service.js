// services/gamification-service.js
// Рефакторинг vs v3:
// - addXP/recordWorkoutCompleted/destroy/calcStreak/todayStr теперь используют
//   core/math.js (раньше дублировались локально + рассинхрон шкалы XP с референсом:
//   была линейная 100+(lvl-1)*50, стала экспоненциальная 100*1.2^(lvl-1)).
// - Подписки на events в конструкторе сохраняются и отписываются в destroy()
//   (старая утечка: при повторной инициализации дубликаты слушателей).
// - todayStr через formatLocalDate из math.js (без UTC-сдвига).

import {
  todayStr,
  formatLocalDate,
  addDays,
  getTodayIndex,
  getDayName,
  xpForLevel,
  getLevelIcon as mathGetLevelIcon,
  calcStreak
} from '../core/math.js';

export const ACHIEVEMENTS_LIST = Object.freeze([
  { id: 'w_1', name: 'Первый шаг', desc: 'Завершить 1 тренировку', icon: 'ph-sneaker-move', check: (s) => (s.workoutsCompleted || 0) >= 1 },
  { id: 'w_5', name: 'Втянулся', desc: 'Завершить 5 тренировок', icon: 'ph-barbell', check: (s) => (s.workoutsCompleted || 0) >= 5 },
  { id: 'w_15', name: 'Атлет', desc: 'Завершить 15 тренировок', icon: 'ph-medal', check: (s) => (s.workoutsCompleted || 0) >= 15 },
  { id: 'w_30', name: 'Железная воля', desc: 'Завершить 30 тренировок', icon: 'ph-trophy', check: (s) => (s.workoutsCompleted || 0) >= 30 },
  { id: 'w_50', name: 'Ветеран зала', desc: 'Завершить 50 тренировок', icon: 'ph-crown', check: (s) => (s.workoutsCompleted || 0) >= 50 },
  { id: 's_3', name: 'Искра', desc: 'Стрик 3 дня подряд', icon: 'ph-flame', check: (s) => (s.streak || 0) >= 3 },
  { id: 's_7', name: 'Неделя огня', desc: 'Стрик 7 дней подряд', icon: 'ph-fire', check: (s) => (s.streak || 0) >= 7 },
  { id: 's_14', name: 'Две недели силы', desc: 'Стрик 14 дней подряд', icon: 'ph-lightning', check: (s) => (s.streak || 0) >= 14 },
  { id: 's_30', name: 'Непобедимый', desc: 'Стрик 30 дней подряд', icon: 'ph-meteor', check: (s) => (s.streak || 0) >= 30 },
  { id: 'l_5', name: 'Новичок+', desc: 'Достичь 5 уровня', icon: 'ph-star', check: (s) => (s.level || 1) >= 5 },
  { id: 'l_10', name: 'Мастер', desc: 'Достичь 10 уровня', icon: 'ph-star-four', check: (s) => (s.level || 1) >= 10 },
  { id: 'xp_1000', name: 'Тысячник', desc: 'Набрать 1000 общего XP', icon: 'ph-sparkle', check: (s) => (s.totalXp || 0) >= 1000 }
]);

const DEFAULT_STATE = Object.freeze({
  level: 1,
  xp: 0,
  totalXp: 0,
  streak: 0,
  workoutsCompleted: 0,
  lastWorkoutDate: null,
  skippedDates: [],
  deferredDate: null
});

export class GamificationService {
  #storage;
  #events;
  #diagnostics;
  #unsubs = [];

  constructor({ storage, events, diagnostics } = {}) {
    if (!storage) throw new Error('GamificationService: storage is required');
    if (!events) throw new Error('GamificationService: events is required');
    if (!diagnostics) throw new Error('GamificationService: diagnostics is required');

    this.#storage = storage;
    this.#events = events;
    this.#diagnostics = diagnostics;

    this.#unsubs.push(
      this.#events.on('training-set:created', () => this.addXP(5, 'Подход выполнен')),
      this.#events.on('food-entry:created', () => this.addXP(5, 'Запись в дневник питания')),
      this.#events.on('workout:completed', () => this.recordWorkoutCompleted())
    );
  }

  destroy() {
    for (const unsub of this.#unsubs) {
      if (typeof unsub === 'function') unsub();
    }
    this.#unsubs = [];
  }

  todayStr() {
    return todayStr();
  }

  /**
   * Название сегодняшнего дня недели (Понедельник...Воскресенье).
   * Делегирует в core/math.js (там корректный сдвиг getDay() → 0=Пн).
   */
  getTodayDayName() {
    return getDayName(getTodayIndex());
  }

  getTodayPlanIndex() {
    return getTodayIndex();
  }

  xpForLevel(level) {
    return xpForLevel(level);
  }

  getLevelIcon(level) {
    return mathGetLevelIcon(level);
  }

  getState() {
    return {
      ...DEFAULT_STATE,
      ...this.#storage.get('gamification'),
      // streak пересчитываем из истории тренировок, если она есть
      streak: this.#calcCurrentStreak()
    };
  }

  #calcCurrentStreak() {
    // История тренировок берётся из storage (ключ 'history' — будет записываться
    // workout-flow при переносе из референса). Пока истории нет — fallback на
    // сохранённое значение streak.
    const history = this.#storage.get('history');
    if (!Array.isArray(history) || history.length === 0) {
      return this.#storage.get('gamification')?.streak || 0;
    }
    return calcStreak(history);
  }

  #saveState(next) {
    this.#storage.set('gamification', next);
    this.#events.emit('gamification:updated', next);
  }

  addXP(amount, reason = '') {
    const gain = Math.max(0, Number(amount) || 0);
    if (!gain) return this.getState();

    const st = this.getState();
    st.xp += gain;
    st.totalXp += gain;

    while (st.xp >= xpForLevel(st.level)) {
      st.xp -= xpForLevel(st.level);
      st.level += 1;
      this.#events.emit('gamification:level-up', { level: st.level });
    }

    this.#saveState(st);
    this.#checkAchievements(st);
    this.#diagnostics.info('gamification', `XP +${gain}`, {
      reason,
      level: st.level,
      xp: st.xp
    });
    return st;
  }

  recordWorkoutCompleted() {
    const today = todayStr();
    const st = this.getState();
    st.workoutsCompleted = (st.workoutsCompleted || 0) + 1;

    if (st.lastWorkoutDate !== today) {
      const yesterday = addDays(today, -1);
      st.streak = st.lastWorkoutDate === yesterday
        ? (st.streak || 0) + 1
        : 1;
      st.lastWorkoutDate = today;
    }

    st.skippedDates = (st.skippedDates || []).filter((d) => d !== today);
    this.#saveState(st);
    this.addXP(20, 'Тренировка завершена');
  }

  deferToday() {
    const st = this.getState();
    st.deferredDate = todayStr();
    this.#saveState(st);
  }

  skipToday() {
    const today = todayStr();
    const st = this.getState();
    if (!st.skippedDates.includes(today)) {
      st.skippedDates.push(today);
    }
    st.streak = 0;
    this.#saveState(st);
  }

  getAchievements() {
    return this.#storage.get('achievements') || {};
  }

  #checkAchievements(stats) {
    const unlocked = this.getAchievements();
    let changed = false;

    for (const item of ACHIEVEMENTS_LIST) {
      if (unlocked[item.id]) continue;
      if (item.check(stats)) {
        unlocked[item.id] = { date: todayStr(), ts: Date.now() };
        changed = true;
        this.#events.emit('achievement:unlocked', item);
      }
    }

    if (changed) {
      this.#storage.set('achievements', unlocked);
    }
  }
}
