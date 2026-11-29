// modules/plan-page.js
// Недельный план тренировок: 7 дней с аккордеоном, добавление/редактирование/
// удаление/перемещение упражнений. Модалка через createModal.
// Верстка по макету визуал/plan: бейджи дней (Пн/Вт/...), статус «Не настроено»,
// активный день с градиентным бейджем + зелёной точкой, секции «Группа мышц»/
// «Упражнения», кнопки «Добавить из базы» и «Сохранить план», футер-подсказка.

import { createButton } from '../ui/primitives/button.js';
import { createInput } from '../ui/primitives/input.js';
import { createSelect } from '../ui/primitives/form.js';
import { createModal } from '../ui/primitives/modal.js';
import { showToast } from '../ui/primitives/toast.js';
import { DAY_NAMES_LIST, DAY_SHORT_LIST, getTodayIndex } from '../core/math.js';

export function createPlanPage({
  planService,
  exerciseService,
  events,
  diagnostics,
  confirmation,
  toastHost
} = {}) {
  if (!planService) throw new Error('PlanPage: planService is required');
  if (!exerciseService) throw new Error('PlanPage: exerciseService is required');
  if (!events) throw new Error('PlanPage: events is required');
  if (!confirmation) throw new Error('PlanPage: confirmation is required');

  const element = document.createElement('section');
  element.className = 'plan-page';

  const unsubs = [];
  const openDays = new Set([getTodayIndex()]); // сегодня открыт по умолчанию
  let exerciseCache = null;

  function notify(message, variant = 'info') {
    if (toastHost) showToast(toastHost, message, { variant });
  }

  async function loadExercises() {
    if (!exerciseCache) {
      exerciseCache = await exerciseService.getAll();
    }
    return exerciseCache;
  }

  function renderHeader() {
    const title = document.createElement('h1');
    title.className = 'page-title plan-title';
    title.innerHTML = '<i class="ph ph-calendar-check"></i> План тренировок';

    const hint = document.createElement('p');
    hint.className = 'page-hint';
    hint.innerHTML = '<i class="ph ph-info"></i> Нажми на день, чтобы раскрыть и настроить упражнения';

    element.append(title, hint);
  }

  function renderDays() {
    const plan = planService.getPlan();
    const todayIdx = getTodayIndex();

    const escapeHtml = (s) => String(s ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

    for (let i = 0; i < 7; i++) {
      const isToday = i === todayIdx;
      const isOpen = openDays.has(i);
      const dayData = plan[i];
      const hasContent = dayData.exercises.length > 0 || dayData.muscleGroup;

      const card = document.createElement('div');
      // Открытый день = «активный» по макету: лаймовая рамка + свечение.
      card.className = 'plan-day-card' + (isOpen ? ' active' : '');

      // --- Шапка карточки ---
      const header = document.createElement('div');
      header.className = 'plan-day-header';
      header.setAttribute('role', 'button');
      header.setAttribute('tabindex', '0');
      header.setAttribute('aria-expanded', String(isOpen));

      // Бейдж с аббревиатурой дня.
      const badge = document.createElement('div');
      badge.className = 'plan-day-badge';
      badge.textContent = DAY_SHORT_LIST[i];

      // Блок названия + статуса.
      const titleBlock = document.createElement('div');
      titleBlock.className = 'plan-day-title-block';

      const titleRow = document.createElement('div');
      titleRow.className = 'plan-day-title-row';
      const titleEl = document.createElement('span');
      titleEl.className = 'plan-day-title';
      titleEl.textContent = DAY_NAMES_LIST[i];
      titleRow.append(titleEl);
      // Зелёная точка-индикатор у активного (открытого) дня.
      if (isOpen) {
        const dot = document.createElement('span');
        dot.className = 'plan-day-dot';
        dot.title = 'Активный день';
        titleRow.append(dot);
      }

      const statusEl = document.createElement('div');
      statusEl.className = 'plan-day-status';
      if (hasContent) {
        const mg = dayData.muscleGroup ? escapeHtml(dayData.muscleGroup) : null;
        const count = dayData.exercises.length;
        statusEl.innerHTML = `<i class="ph ph-info"></i> ${mg ? mg + (count ? ' · ' + count + ' упр.' : '') : (count ? count + ' упр.' : 'Не настроено')}`;
      } else {
        statusEl.innerHTML = '<i class="ph ph-info"></i> Не настроено';
      }

      titleBlock.append(titleRow, statusEl);

      // Шеврон.
      const caret = document.createElement('i');
      caret.className = `ph plan-day-caret ${isOpen ? 'ph-caret-up' : 'ph-caret-down'}`;
      caret.setAttribute('aria-hidden', 'true');

      header.append(badge, titleBlock, caret);
      const toggle = () => {
        if (openDays.has(i)) openDays.delete(i);
        else openDays.add(i);
        rerender();
      };
      header.addEventListener('click', toggle);
      header.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); }
      });

      card.append(header);

      // --- Тело карточки ---
      const body = document.createElement('div');
      body.className = 'plan-day-body';

      // Секция «Группа мышц».
      const mgSection = document.createElement('div');
      mgSection.className = 'plan-section';
      const mgLabel = document.createElement('div');
      mgLabel.className = 'plan-section-label';
      mgLabel.innerHTML = '<i class="ph ph-target"></i> Группа мышц:';
      const mgInput = document.createElement('input');
      mgInput.type = 'text';
      mgInput.className = 'input plan-muscle-input';
      mgInput.value = dayData.muscleGroup || '';
      mgInput.placeholder = 'Например: Грудь + Трицепс';
      mgInput.addEventListener('input', () => {
        planService.setDayMuscleGroup(i, mgInput.value);
        updateDayStatus(i);
      });
      const mgHint = document.createElement('div');
      mgHint.className = 'plan-section-hint';
      mgHint.innerHTML = '<i class="ph ph-info"></i> Какая группа мышц тренируется';
      mgSection.append(mgLabel, mgInput, mgHint);
      body.append(mgSection);

      // Секция «Упражнения».
      const exSection = document.createElement('div');
      exSection.className = 'plan-section';
      const exLabel = document.createElement('div');
      exLabel.className = 'plan-section-label';
      exLabel.innerHTML = '<i class="ph ph-barbell"></i> Упражнения:';
      exSection.append(exLabel);

      if (dayData.exercises.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'plan-empty';
        empty.textContent = 'Нет упражнений. Добавь первое!';
        exSection.append(empty);
      } else {
        const list = document.createElement('div');
        list.className = 'plan-ex-list';
        for (let j = 0; j < dayData.exercises.length; j++) {
          list.append(renderExerciseRow(i, j, dayData.exercises[j], dayData.exercises.length));
        }
        exSection.append(list);
      }
      body.append(exSection);

      // Кнопка «Добавить из базы» — циан рамка, на всю ширину.
      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'plan-action-btn plan-action-btn--accent';
      addBtn.innerHTML = '<i class="ph ph-plus-circle"></i> Добавить из базы';
      addBtn.addEventListener('click', () => openExerciseModal(i, null));
      body.append(addBtn);

      // Кнопка «Сохранить план» — лайм рамка, на всю ширину.
      const saveBtn = document.createElement('button');
      saveBtn.type = 'button';
      saveBtn.className = 'plan-action-btn plan-action-btn--lime';
      saveBtn.innerHTML = '<i class="ph ph-floppy-disk"></i> Сохранить план';
      saveBtn.addEventListener('click', () => {
        // План сохраняется автоматически при вводе, кнопка даёт явный фидбек.
        notify('План сохранён', 'success');
      });
      body.append(saveBtn);

      card.append(body);
      element.append(card);
    }

    // Футер-подсказка.
    const footer = document.createElement('div');
    footer.className = 'plan-footer';
    footer.innerHTML = '<i class="ph ph-clock"></i> Изменения сохраняются автоматически при вводе';
    element.append(footer);
  }

  // Обновляет строку статуса дня без полной перерисовки (для поля muscleGroup).
  function updateDayStatus(i) {
    const plan = planService.getPlan();
    const dayData = plan[i];
    const statusEl = element.querySelectorAll('.plan-day-card')[i]?.querySelector('.plan-day-status');
    if (!statusEl) return;
    const hasContent = dayData.exercises.length > 0 || dayData.muscleGroup;
    if (hasContent) {
      const mg = dayData.muscleGroup ? dayData.muscleGroup : null;
      const count = dayData.exercises.length;
      statusEl.innerHTML = `<i class="ph ph-info"></i> ${mg ? mg + (count ? ' · ' + count + ' упр.' : '') : (count ? count + ' упр.' : 'Не настроено')}`;
    } else {
      statusEl.innerHTML = '<i class="ph ph-info"></i> Не настроено';
    }
  }

  function renderExerciseRow(dayIdx, exIdx, item, listLen) {
    const row = document.createElement('div');
    row.className = 'plan-ex';

    const info = document.createElement('div');
    info.className = 'plan-ex-info';
    const name = document.createElement('div');
    name.className = 'plan-ex-name';
    name.textContent = item.name || 'Удалённое упражнение';
    const meta = document.createElement('div');
    meta.className = 'plan-ex-meta';
    const unit = item.isTimer ? 'сек' : 'повт.';
    meta.textContent = `${item.sets || 3} подх. × ${item.reps || 10} ${unit}`;
    info.append(name, meta);

    const actions = document.createElement('div');
    actions.className = 'plan-ex-actions';
    const upBtn = createButton({ variant: 'secondary', icon: 'ph-arrow-up', ariaLabel: 'Вверх', onClick: () => { planService.moveExercise(dayIdx, exIdx, -1); } });
    upBtn.disabled = exIdx === 0;
    const downBtn = createButton({ variant: 'secondary', icon: 'ph-arrow-down', ariaLabel: 'Вниз', onClick: () => { planService.moveExercise(dayIdx, exIdx, 1); } });
    downBtn.disabled = exIdx === listLen - 1;
    actions.append(
      upBtn,
      downBtn,
      createButton({ variant: 'secondary', icon: 'ph-pencil-simple', ariaLabel: 'Изменить', onClick: () => openExerciseModal(dayIdx, exIdx) }),
      createButton({ variant: 'danger', icon: 'ph-trash', ariaLabel: 'Удалить', onClick: () => removeExercise(dayIdx, exIdx) })
    );

    row.append(info, actions);
    return row;
  }

  async function openExerciseModal(dayIdx, exIdx) {
    const exercises = await loadExercises();
    if (!exercises.length) {
      notify('Сначала добавь упражнения в разделе «Упражнения»', 'warning');
      return;
    }

    const plan = planService.getPlan();
    const isEdit = exIdx !== null && exIdx !== undefined;
    const current = isEdit
      ? plan[dayIdx].exercises[exIdx]
      : { exId: exercises[0].id, sets: 3, reps: exercises[0].timer > 0 ? exercises[0].timer : 10, isTimer: exercises[0].timer > 0 };

    const options = exercises.map((ex) => ({
      value: ex.id,
      label: ex.name,
      disabled: false
    }));

    const selectEl = createSelect({
      options,
      value: current.exId,
      label: 'Упражнение',
      name: 'exId'
    });
    const selectInput = selectEl.tagName === 'LABEL' ? selectEl.querySelector('select') : selectEl;

    const setsInput = createInput({ label: 'Подходы', type: 'number', value: String(current.sets || 3), min: 1, max: 20, name: 'sets' });
    const setsEl = setsInput.tagName === 'LABEL' ? setsInput.querySelector('input') : setsInput;

    const repsWrap = createInput({ label: current.isTimer ? 'Время (сек)' : 'Повторения', type: 'number', value: String(current.reps || 10), min: 1, max: 999, name: 'reps' });
    const repsEl = repsWrap.tagName === 'LABEL' ? repsWrap.querySelector('input') : repsWrap;
    const repsLabelEl = repsWrap.tagName === 'LABEL' ? repsWrap.querySelector('.field-label') : null;

    selectInput.addEventListener('change', () => {
      const ex = exercises.find((e) => e.id === selectInput.value);
      const isTimer = ex?.timer > 0;
      if (repsLabelEl) repsLabelEl.textContent = isTimer ? 'Время (сек)' : 'Повторения';
      if (!isEdit && isTimer) repsEl.value = String(ex.timer);
    });

    const form = document.createElement('div');
    form.className = 'form';
    form.append(selectEl, setsInput, repsWrap);

    const modal = createModal({
      title: isEdit ? 'Редактировать упражнение' : `${DAY_NAMES_LIST[dayIdx]} — добавить`,
      content: form,
      actions: [
        createButton({
          label: 'Сохранить',
          variant: 'primary',
          icon: 'ph-floppy-disk',
          onClick: () => {
            const ex = exercises.find((e) => e.id === selectInput.value);
            const entry = {
              exId: selectInput.value,
              name: ex?.name || '',
              sets: parseInt(setsEl.value, 10) || 3,
              reps: parseInt(repsEl.value, 10) || 10,
              isTimer: ex?.timer > 0
            };
            try {
              if (isEdit) planService.updateExercise(dayIdx, exIdx, entry);
              else planService.addExercise(dayIdx, entry);
              notify(isEdit ? 'Упражнение обновлено' : 'Упражнение добавлено', 'success');
              modal.close();
            } catch (err) {
              notify(err?.message || 'Не удалось сохранить', 'error');
            }
          }
        })
      ]
    });
  }

  async function removeExercise(dayIdx, exIdx) {
    const ok = await confirmation.confirm({
      title: 'Удаление из плана',
      message: 'Убрать упражнение из плана?',
      confirmText: 'Убрать',
      cancelText: 'Отмена'
    });
    if (!ok) return;
    planService.removeExercise(dayIdx, exIdx);
    notify('Упражнение убрано из плана', 'success');
  }

  function rerender() {
    const existing = element.querySelectorAll('.plan-day-card, .plan-footer');
    existing.forEach((n) => n.remove());
    renderDays();
  }

  renderHeader();
  renderDays();

  unsubs.push(
    events.on('plan:updated', () => rerender()),
    events.on('exercise:updated', () => { exerciseCache = null; rerender(); }),
    events.on('exercise:deleted', () => { exerciseCache = null; rerender(); }),
    events.on('data:cleared', () => { exerciseCache = null; rerender(); })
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
