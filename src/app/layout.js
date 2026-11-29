import { createModal } from '../ui/primitives/modal.js';
import { openBugReportModal } from '../ui/bug-report-modal.js';

export function createLayout({
  routes = [],
  events,
  settingsService,
  themeService,
  gamificationService,
  bugReportService,
  toastHost,
  onNavigate,
  onNotify
} = {}) {
  const element = document.createElement('div');
  element.className = 'app-layout';

  const overlay = document.createElement('div');
  overlay.className = 'sidebar-overlay';
  overlay.setAttribute('aria-hidden', 'true');

  const sidebar = document.createElement('aside');
  sidebar.className = 'sidebar';
  sidebar.id = 'app-sidebar';
  sidebar.setAttribute('aria-label', 'Основная навигация');
  sidebar.setAttribute('aria-hidden', 'true');
  sidebar.inert = true;

  const sidebarHeader = document.createElement('div');
  sidebarHeader.className = 'sidebar-header';

  const sidebarTitle = document.createElement('h2');
  const titleIcon = document.createElement('i');
  titleIcon.className = 'ph ph-barbell';
  sidebarTitle.append(titleIcon, ' FITNESS ELITE');
  sidebarTitle.addEventListener('click', () => navigateTo('home'));

  sidebarHeader.append(sidebarTitle);

  const profileBlock = document.createElement('div');
  profileBlock.className = 'sidebar-profile';
  profileBlock.addEventListener('click', () => { closeSidebar(); openProfileModal(); });

  const profileTop = document.createElement('div');
  profileTop.className = 'sidebar-profile-top';

  const avatarBox = document.createElement('div');
  avatarBox.className = 'sidebar-profile-avatar';
  const avatarIcon = document.createElement('i');
  avatarIcon.className = 'ph ph-user-circle';
  avatarBox.append(avatarIcon);

  const profileInfo = document.createElement('div');
  profileInfo.className = 'sidebar-profile-info';

  const profileNameEl = document.createElement('div');
  profileNameEl.className = 'sidebar-profile-name';

  const profileSubEl = document.createElement('div');
  profileSubEl.className = 'sidebar-profile-sub';
  profileSubEl.textContent = 'Нажми для редактирования';

  profileInfo.append(profileNameEl, profileSubEl);
  profileTop.append(avatarBox, profileInfo);

  // Блок уровня и XP — как в v2 (profile-level-block). Под сайдбар-профилем
  // показываем иконку уровня, цифру, слово «уровень», текущий/нужный XP, бар
  // прогресса и подсказку до ближайшего порога достижения.
  const levelBlock = document.createElement('div');
  levelBlock.className = 'profile-level-block';
  levelBlock.innerHTML = `
    <div class="profile-level-top">
      <div class="profile-level-left">
        <i class="ph ph-star profile-level-icon" id="feLvlIcon"></i>
        <div class="profile-level-num"><span id="feLvlNum">1</span><span class="profile-level-label">уровень</span></div>
      </div>
      <div class="profile-xp-block">
        <div class="profile-xp-text"><span>XP</span><span><strong id="feXpCur">0</strong> / <span id="feXpNeed">100</span></span></div>
        <div class="profile-xp-bar"><div class="profile-xp-fill" id="feXpFill" style="width:0%"></div></div>
        <div class="profile-ach-hint app-hint"><i class="ph ph-trophy"></i><span id="feAchText">до ур. 5: 400 XP</span></div>
      </div>
    </div>
  `;

  profileBlock.append(profileTop, levelBlock);

  // Пороги уровня для подсказки достижения (как в v2 updateSidebarStats).
  const LEVEL_THRESHOLDS = [5, 10, 20, 50, 100];

  function renderAvatarInto(box, avatar) {
    box.innerHTML = '';
    if (typeof avatar === 'string' && avatar.indexOf('data:image') === 0) {
      const img = document.createElement('img');
      img.src = avatar;
      img.alt = '';
      img.style.cssText = 'width:100%;height:100%;object-fit:cover';
      box.append(img);
    } else {
      const ic = document.createElement('i');
      ic.className = `ph ${/^(ph-[a-z0-9-]+)$/.test(avatar || '') ? avatar : 'ph-user-circle'}`;
      box.append(ic);
    }
  }

  function updateSidebarStats() {
    // Имя
    const nm = settingsService ? settingsService.getSettings().name : '';
    profileNameEl.innerHTML = '';
    const nameSpan = document.createElement('span');
    nameSpan.textContent = nm || 'Гость';
    const editIcon = document.createElement('i');
    editIcon.className = 'ph ph-pencil-simple';
    profileNameEl.append(nameSpan, editIcon);

    // Аватар
    const avatar = (settingsService && settingsService.getSettings().avatar) || null;
    renderAvatarInto(avatarBox, avatar);

    // Уровень / XP
    if (!gamificationService) return;
    const st = gamificationService.getState();
    const lvl = st.level || 1;
    const xp = st.xp || 0;
    const need = gamificationService.xpForLevel(lvl);
    const pct = need > 0 ? Math.min(100, Math.round((xp / need) * 100)) : 0;

    const lvlIconEl = levelBlock.querySelector('#feLvlIcon');
    if (lvlIconEl) lvlIconEl.className = `ph ${gamificationService.getLevelIcon(lvl)} profile-level-icon`;
    const lvlNumEl = levelBlock.querySelector('#feLvlNum');
    if (lvlNumEl) lvlNumEl.textContent = String(lvl);
    const xpCurEl = levelBlock.querySelector('#feXpCur');
    if (xpCurEl) xpCurEl.textContent = String(xp);
    const xpNeedEl = levelBlock.querySelector('#feXpNeed');
    if (xpNeedEl) xpNeedEl.textContent = String(need);
    const xpFillEl = levelBlock.querySelector('#feXpFill');
    if (xpFillEl) xpFillEl.style.width = pct + '%';

    // Подсказка достижения: ближайший порог уровня выше текущего.
    const achTextEl = levelBlock.querySelector('#feAchText');
    if (achTextEl) {
      const next = LEVEL_THRESHOLDS.find((t) => t > lvl);
      if (next) {
        const xpToNext = gamificationService.xpForLevel(next) - xp;
        achTextEl.textContent = `до ур. ${next}: ${Math.max(0, xpToNext)} XP`;
      } else {
        achTextEl.textContent = 'Максимальный уровень!';
      }
    }
  }
  updateSidebarStats();

  // Глобальная видимость подсказок: настройка «Подсказки» отключает ВСЕ
  // подсказки в приложении (не только на главной). Реализовано через класс
  // body.hints-hidden + маркер .app-hint на каждом подсказочном блоке.
  function applyHintsVisibility() {
    const disabled = settingsService ? Boolean(settingsService.getSettings().disableHints) : false;
    document.body.classList.toggle('hints-hidden', disabled);
  }
  applyHintsVisibility();

  const navSection = document.createElement('div');
  navSection.className = 'sidebar-section';

  const navTitle = document.createElement('div');
  navTitle.className = 'sidebar-section-title';
  navTitle.textContent = 'Навигация';

  const nav = document.createElement('nav');
  nav.setAttribute('aria-label', 'Разделы приложения');

  const navigationButtons = new Map();

  for (const route of routes) {
    // Скрытые маршруты (например onboarding) не показываются в сайдбаре,
    // но остаются доступными через router.navigate.
    if (route.hidden) continue;

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'sidebar-item';

    const icon = document.createElement('i');
    icon.className = `ph ${route.icon || 'ph-circle'}`;

    const label = document.createElement('span');
    label.textContent = route.title;

    button.append(icon, label);
    button.addEventListener('click', () => navigateTo(route.id));

    navigationButtons.set(route.id, button);
    nav.append(button);
  }

  navSection.append(navTitle, nav);

  // Секция «Ещё» — баг-репорт + панель разработчика (перенос из архива bootstrap.js сайдбара).
  const moreSection = document.createElement('div');
  moreSection.className = 'sidebar-section';
  const moreTitle = document.createElement('div');
  moreTitle.className = 'sidebar-section-title';
  moreTitle.textContent = 'Ещё';
  const moreNav = document.createElement('nav');
  moreNav.setAttribute('aria-label', 'Дополнительно');

  if (bugReportService) {
    const bugBtn = document.createElement('button');
    bugBtn.type = 'button';
    bugBtn.className = 'sidebar-item';
    bugBtn.innerHTML = '<i class="ph ph-bug"></i><span>Баг-репорт</span>';
    bugBtn.addEventListener('click', () => {
      setSidebarOpen(false);
      openBugReportModal({ bugReportService, toastHost });
    });
    moreNav.append(bugBtn);
  }

  // Панель разработчика — всегда доступна из сайдбара (не только в DEV-контуре).
  // Дублирует маршрут 'dev', но держим здесь как явный пункт раздела «Ещё»,
  // чтобы пользователь с телефона нашёл её быстро.
  const devBtn = document.createElement('button');
  devBtn.type = 'button';
  devBtn.className = 'sidebar-item';
  devBtn.innerHTML = '<i class="ph ph-wrench"></i><span>Разработчику</span>';
  devBtn.addEventListener('click', () => navigateTo('dev'));
  moreNav.append(devBtn);

  moreSection.append(moreTitle, moreNav);

  sidebar.append(sidebarHeader, profileBlock, navSection, moreSection);

  const headerWrapper = document.createElement('div');
  headerWrapper.className = 'header-wrapper';

  const header = document.createElement('header');
  header.className = 'header';

  const headerLeft = document.createElement('div');
  headerLeft.className = 'header-left';

  const menuButton = document.createElement('button');
  menuButton.type = 'button';
  menuButton.className = 'hamburger';
  menuButton.setAttribute('aria-label', 'Открыть меню');
  menuButton.setAttribute('aria-controls', sidebar.id);
  menuButton.setAttribute('aria-expanded', 'false');
  menuButton.append(
    document.createElement('span'),
    document.createElement('span'),
    document.createElement('span')
  );
  menuButton.addEventListener('click', () => {
    setSidebarOpen(!sidebar.classList.contains('is-open'));
  });

  const appTitle = document.createElement('h1');
  const logoIcon = document.createElement('i');
  logoIcon.className = 'ph ph-barbell';
  appTitle.append(logoIcon, ' FITNESS ELITE');
  appTitle.addEventListener('click', () => navigateTo('home'));

  headerLeft.append(menuButton, appTitle);

  const headerRight = document.createElement('div');
  headerRight.className = 'header-right';

  const styleBtn = document.createElement('button');
  styleBtn.type = 'button';
  styleBtn.className = 'theme-btn';
  styleBtn.title = 'Сменить стиль';
  styleBtn.setAttribute('aria-label', 'Сменить стиль');
  const paletteIcon = document.createElement('i');
  paletteIcon.className = 'ph ph-palette';
  styleBtn.append(paletteIcon);
  styleBtn.addEventListener('click', openQuickStylePicker);

  headerRight.append(styleBtn);
  header.append(headerLeft, headerRight);
  headerWrapper.append(header);

  const main = document.createElement('main');
  main.className = 'app-main';

  const pageContainer = document.createElement('div');
  pageContainer.className = 'page';

  main.append(pageContainer);

  function openQuickStylePicker() {
    if (!themeService) return;
    const existing = document.getElementById('styleQuickPicker');
    if (existing) {
      existing.remove();
      return;
    }

    const overlayPicker = document.createElement('div');
    overlayPicker.id = 'styleQuickPicker';
    overlayPicker.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.85);backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);z-index:2000;display:flex;align-items:flex-end;justify-content:center;animation:fadeIn 0.2s ease-out';

    const sheet = document.createElement('div');
    sheet.style.cssText = 'background:var(--color-bg-secondary,#151520);border-radius:20px 20px 0 0;border-top:1px solid var(--color-border-accent);width:100%;max-width:500px;max-height:70vh;overflow-y:auto;padding:16px 16px 24px;animation:slideUp 0.25s ease-out;box-shadow:0 -10px 40px rgba(0,0,0,0.5)';

    const topRow = document.createElement('div');
    topRow.style.cssText = 'display:flex;justify-content:space-between;align-items:center;margin-bottom:12px';

    const heading = document.createElement('div');
    heading.style.cssText = 'font-family:var(--font-display);color:var(--color-accent);font-size:1.2em;font-weight:700;display:flex;align-items:center;gap:8px';
    const hIcon = document.createElement('i');
    hIcon.className = 'ph ph-palette';
    heading.append(hIcon, 'Стиль');

    const closeX = document.createElement('button');
    closeX.type = 'button';
    closeX.style.cssText = 'background:transparent;border:none;color:var(--color-text-secondary);font-size:1.4em;cursor:pointer';
    const xIcon = document.createElement('i');
    xIcon.className = 'ph ph-x';
    closeX.append(xIcon);
    closeX.addEventListener('click', () => overlayPicker.remove());

    topRow.append(heading, closeX);
    sheet.append(topRow);

    const cur = themeService.getCurrentTheme();
    for (const theme of themeService.getThemes()) {
      const act = theme.id === cur;
      const row = document.createElement('div');
      row.style.cssText = `display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:10px;cursor:pointer;margin-bottom:6px;border:1px solid ${act ? 'var(--color-accent)' : 'transparent'};background:${act ? 'var(--color-accent-soft)' : 'transparent'}`;

      const dots = document.createElement('div');
      dots.style.cssText = 'display:flex;gap:4px;flex-shrink:0';
      for (const c of theme.colors) {
        const d = document.createElement('span');
        d.style.cssText = `width:10px;height:10px;border-radius:50%;background:${c}`;
        dots.append(d);
      }

      const info = document.createElement('div');
      info.style.cssText = 'flex:1;min-width:0';
      const nm = document.createElement('div');
      nm.style.cssText = 'font-weight:600;font-size:0.92em';
      nm.textContent = theme.name;
      const ds = document.createElement('div');
      ds.style.cssText = 'font-size:0.74em;opacity:0.65';
      ds.textContent = theme.description;
      info.append(nm, ds);

      row.append(dots, info);
      if (act) {
        const chk = document.createElement('i');
        chk.className = 'ph ph-check-circle';
        chk.style.cssText = 'color:var(--color-accent);font-size:1.2em';
        row.append(chk);
      }

      row.addEventListener('click', () => {
        themeService.applyTheme(theme.id);
        overlayPicker.remove();
        if (typeof onNotify === 'function') {
          onNotify(`Стиль: ${theme.name}`);
        }
      });

      sheet.append(row);
    }

    // Кнопка «✨ Все стили» — переход на полноценный экран менеджера стилей.
    const allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.style.cssText = 'width:100%;margin-top:8px;padding:11px 14px;border-radius:10px;border:1px solid var(--color-border);background:transparent;color:var(--color-text-secondary);font-family:var(--font-base);font-weight:600;font-size:0.9em;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:8px;transition:all 0.15s';
    allBtn.innerHTML = '<i class="ph ph-sparkle"></i> Все стили';
    allBtn.addEventListener('mouseenter', () => {
      allBtn.style.borderColor = 'var(--color-accent)';
      allBtn.style.color = 'var(--color-accent)';
    });
    allBtn.addEventListener('mouseleave', () => {
      allBtn.style.borderColor = 'var(--color-border)';
      allBtn.style.color = 'var(--color-text-secondary)';
    });
    allBtn.addEventListener('click', () => {
      overlayPicker.remove();
      if (typeof onNavigate === 'function') onNavigate('styles');
    });
    sheet.append(allBtn);

    overlayPicker.append(sheet);
    // Та же логика, что у модалок: закрываем только если и нажатие, и отпускание
    // мыши были на подложке (иначе выделение текста мышью закрывает панель).
    let pickerMouseDownOnOverlay = false;
    overlayPicker.addEventListener('mousedown', (e) => {
      pickerMouseDownOnOverlay = (e.target === overlayPicker);
    });
    overlayPicker.addEventListener('mouseup', (e) => {
      if (pickerMouseDownOnOverlay && e.target === overlayPicker) {
        overlayPicker.remove();
      }
      pickerMouseDownOnOverlay = false;
    });
    document.body.append(overlayPicker);
  }

  function setSidebarOpen(open) {
    const isOpen = Boolean(open);

    if (!isOpen && sidebar.contains(document.activeElement)) {
      menuButton.focus();
    }

    sidebar.inert = !isOpen;
    sidebar.setAttribute('aria-hidden', String(!isOpen));

    sidebar.classList.toggle('is-open', isOpen);
    overlay.classList.toggle('is-open', isOpen);
    menuButton.classList.toggle('active', isOpen);

    menuButton.setAttribute('aria-expanded', String(isOpen));
    menuButton.setAttribute('aria-label', isOpen ? 'Закрыть меню' : 'Открыть меню');
  }

  function closeSidebar() {
    setSidebarOpen(false);
  }

  // Модалка профиля: имя + аватар (фото через загрузку или выбор иконки).
  // Соответствует v2 openProfileModal. Сохраняем в settingsService (поля
  // name, avatar), что триггерит settings:updated → updateSidebarStats.
  function openProfileModal() {
    const current = settingsService ? settingsService.getSettings() : {};
    const AVATAR_ICONS = [
      'ph-user-circle', 'ph-barbell', 'ph-sword', 'ph-person-simple-run',
      'ph-flame', 'ph-lightning', 'ph-star', 'ph-crown', 'ph-diamond',
      'ph-trophy', 'ph-rocket', 'ph-target'
    ];

    const wrap = document.createElement('div');
    wrap.style.cssText = 'display:flex;flex-direction:column;gap:14px';

    // Превью аватара
    const previewBox = document.createElement('div');
    previewBox.className = 'sidebar-profile-avatar profile-avatar-preview';
    renderAvatarInto(previewBox, current.avatar || null);

    // Кнопки аватара: Фото / Иконка / Удалить
    const avatarBtns = document.createElement('div');
    avatarBtns.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap';

    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'image/*';
    fileInput.style.display = 'none';

    const photoBtn = document.createElement('button');
    photoBtn.type = 'button';
    photoBtn.className = 'btn btn--secondary';
    photoBtn.style.cssText = 'flex:1;min-width:90px';
    photoBtn.innerHTML = '<i class="ph ph-camera"></i> Фото';
    photoBtn.addEventListener('click', () => fileInput.click());

    fileInput.addEventListener('change', () => {
      const file = fileInput.files && fileInput.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          canvas.width = 160;
          canvas.height = 160;
          const ctx = canvas.getContext('2d');
          const min = Math.min(img.width, img.height);
          ctx.drawImage(img, (img.width - min) / 2, (img.height - min) / 2, min, min, 0, 0, 160, 160);
          pendingAvatar = canvas.toDataURL('image/jpeg', 0.85);
          renderAvatarInto(previewBox, pendingAvatar);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
      fileInput.value = '';
    });

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'btn btn--ghost';
    clearBtn.style.cssText = 'flex:1;min-width:90px';
    clearBtn.innerHTML = '<i class="ph ph-eraser"></i> Удалить';
    clearBtn.addEventListener('click', () => {
      pendingAvatar = null;
      renderAvatarInto(previewBox, null);
    });

    avatarBtns.append(photoBtn, clearBtn, fileInput);

    // Сетка иконок
    const iconGrid = document.createElement('div');
    iconGrid.className = 'profile-icon-grid';
    for (const ic of AVATAR_ICONS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'profile-icon-btn' + (current.avatar === ic ? ' is-active' : '');
      btn.innerHTML = `<i class="ph ${ic}"></i>`;
      btn.addEventListener('click', () => {
        pendingAvatar = ic;
        for (const b of iconGrid.children) b.classList.remove('is-active');
        btn.classList.add('is-active');
        renderAvatarInto(previewBox, ic);
      });
      iconGrid.append(btn);
    }

    // Поле имени
    const nameField = document.createElement('div');
    nameField.className = 'field';
    const nameLabel = document.createElement('label');
    nameLabel.className = 'field-label';
    nameLabel.textContent = 'Имя';
    const nameInput = document.createElement('input');
    nameInput.className = 'input';
    nameInput.type = 'text';
    nameInput.value = current.name || '';
    nameInput.placeholder = 'Твоё имя';
    nameLabel.append(nameInput);
    nameField.append(nameLabel);

    // Кнопки
    let modalApi;
    const actions = document.createElement('div');
    actions.className = 'form-actions';
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn btn--ghost';
    cancelBtn.textContent = 'Отмена';
    cancelBtn.addEventListener('click', () => modalApi && modalApi.close());
    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'btn btn--primary';
    saveBtn.innerHTML = '<i class="ph ph-floppy-disk"></i> Сохранить';
    saveBtn.addEventListener('click', () => {
      if (settingsService) {
        settingsService.saveSettings({
          name: nameInput.value.trim(),
          avatar: pendingAvatar
        });
      }
      if (typeof onNotify === 'function') onNotify('Профиль сохранён');
      modalApi && modalApi.close();
    });
    actions.append(cancelBtn, saveBtn);

    let pendingAvatar = current.avatar || null;

    wrap.append(previewBox, avatarBtns, iconGrid, nameField, actions);

    modalApi = createModal({
      title: 'Профиль',
      content: wrap,
      closeOnOverlay: true,
      closeOnEscape: true
    });
  }

  function setActiveRoute(routeId) {
    for (const [id, button] of navigationButtons) {
      const active = id === routeId;
      button.classList.toggle('active', active);
      button.classList.toggle('is-active', active);

      if (active) {
        button.setAttribute('aria-current', 'page');
      } else {
        button.removeAttribute('aria-current');
      }
    }
  }

  function navigateTo(routeId) {
    closeSidebar();
    if (typeof onNavigate === 'function') {
      onNavigate(routeId);
    }
  }

  function handleRouteChanged(payload) {
    if (payload && typeof payload.routeId === 'string') {
      setActiveRoute(payload.routeId);
    }
  }

  function handleKeydown(event) {
    if (event.key === 'Escape') {
      closeSidebar();
    }
  }

  const unsubRoute = events ? events.on('route:changed', handleRouteChanged) : null;
  const unsubSettings = events ? events.on('settings:updated', () => { updateSidebarStats(); applyHintsVisibility(); }) : null;
  const unsubGamification = events ? events.on('gamification:updated', updateSidebarStats) : null;
  const unsubLevelUp = events ? events.on('gamification:level-up', updateSidebarStats) : null;

  overlay.addEventListener('click', closeSidebar);
  element.addEventListener('keydown', handleKeydown);

  element.append(overlay, sidebar, headerWrapper, main);

  return {
    element,
    pageContainer,
    closeSidebar,
    setActiveRoute,
    destroy() {
      if (typeof unsubRoute === 'function') unsubRoute();
      if (typeof unsubSettings === 'function') unsubSettings();
      if (typeof unsubGamification === 'function') unsubGamification();
      if (typeof unsubLevelUp === 'function') unsubLevelUp();
      element.removeEventListener('keydown', handleKeydown);
      element.remove();
    }
  };
}
