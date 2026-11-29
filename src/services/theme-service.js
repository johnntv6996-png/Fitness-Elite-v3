// services/theme-service.js
// Рефакторинг vs v3:
// - Добавлены кастомные темы: saveCustomTheme/getCustomThemes/deleteCustomTheme/
//   exportThemes/importThemes (как в reference core/styles.js).
// - applyTheme инжектит <style id="ft-custom-style"> для custom-CSS тем.
// - getCurrentTheme проверяет и builtin, и custom.

export const BUILTIN_THEMES = Object.freeze([
  { id: 'default', name: 'Premium Dark', description: 'Тёмная, золото, мягкие тени', colors: ['#0a0a0f', '#d4af37', '#151520'] },
  { id: 'light-classic', name: 'Premium Light', description: 'Светлая, золото', colors: ['#f5f2eb', '#a67c00', '#ebe7dd'] },
  { id: 'cyber', name: 'Киберпанк', description: 'Жёлтый и чёрный, резкие углы', colors: ['#0a0a0a', '#f0ff00', '#111111'] },
  { id: 'glass', name: 'Стекло', description: 'Blur и полупрозрачность', colors: ['#0a0a15', '#4a9eff', '#8a5cff'] },
  { id: 'material', name: 'Материал', description: 'Светлая, мягкие тени, pill-кнопки', colors: ['#f5f5f7', '#6750a4', '#ffffff'] },
  { id: 'minimal', name: 'Минимализм', description: 'Чёрно-белый, без теней', colors: ['#fafaf7', '#1a1a1a', '#ffffff'] },
  { id: 'neon', name: 'Неон', description: 'Циан + маджента, свечение', colors: ['#05050a', '#00e5ff', '#ff2bd6'] }
]);

const CUSTOM_STYLE_ELEMENT_ID = 'ft-custom-style';
const CUSTOM_THEMES_KEY = 'custom_themes';

export class ThemeService {
  #storage;
  #events;
  #diagnostics;

  constructor({ storage, events, diagnostics } = {}) {
    if (!storage) throw new Error('ThemeService: storage is required');
    if (!events) throw new Error('ThemeService: events is required');
    if (!diagnostics) throw new Error('ThemeService: diagnostics is required');

    this.#storage = storage;
    this.#events = events;
    this.#diagnostics = diagnostics;
  }

  getThemes() {
    return [...BUILTIN_THEMES, ...this.getCustomThemes()];
  }

  getCustomThemes() {
    const list = this.#storage.get(CUSTOM_THEMES_KEY);
    return Array.isArray(list) ? list : [];
  }

  /**
   * Сохранить кастомную тему. Тема должна иметь id, name и css (строка CSS).
   */
  saveCustomTheme(theme) {
    if (!theme || typeof theme !== 'object') {
      throw new Error('ThemeService: theme is required');
    }
    const id = String(theme.id || '').trim();
    const name = String(theme.name || '').trim();
    if (!id || !name) {
      throw new Error('ThemeService: custom theme id and name are required');
    }
    if (BUILTIN_THEMES.some((t) => t.id === id)) {
      throw new Error(`ThemeService: cannot override builtin theme "${id}"`);
    }

    const normalized = {
      id,
      name,
      description: String(theme.description ?? '').trim(),
      colors: Array.isArray(theme.colors) ? theme.colors.slice(0, 3) : [],
      css: String(theme.css ?? '').trim(),
      custom: true,
      createdAt: theme.createdAt || new Date().toISOString()
    };

    const list = this.getCustomThemes().filter((t) => t.id !== id);
    list.push(normalized);
    this.#storage.set(CUSTOM_THEMES_KEY, list);

    this.#diagnostics.info('theme', 'Custom theme saved', { id });
    this.#events.emit('theme:list-changed', { customCount: list.length });
    return normalized;
  }

  deleteCustomTheme(id) {
    const list = this.getCustomThemes();
    const next = list.filter((t) => t.id !== id);
    if (next.length === list.length) return false;

    // Проверяем активность ДО удаления из storage: getCurrentTheme()
    // опирается на getCustomThemes(), и после storage.set ниже он уже не
    // найдёт удаляемую тему и вернёт 'default' — условие не сработает,
    // и применённая кастомная тема (data-style + <style>) не откатится.
    const wasActive = this.getCurrentTheme() === id;

    this.#storage.set(CUSTOM_THEMES_KEY, next);
    if (wasActive) {
      this.applyTheme('default');
    }
    this.#events.emit('theme:list-changed', { customCount: next.length });
    return true;
  }

  exportThemes() {
    return {
      app: 'FITNESS_ELITE_V3',
      type: 'themes_backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      builtin: BUILTIN_THEMES,
      custom: this.getCustomThemes(),
      current: this.getCurrentTheme()
    };
  }

  importThemes(payload, { replace = false } = {}) {
    if (!payload || payload.app !== 'FITNESS_ELITE_V3' || payload.type !== 'themes_backup') {
      throw new Error('ThemeService: invalid themes backup');
    }
    const incoming = Array.isArray(payload.custom) ? payload.custom : [];
    const list = replace ? [] : this.getCustomThemes();
    for (const t of incoming) {
      const idx = list.findIndex((x) => x.id === t.id);
      if (idx >= 0) list[idx] = t;
      else list.push(t);
    }
    this.#storage.set(CUSTOM_THEMES_KEY, list);
    this.#events.emit('theme:list-changed', { customCount: list.length });
    return list.length;
  }

  getCurrentTheme() {
    const saved = this.#storage.get('theme');
    const isBuiltin = BUILTIN_THEMES.some((t) => t.id === saved);
    const isCustom = this.getCustomThemes().some((t) => t.id === saved);
    return isBuiltin || isCustom ? saved : 'default';
  }

  applyTheme(themeId) {
    const all = this.getThemes();
    const theme = all.find((t) => t.id === themeId);
    const targetId = theme ? themeId : 'default';

    document.body.setAttribute('data-style', targetId);
    this.#storage.set('theme', targetId);

    // Инжектим/обновляем custom-CSS если тема кастомная
    this.#applyCustomCss(theme);

    this.#diagnostics.info('theme', 'Theme applied', { themeId: targetId });
    this.#events.emit('theme:changed', { themeId: targetId });

    return targetId;
  }

  #applyCustomCss(theme) {
    const existing = document.getElementById(CUSTOM_STYLE_ELEMENT_ID);
    const css = theme?.custom ? String(theme.css || '').trim() : '';

    if (!css) {
      existing?.remove();
      return;
    }

    let el = existing;
    if (!el) {
      el = document.createElement('style');
      el.id = CUSTOM_STYLE_ELEMENT_ID;
      document.head.append(el);
    }
    el.textContent = css;
  }
}
