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

const VERSION = '{{VERSION}}';
const CACHE_NAME = `fe-v3-${VERSION}`;

// Заполняется build.py: ["/index.html", "/src/app/main.js", ...]
const PRECACHE_MANIFEST = {{PRECACHE}};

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
