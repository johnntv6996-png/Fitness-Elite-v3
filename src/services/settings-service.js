export class SettingsService {
  #storage;
  #events;
  #diagnostics;

  constructor({ storage, events, diagnostics }) {
    if (!storage) {
      throw new Error('SettingsService: storage is required');
    }

    if (!events) {
      throw new Error('SettingsService: events is required');
    }

    if (!diagnostics) {
      throw new Error('SettingsService: diagnostics is required');
    }

    this.#storage = storage;
    this.#events = events;
    this.#diagnostics = diagnostics;
  }

  getSettings() {
    const defaults = {
      name: '',
      avatar: null,            // dataURL фото ИЛИ строка-иконка ('ph-barbell') ИЛИ null
      disableHints: false,
      disableMiniSurvey: false // отключить мини-опрос после подхода (перенос из архива)
    };

    return {
      ...defaults,
      ...this.#storage.get('settings')
    };
  }

  saveSettings(changes = {}) {
    const current = this.getSettings();

    const settings = {
      ...current,
      ...changes,
      updatedAt: new Date().toISOString()
    };

    this.#storage.set('settings', settings);

    this.#events.emit('settings:updated', settings);

    return settings;
  }

  // === Аватар (перенос из архива settings.js) ===
  // avatar: dataURL (фото), либо строка-иконка ('ph-barbell'), либо null.
  getAvatar() {
    return this.getSettings().avatar || null;
  }

  saveAvatar(avatar) {
    return this.saveSettings({ avatar: avatar || null });
  }
}