// app/main.js — точка входа v3.
//
// Архитектура (итог обсуждения «как сделать правильно»):
//   статические ES-модули + Service Worker (PWA) + Dev/Prod в рантайме.
//
// - Вход — обычный <script type="module"> в index.html. Никакого
//   самописного лоадера, fetch→blob, new Function: index.html v2.1
//   содержал ~190 КБ лоадера — здесь вся оболочка меньше 40 КБ.
// - Ядро (роутер, actions, хост модулей, storage, диагностика) —
//   статическое и не подменяется никогда.
// - Модули — фабрики createXxxPage(ctx) из v2.1 (логика reference,
//   перенесённая без глобалов и inline-обработчиков). В Dev меняются
//   на лету (ModuleHost.hotSwap через SSE от dev-server.py).
// - Dev/Prod: probeDev() пингует /__dev/ping. Dev — localhost-сервер
//   с watcher'ом. Prod — GitHub Pages / любой статический хостинг.
//
// v2.1 → v3.0 changelog:
// - Лоадер из index.html удалён; вход — статический ES-модуль.
// - + PWA: manifest + sw.js (офлайн, фоновое обновление, баннер).
// - + ModuleHost: громкие ошибки модулей (красный баннер вместо тихой
//   смерти кнопок reference).
// - + горячая подмена модулей в Dev (SSE + cache-bust импорт).
// - + Dev-бейдж, splash, env-проба.
// - Данные пользователей не тронуты: те же ключи ft_* в localStorage.

import { ENV, probeDev } from './env.js';
import { Diagnostics } from '../core/diagnostics.js';
import { EventBus } from '../core/event-bus.js';
import { Storage } from '../core/storage.js';
import { ActionRegistry } from '../core/actions.js';
import { DataService } from '../services/data-service.js';
import { ThemeService } from '../services/theme-service.js';
import { ProfileService } from '../services/profile-service.js';
import { BugReportService } from '../services/bug-report-service.js';
import { notify } from '../ui/primitives/notify.js';
import { showAchievementBanner } from '../ui/primitives/achievement-banner.js';
import { openProfileModal, openIconPickerModal } from '../ui/profile-modal.js';
import { Router } from './router.js';
import { createLayout } from './layout.js';
import { registerModuleActions } from './module-actions.js';
import { ModuleHost } from './module-host.js';

import { createWelcomePage } from '../modules/welcome-page.js';
import { createExercisesPage } from '../modules/exercises-page.js';
import { createPlanPage } from '../modules/plan-page.js';
import { createWorkoutPage } from '../modules/workout-page.js';
import { createWorkoutFlow } from '../modules/workout-flow.js';
import { createStatsPage } from '../modules/stats-page.js';
import { createSurveyPage } from '../modules/survey-page.js';
import { createAchievementsPage } from '../modules/achievements-page.js';
import { createMeasurementsPage } from '../modules/measurements-page.js';
import { createNutritionPage } from '../modules/nutrition-page.js';
import { createAnatomyPage } from '../modules/anatomy-page.js';
import { createSettingsPage } from '../modules/settings-page.js';
import { createStylesPage } from '../modules/styles-page.js';

const appRoot = document.getElementById('app');
if (!appRoot) throw new Error('Main: element "#app" not found');

/* ---------- CORE ---------- */
const diagnostics = new Diagnostics({ maxEntries: 500 });
const events = new EventBus({ diagnostics });
const storage = new Storage({ prefix: 'ft_', events, diagnostics });

/* ---------- SERVICES ---------- */
const dataService = new DataService({ storage, events, diagnostics });
const themeService = new ThemeService({ storage, events, diagnostics });
const profileService = new ProfileService({ storage, dataService, events, notify });
const bugReportService = new BugReportService({ storage, events, diagnostics, notify });

