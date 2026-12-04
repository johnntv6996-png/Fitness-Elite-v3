// app/updates.js
// Обновления в Prod (и в Dev — по Ctrl+U, для отладки самого механизма).
//
// Принцип: приложение НЕ обновляет себя посреди сессии. При запуске оно
// сверяет version.json (SHA-256 каждого файла — идея active/v2.1, она
// правильная) с версией в Service Worker, и если SW уже скачал новый
// релиз — показывает баннер «Доступно обновление → Обновить» (перезагрузка).
//
// Порядок в Prod:
//   1. main.js регистрирует sw.js. SW при activate чистит старый кэш,
//      при fetch просто отдаёт кэш (network-first только для version.json).
//      Скачивание нового релиза делает ОС браузера при обходе SW:
//      navigate-запросы идут мимо SW? — нет: SW перехватывает и их.
//      Поэтому стратегия: SW хранит precache манифест с хэшами; при
//      обнаружении нового version.json качает всё в фон и по готовности
//      postMessage('update-ready') → баннер.
//   2. Пользователь жмёт «Обновить» → location.reload() → SW активирует
//      новый кэш → приложение запускается из новых файлов.
//
// В Dev sw.js не регистрируется вообще (горячая подмена вместо него).

export function setupUpdates({ diagnostics, isDev } = {}) {
  // SW недоступен: file://, отсутствие поддержки, приватный режим.
  if (!('serviceWorker' in navigator)) {
    diagnostics?.debug('updates', 'Service Worker не поддерживается — офлайн-режим недоступен');
    return;
  }
  if (location.protocol === 'file:') {
    diagnostics?.debug('updates', 'file:// — SW не регистрируется');
    return;
  }
  if (isDev) {
    diagnostics?.info('updates', 'Dev: SW не регистрируется (hot-swap вместо него)');
    return;
  }

  navigator.serviceWorker
    .register('/sw.js')
    .then((reg) => {
      diagnostics?.info('updates', 'Service Worker зарегистрирован', { scope: reg.scope });

      // Новый SW уже скачал релиз и ждёт (skipWaiting не звал) — баннер.
      if (reg.waiting) {
        showUpdateBanner({ version: readWaitingVersion(), diagnostics });
        return;
      }

      reg.addEventListener('updatefound', () => {
        const sw = reg.installing;
        if (!sw) return;
        sw.addEventListener('statechange', () => {
          if (sw.state === 'installed' && navigator.serviceWorker.controller) {
            // Новый релиз скачан в фон — предложить перезагрузку.
            showUpdateBanner({ version: null, diagnostics });
          }
        });
      });
    })
    .catch((err) => {
      diagnostics?.warn('updates', 'SW-регистрация не удалась', {
        error: err?.message ?? String(err)
      });
    });

  // Сообщения от SW (например, «update-ready» с версией).
  navigator.serviceWorker.addEventListener('message', (e) => {
    const data = e.data || {};
    if (data.type === 'update-ready') {
      showUpdateBanner({ version: data.version ?? null, diagnostics });
    }
  });
}

function readWaitingVersion() {
  return null; // версия приходит сообщением update-ready
}

/**
 * Баннер «доступно обновление». Кнопка «Обновить» шлёт SW skipWaiting
 * и перезагружает страницу; «Позже» просто прячет баннер до следующего
 * запуска (новый SW ждёт и включится при следующем заходе).
 */
export function showUpdateBanner({ version, diagnostics } = {}) {
  let banner = document.getElementById('updateBanner');
  if (banner) return; // уже показан

  banner = document.createElement('div');
  banner.id = 'updateBanner';
  banner.innerHTML = '';

  const text = document.createElement('div');
  text.className = 'ub-text';
  const title = document.createElement('div');
  title.className = 'ub-title';
  title.textContent = 'Доступно обновление';
  const sub = document.createElement('div');
  sub.className = 'ub-sub';
  sub.textContent = version ? `Версия ${version} уже скачана — обновить сейчас?`
    : 'Новая версия уже скачана — обновить сейчас?';
  text.append(title, sub);

  const applyBtn = document.createElement('button');
  applyBtn.textContent = 'Обновить';
  applyBtn.onclick = async () => {
    banner.remove();
    // Слушатель controllerchange вешаем ДО postMessage — иначе reload
    // может произойти до активации нового SW (race).
    let reloaded = false;
    const onControllerChange = () => {
      reloaded = true;
      location.reload();
    };
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange, { once: true });
    const reg = await navigator.serviceWorker.getRegistration();
    if (reg?.waiting) {
      reg.waiting.postMessage({ type: 'skip-waiting' });
      // Страховка от потерянного controllerchange — проверяем сами.
      setTimeout(() => {
        if (!reloaded) {
          navigator.serviceWorker.getRegistration().then((r2) => {
            // Новый SW уже active? Тогда перезагружаемся смело.
            if (r2?.active && navigator.serviceWorker.controller !== r2.active) {
              // active сменился, но controllerchange не пришёл — reload.
              location.reload();
            } else if (!reloaded) {
              // Последняя попытка: контроллер мог обновиться молча.
              location.reload();
            }
          });
        }
      }, 2000);
    } else {
      location.reload();
    }
  };

  const laterBtn = document.createElement('button');
  laterBtn.textContent = 'Позже';
  laterBtn.className = 'ub-later';
  laterBtn.style.cssText = 'padding:8px 14px;border-radius:9px;border:1px solid rgba(212,175,55,.5);background:transparent;color:#a0a0b0;font-size:.8rem;cursor:pointer';
  laterBtn.onclick = () => banner.remove();

  banner.append(text, applyBtn, laterBtn);
  document.body.append(banner);
  requestAnimationFrame(() => banner.classList.add('show'));
  diagnostics?.info('updates', 'Показан баннер обновления');
}
