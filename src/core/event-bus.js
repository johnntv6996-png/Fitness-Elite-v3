// core/event-bus.js
// Замена core/events.js из reference (глобальный window.Events).
// Отличия от reference:
// - ES-модуль + класс с DI (diagnostics), никаких глобальных объектов.
// - emit обёрнут в try/catch — один упавший обработчик не рвёт цепочку.
// - offAll(event) и clear() — для выгрузки приложения.

export class EventBus {
  #listeners = new Map();
  #diagnostics;

  constructor({ diagnostics } = {}) {
    this.#diagnostics = diagnostics ?? null;
  }

  on(event, handler) {
    if (typeof event !== 'string' || !event) {
      throw new Error('EventBus.on: event name is required');
    }
    if (typeof handler !== 'function') {
      throw new Error('EventBus.on: handler must be a function');
    }

    if (!this.#listeners.has(event)) {
      this.#listeners.set(event, new Set());
    }
    this.#listeners.get(event).add(handler);

    return () => this.off(event, handler);
  }

  once(event, handler) {
    if (typeof handler !== 'function') {
      throw new Error('EventBus.once: handler must be a function');
    }
    const wrapper = (payload) => {
      this.off(event, wrapper);
      try {
        handler(payload);
      } catch (error) {
        this.#reportError(event, error);
      }
    };
    return this.on(event, wrapper);
  }

  off(event, handler) {
    const handlers = this.#listeners.get(event);
    if (!handlers) return;
    handlers.delete(handler);
    if (handlers.size === 0) this.#listeners.delete(event);
  }

  offAll(event) {
    if (event === undefined) {
      this.clear();
      return;
    }
    this.#listeners.delete(event);
  }

  clear() {
    this.#listeners.clear();
  }

  emit(event, payload = null) {
    const handlers = this.#listeners.get(event);
    if (!handlers || handlers.size === 0) return;

    // Копируем Set: обработчик может отписать сам себя внутри emit.
    const snapshot = Array.from(handlers);
    for (const handler of snapshot) {
      try {
        handler(payload);
      } catch (error) {
        this.#reportError(event, error);
      }
    }
  }

  /** Количество подписчиков на событие (для тестов и диагностики). */
  listenerCount(event) {
    return this.#listeners.get(event)?.size ?? 0;
  }

  #reportError(event, error) {
    if (this.#diagnostics) {
      this.#diagnostics.error('event-bus', `Handler for "${event}" threw`, {
        event,
        error: error?.message ?? String(error)
      });
    } else {
      console.error(`[FE][EventBus] handler for "${event}" threw:`, error);
    }
  }
}