/* ---------- ROUTES ---------- */
// Порядок = порядок пунктов в сайдбаре (как в reference).
// workout и workout-flow — НЕ маршруты: в reference это модалки,
// которые открывает welcome (WorkoutFlow.start / WorkoutModule.openWorkoutModal).
const ROUTE_DEFS = [
  { id: 'welcome',       title: 'Главная',         icon: 'ph-house',           factory: createWelcomePage },
  { id: 'plan',          title: 'План тренировок', icon: 'ph-calendar',        factory: createPlanPage },
  { id: 'exercises',     title: 'База упражнений', icon: 'ph-books',           factory: createExercisesPage },
  { id: 'stats',         title: 'Статистика',      icon: 'ph-chart-line-up',   factory: createStatsPage },
  { id: 'survey',        title: 'Опросы',          icon: 'ph-clipboard-text',  factory: createSurveyPage },
  { id: 'achievements',  title: 'Достижения',      icon: 'ph-trophy',          factory: createAchievementsPage },
  { id: 'measurements',  title: 'Замеры тела',     icon: 'ph-ruler',           factory: createMeasurementsPage },
  { id: 'nutrition',     title: 'Питание',         icon: 'ph-fork-knife',      factory: createNutritionPage },
  { id: 'anatomy',       title: 'Анатомия',        icon: 'ph-person',          factory: createAnatomyPage },
  { id: 'styles',        title: 'Стили',           icon: 'ph-palette',         factory: createStylesPage },
  { id: 'settings',      title: 'Настройки',       icon: 'ph-gear',            factory: createSettingsPage }
];

// Фабрики модулей-модалок (не маршруты).
const MODAL_DEFS = [
  { id: 'workout',     factory: createWorkoutPage },
  { id: 'workoutFlow', factory: createWorkoutFlow }
];

// Карта «маршрут → имя метода рендера» (модули рисуют экраны сами,
// как в reference: ensureScreen внутри createXxxScreen).
const RENDER_METHODS = {
  welcome: 'createWelcomeScreen',
  plan: 'createPlanScreen',
  exercises: 'createExercisesScreen',
  stats: 'createStatsScreen',
  survey: 'createSurveyScreen',
  achievements: 'createAchievementsScreen',
  measurements: 'createMeasurementsScreen',
  nutrition: 'createNutritionScreen',
  anatomy: 'createAnatomyScreen',
  styles: 'createStylesScreen',
  settings: 'createSettingsScreen'
};

/* ---------- LAYOUT ---------- */
const layout = createLayout({
  routes: ROUTE_DEFS,
  events,
  dataService,
  profileService,
  onNavigate: (routeId) => router.navigate(routeId)
});
layout.bugReportService = bugReportService;

/* ---------- ROUTER ---------- */
const router = new Router({ container: layout.userInterface, events });
for (const route of ROUTE_DEFS) {
  router.register({ ...route, create: () => document.createElement('div') });
}

/* ---------- ACTIONS ---------- */
const actions = new ActionRegistry({ diagnostics });
actions.setNavigator((routeId) => router.navigate(routeId));

/* ---------- MODULE HOST ---------- */
// Реестр модулей: единственный источник экземпляров. Соседи видят друг
// друга через ctx.modules (ленивое чтение реестра — после hot-swap
// выдаёт свежий экземпляр автоматически).
const moduleInstancesRef = { current: {} };

function rendererFor(id) {
  const inst = moduleInstancesRef.current[id];
  const method = RENDER_METHODS[id];
  if (inst && method && typeof inst[method] === 'function') {
    return () => inst[method]();
  }
  return null;
}

const moduleHost = new ModuleHost({
  diagnostics,
  events,
  ctxFactory: () => {
    const ctx = {
      dataService,
      themeService,
      profileService,
      bugReportService,
      storage,
      events,
      notify,
      diagnostics,
      layout,
      actions,
      onNavigate: (routeId) => router.navigate(routeId)
    };
    ctx.modules = new Proxy({}, {
      get: (_, key) => moduleInstancesRef.current[key],
      has: (_, key) => key in moduleInstancesRef.current
    });
    ctx.screenRendererFor = rendererFor;
    return ctx;
  }
});

