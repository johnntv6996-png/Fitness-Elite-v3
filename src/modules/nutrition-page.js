// modules/nutrition-page.js
// Рефакторинг vs v3:
// - factory вместо class, destroy() снимает подписки (старая утечка в mount).
// - Button → createButton, window.confirm → confirmation.confirm.
// - createInput/createSelect/createField/createForm вместо ручных полей.
// - todayStr() вместо toISOString().slice(0,10) (UTC-баг).
// - toast для ошибок (раньше тихо логировалось).
// - Группировка дневника по mealType через getDailyByMeal.
//
// Итерация 3: управление продуктами.
// - В список продуктов добавлены кнопки «Изменить»/«Удалить».
// - Редактирование через модалку (createModal) с предзаполненными полями,
//   сохранение через nutritionService.updateProduct (новый метод сервиса).
// - Удаление продукта идёт через confirmation + nutritionService.deleteProduct
//   (сервис сам валидирует ссылочную целостность — кидает ошибку, если есть
//   food-записи; тост показывает причину).
// - Подписка на product:updated → refreshProducts (список и селект
//   перерисовываются без перезагрузки страницы).

import { createButton } from '../ui/primitives/button.js';
import { createInput } from '../ui/primitives/input.js';
import { createSelect } from '../ui/primitives/form.js';
import { createCard } from '../ui/primitives/card.js';
import { createModal } from '../ui/primitives/modal.js';
import { showToast } from '../ui/primitives/toast.js';
import { todayStr } from '../core/math.js';
import { MEAL_TYPES, SERVING_UNITS } from '../services/nutrition-service.js';

const MEAL_LABELS = {
  breakfast: 'Завтрак',
  lunch: 'Обед',
  dinner: 'Ужин',
  snack: 'Перекус',
  other: 'Другое'
};

