// services/theme-service.js
// Перенос core/styles.js (StyleManager) из reference в сервис.
// Логика не изменена: встроенные темы + пользовательские (импорт/экспорт
// JSON, кастомный CSS), выбор хранится в localStorage (ft_ui_style).
// Отличия: ES-модуль, DI (storage/diagnostics/events), вместо прямого
// localStorage — обёртка Storage с теми же ключами, эмитит 'theme:changed'.

export const BUILTIN_STYLES = [
  { id: 'default', name: 'Premium Dark', description: 'Тёмная, как была изначально', colors: ['#0a0a0f', '#d4af37', '#4ade80'] },
  { id: 'light-classic', name: 'Premium Light', description: 'Светлая, как была изначально', colors: ['#f5f2eb', '#a67c00', '#16a34a'] },
  { id: 'neon', name: 'Неон', description: 'Киберпанк, свечение', colors: ['#00e5ff', '#ff2bd6', '#b4ff39'] },
  { id: 'minimal', name: 'Минимализм', description: 'Чисто, много воздуха', colors: ['#1a1a1a', '#666', '#ccc'] },
  { id: 'cyber', name: 'Киберпанк', description: 'Жёлтый, резкие углы', colors: ['#f0ff00', '#ff2d55', '#00e5ff'] },
  { id: 'material', name: 'Материал', description: 'Мягкие тени, скругления', colors: ['#6750a4', '#7f67be', '#b0a0d0'] },
  { id: 'glass', name: 'Стекло', description: 'Полупрозрачность, blur', colors: ['#4a9eff', '#8a5cff', '#5ec8ff'] }
];

const STYLE_KEY = 'ui_style';        // ft_ui_style
const CUSTOM_KEY = 'ui_custom_styles'; // ft_ui_custom_styles
const DEFAULT_STYLE = 'default';

export class ThemeService {
  #storage;
  #events;
  #diagnostics;
  #styleCache = {};

  constructor({ storage, events, diagnostics } = {}) {
    if (!storage) throw new Error('ThemeService: storage is required');
    this.#storage = storage;
    this.#events = events ?? null;
    this.#diagnostics = diagnostics ?? null;
  }

  /* ---------- Пользовательские стили ---------- */

  getCustomStyles() {
    const arr = this.#storage.get(CUSTOM_KEY);
    return Array.isArray(arr) ? arr : [];
  }

  #saveCustomStyles(arr) {
    this.#storage.set(CUSTOM_KEY, arr || []);
  }

  getAllStyles() {
    const custom = this.getCustomStyles();
    const all = BUILTIN_STYLES.map((b) => ({
      id: b.id, name: b.name, description: b.description, colors: b.colors, builtin: true
    }));
    for (const c of custom) {
      all.push({
        id: c.id, name: c.name,
        description: c.description || 'Пользовательский стиль',
        colors: c.colors || ['#888', '#666', '#444'],
        builtin: false
      });
    }
    return all;
  }

  #getCustomCss(id) {
    if (this.#styleCache[id]) return this.#styleCache[id];
    const custom = this.getCustomStyles();
    for (const c of custom) {
      if (c.id === id) {
        this.#styleCache[id] = c.css;
        return c.css;
      }
    }
    return null;
  }

  /* ---------- Применение ---------- */

  applyStyle(id) {
    if (!id) id = DEFAULT_STYLE;
    document.body.setAttribute('data-style', id);

    // Поддержка старого body.light-theme для light-classic
    if (id === 'light-classic') document.body.classList.add('light-theme');
    else document.body.classList.remove('light-theme');

    const css = this.#getCustomCss(id);
    let styleEl = document.getElementById('ft-custom-style');
    if (css) {
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = 'ft-custom-style';
        document.head.appendChild(styleEl);
      }
      styleEl.textContent = css;
    } else if (styleEl) {
      styleEl.textContent = '';
    }

    this.#storage.set(STYLE_KEY, id);
    this.#events?.emit('theme:changed', { id });
    this.#diagnostics?.info('theme', 'Стиль применён', { id });
  }

  getCurrentStyle() {
    return this.#storage.get(STYLE_KEY) || DEFAULT_STYLE;
  }

  /** Применить сохранённый стиль (вызывается при старте приложения). */
  applySavedStyle() {
    this.applyStyle(this.getCurrentStyle());
  }

  /* ---------- Импорт / экспорт ---------- */

  importStyleFromJSON(jsonText) {
    let data;
    try {
      data = JSON.parse(jsonText);
    } catch (e) {
      return { ok: false, error: 'Ошибка парсинга JSON: ' + e.message };
    }

    const arr = Array.isArray(data) ? data : [data];
    let imported = 0;
    const errors = [];
    const custom = this.getCustomStyles();

    for (let i = 0; i < arr.length; i++) {
      const item = arr[i];
      if (!item || !item.id || !item.name || !item.css) {
        errors.push(`Элемент ${i + 1}: нужны поля id, name, css`);
        continue;
      }
      if (!/^[a-z0-9_-]+$/i.test(item.id)) {
        errors.push(`Элемент ${i + 1}: id может содержать только латиницу, цифры, _, -`);
        continue;
      }
      if (BUILTIN_STYLES.some((b) => b.id === item.id)) {
        errors.push(`Элемент ${i + 1}: id "${item.id}" совпадает со встроенным`);
        continue;
      }

      const entry = {
        id: item.id, name: item.name,
        description: item.description || '',
        colors: item.colors || ['#888', '#666', '#444'],
        css: item.css, addedAt: Date.now()
      };

      const idx = custom.findIndex((c) => c.id === item.id);
      if (idx !== -1) custom[idx] = entry;
      else custom.push(entry);
      this.#styleCache[item.id] = item.css;
      imported++;
    }

    this.#saveCustomStyles(custom);
    return { ok: imported > 0, imported, errors };
  }

  importStyleFromFile(file, callback) {
    const reader = new FileReader();
    reader.onload = (e) => {
      const result = this.importStyleFromJSON(e.target.result);
      if (callback) callback(result);
    };
    reader.onerror = () => {
      if (callback) callback({ ok: false, error: 'Ошибка чтения файла' });
    };
    reader.readAsText(file);
  }

  deleteCustomStyle(id) {
    const custom = this.getCustomStyles();
    const filtered = custom.filter((c) => c.id !== id);
    if (filtered.length === custom.length) return false;
    this.#saveCustomStyles(filtered);
    delete this.#styleCache[id];
    if (this.getCurrentStyle() === id) this.applyStyle(DEFAULT_STYLE);
    return true;
  }

  exportStyle(id) {
    const custom = this.getCustomStyles();
    for (const c of custom) {
      if (c.id === id) {
        return JSON.stringify({
          id: c.id, name: c.name,
          description: c.description,
          colors: c.colors,
          css: c.css
        }, null, 2);
      }
    }
    return null;
  }
}
