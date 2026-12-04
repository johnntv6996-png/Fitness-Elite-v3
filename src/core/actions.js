// core/actions.js
// Реестр действий + делегирование событий. Заменяет inline-обработчики
// reference (onclick="XxxModule.method('arg', this)") на data-атрибуты:
//   data-act="exercises.setFilter" data-arg="favorites"
//   data-act="plan.onSetsInput"    data-arg-day="0" data-arg-ex="1"
// Один document-level слушатель на каждое событие; экранирование аргументов
// больше не нужно (значения едут в data-атрибутах, браузер сам их парсит).
//
// Отличия от reference:
// - Никаких inline-строк в HTML → нет window-глобалов и eval-контекста,
//   CSP-friendly (unsafe-inline больше не требуется).
// - Аргументы не конкатенируются в JS-код — нет рисков сломать кавычки.
// - Поддержка модификаторов: data-stop="1" (stopPropagation),
//   data-this="1" (передать элемент как аргумент),
//   data-this-value="1" (input.value) / data-this-checked="1" (checkbox).

/* Аргумент data-arg парсится так:
   - "null" / "true" / "false" / число → соответствующий тип
   - остальное → строка как есть
   Дополнительно data-arg2..data-argN — позиционные аргументы. */
function parseArg(raw) {
  if (raw == null) return undefined;
  const s = String(raw);
  if (s === 'null') return null;
  if (s === 'true') return true;
  if (s === 'false') return false;
  if (s !== '' && !isNaN(Number(s)) && /^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  return s;
}

function collectArgs(el, event) {
  const args = [];
  const arg1 = el.getAttribute('data-arg');
  if (arg1 !== null) args.push(parseArg(arg1));
  for (let i = 2; i <= 6; i++) {
    const a = el.getAttribute('data-arg' + i);
    if (a !== null) args.push(parseArg(a));
  }
  // this-модификаторы (замена this.value / this.checked / this)
  if (el.hasAttribute('data-this-value')) args.push(el.value);
  if (el.hasAttribute('data-this-checked')) args.push(el.checked);
  if (el.hasAttribute('data-this')) args.push(el);
  return args;
}

/* Встроенные dom-действия (замена document.getElementById(...).remove() и
   .click() из inline-обработчиков reference). */
const DOM_ACTIONS = {
  'dom.remove': (el) => {
    const id = el.getAttribute('data-remove-id');
    if (id) document.getElementById(id)?.remove();
  },
  'dom.click': (el) => {
    const id = el.getAttribute('data-click-id');
    if (id) document.getElementById(id)?.click();
  },
  'dom.navigate': (el, navigate) => {
    const route = el.getAttribute('data-navigate');
    if (route && typeof navigate === 'function') navigate(route);
  }
};

export class ActionRegistry {
  #actions = new Map();
  #diagnostics;
  #listeners = [];
  #navigate = null;

  constructor({ diagnostics } = {}) {
    this.#diagnostics = diagnostics ?? null;
  }

  /** Навигация для dom.navigate (маршрут из data-navigate). */
  setNavigator(fn) {
    this.#navigate = typeof fn === 'function' ? fn : null;
  }

  /** Зарегистрировать действие: register('exercises.setFilter', (arg) => {...}). */
  register(path, handler) {
    if (typeof path !== 'string' || !path.includes('.')) {
      throw new Error(`ActionRegistry.register: path "${path}" must be "module.method"`);
    }
    if (typeof handler !== 'function') {
      throw new Error(`ActionRegistry.register: handler for "${path}" must be a function`);
    }
    this.#actions.set(path, handler);
    return () => this.unregister(path);
  }

  unregister(path) {
    this.#actions.delete(path);
  }

  /** Массовая регистрация: registerAll({ 'm.a': fn, 'm.b': fn }). */
  registerAll(map) {
    for (const [path, handler] of Object.entries(map)) {
      this.register(path, handler);
    }
  }

  /** Список зарегистрированных путей (для диагностики/тестов). */
  paths() {
    return [...this.#actions.keys()].sort();
  }

  #run(path, args, el) {
    const handler = this.#actions.get(path);
    if (!handler) {
      this.#diagnostics?.warn('actions', `No handler for "${path}"`, { el });
      console.warn(`[FE][Actions] no handler for "${path}"`);
      return;
    }
    try {
      handler(...args);
    } catch (error) {
      this.#diagnostics?.error('actions', `Handler "${path}" threw`, {
        error: error?.message ?? String(error)
      });
      console.error(`[FE][Actions] handler "${path}" threw:`, error);
    }
  }

  #handle(event) {
    const el = event.target.closest?.('[data-act]');
    if (!el) return;
    if (el.disabled) return;

    const path = el.getAttribute('data-act');

    // data-act без точки ("close", "back", "refresh") — внутренние маркеры
    // модулей reference: обработчики вешаются самими модулями через
    // querySelector(...).onclick (см. workout-flow._buildShell, anatomy).
    // Делегирование их не трогает.
    if (!path.includes('.')) return;

    if (el.getAttribute('data-stop') === '1') {
      event.stopPropagation();
    }

    // Подтверждение перед действием (замена confirm() в onclick-строках).
    const confirmText = el.getAttribute('data-confirm');
    if (confirmText && !window.confirm(confirmText)) return;

    // dom-действия: сначала основной эффект (remove/click), затем data-then.
    if (DOM_ACTIONS[path]) {
      DOM_ACTIONS[path](el, this.#navigate);
      const then = el.getAttribute('data-then');
      if (then) this.#run(then, collectArgs(el, event), el);
      return;
    }

    const args = collectArgs(el, event);
    this.#run(path, args, el);

    // data-then: дополнительное действие после основного (замена цепочек
    // вида "Module.close(); Module.open()").
    const then = el.getAttribute('data-then');
    if (then) this.#run(then, [], el);
  }

  #handleError(event) {
    // onerror-замена: скрыть битую картинку (и опционально показать .no-img).
    const el = event.target;
    if (!el || !el.hasAttribute('data-err-hide')) return;
    const mode = el.getAttribute('data-err-hide');
    el.style.display = 'none';
    if (mode === 'parent') {
      el.parentElement?.querySelector('.no-img')?.style.setProperty('display', 'flex');
    } else if (mode === 'next') {
      if (el.nextElementSibling) el.nextElementSibling.style.display = 'flex';
    }
  }

  /**
   * Установить делегирование на document. Вызывается один раз из main.js.
   * Возвращает функцию снятия слушателей (для тестов/перезапуска).
   */
  install(target = document) {
    const add = (type, fn, opts) => {
      target.addEventListener(type, fn, opts);
      this.#listeners.push([type, fn, opts]);
    };

    // click: capture-фаза не нужна — inline-onclick тоже срабатывал на bubbling.
    add('click', (e) => this.#handle(e));
    add('input', (e) => this.#handle(e));
    add('change', (e) => this.#handle(e));
    add('submit', (e) => this.#handle(e));
    // Ошибки загрузки ресурсов не всплывают — только capture.
    add('error', (e) => this.#handleError(e), true);

    return () => {
      for (const [type, fn, opts] of this.#listeners) {
        target.removeEventListener(type, fn, opts);
      }
      this.#listeners = [];
    };
  }
}
