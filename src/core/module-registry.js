// core/module-registry.js
// Реестр модулей приложения для экрана «Панель разработчика».
// Каждый модуль — логическая единица приложения (ядро + экраны/сервисы),
// отражённая в блоке «Управление модулями» (см. визуал/dev panel).
//
// Статус всегда «Загружен» — модули инициализируются синхронно при старте
// приложения и не поддерживают горячую выгрузку. «Удаление» модуля через UI —
// это пометка как отключённого (перезагрузка сбросит её), чтобы продемонстрировать
// механику без разрушения реально работающих сервисов.

const MODULES = Object.freeze([
  { id: 'core', name: 'Ядро системы', description: 'Базовый функционал', version: '5.0.0' },
  { id: 'home', name: 'Главная', description: 'Экран приветствия', version: '7.0.1' },
  { id: 'exercises', name: 'База упражнений', description: 'CRUD упражнений', version: '6.0.1' },
  { id: 'plan', name: 'План тренировок', description: 'Настройка плана', version: '5.0.1' },
  { id: 'workout', name: 'Тренировка', description: 'Экран тренировки', version: '4.0.2' },
  { id: 'stats', name: 'Статистика', description: 'Графики и метрики', version: '5.0.2' },
  { id: 'survey', name: 'Опросы', description: 'Мини-опросы после подхода', version: '4.0.2' },
  { id: 'achievements', name: 'Достижения', description: 'Награды и бейджи', version: '2.0.2' },
  { id: 'settings', name: 'Настройки', description: 'Параметры и данные', version: '4.0.1' },
  { id: 'styles', name: 'Стили', description: 'Выбор и загрузка стилей', version: '1.0.0' }
]);

const DISABLED_KEY = 'fe_dev_disabled_modules';

export class ModuleRegistry {
  #diagnostics;
  #events;
  #disabled = new Set();

  constructor({ diagnostics, events } = {}) {
    this.#diagnostics = diagnostics ?? null;
    this.#events = events ?? null;
    this.#loadDisabled();
    this.#logBootstrap();
  }

  // Записывает в диагностику ход загрузки модулей — отображается в блоке
  // «Системные логи» панели разработчика (как на макете визуал/dev panel).
  #logBootstrap() {
    if (!this.#diagnostics) return;
    this.#diagnostics.info('modules', 'Инициализация менеджера модулей (DEV_MODE=true)');
    for (const m of MODULES) {
      if (this.#disabled.has(m.id)) {
        this.#diagnostics.warn('modules', `Модуль ${m.id} отключён, пропуск`);
        continue;
      }
      this.#diagnostics.info('modules', `Загрузка модуля ${m.id} (v${m.version})...`);
      this.#diagnostics.info('modules', `Модуль ${m.id} загружен (v${m.version})`);
      this.#diagnostics.info('modules', `Модуль ${m.id} выполнен`);
    }
  }

  #loadDisabled() {
    try {
      const raw = localStorage.getItem(DISABLED_KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) this.#disabled = new Set(arr.filter((x) => typeof x === 'string'));
      }
    } catch {
      this.#disabled = new Set();
    }
  }

  #saveDisabled() {
    try {
      localStorage.setItem(DISABLED_KEY, JSON.stringify(Array.from(this.#disabled)));
    } catch {
      // приватный режим — игнорируем
    }
  }

  /** Список всех модулей с текущим статусом. */
  list() {
    return MODULES.map((m) => ({
      ...m,
      loaded: !this.#disabled.has(m.id),
      status: this.#disabled.has(m.id) ? 'Отключён' : 'Загружен'
    }));
  }

  /** Ядро нельзя удалить — защищено. */
  isProtected(id) {
    return id === 'core';
  }

  /** Пометить модуль как удалённый (отключённый). Возвращает false если защищён. */
  remove(id) {
    if (this.isProtected(id)) return false;
    if (this.#disabled.has(id)) return false;
    this.#disabled.add(id);
    this.#saveDisabled();
    this.#diagnostics?.info('modules', 'Module disabled', { id });
    this.#events?.emit('module:removed', { id });
    return true;
  }

  /** Восстановить модуль. */
  restore(id) {
    if (!this.#disabled.has(id)) return false;
    this.#disabled.delete(id);
    this.#saveDisabled();
    this.#diagnostics?.info('modules', 'Module restored', { id });
    this.#events?.emit('module:restored', { id });
    return true;
  }

  isDisabled(id) {
    return this.#disabled.has(id);
  }
}

export { MODULES };
