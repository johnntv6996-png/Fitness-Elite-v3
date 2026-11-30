// ui/primitives/form.js
// Дополнительные примитивы форм, которых не хватало в v3.
// Раньше модули строили <select>, <label>+<input>, карточки и формы вручную
// через document.createElement + inline-стили — это дублировалось в 4 страницах.

/**
 * Создать <select> с options.
 * @param {{value:string, label:string, disabled?:boolean}[]} options
 */
export function createSelect({
  options = [],
  value = '',
  name = null,
  id = null,
  label = null,
  required = false,
  disabled = false,
  placeholder = null,
  onChange = null
} = {}) {
  const select = document.createElement('select');
  select.className = 'input input--select';
  if (name) select.name = name;
  if (id) select.id = id;
  if (required) select.required = true;
  if (disabled) select.disabled = true;

  if (placeholder) {
    const ph = document.createElement('option');
    ph.value = '';
    ph.textContent = placeholder;
    ph.disabled = true;
    if (!value) ph.selected = true;
    select.append(ph);
  }

  for (const opt of options) {
    const el = document.createElement('option');
    el.value = opt.value;
    el.textContent = opt.label;
    if (opt.disabled) el.disabled = true;
    if (String(opt.value) === String(value)) el.selected = true;
    select.append(el);
  }

  if (typeof onChange === 'function') {
    select.addEventListener('change', () => onChange(select.value));
  }

  if (!label) return select;

  const wrap = document.createElement('label');
  wrap.className = 'field';
  const labelEl = document.createElement('span');
  labelEl.className = 'field-label';
  labelEl.textContent = label;
  wrap.append(labelEl, select);
  return wrap;
}

/**
 * Обёрнуть произвольный input-элемент в .field с подписью.
 * Используется когда input уже создан отдельно (например, через createInput без label).
 */
export function createField(label, control, { hint = null, id = null } = {}) {
  const wrap = document.createElement('label');
  wrap.className = 'field';

  const labelEl = document.createElement('span');
  labelEl.className = 'field-label';
  labelEl.textContent = label;
  if (id) labelEl.setAttribute('for', id);

  wrap.append(labelEl, control);

  if (hint) {
    const hintEl = document.createElement('span');
    hintEl.className = 'field-hint';
    hintEl.textContent = hint;
    wrap.append(hintEl);
  }

  return wrap;
}

/**
 * Создать <form> с набором children и обработкой submit.
 * @param {HTMLElement[]} children
 * @param {(formData: Record<string,string>) => void} onSubmit
 */
export function createForm({
  children = [],
  onSubmit = null,
  submitLabel = 'Сохранить',
  cancelLabel = null,
  onCancel = null
} = {}) {
  const form = document.createElement('form');
  form.className = 'form';

  for (const child of children) {
    if (child) form.append(child);
  }

  const actions = document.createElement('div');
  actions.className = 'form-actions';

  if (cancelLabel && typeof onCancel === 'function') {
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn btn--ghost';
    cancelBtn.textContent = cancelLabel;
    cancelBtn.addEventListener('click', onCancel);
    actions.append(cancelBtn);
  }

  const submitBtn = document.createElement('button');
  submitBtn.type = 'submit';
  submitBtn.className = 'btn btn--primary';
  submitBtn.textContent = submitLabel;
  actions.append(submitBtn);

  form.append(actions);

  if (typeof onSubmit === 'function') {
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const fd = new FormData(form);
      const data = {};
      for (const [key, value] of fd.entries()) {
        data[key] = String(value);
      }
      onSubmit(data);
    });
  }

  return form;
}
