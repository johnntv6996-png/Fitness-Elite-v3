// app/layout.js
// Перенос buildLayout() из reference/app/bootstrap.js на DOM API.
// Каркас: шапка (гамбургер + логотип + кнопка стиля), сайдбар
// (профиль с уровнем/XP + навигация + «Ещё»), основной контент.
// Отличия от reference:
// - createElement/addEventListener вместо innerHTML-строк и inline onclick.
// - Пункты меню строятся из массива routes (как в active).
// - Обновление уровня/XP — через событие 'stats:changed' (вместо
//   глобальной refreshHeaderAfterXP).
// - Кнопка «Баг-репорт» открывает модалку из bug-report-modal.js.

import { escapeHtml, getLevelIcon, xpForLevel, cumulativeXpForLevel } from '../core/utils.js';
import { openBugReportModal } from '../ui/bug-report-modal.js';

export function createLayout({
  routes = [],
  events,
  dataService,
  profileService,
  onNavigate
} = {}) {
  const element = document.createElement('div');
  element.className = 'app-root';

  const unsubs = [];
  const navigationButtons = new Map();

  /* ---------- Контейнеры всплывашек ---------- */
  const achievementContainer = document.createElement('div');
  achievementContainer.id = 'achievementContainer';

  /* ---------- Оверлей сайдбара ---------- */
  const overlay = document.createElement('div');
  overlay.className = 'sidebar-overlay';
  overlay.id = 'sidebarOverlay';

  /* ---------- Сайдбар ---------- */
  const sidebar = document.createElement('aside');
  sidebar.className = 'sidebar';
  sidebar.id = 'sidebar';

  const sidebarHeader = document.createElement('div');
  sidebarHeader.className = 'sidebar-header';
  sidebarHeader.style.cursor = 'pointer';
  const headerTitle = document.createElement('h2');
  headerTitle.innerHTML = '<i class="ph ph-barbell"></i> FITNESS ELITE';
  sidebarHeader.append(headerTitle);

  /* Профиль */
  const profileBlock = document.createElement('div');
  profileBlock.className = 'sidebar-profile';
  profileBlock.id = 'sidebarProfile';

  const profileTop = document.createElement('div');
  profileTop.className = 'sidebar-profile-top';

  const avatarBox = document.createElement('div');
  avatarBox.className = 'sidebar-profile-avatar';
  avatarBox.id = 'sidebarAvatar';

  const profileInfo = document.createElement('div');
  profileInfo.className = 'sidebar-profile-info';
  const nameEl = document.createElement('div');
  nameEl.className = 'sidebar-profile-name';
  nameEl.id = 'sidebarName';
  const subEl = document.createElement('div');
  subEl.className = 'sidebar-profile-sub';
  subEl.textContent = 'Нажми для редактирования';
  profileInfo.append(nameEl, subEl);
  profileTop.append(avatarBox, profileInfo);

  /* Блок уровня и XP */
  const levelBlock = document.createElement('div');
  levelBlock.className = 'profile-level-block';
  levelBlock.innerHTML =
    '<div class="profile-level-top">' +
      '<div class="profile-level-left">' +
        '<i class="ph ph-star profile-level-icon" id="headerLevelIcon"></i>' +
        '<div class="profile-level-num"><span id="headerLevelNum">1</span><span class="profile-level-label">уровень</span></div>' +
      '</div>' +
      '<div class="profile-xp-block">' +
        '<div class="profile-xp-text"><span>XP</span><span><strong id="headerXpCurrent">0</strong> / <span id="headerXpNeeded">100</span></span></div>' +
        '<div class="profile-xp-bar"><div class="profile-xp-fill" id="headerXpFill" style="width:0%"></div></div>' +
        '<div class="profile-ach-hint"><i class="ph ph-trophy"></i><span id="headerAchText">до ур. 5: 400 XP</span></div>' +
      '</div>' +
    '</div>';

  profileBlock.append(profileTop, levelBlock);

  /* Навигация */
  const navSection = document.createElement('div');
  navSection.className = 'sidebar-section';
  navSection.id = 'sidebarMenu';
  const navTitle = document.createElement('div');
  navTitle.className = 'sidebar-section-title';
  navTitle.textContent = 'Навигация';
  navSection.append(navTitle);

  const divider = document.createElement('div');
  divider.className = 'sidebar-divider';

  const moreSection = document.createElement('div');
  moreSection.className = 'sidebar-section';
  const bugItem = document.createElement('div');
  bugItem.className = 'sidebar-item';
  bugItem.innerHTML = '<i class="ph ph-bug"></i> Баг-репорт';
  moreSection.append(bugItem);

  sidebar.append(sidebarHeader, profileBlock, navSection, divider, moreSection);

  /* ---------- Шапка ---------- */
  const headerWrapper = document.createElement('div');
  headerWrapper.className = 'header-wrapper';
  const header = document.createElement('div');
  header.className = 'header';
  header.id = 'mainHeader';

  const headerLeft = document.createElement('div');
  headerLeft.className = 'header-left';
  const hamburger = document.createElement('button');
  hamburger.className = 'hamburger';
  hamburger.id = 'hamburgerBtn';
  hamburger.setAttribute('aria-label', 'Меню');
  hamburger.append(
    document.createElement('span'),
    document.createElement('span'),
    document.createElement('span')
  );
  const h1 = document.createElement('h1');
  h1.innerHTML = '<i class="ph ph-barbell"></i> FITNESS ELITE';
  headerLeft.append(hamburger, h1);

  const headerRight = document.createElement('div');
  headerRight.className = 'header-right';
  const styleBtn = document.createElement('button');
  styleBtn.className = 'theme-btn';
  styleBtn.id = 'styleBtn';
  styleBtn.title = 'Стиль (правый клик — все стили)';
  styleBtn.innerHTML = '<i class="ph ph-palette"></i>';
  headerRight.append(styleBtn);

  header.append(headerLeft, headerRight);
  headerWrapper.append(header);

  /* ---------- Основной контент ---------- */
  const mainContent = document.createElement('div');
  mainContent.className = 'main-content';
  const userInterface = document.createElement('div');
  userInterface.id = 'userInterface';
  mainContent.append(userInterface);

  element.append(achievementContainer, overlay, sidebar, headerWrapper, mainContent);

  /* ---------- Логика ---------- */

  function setSidebarOpen(open) {
    sidebar.classList.toggle('active', open);
    overlay.classList.toggle('active', open);
    hamburger.classList.toggle('active', open);
    document.body.classList.toggle('sidebar-open', open);
  }

  const toggleSidebar = () => setSidebarOpen(!sidebar.classList.contains('active'));
  const closeSidebar = () => setSidebarOpen(false);

  function updateSidebarProfile() {
    if (!profileService) return;
    const name = profileService.getUserName();
    const avatar = profileService.getUserAvatar();
    nameEl.innerHTML = `<span>${escapeHtml(name || 'Гость')}</span><i class="ph ph-pencil-simple"></i>`;
    avatarBox.innerHTML = profileService.renderAvatarHTML(avatar, 52);
  }

  /** Обновление блока уровня/XP (перенос refreshHeaderAfterXP). */
  function refreshHeaderAfterXP() {
    if (!dataService) return;
    const stats = dataService.getStats();
    const level = stats.level || 1;
    const xp = stats.xp || 0;
    const xpNeeded = xpForLevel(level);
    const xpPercent = xpNeeded > 0 ? Math.min(100, Math.round((xp / xpNeeded) * 100)) : 0;

    const iconEl = document.getElementById('headerLevelIcon');
    if (iconEl) iconEl.className = `ph ${getLevelIcon(level)} profile-level-icon`;

    const set = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = String(val);
    };
    set('headerLevelNum', level);
    set('headerXpCurrent', xp);
    set('headerXpNeeded', xpNeeded);

    const fillEl = document.getElementById('headerXpFill');
    if (fillEl) fillEl.style.width = xpPercent + '%';

    const thresholds = [5, 10, 20, 50, 100];
    const nextAch = thresholds.find((t) => level < t) || null;
    const achText = document.getElementById('headerAchText');
    if (achText) {
      if (nextAch) {
        const totalXpNow = cumulativeXpForLevel(level) + xp;
        const xpToNext = Math.max(0, cumulativeXpForLevel(nextAch) - totalXpNow);
        achText.textContent = `до ур. ${nextAch}: ${xpToNext} XP`;
      } else {
        achText.textContent = 'Максимальный уровень!';
      }
    }
  }

  function setActiveRoute(routeId) {
    for (const [id, button] of navigationButtons) {
      button.classList.toggle('active', id === routeId);
    }
  }

  function navigateTo(routeId) {
    closeSidebar();
    if (typeof onNavigate === 'function') onNavigate(routeId);
  }

  /* ---------- Пункты навигации из маршрутов ---------- */
  for (const route of routes) {
    if (route.hidden) continue;
    const item = document.createElement('div');
    item.className = 'sidebar-item';
    item.dataset.screen = route.id;
    item.innerHTML = `${route.icon ? `<i class="ph ${route.icon}"></i>` : ''} ${escapeHtml(route.title)}`;
    item.addEventListener('click', () => navigateTo(route.id));
    navSection.append(item);
    navigationButtons.set(route.id, item);
  }

  /* ---------- Обработчики ---------- */
  hamburger.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleSidebar();
  });
  overlay.addEventListener('click', closeSidebar);

  sidebarHeader.addEventListener('click', () => {
    navigateTo('welcome');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  h1.addEventListener('click', () => {
    navigateTo('welcome');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  profileBlock.addEventListener('click', () => {
    closeSidebar();
    document.dispatchEvent(new CustomEvent('fe:open-profile-modal'));
  });

  bugItem.addEventListener('click', () => {
    closeSidebar();
    openBugReportModal({ bugReportService: layoutServices.bugReportService });
  });

  /* Кнопка «Стиль»: клик — быстрый выбор, долгий тап/правый клик — страница стилей */
  styleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    layoutServices.openStyleQuickPicker?.();
  });
  styleBtn.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    navigateTo('styles');
  });
  let longTapTimer = null;
  styleBtn.addEventListener('touchstart', () => {
    longTapTimer = setTimeout(() => {
      navigateTo('styles');
      longTapTimer = null;
    }, 600);
  }, { passive: true });
  styleBtn.addEventListener('touchend', () => {
    if (longTapTimer) { clearTimeout(longTapTimer); longTapTimer = null; }
  });
  styleBtn.addEventListener('touchmove', () => {
    if (longTapTimer) { clearTimeout(longTapTimer); longTapTimer = null; }
  });

  /* ---------- Подписки ---------- */
  if (events) {
    unsubs.push(
      events.on('route:changed', (payload) => {
        if (payload && typeof payload.routeId === 'string') {
          setActiveRoute(payload.routeId);
          // Перерисовка экрана при смене маршрута — как Core.navigate в reference.
          const renderer = screenRenderers.get(payload.routeId);
          if (renderer) {
            try { renderer(); } catch (e) { console.error('[Layout] render error:', e); }
          }
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }),
      events.on('stats:changed', refreshHeaderAfterXP),
      events.on('xp:logged', refreshHeaderAfterXP),
      events.on('profile:changed', updateSidebarProfile),
      events.on('db:changed', () => { /* экраны слушают сами */ })
    );
  }

  /* Регистрация экранов: модули вызывают registerScreen(id, renderFn),
     роутер на каждый переход дергает нужный рендер (как Core.registerScreen). */
  const screenRenderers = new Map();
  function registerScreen(screenId, renderFn) {
    screenRenderers.set(screenId, renderFn);
  }

  /** Гарантирует существование div#screen-<id> внутри #userInterface. */
  function ensureScreen(screenId, active = false) {
    let screen = document.getElementById(`screen-${screenId}`);
    if (!screen) {
      screen = document.createElement('div');
      screen.id = `screen-${screenId}`;
      screen.className = `screen${active ? ' active' : ''}`;
      userInterface.appendChild(screen);
    }
    return screen;
  }

  /** Показ экрана (перенос Core.navigate без 'dev'). */
  function showScreen(screenId) {
    document.querySelectorAll('#userInterface .screen').forEach((s) => s.classList.remove('active'));
    const target = document.getElementById(`screen-${screenId}`);
    if (target) target.classList.add('active');
    setActiveRoute(screenId);
  }

  const layoutServices = {
    element,
    userInterface,
    registerScreen,
    ensureScreen,
    showScreen,
    refreshHeaderAfterXP,
    updateSidebarProfile,
    closeSidebar,
    setActiveRoute,
    bugReportService: null,
    openStyleQuickPicker: null,
    destroy() {
      for (const unsub of unsubs) {
        if (typeof unsub === 'function') unsub();
      }
      element.remove();
    }
  };

  updateSidebarProfile();
  refreshHeaderAfterXP();

  return layoutServices;
}
