// app/hot-swap.js
// Клиент горячей подмены модулей (только Dev).
//
// Как работает:
// 1. dev-server.py следит за файлами; при изменении шлёт SSE-событие
//    "swap" с { module: 'exercises', url: '/src/modules/exercises-page.js?v=169...' }.
// 2. Клиент сохраняет сериализуемое состояние модуля (getState()), если
//    модуль его предоставляет, в sessionStorage под ключом fe_swap_<id>.
// 3. ModuleHost.hotSwap(): destroy старого → свежий import(url) → init.
// 4. Новый экземпляр восстанавливается из setState(state) в init? — нет:
//    фабрика создаётся с ctx, и восстановление делаем здесь: после
//    hotSwap вызываем instance.setState?.(saved) и перерисовываем экран.
//
// Контракт модуля для переноса состояния (необязательный):
//   getState(): any            — сериализуемое состояние (позиция скролла,
//                                открытая вкладка, черновик формы и т.п.)
//   setState(state): void      — восстановление (вызывается до re-render)
// Если модуль не определяет getState/setState — перезапускается с нуля
// (для Dev это норма).

const SWAP_KEY = (id) => `fe_swap_${id}`;

export function startHotSwap({ moduleHost, diagnostics, onSwapped } = {}) {
  if (!moduleHost) throw new Error('hot-swap: moduleHost is required');
  diagnostics?.info('hot-swap', 'SSE-подключение…');

  const es = new EventSource('/__dev/events');
  let swapSeq = 0;

  es.onopen = () => {
    diagnostics?.info('hot-swap', 'SSE подключён');
  };

  es.addEventListener('swap', (e) => {
    let payload;
    try {
      payload = JSON.parse(e.data);
    } catch {
      diagnostics?.warn('hot-swap', `bad SSE payload: ${e.data}`);
      return;
    }
    const { module: id, url } = payload || {};
    if (!id || !url) return;
    swapSeq++;
    diagnostics?.info('hot-swap', `перезагрузка модуля "${id}"…`);

    // Состояние старого экземпляра → sessionStorage.
    const oldInstance = moduleHost.instances()[id];
    let saved = null;
    if (oldInstance && typeof oldInstance.getState === 'function') {
      try {
        saved = oldInstance.getState();
        sessionStorage.setItem(SWAP_KEY(id), JSON.stringify(saved));
      } catch {
        /* состояние не сериализуемо — перезапуск с нуля */
      }
    }

    moduleHost
      .hotSwap(id, url)
      .then((fresh) => {
        if (!fresh) return;
        // Восстановление состояния нового экземпляра.
        if (saved != null && typeof fresh.setState === 'function') {
          try {
            fresh.setState(saved);
          } catch (err) {
            diagnostics?.warn('hot-swap', `setState("${id}") threw`, {
              error: err?.message ?? String(err)
            });
          }
        }
        sessionStorage.removeItem(SWAP_KEY(id));
        onSwapped?.(id, swapSeq);
        notifyDev(`↻ ${id} обновлён`, diagnostics);
      })
      .catch((err) => {
        diagnostics?.error('hot-swap', `swap "${id}" failed`, {
          error: err?.message ?? String(err)
        });
      });
  });

  es.onerror = () => {
    // dev-server перезапущен/остановлен: браузер сам переподключится,
    // ничего не делаем (EventSource имеет встроенный retry).
  };

  return () => es.close();
}

function notifyDev(text, diagnostics) {
  let badge = document.getElementById('feSwapToast');
  if (!badge) {
    badge = document.createElement('div');
    badge.id = 'feSwapToast';
    badge.style.cssText = [
      'position:fixed', 'right:12px', 'bottom:12px', 'z-index:999997',
      'padding:8px 14px', 'border-radius:999px', 'background:rgba(124,58,237,.92)',
      'color:#fff', 'font-family:system-ui,sans-serif', 'font-size:.78rem',
      'font-weight:600', 'box-shadow:0 6px 20px rgba(0,0,0,.4)',
      'transition:opacity .4s ease', 'opacity:0'
    ].join(';');
    document.body.append(badge);
  }
  badge.textContent = text;
  badge.style.opacity = '1';
  clearTimeout(badge._t);
  badge._t = setTimeout(() => { badge.style.opacity = '0'; }, 1800);
}
