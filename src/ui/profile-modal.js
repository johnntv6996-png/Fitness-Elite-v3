// ui/profile-modal.js
// Перенос модалки профиля из reference/app/profile.js.
// Имя + аватар (фото с обрезкой 160×160 / иконка / удаление).
// Отличия: обработчики через addEventListener, сервисы передаются
// параметром, превью обновляется по событию 'profile:avatar-preview'.

import { escapeHtml } from '../core/utils.js';
import { AVATAR_ICONS } from '../services/profile-service.js';

export function openProfileModal({ profileService, events, notify } = {}) {
  if (!profileService) throw new Error('profileModal: profileService is required');

  const old = document.getElementById('profileModal');
  if (old) old.remove();

  const name = profileService.getUserName();
  const avatar = profileService.getUserAvatar();
  const hasAvatar = profileService.isImageAvatar(avatar) || profileService.isIconAvatar(avatar);

  const modal = document.createElement('div');
  modal.className = 'ex-modal';
  modal.id = 'profileModal';
  modal.style.zIndex = '2100';

  const content = document.createElement('div');
  content.className = 'ex-modal-content';
  content.style.maxWidth = '450px';
  content.innerHTML =
    '<button id="pmCloseBtn" style="float:right;background:transparent;border:none;color:var(--text-secondary);font-size:1.5em;cursor:pointer" aria-label="Закрыть"><i class="ph ph-x"></i></button>' +
    '<h2 style="font-family:var(--font-display);color:var(--accent-gold);margin-top:0;display:flex;align-items:center;gap:10px"><i class="ph ph-user-circle"></i> Профиль</h2>' +
    '<div style="text-align:center;margin:20px 0">' +
      '<div id="profileAvatarPreview" style="width:100px;height:100px;border-radius:50%;border:3px solid var(--border-gold);overflow:hidden;background:var(--bg-primary);display:inline-flex;align-items:center;justify-content:center">' +
        profileService.renderAvatarHTML(avatar, 100) +
      '</div>' +
    '</div>' +
    '<div style="display:flex;gap:8px;justify-content:center;margin-bottom:20px;flex-wrap:wrap">' +
      '<button class="btn btn-primary" id="pmUploadBtn" style="padding:10px 16px;font-size:0.9em"><i class="ph ph-upload-simple"></i> Фото</button>' +
      '<button class="btn btn-secondary" id="pmIconBtn" style="padding:10px 16px;font-size:0.9em"><i class="ph ph-smiley"></i> Иконка</button>' +
      '<button class="btn btn-danger" id="pmRemoveBtn" style="padding:10px 16px;font-size:0.9em" ' + (hasAvatar ? '' : 'disabled') + '><i class="ph ph-trash"></i> Удалить</button>' +
    '</div>' +
    '<div style="margin-bottom:16px">' +
      '<label style="display:block;margin-bottom:6px;font-weight:600;font-size:0.9em">Имя:</label>' +
      '<input type="text" id="profileNameInput" value="' + escapeHtml(name) + '" placeholder="Введи своё имя" style="width:100%;padding:10px;background:var(--bg-primary);border:1px solid var(--border-subtle);border-radius:8px;color:var(--text-primary);font-size:1em">' +
    '</div>' +
    '<div style="display:flex;gap:10px;justify-content:flex-end">' +
      '<button class="btn btn-secondary" id="pmCancelBtn">Отмена</button>' +
      '<button class="btn btn-primary" id="pmSaveBtn"><i class="ph ph-floppy-disk"></i> Сохранить</button>' +
    '</div>';

  modal.append(content);
  document.body.append(modal);

  function closeModal() {
    modal.remove();
    events?.off?.('profile:avatar-preview', updatePreview);
  }

  function updatePreview() {
    const preview = content.querySelector('#profileAvatarPreview');
    if (!preview) return;
    const av = profileService.getUserAvatar();
    preview.innerHTML = profileService.renderAvatarHTML(av, 100);
    const delBtn = content.querySelector('#pmRemoveBtn');
    if (delBtn) {
      delBtn.disabled = !(profileService.isImageAvatar(av) || profileService.isIconAvatar(av));
    }
  }

  function saveProfile() {
    const input = content.querySelector('#profileNameInput');
    if (!input) return;
    profileService.setName(input.value.trim());
    closeModal();
    notify?.success('Профиль сохранён!');
  }

  function openIconPicker() {
    // Делегируем в экспортируемую функцию (её же открывает main.js
    // по событию profile:choose-icon из settings-модуля).
    openIconPickerModal({ profileService, onPicked: updatePreview });
  }

  content.querySelector('#pmCloseBtn').onclick = closeModal;
  content.querySelector('#pmCancelBtn').onclick = closeModal;
  content.querySelector('#pmSaveBtn').onclick = saveProfile;
  content.querySelector('#pmUploadBtn').onclick = () => profileService.uploadAvatar();
  content.querySelector('#pmRemoveBtn').onclick = () => profileService.removeAvatar();
  content.querySelector('#pmIconBtn').onclick = openIconPicker;
  modal.onclick = (e) => { if (e.target === modal) closeModal(); };

  const input = content.querySelector('#profileNameInput');
  input.onkeydown = (e) => {
    if (e.key === 'Enter') { e.preventDefault(); saveProfile(); }
  };
  setTimeout(() => { input.focus(); input.select(); }, 50);

  events?.on?.('profile:avatar-preview', updatePreview);
}

