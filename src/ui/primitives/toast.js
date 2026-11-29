// ui/primitives/toast.js
// Рефакторинг vs v3:
// - Лимит одновременных toast'ов (по умолчанию 4) — нельзя заспамить.
// - Варианты: 'info' | 'success' | 'warning' | 'error' (вместо одного isError).
// - Опциональная action-кнопка (label + onClick).
// - destroy(): очищает стек (для выгрузки страницы).

const MAX_TOASTS = 4;
const DEFAULT_DURATION = 3000;
const FADE_DURATION = 300;

export function createToastHost() {
  const host = document.createElement('div');
  host.className = 'toast-stack';
  host.setAttribute('role', 'status');
  host.setAttribute('aria-live', 'polite');
  return host;
}

export function showToast(host, message, options = {}) {
  if (!host) return null;

  // Совместимость со старым API: showToast(host, msg, isError)
  const opts = typeof options === 'boolean'
    ? { variant: options ? 'error' : 'info' }
    : options;

  const {
    variant = 'info',
    duration = DEFAULT_DURATION,
    actionLabel = null,
    onAction = null
  } = opts;

  enforceLimit(host, MAX_TOASTS);

  const toast = document.createElement('div');
  toast.className = `toast toast--${variant}`;
  toast.setAttribute('role', 'alert');

  const text = document.createElement('span');
  text.className = 'toast-text';
  text.textContent = String(message ?? '');
  toast.append(text);

  let actionTimer = null;

  if (actionLabel && typeof onAction === 'function') {
    const actionBtn = document.createElement('button');
    actionBtn.type = 'button';
    actionBtn.className = 'toast-action';
    actionBtn.textContent = actionLabel;
    actionBtn.addEventListener('click', () => {
      if (actionTimer) clearTimeout(actionTimer);
      remove(toast);
      try { onAction(); } catch { /* ignore */ }
    });
    toast.append(actionBtn);
  }

  host.append(toast);
  requestAnimationFrame(() => toast.classList.add('is-visible'));

  actionTimer = setTimeout(() => remove(toast), Math.max(500, duration));

  return toast;
}

function remove(toast) {
  if (!toast || !toast.parentNode) return;
  toast.classList.remove('is-visible');
  setTimeout(() => toast.remove(), FADE_DURATION);
}

function enforceLimit(host, max) {
  const toasts = host.querySelectorAll('.toast');
  const overflow = toasts.length - max + 1;
  if (overflow <= 0) return;
  for (let i = 0; i < overflow; i++) {
    remove(toasts[i]);
  }
}

export function destroyToastHost(host) {
  if (!host) return;
  const toasts = host.querySelectorAll('.toast');
  for (const t of toasts) t.remove();
}