/* ---------- ЗАПУСК ---------- */
async function boot() {
  // 1) Dev или Prod? (пинг /__dev/ping — до всего остального)
  await probeDev();
  if (ENV.isDev) document.body.classList.add('fe-dev');

  // 2) Модули: фабрики → экземпляры (init — после layout в DOM).
  await moduleHost.createAll([...ROUTE_DEFS, ...MODAL_DEFS]);
  moduleInstancesRef.current = moduleHost.instances();

  // 3) Layout в DOM ДО init(): модули при init/createXxxScreen ищут
  //    #userInterface (как в reference: buildLayout до moduleManager).
  appRoot.append(layout.element);
  const detachActions = actions.install(document);

  moduleHost.initAll();
  moduleInstancesRef.current = moduleHost.instances();
  registerModuleActions(actions, moduleInstancesRef.current);

  // 4) Обновления: Prod — SW + баннер; Dev — не регистрируем.
  const { setupUpdates } = await import('./updates.js');
  setupUpdates({ diagnostics, isDev: ENV.isDev });

  // 5) Горячая подмена (только Dev).
  if (ENV.isDev) {
    const { startHotSwap } = await import('./hot-swap.js');
    const stopHotSwap = startHotSwap({
      moduleHost,
      diagnostics,
      onSwapped: (id) => {
        moduleInstancesRef.current = moduleHost.instances();
        registerModuleActions(actions, moduleInstancesRef.current);
      }
    });
    window.addEventListener('pagehide', () => stopHotSwap?.(), { once: true });
    diagnostics.info('app', 'Dev-режим: горячая подмена модулей активна');
  }

  // 6) Навигация: hash → рендер модуля + showScreen.
  function currentRouteFromHash() {
    const raw = window.location.hash.replace(/^#/, '').split('?')[0];
    return ROUTE_DEFS.some((r) => r.id === raw) ? raw : 'welcome';
  }

  function handleHashChange() {
    const target = currentRouteFromHash();
    const renderer = rendererFor(target);
    if (renderer) {
      try { renderer(); } catch (err) {
        diagnostics.error('router', `Render "${target}" failed: ${err.message}`, {});
      }
    }
    layout.showScreen(target);
  }
  window.addEventListener('hashchange', handleHashChange);

  // Старт: применяем сохранённую тему, показываем экран.
  themeService.applySavedStyle();
  handleHashChange();
  if (!window.location.hash) window.location.hash = '#welcome';

  // 7) Splash долой после первого рендера.
  const bootEl = document.getElementById('boot');
  if (bootEl) {
    bootEl.classList.add('done');
    setTimeout(() => bootEl.remove(), 400);
  }

  diagnostics.info('app', 'Приложение запущено (v3.0, статические модули + PWA)', {
    env: ENV.isDev ? 'dev' : 'prod',
    modules: Object.keys(moduleInstancesRef.current).length,
    routes: ROUTE_DEFS.length,
    actions: actions.paths().length
  });
  events.emit('app:started', { at: new Date().toISOString() });

  /* ---------- Отладочный API ---------- */
  window.__FE_APP = Object.freeze({
    // Живое отражение реестра: после hot-swap __FE_APP.modules.exercises
    // отдаёт новый экземпляр без перезагрузки.
    modules: new Proxy({}, {
      get: (_, key) => moduleHost.instances()[key],
      has: (_, key) => key in moduleHost.instances(),
      ownKeys: () => Reflect.ownKeys(moduleHost.instances()),
      getOwnPropertyDescriptor: (_, key) => {
        const inst = moduleHost.instances();
        if (key in inst) {
          return { configurable: true, enumerable: true, value: inst[key], writable: true };
        }
        return undefined;
      }
    }),
    services: { dataService, themeService, profileService, bugReportService },
    core: { events, storage, diagnostics, actions, router, layout, moduleHost },
    env: { ...ENV },
    version: '3.0.0'
  });

  /* ---------- Модалка профиля ---------- */
  document.addEventListener('fe:open-profile-modal', () => {
    openProfileModal({ profileService, events, notify });
  });
  events.on('profile:choose-icon', () => {
    openIconPickerModal({ profileService, onPicked: null });
  });

  /* ---------- Выгрузка ---------- */
  window.addEventListener('pagehide', () => {
    try {
      detachActions?.();
      events.clear();
      layout.destroy?.();
      delete window.__FE_APP;
    } catch (err) {
      console.error('[FE] cleanup failed:', err);
    }
  }, { once: true });
}

boot().catch((err) => {
  console.error('[FE] boot failed:', err);
  const bootEl = document.getElementById('boot');
  if (bootEl) {
    bootEl.innerHTML = '';
    const msg = document.createElement('div');
    msg.style.cssText = 'color:#ef4444;font-size:.9rem;max-width:80vw;text-align:center;font-family:system-ui,sans-serif';
    msg.textContent = `Не удалось запустить приложение: ${err?.message ?? err}`;
    bootEl.append(msg);
  }
});
