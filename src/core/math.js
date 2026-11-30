// core/math.js
// Чистые утилиты: даты, XP/уровни, streak, форматирование звёзд.
// Не зависит ни от storage, ни от DOM — только чистые функции.
// Раньше эта логика была размазана дубликатами по gamification-service,
// stats-service, exercises-page, home-page.

const DAY_NAMES = [
  'Понедельник',
  'Вторник',
  'Среда',
  'Четверг',
  'Пятница',
  'Суббота',
  'Воскресенье'
];

// Сокращения для бейджей дней в плане (Пн/Вт/Ср/Чт/Пт/Сб/Вс).
const DAY_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

/**
 * Локальная дата в формате YYYY-MM-DD (без UTC-сдвига).
 * Date.toISOString().slice(0,10) даёт UTC — после 23:00 по МСК это «завтра».
 */
export function formatLocalDate(date) {
  const d = date instanceof Date ? date : new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function todayStr() {
  return formatLocalDate(new Date());
}

/**
 * Сдвиг даты в формате YYYY-MM-DD на delta дней.
 */
export function addDays(dateStr, delta) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + delta);
  return formatLocalDate(date);
}

/**
 * Индекс сегодняшнего дня недели, 0 = Понедельник ... 6 = Воскресенье.
 * Date.getDay() возвращает 0 = Воскресенье, поэтому сдвигаем.
 */
export function getTodayIndex() {
  return (new Date().getDay() + 6) % 7;
}

export function getDayName(idx) {
  return DAY_NAMES[idx] ?? '';
}

export const DAY_NAMES_LIST = Object.freeze(DAY_NAMES);
export const DAY_SHORT_LIST = Object.freeze(DAY_SHORT);

export function getDayShort(idx) {
  return DAY_SHORT[idx] ?? '';
}

/**
 * XP, нужный для достижения уровня (экспоненциальная шкала 100 * 1.2^(level-1)).
 * В v3 раньше была линейная 100 + (level-1)*50 — рассинхрон с референсом.
 */
export function xpForLevel(level) {
  const lvl = Math.max(1, Number(level) || 1);
  return Math.floor(100 * Math.pow(1.2, lvl - 1));
}

/**
 * Суммарный XP с учётом накопленных уровней.
 * @param {{level:number, xp:number}} stats
 */
export function totalXp(stats) {
  const lvl = Math.max(1, Number(stats?.level) || 1);
  let sum = Number(stats?.xp) || 0;
  for (let i = 1; i < lvl; i++) sum += xpForLevel(i);
  return sum;
}

/**
 * Streak (подряд активных дней) по истории тренировок.
 * @param {Array<{date:string, skipped?:boolean, exercises?:Array}>} history
 */
export function calcStreak(history) {
  if (!Array.isArray(history) || history.length === 0) return 0;

  const activeDates = new Set();
  for (const r of history) {
    if (r && !r.skipped && Array.isArray(r.exercises) && r.exercises.length > 0) {
      activeDates.add(r.date);
    }
  }

  const today = todayStr();
  const yesterday = addDays(today, -1);
  let cursor = activeDates.has(today) ? today
    : activeDates.has(yesterday) ? yesterday
    : null;
  if (!cursor) return 0;

  let streak = 0;
  while (activeDates.has(cursor)) {
    streak++;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

/**
 * HTML-строка со звёздами рейтинга 1..5 (для вставки в innerHTML).
 * ВАЖНО: count берётся из доверенных данных, не из пользовательского ввода.
 */
export function renderStars(count) {
  const n = Math.max(0, Math.min(5, Math.round(Number(count) || 0)));
  let html = '';
  for (let i = 1; i <= 5; i++) {
    html += i <= n
      ? '<i class="ph-fill ph-star" style="color:var(--accent-gold)"></i>'
      : '<i class="ph ph-star" style="color:var(--text-secondary);opacity:0.3"></i>';
  }
  return html;
}

/**
 * Иконка Phosphor для уровня достижения.
 */
export function getLevelIcon(level) {
  const lvl = Number(level) || 1;
  if (lvl >= 50) return 'ph-diamond';
  if (lvl >= 20) return 'ph-crown';
  if (lvl >= 10) return 'ph-trophy';
  if (lvl >= 5) return 'ph-star-four';
  return 'ph-star';
}

/**
 * Ограничить число в диапазоне [min, max], fallback если невалидно.
 */
export function clampInt(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

/**
 * Парсить число с fallback. Убирает дубли #parseNumber из сервисов.
 */
export function parseNumber(val, fallback = 0) {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Округление до N знаков после запятой.
 */
export function round(value, digits = 1) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  const factor = 10 ** digits;
  return Math.round(n * factor) / factor;
}

/**
 * Генерация уникального ID с префиксом.
 * Убирает дубль #createId из каждого сервиса.
 */
export function createId(prefix = 'id') {
  return `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2, 10)}`;
}
