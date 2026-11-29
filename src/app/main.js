// app/main.js
// Рефакторинг vs v3:
// - Регистрирует все 7 маршрутов (раньше только home/exercises/settings —
//   workouts/nutrition/stats/data были недоступны).
// - showAchievementBanner вынесен в ui/primitives/achievement-banner.js.
// - safeNavigate убран: router.navigate выбрасывает ошибку для незарегистрированного
//   маршрута, и это правильно — больше никакой маскировки toast'ом.
// - router.start() с hashchange-историей (кнопки назад/вперёд работают).
// - bootstrap() с catch — любой reject показывается toast'ом, а не роняет приложение.
// - layout.destroy() и app.destroy() при pagehide (для HMR/перезапуска).

import { Environment } from '../core/environment.js';
import { Diagnostics } from '../core/diagnostics.js';
import { EventBus } from '../core/event-bus.js';
import { Storage } from '../core/storage.js';
import { ConfirmationService } from '../core/confirmation.js';
import { App } from './app.js';
import { Router } from './router.js';
import { createLayout } from './layout.js';
import { createToastHost, showToast } from '../ui/primitives/toast.js';
import { showAchievementBanner } from '../ui/primitives/achievement-banner.js';
import { createHomePage } from '../modules/home-page.js';
import { createExercisesPage } from '../modules/exercises-page.js';
import { createStatsPage } from '../modules/stats-page.js';
import { createSettingsPage } from '../modules/settings-page.js';
import { createStylesPage } from '../modules/styles-page.js';
import { createPlanPage } from '../modules/plan-page.js';
import { createAchievementsPage } from '../modules/achievements-page.js';
import { createOnboardingPage } from '../modules/onboarding-page.js';
import { createWorkoutFlow } from '../modules/workout-flow.js';
import { createWorkoutsPage } from '../modules/workouts-page.js';
import { createDevPage } from '../modules/dev-page.js';
import { ModuleRegistry } from '../core/module-registry.js';

const appRoot = document.getElementById('app');

if (!appRoot) {
  throw new Error('Main: element "#app" not found');
}

const diagnostics = new Diagnostics();
const environment = new Environment({ diagnostics });
const events = new EventBus({ diagnostics });
const storage = new Storage({
  prefix: environment.storagePrefix,
  events,
  diagnostics
});
const confirmation = new ConfirmationService();

const moduleRegistry = new ModuleRegistry({ diagnostics, events });

const app = new App({
  environment,
  diagnostics,
  events,
  storage,
  confirmation
});

const toastHost = createToastHost();

// Баннер достижения — глобальный слушатель, живёт всё время приложения
events.on('achievement:unlocked', showAchievementBanner);

// Навигация из layout/modules. Больше не маскирует ошибки:
// если маршрут не зарегистрирован — выбрасывает (баг всплывёт сразу).
//
// Итерация 2: guard онбординга. Если онбординг не пройден — любой переход на
// маршрут, отличный от 'onboarding', редиректит на '#onboarding'. Исключение —
// сам переход на 'onboarding' (чтобы не зациклиться). Settings остаётся доступным,
// чтобы пользователь мог сменить тему/имя, но это не критично — онбординг короткий.
function navigate(routeId) {
  if (!app.onboardingService.isCompleted() && routeId !== 'onboarding') {
    router.navigate('onboarding');
    return;
  }
  router.navigate(routeId);
}

// WorkoutFlow — единый экземпляр контроллера модалки тренировки.
// Создаётся здесь (не в app.js), потому что зависит от onNavigate (closure),
// а onNavigate определён выше. Передаётся в home-page как onStartWorkout.
const workoutFlow = createWorkoutFlow({
  sessionService: app.sessionService,
  confirmation: app.confirmation,
  toastHost,
  onNavigate: navigate
});

