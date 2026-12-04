// core/utils.js
// Утилиты из Core.utils (reference/core/core.js) + XP-формулы.
// Перенесены без изменения логики — это единые формулы опыта и
// вспомогательные функции, на которые опираются все модули.

export function escapeHtml(text) {
  if (text == null) return '';
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatLocalDate(date) {
  date = date || new Date();
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Индекс дня недели: Пн=0 … Вс=6. */
export function getTodayIndex() {
  return (new Date().getDay() + 6) % 7;
}

export function getDayName(idx) {
  return ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'][idx] || '';
}

export function renderStars(count) {
  let s = '';
  for (let i = 1; i <= 5; i++) {
    s += i <= count
      ? '<i class="ph-fill ph-star" style="color:var(--accent-gold)"></i>'
      : '<i class="ph ph-star" style="color:var(--text-secondary);opacity:0.3"></i>';
  }
  return s;
}

export function getLevelIcon(level) {
  if (level >= 50) return 'ph-diamond';
  if (level >= 20) return 'ph-crown';
  if (level >= 10) return 'ph-trophy';
  if (level >= 5) return 'ph-star-four';
  return 'ph-star';
}

/** Сколько XP нужно, чтобы перейти с level на level+1. */
export function xpForLevel(level) {
  return Math.floor(100 * Math.pow(1.2, Math.max(0, (level || 1) - 1)));
}

/** Суммарный XP, накопленный до уровня level (без текущего прогресса). */
export function cumulativeXpForLevel(level) {
  let total = 0;
  for (let i = 1; i < (level || 1); i++) total += xpForLevel(i);
  return total;
}

/** Общий опыт (для отображения в профиле). */
export function totalXp(stats) {
  stats = stats || {};
  const level = stats.level || 1;
  const xp = stats.xp || 0;
  return cumulativeXpForLevel(level) + xp;
}

export function generateId(prefix) {
  prefix = prefix || 'id';
  const rnd = (typeof crypto !== 'undefined' && crypto.randomUUID)
    ? crypto.randomUUID().slice(0, 8)
    : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rnd}`;
}

export function debounce(fn, wait) {
  let t = null;
  return function (...args) {
    clearTimeout(t);
    t = setTimeout(() => fn.apply(this, args), wait || 300);
  };
}

export function throttleRaf(fn) {
  let scheduled = false;
  let lastArgs = null;
  return function (...args) {
    lastArgs = args;
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      fn.apply(this, lastArgs);
    });
  };
}

/**
 * Кэш истории вида { '2026-11-10': record } — для быстрого поиска по дате.
 * Мемоизация по длине + последней дате, как в reference Core.getHistoryMap.
 */
export function createHistoryMapCache() {
  let cache = null;
  let sourceLength = 0;
  let lastDate = '';

  return function getHistoryMap(history = []) {
    const tailDate = history.length > 0 ? history[history.length - 1].date : '';
    if (sourceLength === history.length && lastDate === tailDate && cache) {
      return cache;
    }
    const map = {};
    for (const record of history) {
      if (record && record.date) map[record.date] = record;
    }
    sourceLength = history.length;
    lastDate = tailDate;
    cache = map;
    return map;
  };
}
