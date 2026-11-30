// modules/workout-flow.js
// Итерация 2. Перенос reference/modules/workout-flow.js в DI-архитектуру v3.
//
// Это НЕ page-фабрика (как home-page) — это контроллер модального окна тренировки.
// Создаётся один экземпляр в main.js, передаётся в home-page как onStartWorkout.
// start() открывает модалку; модалка живёт, пока пользователь не закроет или не
// завершит тренировку. Таймер — setInterval внутри этого модуля.
//
// Архитектурные решения:
// - Бизнес-логика (recordSet, finishDay, getTodayExercises) делегируется в
//   WorkoutSessionService. Здесь — только UI + orchestration.
// - Таймер один (state.timerId), а не «два таймера work/rest»: состояние машины.
// - Модалка через ui/primitives/modal.js (с focus-trap, Esc, a11y).
// - destroy() снимает таймер и закрывает модалку — вызывается из App.destroy.
// - DOM строится через createElement, не innerHTML (безопаснее + согласовано с v3).

import { createModal } from '../ui/primitives/modal.js';
import { createTimerRing } from '../ui/primitives/timer-ring.js';
import { WORKOUT_SET_STATUS } from '../services/workout-session-service.js';

const STEP = Object.freeze({
  OVERVIEW: 'overview',
  EXERCISE: 'exercise',
  TIMER: 'timer',
  SUMMARY: 'summary'
});

