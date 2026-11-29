// ui/primitives/modal.js
// Рефакторинг vs v3:
// - role="dialog" + aria-modal="true" + aria-labelledby (a11y).
// - Focus trap: фокус не уходит из модалки (Tab/Shift+Tab цикличны).
// - Закрытие по Escape.
// - Восстановление ранее сфокусированного элемента после закрытия.
// - actions: массив кнопок в футере (вместо одной «Закрыть»).
// - destroy() снимает все слушатели и удаляет элемент из DOM.

let openModalsCount = 0;

export function createModal({
  title = '',
  content = null,
  actions = null,
  onClose = null,
  closeOnOverlay = true,
  closeOnEscape = true
} = {}) {
  const previouslyFocused = document.activeElement;

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');

  const modal = document.createElement('div');
  modal.className = 'modal';
  modal.tabIndex = -1;

  const titleId = `modal-title-${Date.now()}`;
  const titleElement = document.createElement('h2');
  titleElement.id = titleId;
  titleElement.className = 'modal-title';
  titleElement.textContent = title;
  overlay.setAttribute('aria-labelledby', titleId);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'modal-close';
  closeBtn.setAttribute('aria-label', 'Закрыть');
  const closeIcon = document.createElement('i');
  closeIcon.className = 'ph ph-x';
  closeBtn.append(closeIcon);

  let closed = false;

  const close = () => {
    if (closed) return;
    closed = true;

    overlay.remove();
    openModalsCount = Math.max(0, openModalsCount - 1);
    if (openModalsCount === 0) {
      document.body.classList.remove('has-modal');
      document.removeEventListener('keydown', handleKeydown);
    }

    if (typeof onClose === 'function') onClose();

    if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
      previouslyFocused.focus();
    }
  };

  const handleKeydown = (event) => {
    if (closeOnEscape && event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    if (event.key === 'Tab') {
      trapFocus(event, modal);
    }
  };

  closeBtn.addEventListener('click', close);

  if (closeOnOverlay) {
    // Закрываем по клику на подложку ТОЛЬКО если и нажатие, и отпускание
    // кнопки мыши произошли на самом overlay (а не внутри контента модалки).
    // Иначе выделение текста мышью, закончившееся на подложке, закрывало бы
    // модалку — это и происходило.
    let mouseDownOnOverlay = false;
    overlay.addEventListener('mousedown', (event) => {
      mouseDownOnOverlay = (event.target === overlay);
    });
    overlay.addEventListener('mouseup', (event) => {
      if (mouseDownOnOverlay && event.target === overlay) {
        close();
      }
      mouseDownOnOverlay = false;
    });
  }

  modal.append(titleElement, closeBtn);

  if (content) {
    const body = document.createElement('div');
    body.className = 'modal-body';
    if (Array.isArray(content)) {
      body.append(...content.filter(Boolean));
    } else {
      body.append(content);
    }
    modal.append(body);
  }

  if (actions && (Array.isArray(actions) ? actions.length > 0 : true)) {
    const footer = document.createElement('div');
    footer.className = 'modal-actions';
    if (Array.isArray(actions)) {
      footer.append(...actions.filter(Boolean));
    } else {
      footer.append(actions);
    }
    modal.append(footer);
  }

  overlay.append(modal);

  document.body.append(overlay);
  document.body.classList.add('has-modal');
  openModalsCount += 1;
  document.addEventListener('keydown', handleKeydown);

  // Перенос фокуса в модалку
  requestAnimationFrame(() => modal.focus());

  return {
    element: overlay,
    modal,
    close,
    destroy: close
  };
}

/**
 * Focus trap: Tab/Shift+Tab циклически перебирает фокусируемые элементы внутри modal.
 */
function trapFocus(event, container) {
  const focusable = container.querySelectorAll(
    'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
  );
  if (focusable.length === 0) {
    event.preventDefault();
    container.focus();
    return;
  }

  const first = focusable[0];
  const last = focusable[focusable.length - 1];

  if (event.shiftKey) {
    if (document.activeElement === first || document.activeElement === container) {
      event.preventDefault();
      last.focus();
    }
  } else {
    if (document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }
}
