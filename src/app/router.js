// app/router.js
// Рефакторинг vs v3:
// - История через location.hash (#home, #workouts) — кнопки назад/вперёд браузера
//   работают. Hash выбран вместо History API для совместимости с file://.
// - parseHash/serializeHash — единое место разбора.
// - navigate() обновляет hash, что триггерит handleHashChange → render.
//   Это разрывает рекурсию: navigate не рендерит напрямую, только меняет hash.
// - getRoutes() — для отладки/тестов.

export class Router {
  #routes = new Map();
  #container;
  #events;
  #currentPage = null;
  #currentRouteId = null;
  #hashListener = null;

  constructor({ container, events }) {
    if (!container) throw new Error('Router: container is required');
    this.#container = container;
    this.#events = events ?? null;
  }

  setContainer(container) {
    this.#container = container;
  }

  register(route) {
    if (!route?.id) throw new Error('Router: route.id is required');
    if (typeof route.create !== 'function') {
      throw new Error('Router: route.create must be a function');
    }
    this.#routes.set(route.id, route);
  }

  getRoutes() {
    return Array.from(this.#routes.keys());
  }

  /**
   * Запустить роутер: подписаться на hashchange, отрендерить текущий hash.
   */
  start({ fallback = 'home' } = {}) {
    this.#hashListener = () => this.handleHashChange(fallback);
    window.addEventListener('hashchange', this.#hashListener);
    if (!this.parseHash().routeId) {
      window.location.hash = `#${fallback}`;
    } else {
      this.handleHashChange(fallback);
    }
  }

  stop() {
    if (this.#hashListener) {
      window.removeEventListener('hashchange', this.#hashListener);
      this.#hashListener = null;
    }
  }

  /**
   * Перейти на маршрут. Обновляет hash, что триггерит рендер.
   */
  navigate(routeId, params = {}) {
    const route = this.#routes.get(routeId);
    if (!route) {
      throw new Error(`Router: route "${routeId}" is not registered`);
    }
    if (!this.#container) {
      throw new Error('Router: page container is not set');
    }

    const newHash = this.serializeHash(routeId, params);
    if (window.location.hash === newHash && this.#currentRouteId === routeId) {
      return;
    }
    window.location.hash = newHash;
    if (this.#currentRouteId === routeId) {
      this.render(routeId, params);
    }
  }

  handleHashChange(fallback = 'home') {
    const { routeId, params } = this.parseHash();
    const target = this.#routes.has(routeId) ? routeId : fallback;
    this.render(target, params);
  }

  parseHash() {
    const raw = window.location.hash.replace(/^#/, '');
    if (!raw) return { routeId: '', params: {} };
    const [routeId, queryStr] = raw.split('?');
    const params = {};
    if (queryStr) {
      for (const pair of queryStr.split('&')) {
        const [k, v] = pair.split('=');
        if (k) params[decodeURIComponent(k)] = decodeURIComponent(v ?? '');
      }
    }
    return { routeId: routeId || '', params };
  }

  serializeHash(routeId, params = {}) {
    let hash = `#${routeId}`;
    const entries = Object.entries(params).filter(([, v]) => v != null && v !== '');
    if (entries.length > 0) {
      const query = entries
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
        .join('&');
      hash += `?${query}`;
    }
    return hash;
  }

  render(routeId, params = {}) {
    const route = this.#routes.get(routeId);
    if (!route) {
      throw new Error(`Router: route "${routeId}" is not registered`);
    }

    this.#destroyCurrentPage();
    this.#currentRouteId = routeId;

    const created = route.create({ params });
    const page = this.#normalizePage(created);

    this.#currentPage = { routeId, destroy: page.destroy };

    this.#container.innerHTML = '';
    this.#container.append(page.element);

    if (this.#events) {
      this.#events.emit('route:changed', { routeId, params });
    }
  }

  #destroyCurrentPage() {
    if (!this.#currentPage) return;
    if (typeof this.#currentPage.destroy === 'function') {
      try {
        this.#currentPage.destroy();
      } catch (error) {
        // eslint-disable-next-line no-console
        console.error('[FE][Router] page destroy failed:', error);
      }
    }
    this.#currentPage = null;
  }

  #normalizePage(created) {
    if (created instanceof Element) {
      return { element: created, destroy: null };
    }
    if (created && created.element instanceof Element) {
      return {
        element: created.element,
        destroy: typeof created.destroy === 'function' ? created.destroy : null
      };
    }
    throw new Error('Router: page factory must return an Element or { element, destroy }');
  }
}
