// services/profile-service.js
// Перенос app/profile.js (Profile) из reference в сервис.
// Имя/аватар: единый источник — ft_user_name, ft_user_avatar.
// Отличия: ES-модуль, DI (storage/dataService/events), подписка через
// EventBus ('profile:changed') вместо приватного массива колбэков,
// модалка профиля вешает обработчики через addEventListener
// (вместо inline onclick="Profile.*").

import { escapeHtml } from '../core/utils.js';

const NAME_KEY = 'user_name';     // ft_user_name
const AVATAR_KEY = 'user_avatar'; // ft_user_avatar
const SETTINGS_KEY = 'settings';  // ft_settings

export const AVATAR_ICONS = [
  { id: 'ph-user-circle', label: 'Пользователь' },
  { id: 'ph-barbell', label: 'Штанга' },
  { id: 'ph-sword', label: 'Меч' },
  { id: 'ph-person-simple-run', label: 'Бег' },
  { id: 'ph-person-simple-bike', label: 'Велосипед' },
  { id: 'ph-person-simple-swim', label: 'Плавание' },
  { id: 'ph-flame', label: 'Огонь' },
  { id: 'ph-lightning', label: 'Молния' },
  { id: 'ph-star', label: 'Звезда' },
  { id: 'ph-crown', label: 'Корона' },
  { id: 'ph-diamond', label: 'Алмаз' },
  { id: 'ph-trophy', label: 'Трофей' },
  { id: 'ph-rocket', label: 'Ракета' }
];

export class ProfileService {
  #storage;
  #dataService;
  #events;
  #notify;

  constructor({ storage, dataService, events, notify } = {}) {
    if (!storage) throw new Error('ProfileService: storage is required');
    this.#storage = storage;
    this.#dataService = dataService ?? null;
    this.#events = events ?? null;
    this.#notify = notify ?? null;
  }

  /* ---------- Аватар: утилиты ---------- */

  isImageAvatar(a) {
    return typeof a === 'string' && a.indexOf('data:image') === 0;
  }

  isIconAvatar(a) {
    return typeof a === 'string' && /^ph-[a-z0-9-]+$/.test(a);
  }

  renderAvatarHTML(avatar, sizePx = 52) {
    if (this.isImageAvatar(avatar)) {
      return `<img src="${escapeHtml(avatar)}" style="width:100%;height:100%;object-fit:cover" alt="avatar">`;
    }
    if (this.isIconAvatar(avatar)) {
      return `<i class="ph ${escapeHtml(avatar)}" style="font-size:${Math.round(sizePx * 0.55)}px;color:var(--accent-gold)"></i>`;
    }
    return `<i class="ph ph-user-circle" style="font-size:${Math.round(sizePx * 0.55)}px;color:var(--accent-gold)"></i>`;
  }

  /* ---------- Геттеры ---------- */

  getUserName() {
    const n = this.#storage.get(NAME_KEY);
    if (n != null) return typeof n === 'string' ? n : '';
    // Fallback: имя в ft_settings.userName (старый формат)
    const s = this.#storage.get(SETTINGS_KEY);
    if (s && typeof s.userName === 'string') return s.userName;
    return '';
  }

  getUserAvatar() {
    return this.#storage.get(AVATAR_KEY);
  }

  getStats() {
    if (this.#dataService) return this.#dataService.getStats();
    const s = this.#storage.get('stats') || {};
    return { yes: 0, later: 0, no: 0, xp: 0, level: 1, streak: 0, ...s };
  }

  /* ---------- Сеттеры (единая точка записи) ---------- */

  setName(name) {
    name = name == null ? '' : String(name);
    this.#storage.set(NAME_KEY, name);

    // Синхронизируем ft_settings.userName (обратная совместимость)
    const s = this.#storage.get(SETTINGS_KEY);
    if (s && typeof s === 'object' && 'userName' in s) {
      s.userName = name;
      this.#storage.set(SETTINGS_KEY, s);
    }

    this.#events?.emit('profile:changed', { name });
  }

  setAvatar(avatar) {
    if (avatar == null) this.#storage.remove(AVATAR_KEY);
    else this.#storage.set(AVATAR_KEY, avatar);
    this.#events?.emit('profile:changed', { avatar });
  }

  /* ---------- Аватар: загрузка ---------- */

  uploadAvatar() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      if (file.size > 2 * 1024 * 1024) {
        this.#notify?.warn('Файл слишком большой. Максимум 2 МБ.');
        return;
      }
      const reader = new FileReader();
      reader.onload = (ev) => {
        const img = new Image();
        img.onload = () => {
          try {
            const canvas = document.createElement('canvas');
            const size = 160;
            canvas.width = size;
            canvas.height = size;
            const ctx = canvas.getContext('2d');
            const minDim = Math.min(img.width, img.height);
            ctx.drawImage(img, (img.width - minDim) / 2, (img.height - minDim) / 2, minDim, minDim, 0, 0, size, size);

            // Пробуем webp (меньше размер), иначе jpeg.
            // Фикс reference-бага: было !x.indexOf(y) === 0 — приоритет
            // операторов делал это всегда false, webp отклонялся всегда.
            let dataUrl = null;
            try {
              dataUrl = canvas.toDataURL('image/webp', 0.85);
              if (!dataUrl || !dataUrl.startsWith('data:image/webp')) dataUrl = null;
            } catch { /* webp не поддерживается */ }
            if (!dataUrl) dataUrl = canvas.toDataURL('image/jpeg', 0.85);

            this.setAvatar(dataUrl);
            this.#notify?.success('Аватар обновлён!');
            this.#events?.emit('profile:avatar-preview', null);
          } catch {
            this.#notify?.error('Ошибка обработки изображения');
          }
        };
        img.onerror = () => this.#notify?.error('Не удалось прочитать изображение');
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    };
    input.click();
  }

  removeAvatar() {
    if (!confirm('Удалить аватар?')) return;
    this.setAvatar(null);
    this.#events?.emit('profile:avatar-preview', null);
  }

  setIcon(iconId) {
    this.setAvatar(iconId);
    this.#events?.emit('profile:avatar-preview', null);
  }

  /**
   * Открыть пикер иконок (вызывается из settings-модуля, как
   * Profile.chooseIcon() в reference). Модалку открывает подписчик
   * main.js (ui/profile-modal.js), чтобы сервис не зависел от UI.
   */
  chooseIcon() {
    this.#events?.emit('profile:choose-icon', null);
  }
}
