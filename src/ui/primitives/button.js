// ui/primitives/button.js
// Единая factory-кнопка. Заменяет собой и ui/button.js (class Button), который
// использовался в 3 страницах (data/nutrition/workouts) и имел другой API.
//
// Контракт:
// - label: текст кнопки
// - variant: 'primary' | 'secondary' | 'ghost' | 'danger' | 'success'
// - type: 'button' | 'submit' | 'reset'
// - icon: имя Phosphor (например 'ph-trash'), рендерится слева от label
// - iconRight: иконка справа
// - disabled, title (tooltip), ariaLabel
// - onClick
//
// Возвращает HTMLButtonElement. Слушатель click снимается автоматически при
// удалении элемента из DOM (нет отдельных подписок на window/document).

const VARIANTS = new Set(['primary', 'secondary', 'ghost', 'danger', 'success']);

export function createButton({
  label = '',
  variant = 'secondary',
  type = 'button',
  icon = null,
  iconRight = null,
  disabled = false,
  title = null,
  ariaLabel = null,
  onClick = null
} = {}) {
  const button = document.createElement('button');

  button.type = type;
  button.className = `btn btn--${VARIANTS.has(variant) ? variant : 'secondary'}`;
  button.disabled = Boolean(disabled);
  if (title) button.title = title;
  if (ariaLabel) button.setAttribute('aria-label', ariaLabel);

  if (icon) {
    const iconEl = document.createElement('i');
    iconEl.className = `ph ${icon}`;
    iconEl.setAttribute('aria-hidden', 'true');
    button.append(iconEl);
  }

  if (label) {
    const span = document.createElement('span');
    span.textContent = label;
    button.append(span);
  }

  if (iconRight) {
    const iconEl = document.createElement('i');
    iconEl.className = `ph ${iconRight}`;
    iconEl.setAttribute('aria-hidden', 'true');
    button.append(iconEl);
  }

  if (typeof onClick === 'function') {
    button.addEventListener('click', onClick);
  }

  return button;
}

/**
 * Обновить состояние disabled на существующей кнопке.
 */
export function setButtonDisabled(button, disabled) {
  if (button instanceof HTMLButtonElement) {
    button.disabled = Boolean(disabled);
  }
}
