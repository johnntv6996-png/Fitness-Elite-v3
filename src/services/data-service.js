// services/data-service.js
// Перенос core/data.js (CoreData) из reference в сервис.
// Единый слой данных: история, статистика, план, база упражнений,
// категории, конфиг опросов, настройки, лог XP. Все записи эмитят
// события через EventBus: history:changed, stats:changed, plan:changed,
// db:changed, xp:logged — как в reference.
// Отличия: ES-модуль, DI, storage-обёртка с теми же ключами ft_*.

import { formatLocalDate } from '../core/utils.js';

const KEYS = {
  history: 'history',
  stats: 'stats',
  plan: 'plan',
  db: 'db',
  categories: 'categories',
  surveyConfig: 'survey_config',
  settings: 'settings',
  xpLog: 'xp_log'
};

export class DataService {
  #storage;
  #events;
  #diagnostics;
  #historyMapCache = null;
  #historyMapSourceLength = 0;
  #historyMapLastDate = '';

  constructor({ storage, events, diagnostics } = {}) {
    if (!storage) throw new Error('DataService: storage is required');
    this.#storage = storage;
    this.#events = events ?? null;
    this.#diagnostics = diagnostics ?? null;
  }

  #emit(eventName, payload) {
    this.#events?.emit(eventName, payload);
  }

  #invalidateHistoryMap() {
    this.#historyMapCache = null;
    this.#historyMapSourceLength = 0;
    this.#historyMapLastDate = '';
  }

  /* ---------- История ---------- */

  getHistory() {
    const h = this.#storage.get(KEYS.history);
    return Array.isArray(h) ? h : [];
  }

  setHistory(history) {
    const ok = this.#storage.set(KEYS.history, history || []);
    this.#invalidateHistoryMap();
    this.#emit('history:changed', { count: (history || []).length });
    return ok;
  }

  /** Upsert: одна запись на дату. Есть — обновляем, нет — добавляем. */
  upsertDayRecord(record) {
    if (!record || !record.date) return false;
    const history = this.getHistory();
    const idx = history.findIndex((r) => r.date === record.date);
    if (idx === -1) history.push(record);
    else history[idx] = record;
    history.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    return this.setHistory(history);
  }

  getDayRecord(dateStr) {
    return this.getHistory().find((r) => r.date === dateStr) || null;
  }

  /** Кэш истории { date: record } — для быстрого поиска по дате. */
  getHistoryMap() {
    const history = this.getHistory();
    const lastDate = history.length > 0 ? history[history.length - 1].date : '';
    if (this.#historyMapSourceLength === history.length &&
        this.#historyMapLastDate === lastDate &&
        this.#historyMapCache) {
      return this.#historyMapCache;
    }
    const map = {};
    for (const record of history) {
      if (record && record.date) map[record.date] = record;
    }
    this.#historyMapSourceLength = history.length;
    this.#historyMapLastDate = lastDate;
    this.#historyMapCache = map;
    return map;
  }

  /* ---------- Статистика ---------- */

  getStats() {
    const st = this.#storage.get(KEYS.stats) || {};
    return {
      yes: st.yes ?? 0,
      later: st.later ?? 0,
      no: st.no ?? 0,
      xp: st.xp ?? 0,
      level: st.level ?? 1,
      streak: st.streak ?? 0,
      ...st
    };
  }

  setStats(stats) {
    const ok = this.#storage.set(KEYS.stats, stats || {});
    this.#emit('stats:changed', stats);
    return ok;
  }

  /**
   * Пересчёт производных полей статистики из истории
   * (один источник правды — история).
   */
  recomputeStatsFromHistory() {
    const history = this.getHistory();
    const stats = this.getStats();

    // yes — сколько уникальных дней с хотя бы одним упражнением
    let yes = 0;
    for (const r of history) {
      if (!r.skipped && r.exercises && r.exercises.length > 0) yes++;
    }
    stats.yes = yes;

    // streak — сколько последних дней подряд были тренировки
    const sorted = [...history].sort((a, b) =>
      a.date < b.date ? -1 : a.date > b.date ? 1 : 0
    );
    let streak = 0;
    for (let i = sorted.length - 1; i >= 0; i--) {
      const rec = sorted[i];
      if (!rec.skipped && rec.exercises && rec.exercises.length > 0) streak++;
      else break;
    }
    stats.streak = streak;

    this.setStats(stats);
    return stats;
  }

  /* ---------- План ---------- */

  getPlan() {
    const p = this.#storage.get(KEYS.plan);
    return Array.isArray(p) ? p : [];
  }

  setPlan(plan) {
    const ok = this.#storage.set(KEYS.plan, plan || []);
    this.#emit('plan:changed', plan);
    return ok;
  }

  /* ---------- База упражнений ---------- */

  getDB() {
    const db = this.#storage.get(KEYS.db);
    return Array.isArray(db) ? db : [];
  }

  setDB(db) {
    const ok = this.#storage.set(KEYS.db, db || []);
    this.#emit('db:changed', db);
    return ok;
  }

  /* ---------- Категории ---------- */

  getCategories() {
    const c = this.#storage.get(KEYS.categories);
    return Array.isArray(c) ? c : [];
  }

  setCategories(cats) {
    return this.#storage.set(KEYS.categories, cats || []);
  }

  /* ---------- Конфиг опросов ---------- */

  getSurveyConfig() {
    return this.#storage.get(KEYS.surveyConfig);
  }

  setSurveyConfig(config) {
    return this.#storage.set(KEYS.surveyConfig, config);
  }

  /* ---------- Настройки ---------- */

  getSettings() {
    return this.#storage.get(KEYS.settings) || {};
  }

  setSettings(settings) {
    return this.#storage.set(KEYS.settings, settings || {});
  }

  /* ---------- Лог XP ---------- */

  getXpLog() {
    const log = this.#storage.get(KEYS.xpLog);
    return Array.isArray(log) ? log : [];
  }

  logXP(amount, reason, meta) {
    if (!amount || amount === 0) return;
    const log = this.getXpLog();
    log.push({
      timestamp: Date.now(),
      date: formatLocalDate(new Date()),
      amount,
      reason: reason || '',
      meta: meta || null
    });
    // Храним последние 200 записей
    this.#storage.set(KEYS.xpLog, log.length > 200 ? log.slice(-200) : log);
    this.#emit('xp:logged', { amount, reason });
  }

  clearXpLog() {
    this.#storage.remove(KEYS.xpLog);
    this.#emit('xp:logged', { amount: 0, reason: 'clear' });
  }
}
