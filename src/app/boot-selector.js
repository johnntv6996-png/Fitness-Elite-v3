// app/boot-selector.js
// Универсальный вход index.html: работает и по http(s), и по file://,
// и по content:// (Android: открытие HTML из файлового менеджера / Acode).
//
// Зачем: ES-модули <script type="module"> браузеры блокируют на file:// и
// content:// (opaque origin). Раньше v2.1 решал это лоадером на 190 КБ
// (fetch → переписывание import → blob:). В v3 то же сделано проще:
//
//   http(s)  → ничего не делаем: статический <script type="module">
//              (main.js) грузится сам, PWA/SW/hot-swap работают как раньше.
//   file://  → ставим storage-шим и грузим офлайн-бандл: тот же код,
//              собранный esbuild в IIFE (src/app/offline-bundle.js),
//              стили — из src/app/offline-styles.js (CSS+шрифты в base64).
//   content:// (и любой другой протокол с opaque origin) → как file://.
//
// Это ОБЫЧНЫЙ скрипт (не module): он обязан выполняться на file://,
// где модули блокируются. Поэтому — без import, ES5-синтаксис.

(function () {
  'use strict';

  var proto = location.protocol;
  var isHttp = proto === 'http:' || proto === 'https:';
  if (isHttp) return; // обычный путь: main.js подключён как ES-модуль

  // ---------- file:// / content:// ----------
  var boot = document.getElementById('boot');
  var sub = boot && boot.querySelector('.boot-sub');

  function setStatus(text) {
    if (sub) sub.textContent = text;
  }

  // ---------- 1. storage-шим для opaque origin ----------
  // На Android открытие файла из файлового менеджера даёт origin null:
  // window.localStorage кидает SecurityError при ЛЮБОМ обращении, даже
  // typeof localStorage. До Android-WebView не дотянуться — ставим
  // in-memory хранилище с тем же интерфейсом. Минус честно документируем:
  // данные живут до перезакрытия страницы. На file:// в десктопном Chrome
  // localStorage работает — шим не нужен и не ставится.
  try {
    var probe = window.localStorage; // бросает на opaque origin
    probe.getItem('__fe_probe__');
  } catch (e) {
    var mem = {};
    window.localStorage = {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null; },
      setItem: function (k, v) { mem[k] = String(v); },
      removeItem: function (k) { delete mem[k]; },
      clear: function () { mem = {}; },
      key: function (i) { return Object.keys(mem)[i] || null; },
      get length() { return Object.keys(mem).length; }
    };
    if (sub) sub.textContent = 'временное хранилище (origin null)';
  }

  // ---------- 2. стили офлайн-копии ----------
  // offline-styles.js — обычный скрипт, определяет window.__FE_OFFLINE_CSS
  // (весь CSS тем + шрифты/иконки в base64). Вставляем <style> ДО запуска
  // бандла, чтобы не было мигания неоформленного контента.
  function loadScript(src, cb) {
    var s = document.createElement('script');
    s.src = src;
    // ВАЖНО: оборачиваем, а не s.onload = cb — onload получает Event
    // первым аргументом, и cb принял бы его за ошибку (err = Event).
    s.onload = function () { cb(null); };
    s.onerror = function () { cb(new Error('не загрузился: ' + src)); };
    document.head.appendChild(s);
  }

  setStatus('локальный режим…');

  loadScript('src/app/offline-styles.js', function (errCss) {
    if (errCss) { fail(errCss); return; }
    try {
      var css = window.__FE_OFFLINE_CSS || '';
      var style = document.createElement('style');
      style.setAttribute('data-fe-offline', 'css');
      style.textContent = css;
      document.head.appendChild(style);
    } catch (e) { fail(e); return; }

    setStatus('запуск…');
    loadScript('src/app/offline-bundle.js', function (errJs) {
      if (errJs) { fail(errJs); return; }
      // Бандл — IIFE, запускается сам и прячет #boot (main.js делает это).
      // Если через 6 секунд splash всё ещё на экране — показываем ошибку.
      setTimeout(function () {
        var b = document.getElementById('boot');
        if (b && !b.classList.contains('done')) {
          fail(new Error('приложение не запустилось за 6 с (splash не скрылся)'));
        }
      }, 6000);
    });
  });

  function fail(err) {
    console.error('[FE offline]', err);
    var b = document.getElementById('boot');
    if (!b) return;
    b.innerHTML = '';
    b.style.cssText += ';text-align:center;padding:24px';
    var t = document.createElement('div');
    t.style.cssText = 'font-size:1rem;font-weight:700;color:#ef4444;margin-bottom:10px';
    t.textContent = 'Не удалось запустить локальную копию';
    var d = document.createElement('div');
    d.style.cssText = 'font-size:.85rem;color:#a0a0b0;line-height:1.6;max-width:520px;margin:0 auto';
    d.textContent = (err && err.message ? err.message : String(err)) +
      '. Проверьте, что папка распакована целиком (рядом должны быть src/app/offline-bundle.js и offline-styles.js).';
    b.append(t, d);
  }
})();