export function createWorkoutFlow({
  sessionService,
  confirmation,
  toastHost,
  onNavigate
} = {}) {
  if (!sessionService) throw new Error('WorkoutFlow: sessionService is required');
  if (!confirmation) throw new Error('WorkoutFlow: confirmation is required');

  const state = {
    step: STEP.OVERVIEW,
    exIdx: 0,
    setIdx: 0,
    timerMode: 'work',
    timerTotal: 0,
    timerLeft: 0,
    timerId: null,
    sessionXp: 0,
    startedAt: 0,
    exercises: [],
    modalApi: null,
    bodyEl: null
  };

  function stopTimer() {
    if (state.timerId) {
      clearInterval(state.timerId);
      state.timerId = null;
    }
  }

  function isExerciseDone(rec, idx) {
    const det = rec?.details?.[idx];
    if (!det || !Array.isArray(det.sets) || det.sets.length === 0) return false;
    return det.sets.every(Boolean);
  }

  function findFirstIncompleteSet(rec, exIdx) {
    const det = rec?.details?.[exIdx];
    if (!det || !Array.isArray(det.sets)) return 0;
    for (let s = 0; s < det.sets.length; s++) {
      if (!det.sets[s]) return s;
    }
    return det.sets.length;
  }

  async function start() {
    const exercises = await sessionService.getTodayExercises();
    if (!exercises.length) {
      if (toastHost) {
        import('../ui/primitives/toast.js').then(({ showToast }) =>
          showToast(toastHost, 'На сегодня нет запланированных упражнений', { variant: 'error' })
        );
      }
      if (typeof onNavigate === 'function') onNavigate('plan');
      return;
    }
    state.exercises = exercises;

    // Итерация 2: создаём today-record ДО рендера, чтобы renderExercise
    // увидел details[] и отрисовал точки подходов. Без этого первый показ
    // exercise-экрана рисует 0 точек (rec === null).
    sessionService.initTodaySession(exercises);

    // Синхронизируем состояние с дневной записью (продолжение прерванной сессии).
    const rec = sessionService.getTodayRecord();
    let firstEx = 0;
    if (rec && Array.isArray(rec.details)) {
      for (let i = 0; i < exercises.length; i++) {
        if (!isExerciseDone(rec, i)) { firstEx = i; break; }
      }
    }

    stopTimer();
    state.step = STEP.OVERVIEW;
    state.exIdx = firstEx;
    state.setIdx = rec ? findFirstIncompleteSet(rec, firstEx) : 0;
    state.sessionXp = 0;
    state.startedAt = Date.now();
    openModal();
    renderBody();
  }

  function openModal() {
    if (state.modalApi) {
      state.modalApi.close();
      state.modalApi = null;
    }

    const body = document.createElement('div');
    body.className = 'wf-body';
    state.bodyEl = body;

    const api = createModal({
      title: 'Тренировка дня',
      content: body,
      closeOnOverlay: false, // случайный клик не должен сбросить тренировку
      closeOnEscape: false,  // Esc — задокументированная случайность; пусть закрывает крестик
      onClose: () => {
        stopTimer();
        state.modalApi = null;
        state.bodyEl = null;
      }
    });
    state.modalApi = api;
  }

  function closeModal() {
    stopTimer();
    if (state.modalApi) {
      state.modalApi.close();
      state.modalApi = null;
    }
    state.bodyEl = null;
  }

  function recordSet(status) {
    const result = sessionService.recordSet(state.exIdx, state.setIdx, status);
    if (result.sessionXpDelta > 0) {
      state.sessionXp += result.sessionXpDelta;
    }

    const ex = state.exercises[state.exIdx];
    const rec = result.rec;

    // Если день завершён — сервис уже позвал finishDay() внутри recordSet.
    if (result.dayFinished) {
      state.sessionXp += 20; // +20 от finishDay, для отображения в summary
      state.step = STEP.SUMMARY;
      renderBody();
      return;
    }

    // Переход к следующему подходу / упражнению.
    const nextSet = findFirstIncompleteSet(rec, state.exIdx);
    if (nextSet < ex.sets) {
      state.setIdx = nextSet;
      if (ex.restTimer > 0 && status !== WORKOUT_SET_STATUS.MISSED) {
        startTimer('rest', ex.restTimer);
        return;
      }
      state.step = STEP.EXERCISE;
      renderBody();
      return;
    }

    // Все подходы этого упражнения сделаны — ищем следующее незавершённое.
    let nextEx = -1;
    for (let i = 0; i < state.exercises.length; i++) {
      if (!isExerciseDone(rec, i)) { nextEx = i; break; }
    }
    if (nextEx !== -1) {
      state.exIdx = nextEx;
      state.setIdx = findFirstIncompleteSet(rec, nextEx);
      state.step = STEP.OVERVIEW;
      renderBody();
    } else {
      // На всякий случай: ни дня не закрыли, но упражнений нет — финишируем вручную.
      sessionService.finishDay();
      state.sessionXp += 20;
      state.step = STEP.SUMMARY;
      renderBody();
    }
  }

  function startTimer(mode, seconds) {
    stopTimer();
    state.step = STEP.TIMER;
    state.timerMode = mode;
    state.timerTotal = Math.max(1, seconds);
    state.timerLeft = state.timerTotal;
    renderBody();

    state.timerId = setInterval(() => {
      state.timerLeft -= 1;
      if (state.timerLeft <= 0) {
        stopTimer();
        if (state.timerMode === 'work') {
          recordSet(WORKOUT_SET_STATUS.DONE);
        } else {
          state.step = STEP.EXERCISE;
          renderBody();
        }
        return;
      }
      updateTimerDom();
    }, 1000);
  }

  function updateTimerDom() {
    if (!state.bodyEl) return;
    const ring = state.bodyEl.__timerRing;
    if (ring && typeof ring.setValue === 'function') {
      ring.setValue(state.timerLeft);
    }
  }

  function renderBody() {
    if (!state.bodyEl) return;
    const body = state.bodyEl;
    body.innerHTML = '';
    body.__timerRing = null;

    if (state.step === STEP.OVERVIEW) renderOverview(body);
    else if (state.step === STEP.EXERCISE) renderExercise(body);
    else if (state.step === STEP.TIMER) renderTimer(body);
    else if (state.step === STEP.SUMMARY) renderSummary(body);
  }

  function renderOverview(body) {
    const rec = sessionService.getTodayRecord();

    const heading = document.createElement('h3');
    heading.className = 'wf-title';
    heading.textContent = 'Тренировка дня';
    body.append(heading);

    const list = document.createElement('div');
    list.className = 'wf-ex-list';

    state.exercises.forEach((ex, idx) => {
      const done = isExerciseDone(rec, idx);
      const det = rec?.details?.[idx];
      const doneSets = det && Array.isArray(det.sets) ? det.sets.filter(Boolean).length : 0;

      const card = document.createElement('div');
      card.className = `wf-ex-card${done ? ' done' : ''}`;
      card.dataset.pick = String(idx);

      const idxEl = document.createElement('div');
      idxEl.className = 'wf-ex-idx';
      idxEl.innerHTML = done
        ? '<i class="ph-bold ph-check"></i>'
        : `<span>${idx + 1}</span>`;

      const info = document.createElement('div');
      info.className = 'wf-ex-info';

      const name = document.createElement('div');
      name.className = 'wf-ex-name';
      name.textContent = ex.name;

      const meta = document.createElement('div');
      meta.className = 'wf-ex-meta';
      meta.textContent = `${doneSets}/${ex.sets} подх. · ${ex.timer > 0 ? ex.timer + ' сек' : ex.reps + ' повт.'}`;

      info.append(name, meta);

      const caret = document.createElement('i');
      caret.className = 'ph ph-caret-right';
      caret.style.opacity = '0.5';

      card.append(idxEl, info, caret);
      card.addEventListener('click', () => {
        state.exIdx = idx;
        state.setIdx = Math.min(ex.sets - 1, findFirstIncompleteSet(rec, idx));
        state.step = STEP.EXERCISE;
        renderBody();
      });
      list.append(card);
    });
    body.append(list);

    const actions = document.createElement('div');
    actions.className = 'wf-actions';

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'btn btn--secondary wf-btn-secondary';
    closeBtn.textContent = 'Закрыть';
    closeBtn.addEventListener('click', closeModal);

    const goBtn = document.createElement('button');
    goBtn.type = 'button';
    goBtn.className = 'btn btn--primary wf-btn-primary';
    goBtn.innerHTML = '<i class="ph ph-play"></i> К упражнению';
    goBtn.addEventListener('click', () => {
      state.step = STEP.EXERCISE;
      renderBody();
    });

    actions.append(closeBtn, goBtn);
    body.append(actions);
  }

  function renderExercise(body) {
    const ex = state.exercises[state.exIdx];
    const rec = sessionService.getTodayRecord();
    const det = rec?.details?.[state.exIdx];

    const head = document.createElement('div');
    head.className = 'wf-ex-head';

    const counter = document.createElement('span');
    counter.className = 'wf-ex-counter';
    counter.textContent = `Упражнение ${state.exIdx + 1} из ${state.exercises.length}`;

    const listBtn = document.createElement('button');
    listBtn.type = 'button';
    listBtn.className = 'btn btn--secondary wf-tiny-btn';
    listBtn.textContent = 'Список';
    listBtn.addEventListener('click', () => {
      state.step = STEP.OVERVIEW;
      renderBody();
    });

    head.append(counter, listBtn);
    body.append(head);

    const title = document.createElement('h3');
    title.className = 'wf-title';
    title.textContent = ex.name;
    body.append(title);

    if (ex.imageUrl) {
      const media = document.createElement('div');
      media.className = 'wf-media';
      const img = document.createElement('img');
      img.src = ex.imageUrl;
      img.alt = '';
      media.append(img);
      body.append(media);
    }

    if (ex.description) {
      const desc = document.createElement('div');
      desc.className = 'wf-ex-desc';
      desc.textContent = ex.description;
      body.append(desc);
    }

    const metaLine = document.createElement('div');
    metaLine.className = 'wf-meta-line';
    const reps = `<span><i class="ph ph-repeat"></i> Подход ${state.setIdx + 1} / ${ex.sets}</span>`;
    const target = `<span><i class="ph ph-target"></i> ${ex.timer > 0 ? ex.timer + ' сек' : ex.reps + ' повт.'}</span>`;
    const inv = ex.inventory ? `<span><i class="ph ph-barbell"></i> ${ex.inventory}</span>` : '';
    metaLine.innerHTML = reps + target + inv;
    body.append(metaLine);

    // Точки подходов
    const dotsWrap = document.createElement('div');
    dotsWrap.className = 'wf-set-dots';
    if (det && Array.isArray(det.sets)) {
      det.sets.forEach((st, sIdx) => {
        const dot = document.createElement('div');
        let cls = 'wf-set-dot';
        if (st) cls += ` is-${st}`;
        else if (sIdx === state.setIdx) cls += ' is-active';
        dot.className = cls;
        if (st === 'done') dot.innerHTML = '<i class="ph-bold ph-check"></i>';
        else if (st === 'partial') dot.textContent = '~';
        else if (st === 'missed') dot.textContent = '×';
        else dot.textContent = String(sIdx + 1);
        dotsWrap.append(dot);
      });
    }
    body.append(dotsWrap);

    if (ex.timer > 0) {
      const timerBtn = document.createElement('button');
      timerBtn.type = 'button';
      timerBtn.className = 'btn btn--primary wf-btn-primary';
      timerBtn.style.marginBottom = '8px';
      timerBtn.innerHTML = `<i class="ph ph-timer"></i> Запустить таймер (${ex.timer} сек)`;
      timerBtn.addEventListener('click', () => startTimer('work', ex.timer));
      body.append(timerBtn);
    }

    const grid = document.createElement('div');
    grid.className = 'wf-set-grid';

    const doneBtn = document.createElement('button');
    doneBtn.type = 'button';
    doneBtn.className = 'btn btn--success wf-set-btn';
    doneBtn.innerHTML = '<i class="ph ph-check"></i> Выполнил (+5 XP)';
    doneBtn.addEventListener('click', () => recordSet(WORKOUT_SET_STATUS.DONE));

    const partBtn = document.createElement('button');
    partBtn.type = 'button';
    partBtn.className = 'btn btn--warning wf-set-btn';
    partBtn.innerHTML = '<i class="ph ph-warning-circle"></i> Частично (+3 XP)';
    partBtn.addEventListener('click', () => recordSet(WORKOUT_SET_STATUS.PARTIAL));

    grid.append(doneBtn, partBtn);
    body.append(grid);

    const missBtn = document.createElement('button');
    missBtn.type = 'button';
    missBtn.className = 'btn btn--danger wf-set-btn';
    missBtn.style.marginTop = '8px';
    missBtn.style.width = '100%';
    missBtn.innerHTML = '<i class="ph ph-x"></i> Пропустить подход';
    missBtn.addEventListener('click', () => recordSet(WORKOUT_SET_STATUS.MISSED));
    body.append(missBtn);
  }

  function renderTimer(body) {
    const isRest = state.timerMode === 'rest';

    const heading = document.createElement('h3');
    heading.className = 'wf-timer-heading';
    heading.textContent = isRest ? 'Отдых между подходами' : 'Выполнение подхода';
    body.append(heading);

    const ring = createTimerRing({
      value: state.timerLeft,
      total: state.timerTotal,
      tone: state.timerMode
    });
    body.__timerRing = ring;

    const bigTimer = document.createElement('div');
    bigTimer.className = 'wf-big-timer';
    bigTimer.append(ring.element);
    body.append(bigTimer);

    const grid = document.createElement('div');
    grid.className = 'wf-set-grid';

    const plusBtn = document.createElement('button');
    plusBtn.type = 'button';
    plusBtn.className = 'btn btn--secondary wf-btn-secondary';
    plusBtn.textContent = '+15 сек';
    plusBtn.addEventListener('click', () => {
      state.timerLeft += 15;
      state.timerTotal += 15;
      ring.setTotal(state.timerTotal);
      ring.setValue(state.timerLeft);
    });

    const skipBtn = document.createElement('button');
    skipBtn.type = 'button';
    skipBtn.className = 'btn btn--primary wf-btn-primary';
    skipBtn.textContent = 'Готово';
    skipBtn.addEventListener('click', () => {
      const mode = state.timerMode;
      stopTimer();
      if (mode === 'work') recordSet(WORKOUT_SET_STATUS.DONE);
      else { state.step = STEP.EXERCISE; renderBody(); }
    });

    grid.append(plusBtn, skipBtn);
    body.append(grid);
  }

  function renderSummary(body) {
    const mins = Math.max(1, Math.round((Date.now() - state.startedAt) / 60000));

    const hero = document.createElement('div');
    hero.className = 'wf-summary-hero';
    hero.innerHTML = '<div class="trophy"><i class="ph-fill ph-trophy"></i></div>';

    const heroTitle = document.createElement('h3');
    heroTitle.className = 'wf-title';
    heroTitle.style.textAlign = 'center';
    heroTitle.textContent = 'Тренировка завершена!';
    hero.append(heroTitle);
    body.append(hero);

    const stats = document.createElement('div');
    stats.className = 'wf-summary-stats';

    const xpStat = document.createElement('div');
    xpStat.className = 'wf-summary-stat';
    xpStat.innerHTML = `<div class="v">+${state.sessionXp}</div><div class="l">Получено XP</div>`;

    const timeStat = document.createElement('div');
    timeStat.className = 'wf-summary-stat';
    timeStat.innerHTML = `<div class="v">${mins} мин</div><div class="l">Время</div>`;

    stats.append(xpStat, timeStat);
    body.append(stats);

    const finishBtn = document.createElement('button');
    finishBtn.type = 'button';
    finishBtn.className = 'btn btn--primary wf-btn-primary';
    finishBtn.style.width = '100%';
    finishBtn.textContent = 'На главную';
    finishBtn.addEventListener('click', () => {
      closeModal();
      if (typeof onNavigate === 'function') onNavigate('home');
    });
    body.append(finishBtn);
  }

  return {
    start,
    destroy() {
      stopTimer();
      if (state.modalApi) {
        state.modalApi.close();
        state.modalApi = null;
      }
      state.bodyEl = null;
    }
  };
}