/**
 * Пикер иконок-аватаров (вынесен из openProfileModal, чтобы его мог
 * открывать main.js по событию profile:choose-icon — Profile.chooseIcon()
 * в settings-модуле reference).
 */
export function openIconPickerModal({ profileService, onPicked } = {}) {
  if (!profileService) throw new Error('openIconPickerModal: profileService is required');

  const oldPicker = document.getElementById('iconPickerModal');
  if (oldPicker) oldPicker.remove();

  const currentAvatar = profileService.getUserAvatar();

  const picker = document.createElement('div');
  picker.className = 'ex-modal';
  picker.id = 'iconPickerModal';
  picker.style.zIndex = '2200';

  const pickerContent = document.createElement('div');
  pickerContent.className = 'ex-modal-content';
  pickerContent.style.maxWidth = '450px';

  let html = '<button id="ipCloseBtn" style="float:right;background:transparent;border:none;color:var(--text-secondary);font-size:1.5em;cursor:pointer" aria-label="Закрыть"><i class="ph ph-x"></i></button>';
  html += '<h2 style="font-family:var(--font-display);color:var(--accent-gold);margin-top:0">Выбери иконку</h2>';
  html += '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:16px">';
  for (const ic of AVATAR_ICONS) {
    const active = currentAvatar === ic.id;
    const borderColor = active ? 'var(--accent-gold)' : 'var(--border-subtle)';
    const bg = active ? 'var(--accent-gold-dim)' : 'var(--bg-primary)';
    html += `<button data-icon="${escapeHtml(ic.id)}" style="padding:16px;background:${bg};border:2px solid ${borderColor};border-radius:10px;cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:6px;color:var(--text-secondary);transition:all 0.2s;position:relative">` +
      `<i class="ph ${escapeHtml(ic.id)}" style="font-size:2em;color:var(--accent-gold)"></i>` +
      `<span style="font-size:0.75em">${escapeHtml(ic.label)}</span>` +
      (active ? '<i class="ph-fill ph-check-circle" style="position:absolute;top:6px;right:6px;color:var(--accent-gold);font-size:1.1em"></i>' : '') +
      '</button>';
  }
  html += '</div>';

  pickerContent.innerHTML = html;
  picker.append(pickerContent);
  document.body.append(picker);

  const closePicker = () => picker.remove();
  pickerContent.querySelector('#ipCloseBtn').onclick = closePicker;
  picker.onclick = (e) => { if (e.target === picker) closePicker(); };
  pickerContent.querySelectorAll('[data-icon]').forEach((btn) => {
    btn.onclick = () => {
      profileService.setIcon(btn.dataset.icon);
      closePicker();
      if (typeof onPicked === 'function') onPicked();
    };
  });
}