export function createNutritionPage({
  nutritionService,
  events,
  diagnostics,
  confirmation,
  toastHost
} = {}) {
  if (!nutritionService) throw new Error('NutritionPage: nutritionService is required');
  if (!events) throw new Error('NutritionPage: events is required');
  if (!diagnostics) throw new Error('NutritionPage: diagnostics is required');
  if (!confirmation) throw new Error('NutritionPage: confirmation is required');

  const element = document.createElement('section');
  element.className = 'nutrition-page';

  let productsListEl;
  let entriesListEl;
  let totalsEl;
  let productSelect;
  let dateInput;

  const unsubs = [];

  function notify(message, variant = 'info') {
    if (toastHost) showToast(toastHost, message, { variant });
  }

  function renderHeader() {
    const title = document.createElement('h1');
    title.textContent = 'Питание';
    const desc = document.createElement('p');
    desc.className = 'page-description';
    desc.textContent = 'Добавляй продукты и записи в дневник питания.';
    element.append(title, desc);
  }

  function renderProductForm() {
    const nameInput = createInput({ label: 'Название продукта', placeholder: 'Например: Куриная грудка', name: 'name' });
    const caloriesInput = createInput({ label: 'Калории на порцию', type: 'number', placeholder: '0', name: 'calories', min: 0 });
    const proteinInput = createInput({ label: 'Белки, г', type: 'number', placeholder: '0', name: 'protein', min: 0 });
    const fatInput = createInput({ label: 'Жиры, г', type: 'number', placeholder: '0', name: 'fat', min: 0 });
    const carbsInput = createInput({ label: 'Углеводы, г', type: 'number', placeholder: '0', name: 'carbs', min: 0 });
    const servingInput = createInput({ label: 'Размер порции', type: 'number', value: '100', name: 'servingSize', min: 1 });

    const form = document.createElement('form');
    form.className = 'form';
    form.append(nameInput, caloriesInput, proteinInput, fatInput, carbsInput, servingInput);

    const submitBtn = createButton({ label: 'Добавить продукт', variant: 'primary', icon: 'ph-plus', type: 'submit' });
    const actions = document.createElement('div');
    actions.className = 'form-actions';
    actions.append(submitBtn);
    form.append(actions);

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      try {
        await nutritionService.createProduct({
          name: nameInput.querySelector('input')?.value || nameInput.value,
          calories: caloriesInput.querySelector('input')?.value ?? caloriesInput.value,
          protein: proteinInput.querySelector('input')?.value ?? proteinInput.value,
          fat: fatInput.querySelector('input')?.value ?? fatInput.value,
          carbs: carbsInput.querySelector('input')?.value ?? carbsInput.value,
          servingSize: servingInput.querySelector('input')?.value ?? servingInput.value
        });
        form.reset();
        notify('Продукт добавлен', 'success');
      } catch (err) {
        diagnostics.error('nutrition-page', 'Product creation failed', { error: err?.message });
        notify(err?.message || 'Не удалось добавить продукт', 'error');
      }
    });

    const card = createCard({ title: 'Новый продукт', icon: 'ph-plus-circle', body: form });
    element.append(card);
  }

  function renderProductsList() {
    productsListEl = document.createElement('div');
    productsListEl.className = 'list';
    const card = createCard({ title: 'Продукты', icon: 'ph-package', body: productsListEl });
    element.append(card);
  }

  function renderFoodForm() {
    const productOptions = [{ value: '', label: '— выбери продукт —', disabled: true }];
    productSelect = createSelect({
      options: productOptions,
      label: 'Продукт',
      name: 'productId',
      required: true,
      placeholder: 'Выбери продукт'
    });
    productSelect = productSelect.querySelector ? productSelect : productSelect;
    const productSelectEl = productSelect.tagName === 'LABEL'
      ? productSelect.querySelector('select')
      : productSelect;

    dateInput = createInput({ label: 'Дата', type: 'date', value: todayStr(), name: 'date' });
    const dateInputEl = dateInput.tagName === 'LABEL' ? dateInput.querySelector('input') : dateInput;

    const mealSelect = createSelect({
      options: MEAL_TYPES.map((m) => ({ value: m, label: MEAL_LABELS[m] })),
      value: 'breakfast',
      label: 'Приём пищи',
      name: 'mealType'
    });
    const mealSelectEl = mealSelect.tagName === 'LABEL' ? mealSelect.querySelector('select') : mealSelect;

    const amountInput = createInput({ label: 'Количество', type: 'number', value: '100', name: 'amount', min: 1 });
    const amountInputEl = amountInput.tagName === 'LABEL' ? amountInput.querySelector('input') : amountInput;

    const form = document.createElement('form');
    form.className = 'form';
    form.append(productSelect, dateInput, mealSelect, amountInput);

    const submitBtn = createButton({ label: 'Добавить в дневник', variant: 'primary', icon: 'ph-plus', type: 'submit' });
    const actions = document.createElement('div');
    actions.className = 'form-actions';
    actions.append(submitBtn);
    form.append(actions);

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      try {
        await nutritionService.addFoodEntry({
          productId: productSelectEl.value,
          date: dateInputEl.value,
          mealType: mealSelectEl.value,
          amount: amountInputEl.value
        });
        amountInputEl.value = '';
        notify('Запись добавлена', 'success');
      } catch (err) {
        diagnostics.error('nutrition-page', 'Food entry creation failed', { error: err?.message });
        notify(err?.message || 'Не удалось добавить запись', 'error');
      }
    });

    const card = createCard({ title: 'Добавить запись', icon: 'ph-utensils', body: form });
    element.append(card);

    // Сохраняем ссылки для refreshProducts
    form._productSelectEl = productSelectEl;
    form._dateInputEl = dateInputEl;
    element._foodForm = form;
  }

  function renderDailySummary() {
    totalsEl = document.createElement('div');
    totalsEl.className = 'stats-grid';
    const card = createCard({ title: 'Итог за день', icon: 'ph-chart-pie', body: totalsEl });
    element.append(card);
  }

  function renderEntries() {
    entriesListEl = document.createElement('div');
    entriesListEl.className = 'list';
    const card = createCard({ title: 'Дневник питания', icon: 'ph-book', body: entriesListEl });
    element.append(card);
  }

  async function refreshProducts() {
    const products = await nutritionService.getProducts();
    productsListEl.innerHTML = '';

    if (!products.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'Продуктов пока нет.';
      productsListEl.append(empty);
    }

    const productSelectEl = element._foodForm?._productSelectEl;
    if (productSelectEl) {
      productSelectEl.innerHTML = '';
      const ph = document.createElement('option');
      ph.value = '';
      ph.textContent = '— выбери продукт —';
      ph.disabled = true;
      ph.selected = true;
      productSelectEl.append(ph);
    }

    for (const product of products) {
      const item = document.createElement('div');
      item.className = 'list-item';

      const info = document.createElement('div');
      info.className = 'list-item-info';
      const name = document.createElement('strong');
      name.textContent = product.name;
      const meta = document.createElement('div');
      meta.className = 'text-small';
      meta.textContent = `${product.calories} ккал • Б ${product.protein} • Ж ${product.fat} • У ${product.carbs} на ${product.servingSize} ${product.servingUnit}`;
      info.append(name, meta);

      const actions = document.createElement('div');
      actions.className = 'list-item-actions';
      actions.append(
        createButton({
          label: 'Изменить',
          variant: 'ghost',
          icon: 'ph-pencil-simple',
          ariaLabel: `Изменить продукт «${product.name}»`,
          onClick: () => editProduct(product)
        }),
        createButton({
          label: 'Удалить',
          variant: 'danger',
          icon: 'ph-trash',
          ariaLabel: `Удалить продукт «${product.name}»`,
          onClick: () => deleteProduct(product)
        })
      );

      item.append(info, actions);
      productsListEl.append(item);

      if (productSelectEl) {
        const opt = document.createElement('option');
        opt.value = product.id;
        opt.textContent = product.name;
        productSelectEl.append(opt);
      }
    }
  }

  async function refreshDay() {
    const date = element._foodForm?._dateInputEl?.value || todayStr();
    const byMeal = await nutritionService.getDailyByMeal(date);
    const totals = await nutritionService.getDailyTotals(date);

    totalsEl.innerHTML = '';
    totalsEl.append(
      metric('Калории', totals.calories, 'ph-fire'),
      metric('Белки, г', totals.protein, 'ph-egg'),
      metric('Жиры, г', totals.fat, 'ph-drop'),
      metric('Углеводы, г', totals.carbs, 'ph-grains')
    );

    entriesListEl.innerHTML = '';
    let hasAny = false;
    for (const mealType of MEAL_TYPES) {
      const entries = byMeal[mealType] || [];
      if (!entries.length) continue;
      hasAny = true;

      const group = document.createElement('div');
      group.className = 'list-group';
      const groupTitle = document.createElement('div');
      groupTitle.className = 'list-group-title';
      groupTitle.textContent = MEAL_LABELS[mealType];
      group.append(groupTitle);

      for (const entry of entries) {
        const item = document.createElement('div');
        item.className = 'list-item';
        const text = document.createElement('div');
        text.textContent = `${entry.amount} г • ${entry.calories} ккал • Б ${entry.protein} • Ж ${entry.fat} • У ${entry.carbs}`;
        const delBtn = createButton({
          label: 'Удалить',
          variant: 'danger',
          icon: 'ph-trash',
          onClick: () => deleteEntry(entry.id)
        });
        item.append(text, delBtn);
        group.append(item);
      }
      entriesListEl.append(group);
    }

    if (!hasAny) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'Записей за этот день нет.';
      entriesListEl.append(empty);
    }
  }

  async function deleteEntry(id) {
    const ok = await confirmation.confirm({
      title: 'Удаление записи',
      message: 'Удалить запись из дневника питания?',
      confirmText: 'Удалить',
      cancelText: 'Отмена'
    });
    if (!ok) return;
    try {
      await nutritionService.deleteFoodEntry(id);
      notify('Запись удалена', 'success');
    } catch (err) {
      diagnostics.error('nutrition-page', 'Food entry deletion failed', { error: err?.message });
      notify('Не удалось удалить запись', 'error');
    }
  }

  /**
   * Итерация 3: модалка редактирования продукта.
   * Поля предзаполнены существующими значениями. Сохранение через
   * nutritionService.updateProduct, который сохраняет id/createdAt и
   * обновляет updatedAt. Существующие food-записи НЕ пересчитываются
   * (исторический снимок КБЖУ) — это отражено в комментарии сервиса.
   */
  function editProduct(product) {
    const nameInput = createInput({
      label: 'Название продукта',
      name: 'name',
      id: 'edit-product-name',
      value: product.name,
      required: true
    });
    const nameEl = nameInput.tagName === 'LABEL' ? nameInput.querySelector('input') : nameInput;

    const caloriesInput = createInput({
      label: 'Калории на порцию',
      type: 'number',
      name: 'calories',
      id: 'edit-product-calories',
      value: String(product.calories ?? 0),
      min: 0
    });
    const caloriesEl = caloriesInput.tagName === 'LABEL' ? caloriesInput.querySelector('input') : caloriesInput;

    const proteinInput = createInput({
      label: 'Белки, г',
      type: 'number',
      name: 'protein',
      id: 'edit-product-protein',
      value: String(product.protein ?? 0),
      min: 0
    });
    const proteinEl = proteinInput.tagName === 'LABEL' ? proteinInput.querySelector('input') : proteinInput;

    const fatInput = createInput({
      label: 'Жиры, г',
      type: 'number',
      name: 'fat',
      id: 'edit-product-fat',
      value: String(product.fat ?? 0),
      min: 0
    });
    const fatEl = fatInput.tagName === 'LABEL' ? fatInput.querySelector('input') : fatInput;

    const carbsInput = createInput({
      label: 'Углеводы, г',
      type: 'number',
      name: 'carbs',
      id: 'edit-product-carbs',
      value: String(product.carbs ?? 0),
      min: 0
    });
    const carbsEl = carbsInput.tagName === 'LABEL' ? carbsInput.querySelector('input') : carbsInput;

    const servingSizeInput = createInput({
      label: 'Размер порции',
      type: 'number',
      name: 'servingSize',
      id: 'edit-product-serving-size',
      value: String(product.servingSize ?? 100),
      min: 1
    });
    const servingSizeEl = servingSizeInput.tagName === 'LABEL' ? servingSizeInput.querySelector('input') : servingSizeInput;

    const servingUnitSelect = createSelect({
      name: 'servingUnit',
      id: 'edit-product-serving-unit',
      label: 'Единица измерения',
      value: product.servingUnit || 'г',
      options: SERVING_UNITS.map((u) => ({ value: u, label: u }))
    });
    const servingUnitEl = servingUnitSelect.tagName === 'LABEL' ? servingUnitSelect.querySelector('select') : servingUnitSelect;

    const form = document.createElement('form');
    form.className = 'form form--stacked';
    form.append(nameInput, caloriesInput, proteinInput, fatInput, carbsInput, servingSizeInput, servingUnitSelect);

    let modalApi;

    const submitBtn = createButton({
      label: 'Сохранить',
      variant: 'primary',
      icon: 'ph-floppy-disk',
      type: 'submit'
    });
    const cancelBtn = createButton({
      label: 'Отмена',
      variant: 'ghost',
      type: 'button',
      onClick: () => modalApi?.close()
    });
    const actions = document.createElement('div');
    actions.className = 'form-actions';
    actions.append(cancelBtn, submitBtn);
    form.append(actions);

    const handleSubmit = async () => {
      submitBtn.disabled = true;
      try {
        await nutritionService.updateProduct(product.id, {
          name: nameEl.value,
          calories: caloriesEl.value,
          protein: proteinEl.value,
          fat: fatEl.value,
          carbs: carbsEl.value,
          servingSize: servingSizeEl.value,
          servingUnit: servingUnitEl.value
        });
        notify('Продукт обновлён', 'success');
        modalApi?.close();
      } catch (err) {
        submitBtn.disabled = false;
        diagnostics.error('nutrition-page', 'Product update failed', { error: err?.message });
        notify(err?.message || 'Не удалось обновить продукт', 'error');
      }
    };

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      handleSubmit();
    });

    modalApi = createModal({
      title: `Изменить «${product.name}»`,
      content: form,
      closeOnOverlay: true,
      closeOnEscape: true
    });
  }

  /**
   * Итерация 3: удаление продукта. Сервис сам проверяет ссылочную
   * целостность (если есть food-записи — кидает ошибку). Поэтому здесь
   * подтверждаем, а ошибку показываем тостом без удаления.
   */
  async function deleteProduct(product) {
    const ok = await confirmation.confirm({
      title: 'Удаление продукта',
      message: `Удалить продукт «${product.name}»? Если на него есть записи в дневнике, сначала удали их.`,
      confirmText: 'Удалить',
      cancelText: 'Отмена'
    });
    if (!ok) return;
    try {
      await nutritionService.deleteProduct(product.id);
      notify('Продукт удалён', 'success');
    } catch (err) {
      diagnostics.error('nutrition-page', 'Product deletion failed', { error: err?.message });
      notify(err?.message || 'Не удалось удалить продукт', 'error');
    }
  }

  function metric(label, value, icon) {
    const el = document.createElement('div');
    el.className = 'stat-metric';
    el.innerHTML = `
      <i class="ph ${icon}" aria-hidden="true"></i>
      <div class="stat-metric-value">${value}</div>
      <div class="stat-metric-label">${label}</div>
    `;
    return el;
  }

  renderHeader();
  renderProductForm();
  renderProductsList();
  renderFoodForm();
  renderDailySummary();
  renderEntries();

  refreshProducts().catch((err) => diagnostics.error('nutrition-page', 'refresh products', { error: err?.message }));
  refreshDay().catch((err) => diagnostics.error('nutrition-page', 'refresh day', { error: err?.message }));

  unsubs.push(
    events.on('product:created', refreshProducts),
    events.on('product:updated', refreshProducts),
    events.on('product:deleted', refreshProducts),
    events.on('food-entry:created', refreshDay),
    events.on('food-entry:deleted', refreshDay),
    events.on('data:imported', () => { refreshProducts(); refreshDay(); }),
    events.on('data:cleared', () => { refreshProducts(); refreshDay(); })
  );

  return {
    element,
    destroy() {
      for (const unsub of unsubs) {
        if (typeof unsub === 'function') unsub();
      }
      element.remove();
    }
  };
}