const routes = [
  {
    id: 'home',
    title: 'Главная',
    icon: 'ph-house',
    create: () => createHomePage({
      gamificationService: app.gamificationService,
      settingsService: app.settingsService,
      planService: app.planService,
      sessionService: app.sessionService,
      storage: app.storage,
      events,
      confirmation: app.confirmation,
      onNavigate: navigate,
      onStartWorkout: () => workoutFlow.start(),
      toastHost
    })
  },
  {
    id: 'onboarding',
    title: 'Профиль',
    icon: 'ph-user-circle',
    hidden: true,
    create: () => createOnboardingPage({
      onboardingService: app.onboardingService,
      events,
      onNavigate: navigate,
      toastHost
    })
  },
  {
    id: 'plan',
    title: 'План',
    icon: 'ph-calendar-check',
    create: () => createPlanPage({
      planService: app.planService,
      exerciseService: app.exerciseService,
      events,
      diagnostics,
      confirmation: app.confirmation,
      toastHost
    })
  },
  {
    id: 'exercises',
    title: 'База упражнений',
    icon: 'ph-books',
    create: () => createExercisesPage({
      exerciseService: app.exerciseService,
      events,
      diagnostics,
      confirmation: app.confirmation,
      toastHost
    })
  },
  {
    id: 'workouts',
    title: 'Тренировки',
    icon: 'ph-dumbbell',
    create: () => createWorkoutsPage({
      workoutService: app.workoutService,
      exerciseService: app.exerciseService,
      planService: app.planService,
      events,
      diagnostics,
      confirmation: app.confirmation,
      toastHost
    })
  },
  {
    id: 'stats',
    title: 'Статистика',
    icon: 'ph-chart-line-up',
    create: () => createStatsPage({
      statsService: app.statsService,
      gamificationService: app.gamificationService,
      storage: app.storage,
      events,
      diagnostics,
      toastHost
    })
  },
  {
    id: 'achievements',
    title: 'Достижения',
    icon: 'ph-trophy',
    create: () => createAchievementsPage({
      gamificationService: app.gamificationService,
      events,
      toastHost
    })
  },
  {
    id: 'styles',
    title: 'Стили',
    icon: 'ph-palette',
    create: () => createStylesPage({
      themeService: app.themeService,
      settingsService: app.settingsService,
      gamificationService: app.gamificationService,
      events,
      toastHost
    })
  },
  {
    id: 'settings',
    title: 'Настройки',
    icon: 'ph-gear',
    create: () => createSettingsPage({
      settingsService: app.settingsService,
      themeService: app.themeService,
      onboardingService: app.onboardingService,
      dataService: app.dataService,
      environment,
      confirmation: app.confirmation,
      events,
      toastHost,
      onNavigate: navigate
    })
  }
];

// Маршрут панели разработчика — доступен ВСЕГДА (не только в DEV-контуре).
// Пользователь явно просил: пункт в сайдбаре всегда, чтобы проверять обновления,
// смотреть логи и баг-репорты на любом устройстве, включая PROD-сборку с телефона.
// Внутри dev-page.js деструктивные действия (удаление модулей, очистка кэша)
// в PROD-контуре дополнительно подтверждаются — но доступны.
routes.push({
  id: 'dev',
  title: 'Разработчику',
  icon: 'ph-wrench',
  // hidden: не показываем в основной навигации сайдбара (там он дублировал бы
  // раздел «Ещё»). Маршрут доступен через явную кнопку в layout.js (секция «Ещё»).
  hidden: true,
  create: () => createDevPage({
    environment,
    diagnostics,
    events,
    bugReportService: app.bugReportService,
    moduleRegistry,
    toastHost
  })
});

const layout = createLayout({
  routes,
  events,
  settingsService: app.settingsService,
  themeService: app.themeService,
  gamificationService: app.gamificationService,
  bugReportService: app.bugReportService,
  toastHost,
  onNavigate: navigate,
  onNotify: (msg) => {
    showToast(toastHost, msg);
  }
});

const router = new Router({
  container: layout.pageContainer,
  events
});

for (const route of routes) {
  router.register(route);
}

appRoot.append(layout.element, toastHost);

async function bootstrap() {
  try {
    await app.start();
    // Итерация 2: если онбординг не пройден — стартуем с экрана онбординга.
    const fallback = app.onboardingService.isCompleted() ? 'home' : 'onboarding';
    router.start({ fallback });
    // Панель разработчика теперь реализована как отдельный маршрут 'dev'
    // (modules/dev-page.js), доступный из сайдбара. Плавающая плашка больше
    // не монтируется, чтобы не дублировать интерфейс.
  } catch (err) {
    diagnostics.error('main', 'Bootstrap failed', { error: err?.message ?? String(err) });
    showToast(toastHost, 'Не удалось запустить приложение. См. консоль.', { variant: 'error' });
  }
}

bootstrap();

// Корректная выгрузка при pagehide (мобильные браузеры, HMR).
window.addEventListener('pagehide', () => {
  try {
    workoutFlow?.destroy?.();
    layout.destroy?.();
    router.stop();
    app.destroy?.();
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[FE] cleanup failed:', err);
  }
}, { once: true });
