// sw.js — Service Worker для Fitness Elite v3 (Prod).
//
// Стратегия (обсуждена при проектировании v3):
//   1. Precache: при установке SW скачивает ВСЕ файлы приложения из
//      PRECACHE_MANIFEST (генерируется build.py: путь + sha256). После
//      этого приложение полностью офлайн.
//   2. Fetch: cache-first для всего своего (мгновенный старт),
//      network-first для version.json (свежая проверка обновлений).
//   3. Обновление релиза — штатный механизм браузера: при заходе на
//      страницу браузер перечитывает sw.js; новый билд меняет VERSION и
//      PRECACHE (файл другой по байтам) → браузер ставит новый SW →
//      тот скачивает свой precache в кэш fe-v3-<NEW> и ждёт (без
//      skipWaiting) → страница ловит updatefound и показывает баннер
//      «Обновить» → skipWaiting → activate: старые кэши снесены,
//      reload → приложение целиком из новой версии.
//      Никаких обновлений посреди сессии: пользователь всегда на
//      целостной версии (это осознанное решение против hot-swap в Prod).
//
// Кэш зовётся fe-v3-<version>: атомарный релиз + автоочистка старых.

const VERSION = '3.0.0';
const CACHE_NAME = `fe-v3-${VERSION}`;

// Заполняется build.py: ["/index.html", "/src/app/main.js", ...]
const PRECACHE_MANIFEST = [
  "/favicon.ico",
  "/favicon.png",
  "/icons/favicon.png",
  "/icons/icon-180.png",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
  "/index.html",
  "/manifest.webmanifest",
  "/src/app/boot-selector.js",
  "/src/app/env.js",
  "/src/app/hot-swap.js",
  "/src/app/layout.js",
  "/src/app/main.js",
  "/src/app/module-actions.js",
  "/src/app/module-host.js",
  "/src/app/router.js",
  "/src/app/updates.js",
  "/src/assets/fonts/Inter_18pt-Bold.ttf",
  "/src/assets/fonts/Inter_18pt-Light.ttf",
  "/src/assets/fonts/Inter_18pt-Medium.ttf",
  "/src/assets/fonts/Inter_18pt-Regular.ttf",
  "/src/assets/fonts/Inter_18pt-SemiBold.ttf",
  "/src/assets/fonts/JetBrainsMono-Bold.ttf",
  "/src/assets/fonts/JetBrainsMono-Medium.ttf",
  "/src/assets/fonts/PlayfairDisplay-Black.ttf",
  "/src/assets/fonts/PlayfairDisplay-Bold.ttf",
  "/src/assets/fonts/PlayfairDisplay-Regular.ttf",
  "/src/assets/fonts/fonts.css",
  "/src/assets/icons/Phosphor-Fill.woff2",
  "/src/assets/icons/Phosphor.woff2",
  "/src/assets/icons/phosphor-fill.css",
  "/src/assets/icons/phosphor-regular.css",
  "/src/core/actions.js",
  "/src/core/diagnostics.js",
  "/src/core/event-bus.js",
  "/src/core/media.js",
  "/src/core/storage.js",
  "/src/core/utils.js",
  "/src/modules/achievements-page.js",
  "/src/modules/anatomy-page.js",
  "/src/modules/exercises-page.js",
  "/src/modules/measurements-page.js",
  "/src/modules/nutrition-page.js",
  "/src/modules/plan-page.js",
  "/src/modules/settings-page.js",
  "/src/modules/stats-page.js",
  "/src/modules/styles-page.js",
  "/src/modules/survey-page.js",
  "/src/modules/welcome-page.js",
  "/src/modules/workout-flow.js",
  "/src/modules/workout-page.js",
  "/src/services/bug-report-service.js",
  "/src/services/data-service.js",
  "/src/services/profile-service.js",
  "/src/services/theme-service.js",
  "/src/styles/base.css",
  "/src/styles/components.css",
  "/src/styles/themes/cyber.css",
  "/src/styles/themes/default.css",
  "/src/styles/themes/glass.css",
  "/src/styles/themes/light-classic.css",
  "/src/styles/themes/material.css",
  "/src/styles/themes/minimal.css",
  "/src/styles/themes/neon.css",
  "/src/styles/tokens.css",
  "/src/ui/bug-report-modal.js",
  "/src/ui/primitives/achievement-banner.js",
  "/src/ui/primitives/notify.js",
  "/src/ui/profile-modal.js"
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // НЕ cache.addAll: он ходит через HTTP-кэш браузера и может забрать
    // СТАРЫЙ файл (эвристика кэширования) — релиз «обновится» старым кодом.
    // cache: 'reload' заставляет идти на сервер мимо HTTP-кэша.
    // Любой сбой → install failed → релиз не активируется частично.
    await Promise.all(PRECACHE_MANIFEST.map(async (url) => {
      const resp = await fetch(new Request(url, { cache: 'reload' }));
      if (!resp.ok) throw new Error(`precache ${url}: ${resp.status}`);
      await cache.put(url, resp);
    }));
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // Снести кэши всех прошлых версий.
    const keys = await caches.keys();
    await Promise.all(
      keys.filter((k) => k.startsWith('fe-v3-') && k !== CACHE_NAME)
        .map((k) => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'skip-waiting') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== location.origin) return;   // чужие домены не трогаем
  if (event.request.method !== 'GET') return;

  // version.json — всегда из сети (актуальная проверка обновлений).
  if (url.pathname.endsWith('/version.json')) {
    event.respondWith(
      fetch(event.request).catch(() =>
        caches.match(event.request).then((m) => m || new Response(
          JSON.stringify({ version: VERSION, stale: true }),
          { headers: { 'Content-Type': 'application/json' } }
        ))
      )
    );
    return;
  }

  // Навигация (адресная строка / reload / ссылка) → index.html из кэша.
  // Без этого офлайн-переход на «/» не находил бы /index.html в кэше.
  if (event.request.mode === 'navigate') {
    event.respondWith(
      caches.match('/index.html').then(
        (m) => m || fetch(event.request).catch(() =>
          new Response('offline', { status: 503, statusText: 'offline' }))
      )
    );
    return;
  }

  // Всё своё — cache-first (мгновенный старт, полный офлайн).
  event.respondWith((async () => {
    const cached = await caches.match(event.request, { ignoreSearch: true });
    if (cached) return cached;

    try {
      const fresh = await fetch(event.request);
      return fresh;
    } catch {
      return new Response('offline', { status: 503, statusText: 'offline' });
    }
  })());
});
