// ui/primitives/input.js
// Расширение vs v3:
// - Поддержка label, name, required, min/max/step, autocomplete, id (для <label for>).
// - onInput получает value; onChange — на change (для select-like input[type=date]).
// - Возвращает либо <input>, либо обёртку с label + <input> (если передан label).

export function createInput({
  value = '',
  placeholder = '',
  type = 'text',
  name = null,
  id = null,
  label = null,
  required = false,
  disabled = false,
  min = null,
  max = null,
  step = null,
  autocomplete = null,
  onInput = null,
  onChange = null
} = {}) {
  const input = document.createElement('input');
  input.className = 'input';
  input.type = type;
  input.value = value;
  if (placeholder) input.placeholder = placeholder;
  if (name) input.name = name;
  if (id) input.id = id;
  if (required) input.required = true;
  if (disabled) input.disabled = true;
  if (min !== null && min !== undefined) input.min = min;
  if (max !== null && max !== undefined) input.max = max;
  if (step !== null && step !== undefined) input.step = step;
  if (autocomplete) input.autocomplete = autocomplete;

  if (typeof onInput === 'function') {
    input.addEventListener('input', () => onInput(input.value));
  }
  if (typeof onChange === 'function') {
    input.addEventListener('change', () => onChange(input.value));
  }

  if (!label) return input;

  const wrap = document.createElement('label');
  wrap.className = 'field';
  const labelEl = document.createElement('span');
  labelEl.className = 'field-label';
  labelEl.textContent = label;
  if (id) labelEl.setAttribute('for', id);
  wrap.append(labelEl, input);
  return wrap;
}

/**
 * Создать <textarea> с тем же контрактом.
 */
export function createTextarea({
  value = '',
  placeholder = '',
  name = null,
  id = null,
  label = null,
  required = false,
  rows = 3,
  onInput = null
} = {}) {
  const ta = document.createElement('textarea');
  ta.className = 'input input--textarea';
  ta.rows = rows;
  ta.value = value;
  if (placeholder) ta.placeholder = placeholder;
  if (name) ta.name = name;
  if (id) ta.id = id;
  if (required) ta.required = true;

  if (typeof onInput === 'function') {
    ta.addEventListener('input', () => onInput(ta.value));
  }

  if (!label) return ta;

  const wrap = document.createElement('label');
  wrap.className = 'field';
  const labelEl = document.createElement('span');
  labelEl.className = 'field-label';
  labelEl.textContent = label;
  wrap.append(labelEl, ta);
  return wrap;
}
