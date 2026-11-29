export const ENVIRONMENTS = Object.freeze({
  LOCAL_DEV: 'local-dev',
  PROD: 'prod'
});

export const STORAGE_PREFIXES = Object.freeze({
  DEV: 'fe_dev_',
  PROD: 'fe_prod_'
});

// Ключ, под которым сохраняется ручной выбор контура пользователем.
// Без localStorage (приватный режим) переключение недоступно — это нормально.
const ENV_OVERRIDE_KEY = 'fe_env_override';

export class Environment {
  #current;
  #storagePrefix;
  #diagnostics;
  #override = null;

  constructor({ diagnostics } = {}) {
    this.#diagnostics = diagnostics ?? null;
    this.#current = this.#detect();
    this.#storagePrefix = this.#current === ENVIRONMENTS.PROD
      ? STORAGE_PREFIXES.PROD
      : STORAGE_PREFIXES.DEV;

    this.#log();
  }

  get current() {
    return this.#current;
  }

  get storagePrefix() {
    return this.#storagePrefix;
  }

  get isDev() {
    return this.#current !== ENVIRONMENTS.PROD;
  }

  get isProd() {
    return this.#current === ENVIRONMENTS.PROD;
  }

  // True, если пользователь вручную выбрал контур в настройках.
  get hasOverride() {
    return this.#override !== null;
  }

  #detect() {
    // 1) Ручной выбор из localStorage имеет приоритет.
    try {
      const override = window.localStorage?.getItem(ENV_OVERRIDE_KEY);
      if (override === ENVIRONMENTS.PROD || override === ENVIRONMENTS.LOCAL_DEV) {
        this.#override = override;
        return override;
      }
    } catch {
      // localStorage недоступен — игнорируем.
    }

    // 2) Иначе — по хосту (localhost = DEV, всё прочее = PROD).
    const hostname = window.location.hostname;

    if (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === ''
    ) {
      return ENVIRONMENTS.LOCAL_DEV;
    }

    return ENVIRONMENTS.PROD;
  }

  // Переключить контур. Сохраняет выбор в localStorage и перезагружает
  // страницу: storage-префикс меняется (fe_dev_ <-> fe_prod_), поэтому данные
  // разных контуров изолированы, и приложение нужно поднять заново.
  static switchTo(env) {
    const target = env === ENVIRONMENTS.PROD ? ENVIRONMENTS.PROD : ENVIRONMENTS.LOCAL_DEV;
    try {
      window.localStorage?.setItem(ENV_OVERRIDE_KEY, target);
    } catch {
      // приватный режим — переключение не запомнится, но перезагрузку всё равно
      // делаем, чтобы хотя бы текущая сессия сменила контур.
    }
    // Перезагрузка: new Environment() в новом цикле подхватит override.
    window.location.reload();
  }

  // Сбросить ручной выбор — вернётся авто-определение по хосту.
  static clearOverride() {
    try {
      window.localStorage?.removeItem(ENV_OVERRIDE_KEY);
    } catch {
      // noop
    }
    window.location.reload();
  }

  #log() {
    if (!this.#diagnostics) return;

    this.#diagnostics.info('environment', 'Environment initialized', {
      environment: this.#current,
      storagePrefix: this.#storagePrefix,
      override: this.#override
    });
  }
}