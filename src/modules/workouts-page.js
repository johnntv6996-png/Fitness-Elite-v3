// modules/workouts-page.js
// Рефакторинг vs v3:
// - factory вместо class, destroy() снимает 6 подписок (старая утечка в mount).
// - Button → createButton (убираем зависимость от ui/button.js).
// - window.confirm → confirmation.confirm (4 места).
// - todayStr() вместо toISOString().slice(0,10) (UTC-баг).
// - showToast с {variant} вместо showError boolean.
// - Использует новые методы сервиса: reopenWorkout, completeWorkout с валидацией.
//
// НЕ разбит на подкомпоненты (это бог-модуль ~750 строк) — разбор на
// WorkoutsList / WorkoutDetail / SetEditor вынесен в отдельную задачу
// (см. PROJECT_RULES: один шаг — одна цель).

import { createButton } from '../ui/primitives/button.js';
import { createInput } from '../ui/primitives/input.js';
import { createCard } from '../ui/primitives/card.js';
import { createModal } from '../ui/primitives/modal.js';
import { showToast } from '../ui/primitives/toast.js';
import { todayStr, DAY_NAMES_LIST } from '../core/math.js';

export function createWorkoutsPage({
  workoutService,
  exerciseService,
  planService,
  events,
  diagnostics,
  confirmation,
  toastHost
} = {}) {
  if (!workoutService) throw new Error('WorkoutsPage: workoutService is required');
  if (!exerciseService) throw new Error('WorkoutsPage: exerciseService is required');
  if (!planService) throw new Error('WorkoutsPage: planService is required');
  if (!events) throw new Error('WorkoutsPage: events is required');
  if (!diagnostics) throw new Error('WorkoutsPage: diagnostics is required');
  if (!confirmation) throw new Error('WorkoutsPage: confirmation is required');
  if (!toastHost) throw new Error('WorkoutsPage: toastHost is required');

  const element = document.createElement('section');
  element.className = 'workouts-page';

  let workoutsListEl;
  let selectedWorkout = null;
  let setsListEl;
  let exerciseSelect;
  let weightInput;
  let repsInput;
  let detailSection;
  let editingSetId = null;

  const unsubs = [];

  function notify(message, variant = 'info') {
    showToast(toastHost, message, { variant });
  }

  function renderHeader() {
    const title = document.createElement('h1');
    title.textContent = 'Тренировки';
    const desc = document.createElement('p');
    desc.className = 'page-description';
    desc.textContent = 'Создавай тренировки, добавляй упражнения и записывай подходы.';
    element.append(title, desc);
  }

  function renderCreateForm() {
    const nameInputEl = createInput({
      label: 'Название тренировки',
      placeholder: 'Например: Грудь и трицепс',
      name: 'name',
      required: true
    });
    const nameField = nameInputEl.tagName === 'LABEL' ? nameInputEl.querySelector('input') : nameInputEl;

    const dateInputEl = createInput({
      label: 'Дата',
      type: 'date',
      value: todayStr(),
      name: 'date'
    });
    const dateField = dateInputEl.tagName === 'LABEL' ? dateInputEl.querySelector('input') : dateInputEl;

    const form = document.createElement('form');
    form.className = 'form';
    form.append(nameInputEl, dateInputEl);

    const submitBtn = createButton({ label: 'Создать тренировку', variant: 'primary', icon: 'ph-plus', type: 'submit' });
    const actions = document.createElement('div');
    actions.className = 'form-actions';
    actions.append(submitBtn);
    form.append(actions);

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const name = nameField.value.trim();
      if (!name) {
        notify('Введи название тренировки', 'error');
        nameField.focus();
        return;
      }
      try {
        await workoutService.createWorkout({ name, date: dateField.value });
        form.reset();
        dateField.value = todayStr();
        notify('Тренировка создана', 'success');
      } catch (err) {
        diagnostics.error('workouts-page', 'Workout creation failed', { error: err?.message });
        notify(err?.message || 'Не удалось создать тренировку', 'error');
      }
    });

    const card = createCard({ title: 'Новая тренировка', icon: 'ph-plus-circle', body: form });
    element.append(card);
  }

  function renderWorkoutsList() {
    workoutsListEl = document.createElement('div');
    workoutsListEl.className = 'list';
    const card = createCard({ title: 'История тренировок', icon: 'ph-clock-counter-clockwise', body: workoutsListEl });
    element.append(card);
  }

  function renderDetail() {
    detailSection = document.createElement('section');
    detailSection.className = 'card';
    const heading = document.createElement('h2');
    heading.textContent = 'Тренировка';
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = 'Выбери тренировку из истории.';
    detailSection.append(heading, empty);
    element.append(detailSection);
  }

  async function refreshWorkouts() {
    workoutsListEl.innerHTML = '';
    let workouts;
    try {
      workouts = await workoutService.getWorkouts();
    } catch (err) {
      diagnostics.error('workouts-page', 'Workouts loading failed', { error: err?.message });
      notify('Не удалось загрузить тренировки', 'error');
      return;
    }

    if (!workouts.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'Тренировок пока нет.';
      workoutsListEl.append(empty);
      return;
    }

    for (const workout of workouts) {
      const item = document.createElement('div');
      item.className = 'list-item';
      const title = document.createElement('strong');
      title.textContent = workout.name;
      const meta = document.createElement('div');
      meta.className = 'text-small';
      meta.textContent = `${workout.date} • ${workout.status === 'completed' ? 'Завершена' : 'Черновик'}`;

      const actions = document.createElement('div');
      actions.className = 'item-actions';
      actions.append(
        createButton({ label: 'Открыть', variant: 'secondary', icon: 'ph-arrow-square-in', onClick: () => selectWorkout(workout.id) }),
        createButton({ label: 'Дублировать', variant: 'ghost', icon: 'ph-copy', onClick: () => duplicateWorkout(workout.id) }),
        createButton({ label: 'Удалить', variant: 'danger', icon: 'ph-trash', onClick: () => deleteWorkout(workout.id) })
      );

      item.append(title, meta, actions);
      workoutsListEl.append(item);
    }
  }

  async function selectWorkout(workoutId) {
    try {
      const workout = await workoutService.getWorkoutById(workoutId);
      if (!workout) return;
      selectedWorkout = workout;
      editingSetId = null;
      await renderWorkoutDetail();
      await refreshDetail();
    } catch (err) {
      diagnostics.error('workouts-page', 'Workout loading failed', { error: err?.message });
      notify('Не удалось открыть тренировку', 'error');
    }
  }

  async function renderWorkoutDetail() {
    detailSection.innerHTML = '';

    const title = document.createElement('h2');
    title.textContent = selectedWorkout.name;
    const meta = document.createElement('p');
    meta.className = 'text-small';
    meta.textContent = `${selectedWorkout.date} • ${selectedWorkout.status === 'completed' ? 'Завершена' : 'Черновик'}`;
    detailSection.append(title, meta);

    const actions = document.createElement('div');
    actions.className = 'item-actions';
    if (selectedWorkout.status !== 'completed') {
      actions.append(createButton({
        label: 'Завершить тренировку',
        variant: 'success',
        icon: 'ph-check-circle',
        onClick: () => completeWorkout()
      }));
    } else {
      actions.append(createButton({
        label: 'Возобновить',
        variant: 'ghost',
        icon: 'ph-arrow-counter-clockwise',
        onClick: () => reopenWorkout()
      }));
    }
    actions.append(createButton({
      label: 'Добавить в план',
      variant: 'secondary',
      icon: 'ph-calendar-plus',
      onClick: () => openAddToPlanModal()
    }));
    detailSection.append(actions);

    const setsHeading = document.createElement('h3');
    setsHeading.textContent = 'Подходы';
    setsListEl = document.createElement('div');
    setsListEl.className = 'list';
    detailSection.append(setsHeading, setsListEl);

    if (selectedWorkout.status !== 'completed') {
      detailSection.append(renderSetForm());
      await refreshExerciseOptions();
    }
  }

  function renderSetForm() {
    exerciseSelect = document.createElement('select');
    exerciseSelect.className = 'input input--select';
    exerciseSelect.required = true;
    const ph = document.createElement('option');
    ph.value = '';
    ph.textContent = 'Выбери упражнение';
    exerciseSelect.append(ph);

    const exerciseField = createField('Упражнение', exerciseSelect);
    const weightInputWrap = createInput({ label: 'Вес, кг', type: 'number', name: 'weight', min: 0, step: 0.5 });
    weightInput = weightInputWrap.tagName === 'LABEL' ? weightInputWrap.querySelector('input') : weightInputWrap;
    const repsInputWrap = createInput({ label: 'Повторения', type: 'number', name: 'reps', min: 0 });
    repsInput = repsInputWrap.tagName === 'LABEL' ? repsInputWrap.querySelector('input') : repsInputWrap;

    const form = document.createElement('form');
    form.className = 'form';
    form.append(exerciseField, weightInputWrap, repsInputWrap);

    const submitBtn = createButton({ label: 'Добавить подход', variant: 'primary', icon: 'ph-plus', type: 'submit' });
    const actions = document.createElement('div');
    actions.className = 'form-actions';
    actions.append(submitBtn);
    form.append(actions);

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const exerciseId = exerciseSelect.value;
      if (!exerciseId) {
        notify('Выбери упражнение', 'error');
        exerciseSelect.focus();
        return;
      }
      try {
        await workoutService.addSet({
          workoutId: selectedWorkout.id,
          exerciseId,
          weight: weightInput.value,
          reps: repsInput.value
        });
        weightInput.value = '';
        repsInput.value = '';
        notify('Подход добавлен', 'success');
      } catch (err) {
        diagnostics.error('workouts-page', 'Training set creation failed', { error: err?.message });
        notify(err?.message || 'Не удалось добавить подход', 'error');
      }
    });

    return form;
  }

  function createField(labelText, control) {
    const wrap = document.createElement('label');
    wrap.className = 'field';
    const labelEl = document.createElement('span');
    labelEl.className = 'field-label';
    labelEl.textContent = labelText;
    wrap.append(labelEl, control);
    return wrap;
  }

  async function refreshExerciseOptions() {
    if (!exerciseSelect) return;
    let exercises;
    try {
      exercises = await exerciseService.getAll();
    } catch (err) {
      diagnostics.error('workouts-page', 'Exercises loading failed', { error: err?.message });
      notify('Не удалось загрузить упражнения', 'error');
      return;
    }

    const selectedValue = exerciseSelect.value;
    exerciseSelect.innerHTML = '';
    const ph = document.createElement('option');
    ph.value = '';
    ph.textContent = 'Выбери упражнение';
    exerciseSelect.append(ph);
    for (const ex of exercises) {
      const opt = document.createElement('option');
      opt.value = ex.id;
      opt.textContent = ex.name;
      exerciseSelect.append(opt);
    }
    exerciseSelect.value = exercises.some((e) => e.id === selectedValue) ? selectedValue : '';
  }

  async function refreshDetail() {
    if (!selectedWorkout) return;
    let sets;
    try {
      sets = await workoutService.getSetsByWorkoutId(selectedWorkout.id);
    } catch (err) {
      diagnostics.error('workouts-page', 'Training sets loading failed', { error: err?.message });
      notify('Не удалось загрузить подходы', 'error');
      return;
    }

    setsListEl.innerHTML = '';
    if (!sets.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'Подходов пока нет.';
      setsListEl.append(empty);
      return;
    }

    let exercises;
    try {
      exercises = await exerciseService.getAll();
    } catch (err) {
      diagnostics.error('workouts-page', 'Exercises loading failed', { error: err?.message });
      return;
    }
    const exerciseMap = new Map(exercises.map((e) => [e.id, e.name]));

    for (const set of sets) {
      const item = document.createElement('div');
      item.className = 'list-item';
      item.dataset.setId = set.id;
      const content = document.createElement('div');
      content.className = 'item-content';
      const exerciseName = exerciseMap.get(set.exerciseId) || 'Упражнение';
      content.textContent = `${exerciseName}: ${set.weight} кг × ${set.reps}`;

      const actions = document.createElement('div');
      actions.className = 'item-actions';
      if (selectedWorkout.status !== 'completed') {
        actions.append(
          createButton({ label: 'Изменить', variant: 'ghost', icon: 'ph-pencil-simple', onClick: () => startEditingSet(set, item) }),
          createButton({ label: 'Удалить', variant: 'danger', icon: 'ph-trash', onClick: () => deleteSet(set.id) })
        );
      }
      item.append(content, actions);
      setsListEl.append(item);
    }

    await refreshExerciseOptions();
  }

  function startEditingSet(set, item) {
    editingSetId = set.id;
    item.innerHTML = '';

    const weightWrap = createInput({ label: 'Вес, кг', type: 'number', value: String(set.weight), min: 0, step: 0.5 });
    const weightEl = weightWrap.tagName === 'LABEL' ? weightWrap.querySelector('input') : weightWrap;
    const repsWrap = createInput({ label: 'Повторения', type: 'number', value: String(set.reps), min: 0 });
    const repsEl = repsWrap.tagName === 'LABEL' ? repsWrap.querySelector('input') : repsWrap;

    const form = document.createElement('form');
    form.className = 'set-edit-form';
    form.append(weightWrap, repsWrap);

    const actions = document.createElement('div');
    actions.className = 'item-actions';
    actions.append(
      createButton({ label: 'Сохранить', variant: 'primary', icon: 'ph-check', type: 'submit' }),
      createButton({ label: 'Отмена', variant: 'ghost', icon: 'ph-x', onClick: (e) => { e.preventDefault(); cancelEditingSet(); } })
    );
    form.append(actions);

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      try {
        await workoutService.updateSet(set.id, { weight: weightEl.value, reps: repsEl.value });
        editingSetId = null;
        notify('Подход обновлён', 'success');
      } catch (err) {
        diagnostics.error('workouts-page', 'Training set update failed', { error: err?.message });
        notify(err?.message || 'Не удалось обновить подход', 'error');
      }
    });

    item.append(form);
  }

  function cancelEditingSet() {
    editingSetId = null;
    refreshDetail();
  }

  async function deleteSet(id) {
    const ok = await confirmation.confirm({
      title: 'Удаление подхода',
      message: 'Удалить подход из тренировки?',
      confirmText: 'Удалить',
      cancelText: 'Отмена'
    });
    if (!ok) return;
    try {
      await workoutService.deleteSet(id);
      notify('Подход удалён', 'success');
    } catch (err) {
      diagnostics.error('workouts-page', 'Training set deletion failed', { error: err?.message });
      notify(err?.message || 'Не удалось удалить подход', 'error');
    }
  }

  async function duplicateWorkout(id) {
    try {
      await workoutService.duplicateWorkout(id);
      notify('Тренировка продублирована', 'success');
    } catch (err) {
      diagnostics.error('workouts-page', 'Workout duplication failed', { error: err?.message });
      notify(err?.message || 'Не удалось продублировать тренировку', 'error');
    }
  }

  async function completeWorkout() {
    try {
      await workoutService.completeWorkout(selectedWorkout.id);
      notify('Тренировка завершена', 'success');
      await selectWorkout(selectedWorkout.id);
    } catch (err) {
      diagnostics.error('workouts-page', 'Workout completion failed', { error: err?.message });
      notify(err?.message || 'Не удалось завершить тренировку', 'error');
    }
  }

  async function reopenWorkout() {
    try {
      await workoutService.reopenWorkout(selectedWorkout.id);
      notify('Тренировка возобновлена', 'success');
      await selectWorkout(selectedWorkout.id);
    } catch (err) {
      diagnostics.error('workouts-page', 'Workout reopen failed', { error: err?.message });
      notify(err?.message || 'Не удалось возобновить тренировку', 'error');
    }
  }

  /**
   * Итерация 3+: модалка выбора дня недели для добавления тренировки в план.
   * Группирует подходы тренировки по exerciseId, для каждого упражнения
   * вызывает planService.addExercise(dayIdx, {exId, name, sets, reps, isTimer}).
   * sets = число подходов этого упражнения в тренировке, reps = max(reps).
   */
  function openAddToPlanModal() {
    if (!selectedWorkout) return;

    const desc = document.createElement('p');
    desc.className = 'text-small';
    desc.textContent = 'Выбери день недели — упражнения из тренировки добавятся в план (по подходам и повторениям).';

    const list = document.createElement('div');
    list.className = 'plan-add-day-list';

    let modalApi;
    for (let i = 0; i < 7; i++) {
      const dayBtn = createButton({
        label: DAY_NAMES_LIST[i],
        variant: 'secondary',
        icon: 'ph-calendar-plus',
        type: 'button',
        onClick: () => addWorkoutToPlan(i, modalApi)
      });
      list.append(dayBtn);
    }

    modalApi = createModal({
      title: `Добавить «${selectedWorkout.name}» в план`,
      content: [desc, list],
      closeOnOverlay: true,
      closeOnEscape: true
    });
  }

  async function addWorkoutToPlan(dayIdx, modalApi) {
    try {
      const sets = await workoutService.getSetsByWorkoutId(selectedWorkout.id);
      if (!sets || sets.length === 0) {
        notify('В тренировке нет подходов', 'warning');
        return;
      }

      const exercises = await exerciseService.getAll();
      const exMap = new Map(exercises.map((e) => [e.id, e]));

      // Группировка по exerciseId: sets = count, reps = max
      const byEx = new Map();
      for (const s of sets) {
        const acc = byEx.get(s.exerciseId) || { exId: s.exerciseId, reps: 0, count: 0 };
        acc.count += 1;
        if (s.reps > acc.reps) acc.reps = s.reps;
        byEx.set(s.exerciseId, acc);
      }

      for (const acc of byEx.values()) {
        const ex = exMap.get(acc.exId);
        planService.addExercise(dayIdx, {
          exId: acc.exId,
          name: ex?.name || '',
          sets: acc.count,
          reps: acc.reps || 10,
          isTimer: (ex?.timer || 0) > 0
        });
      }

      notify(`Тренировка добавлена в план: ${DAY_NAMES_LIST[dayIdx]}`, 'success');
      modalApi?.close();
    } catch (err) {
      diagnostics.error('workouts-page', 'Add workout to plan failed', { error: err?.message });
      notify(err?.message || 'Не удалось добавить тренировку в план', 'error');
    }
  }

  async function deleteWorkout(id) {
    const ok = await confirmation.confirm({
      title: 'Удаление тренировки',
      message: 'Удалить тренировку и все её подходы?',
      confirmText: 'Удалить',
      cancelText: 'Отмена'
    });
    if (!ok) return;
    try {
      await workoutService.deleteWorkout(id);
      notify('Тренировка удалена', 'success');
      if (selectedWorkout?.id === id) {
        selectedWorkout = null;
        detailSection.innerHTML = '';
        const heading = document.createElement('h2');
        heading.textContent = 'Тренировка';
        const empty = document.createElement('p');
        empty.className = 'empty';
        empty.textContent = 'Выбери тренировку из истории.';
        detailSection.append(heading, empty);
      }
    } catch (err) {
      diagnostics.error('workouts-page', 'Workout deletion failed', { error: err?.message });
      notify('Не удалось удалить тренировку', 'error');
    }
  }

  renderHeader();
  renderCreateForm();
  renderWorkoutsList();
  renderDetail();

  refreshWorkouts().catch((err) => diagnostics.error('workouts-page', 'initial refresh', { error: err?.message }));

  unsubs.push(
    events.on('workout:created', refreshWorkouts),
    events.on('workout:completed', refreshWorkouts),
    events.on('workout:reopened', refreshWorkouts),
    events.on('workout:deleted', refreshWorkouts),
    events.on('training-set:created', refreshDetail),
    events.on('training-set:updated', refreshDetail),
    events.on('training-set:deleted', refreshDetail),
    events.on('data:imported', refreshWorkouts),
    events.on('data:cleared', refreshWorkouts)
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
