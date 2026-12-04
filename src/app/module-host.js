// app/module-host.js
// Хост модулей: реестр + жизненный цикл + горячая подмена.
//
// Место в архитектуре v3:
// - Модули (src/modules/*.js) — фабрики createXxxPage(ctx), получают всё
//   через ctx, не импортируют друг друга (проверено: единственный импорт
//   в модулях — core/utils.js). Соседей видят через ctx.modules — лениво,
//   в момент вызова.
// - ModuleHost создаёт экземп Swapping: фабрика → instance; init()/destroy()
//   с громкими ошибками (диагностика + экран ошибки, не тихая смерть).
// - Горячая подмена (только Dev): модуль выгружается (destroy → снятие
//   его экрана/модалок/таймеров), фабрика импортируется заново с cache-
//   busting-суффиксом, новый экземпляр кладётся в тот же ключ реестра.
//   Соседи, читающие ctx.modules.exercises, получат новый экземпляр
//   автоматически — реестр один и тот же Map.
//
// Контракт модуля (как в v2.1, +destroy по желанию):
//   createXxxPage(ctx) → { init(): void, destroy(): void (необяз.),
//     createXxxScreen(): void, ...методы для data-act }
// destroy() обязан: остановить таймеры, снять модалки/оверлеи, отписаться
// от document/window-слушателей. Модули без таймеров/слушателей могут его
// не определять — ModuleHost сам удалит DOM-экран (div#screen-<id>).

export class ModuleHost {
  #ctxFactory;
  #diagnostics;
  #events;
  #registry = new Map();   // id → { def, instance, status }
  #ctx = null;

  constructor({ ctxFactory, diagnostics, events } = {}) {
    this.#ctxFactory = ctxFactory;
    this.#diagnostics = diagnostics ?? null;
    this.#events = events ?? null;
  }

  /** Контекст, который получают фабрики (общий для всех модулей). */
  get ctx() { return this.#ctx; }

  /** Живой реестр id → instance (для ctx.modules и отладки). */
  instances() {
    const out = {};
    for (const [id, rec] of this.#registry) out[id] = rec.instance;
    return out;
  }

  /** Все записи реестра со статусами (для dev-панели/диагностики). */
  describe() {
    return [...this.#registry.values()].map((r) => ({
      id: r.def.id,
      status: r.status,
      hotSwaps: r.hotSwaps
    }));
  }

  /**
   * Создать все модули из списка определений (фабрики уже импортированы).
   * @param {Array<{id, factory}>} defs
   */
  async createAll(defs) {
    this.#ctx = this.#ctxFactory();
    for (const def of defs) {
      await this.#create(def);
    }
    return this.instances();
  }

  async #create(def) {
    let instance;
    try {
      instance = def.factory(this.#ctx);
    } catch (error) {
      this.#fail(def.id, 'create', error);
      return null;
    }
    this.#registry.set(def.id, { def, instance, status: 'created', hotSwaps: 0 });
    return instance;
  }

  /** init() всех модулей (после заполнения реестра — кросс-ссылки работают). */
  initAll() {
    for (const [id, rec] of this.#registry) {
      if (typeof rec.instance.init === 'function') {
        try {
          rec.instance.init();
          rec.status = 'ready';
        } catch (error) {
          rec.status = 'failed';
          this.#fail(id, 'init', error);
        }
      } else {
        rec.status = 'ready';
      }
    }
  }

  /**
   * Горячая подмена модуля (Dev). Возвращает новый экземпляр или null.
   * @param {string} id                ид модуля ('exercises')
   * @param {string} moduleUrl         URL фабрики с cache-bust-суффиксом
   * @param {object} [options]         { reInitNeighbors: false }
   */
  async hotSwap(id, moduleUrl, options = {}) {
    const rec = this.#registry.get(id);
    if (!rec) {
      this.#diagnostics?.warn('module-host', `hotSwap: unknown module "${id}"`);
      return null;
    }

    this.#diagnostics?.info('module-host', `hot-swap "${id}"…`);

    // 1) Выгрузка старого экземпляра: destroy() + снятие экрана.
    try {
      this.#teardown(id, rec, { keepScreen: false });
    } catch (error) {
      this.#diagnostics?.warn('module-host', `hotSwap("${id}"): teardown threw`, {
        error: error?.message ?? String(error)
      });
    }

    // 2) Свежий импорт фабрики (суффикс ?v= обходит кэш HTTP/SW).
    let factory;
    try {
      const ns = await import(/* @vite-ignore */ moduleUrl);
      // Модули экспортируют фабрику именованным экспортом
      // (createExercisesPage) или default — поддерживаем оба.
      factory = typeof ns.default === 'function'
        ? ns.default
        : Object.values(ns).find((v) => typeof v === 'function' && /^create[A-Z]/.test(v.name || ''));
      if (typeof factory !== 'function') {
        throw new Error('module has no factory export (createXxxPage / default)');
      }
    } catch (error) {
      this.#fail(id, 'hot-swap import', error);
      // Пытаемся откатиться на предыдущий экземпляр: он уже уничтожен,
      // поэтому пересоздаём из исходной фабрики.
      try {
        const revived = await this.#create({ ...rec.def });
        if (revived && typeof revived.init === 'function') revived.init();
        this.#renderScreenFor(id);
      } catch (e2) {
        this.#diagnostics?.error('module-host', `hotSwap("${id}"): revival failed`, {
          error: e2?.message ?? String(e2)
        });
      }
      return null;
    }

    // 3) Новый экземпляр + init.
    let fresh;
    try {
      fresh = factory(this.#ctx);
    } catch (error) {
      this.#fail(id, 'hot-swap create', error);
      return null;
    }

    const oldRecord = rec;
    this.#registry.set(id, { def: { ...oldRecord.def, factory }, instance: fresh, status: 'created', hotSwaps: oldRecord.hotSwaps + 1 });
    this.#diagnostics?.info('module-host', `hot-swap "${id}" ok (${oldRecord.hotSwaps + 1})`);

    try {
      if (typeof fresh.init === 'function') fresh.init();
      this.#registry.get(id).status = 'ready';
    } catch (error) {
      this.#registry.get(id).status = 'failed';
      this.#fail(id, 'hot-swap init', error);
    }

    // 4) Экран модуля — на место (если это маршрут).
    this.#renderScreenFor(id);

    // 5) Соседи, у которых экран уже отрисован, могли закэшировать
    //    методы старого экземпляра (например, прокси-обёртки). Для
    //    надёжности перерисовываем экран активного маршрута, если он
    //    принадлежит соседу — нет: перерисовка чужих экранов без
    //    запроса ломает их состояние. Оставляем ленивое связывание.
    return fresh;
  }

  /** Выгрузить модуль: destroy() + удалить его экран и модалки. */
  #teardown(id, rec, { keepScreen } = {}) {
    const inst = rec.instance;
    if (typeof inst.destroy === 'function') {
      try {
        inst.destroy();
      } catch (error) {
        this.#diagnostics?.warn('module-host', `destroy("${id}") threw`, {
          error: error?.message ?? String(error)
        });
      }
    }
    if (!keepScreen) {
      // Экран маршрута (div#screen-<id>) — подчищаем всегда;
      // модалки workout/workoutFlow удаляет их собственный close().
      const screen = document.getElementById(`screen-${id}`);
      screen?.remove();
      const wf = document.getElementById('workoutFlowContainer');
      if (id === 'workoutFlow') wf?.remove();
      const wm = document.getElementById('screen-workout');
      if (id === 'workout' && wm) {
        // workout в reference — модалка поверх welcome; screen-workout
        // может быть полноценным экраном — снимаем.
        wm.remove();
      }
    }
  }

  /** Перерисовать экран модуля, если он сейчас активен. */
  #renderScreenFor(id) {
    const active = document.querySelector('#userInterface .screen.active');
    if (active?.id === `screen-${id}`) {
      const rec = this.#registry.get(id);
      const render = this.#ctx?.screenRendererFor?.(id);
      if (render) {
        try {
          render();
          this.#ctx?.layout?.showScreen?.(id);
        } catch (error) {
          this.#diagnostics?.error('module-host', `re-render "${id}" failed`, {
            error: error?.message ?? String(error)
          });
        }
      }
    }
  }

  /** Громкая ошибка: диагностика + событие + красный экран поверх app. */
  #fail(id, stage, error) {
    const message = error?.message ?? String(error);
    this.#diagnostics?.error('module-host', `Module "${id}" failed at ${stage}: ${message}`, {
      module: id, stage, error: message
    });
    this.#events?.emit('module:failed', { id, stage, message });

    // Красная плашка поверх интерфейса — «тихая смерть» исключена.
    showFatalBanner(id, stage, message);
  }
}

/**
 * Красный баннер «модуль не загрузился» (замена тихим typeof-проверкам
 * reference). Авто-скрытие нет — пользователь должен увидеть проблему.
 */
export function showFatalBanner(id, stage, message) {
  let banner = document.getElementById('feFatalBanner');
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'feFatalBanner';
    banner.style.cssText = [
      'position:fixed', 'left:12px', 'bottom:12px', 'z-index:999998',
      'max-width:min(92vw, 460px)', 'padding:12px 16px', 'border-radius:12px',
      'background:#7f1d1d', 'color:#fff', 'font-family:system-ui,sans-serif',
      'font-size:.82rem', 'line-height:1.45', 'box-shadow:0 10px 30px rgba(0,0,0,.5)',
      'display:flex', 'gap:10px', 'align-items:flex-start'
    ].join(';');
    const close = document.createElement('button');
    close.textContent = '×';
    close.style.cssText = 'background:transparent;border:none;color:#fff;font-size:1.1rem;cursor:pointer;padding:0 2px;flex-shrink:0';
    close.onclick = () => banner.remove();
    const text = document.createElement('div');
    banner.append(text, close);
    document.body.append(banner);
  }
  const text = banner.querySelector('div');
  if (text) {
    text.innerHTML = '';
    const title = document.createElement('div');
    title.textContent = `⚠ Модуль «${id}» не ${stage === 'init' ? 'инициализирован' : 'загрузился'} (${stage})`;
    title.style.cssText = 'font-weight:700;margin-bottom:4px';
    const msg = document.createElement('div');
    msg.textContent = message;
    msg.style.opacity = '.85';
    const hint = document.createElement('div');
    hint.textContent = 'Другие разделы работают. Подробности — баг-репорт (сайдбар → Баг-репорт).';
    hint.style.cssText = 'margin-top:6px;opacity:.7;font-size:.75rem';
    text.append(title, msg, hint);
  }
}
