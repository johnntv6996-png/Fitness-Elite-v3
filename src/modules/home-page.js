import { showToast } from '../ui/primitives/toast.js';

// Главная страница — приведена к v2 (modules/welcome.js).
// Структура сверху вниз: карточка уровня/XP → приветствие → круглая кнопка
// старта + Позже/Пропустить → статус-баннер → сетка метрик → мотивация →
// справка «Как получать XP» (нативный <details>).

const MOTIVATION_THRESHOLDS = [
  { min: 60, icon: 'ph-trophy', text: 'Ты непобедим' },
  { min: 30, icon: 'ph-lightning', text: 'Молния! Так держать!' },
  { min: 14, icon: 'ph-rocket-launch', text: 'Две недели силы!' },
  { min: 7, icon: 'ph-target', text: 'Неделя огня — отличный темп!' },
  { min: 3, icon: 'ph-flame', text: 'Разгорается! Не останавливайся!' },
  { min: 1, icon: 'ph-flame', text: 'Искра зажжена — продолжай!' },
  { min: 0, icon: 'ph-rocket-launch', text: 'Начни свой путь сегодня!' }
];

function getMotivation(streak, isDoneToday) {
  if (isDoneToday) return { icon: 'ph-check-circle', text: 'Отличная работа! Так держать!' };
  const s = Math.max(0, streak || 0);
  return MOTIVATION_THRESHOLDS.find((t) => s >= t.min) || MOTIVATION_THRESHOLDS[MOTIVATION_THRESHOLDS.length - 1];
}

export function createHomePage({
  gamificationService,
  settingsService,
  planService,
  sessionService,
  storage,
  events,
  confirmation,
  onNavigate,
  onStartWorkout,
  toastHost
} = {}) {
  if (!gamificationService) throw new Error('HomePage: gamificationService is required');
  if (!settingsService) throw new Error('HomePage: settingsService is required');
  if (!planService) throw new Error('HomePage: planService is required');
  if (!sessionService) throw new Error('HomePage: sessionService is required');
  if (!storage) throw new Error('HomePage: storage is required');
  if (!events) throw new Error('HomePage: events is required');
  if (!confirmation) throw new Error('HomePage: confirmation is required');

  const element = document.createElement('div');
  element.className = 'home-stack';

  function getTodayPlanItems() {
    return planService.getTodayPlan();
  }

  // Рендер аватара (data:image или ph-иконка) — как в v2 shell.renderAvatarHTML.
  function renderAvatar(box, avatar) {
    box.innerHTML = '';
    if (typeof avatar === 'string' && avatar.indexOf('data:image') === 0) {
      const img = document.createElement('img');
      img.src = avatar;
      img.alt = '';
      img.style.cssText = 'width:100%;height:100%;object-fit:cover';
      box.append(img);
    } else {
      const ic = document.createElement('i');
      const cls = /^(ph-[a-z0-9-]+)$/.test(avatar || '') ? avatar : 'ph-user-circle';
      ic.className = `ph ${cls}`;
      ic.style.cssText = 'font-size:1.6em;color:var(--color-accent)';
      box.append(ic);
    }
  }

  // Статус-баннер дня — 3 состояния (пропущен/завершён/в процессе).
  // Соответствует v2 renderStatus.
  function buildStatusBanner(isDoneToday, isSkippedToday, isSessionInProgress, sessionProgress) {
    if (isSkippedToday) {
      return makeBanner('ph-x-circle', 'День пропущен', 'Можно передумать и начать тренировку', 'var(--color-danger)', 'rgba(248,113,113,0.1)');
    }
    if (isDoneToday) {
      const done = sessionProgress?.done || 0;
      const total = sessionProgress?.total || 0;
      return makeBanner('ph-check-circle', 'Тренировка проведена', `${done}/${total} упражнений`, 'var(--color-success)', 'rgba(74,222,128,0.1)');
    }
    if (isSessionInProgress && sessionProgress.total > 0) {
      return makeBanner('ph-hourglass', 'Тренировка в процессе', 'Продолжи, чтобы закрыть день', 'var(--color-warning)', 'rgba(251,191,36,0.1)');
    }
    return null;
  }

  function makeBanner(icon, title, sub, accent, bg) {
    const b = document.createElement('div');
    b.className = 'w-fade w-delay-4 home-status-banner';
    b.style.cssText = `background:${bg};border-left:3px solid ${accent};border-radius:12px;padding:12px 14px;margin-bottom:16px;display:flex;align-items:center;gap:10px`;
    b.innerHTML = `
      <i class="ph ${icon}" style="font-size:1.4em;color:${accent};flex-shrink:0"></i>
      <div style="min-width:0">
        <div style="font-weight:700;color:${accent};font-size:0.95em">${title}</div>
        <div style="font-size:0.78em;color:var(--color-text-secondary);margin-top:2px">${sub}</div>
      </div>
    `;
    return b;
  }

  function render() {
    const st = gamificationService.getState();
    const settings = settingsService.getSettings();
    const todayStr = gamificationService.todayStr();
    const dayName = gamificationService.getTodayDayName();
    const planItems = getTodayPlanItems();

    const lvl = st.level || 1;
    const xp = st.xp || 0;
    const need = gamificationService.xpForLevel(lvl);
    const pct = need > 0 ? Math.min(100, Math.round((xp / need) * 100)) : 0;
    const lvlIcon = gamificationService.getLevelIcon(lvl);

    const isDoneToday = st.lastWorkoutDate === todayStr;
    const isSkippedToday = Array.isArray(st.skippedDates) && st.skippedDates.includes(todayStr);
    const isDeferredToday = st.deferredDate === todayStr;
    const sessionProgress = sessionService.getTodayProgress();
    const isSessionInProgress = sessionService.isTodayInProgress();

    element.innerHTML = '';

    // 1. Карточка уровня и XP — align-items:center, цифра 1.8em, иконка w-pulse.
    const lvlCard = document.createElement('div');
    lvlCard.className = 'home-card home-card-gold w-fade w-glow';
    lvlCard.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
        <div style="display:flex;align-items:center;gap:10px">
          <i class="ph ${lvlIcon} w-icon w-pulse" style="font-size:1.8em;color:var(--color-accent);line-height:1"></i>
          <span style="font-family:var(--font-display);font-size:1.8em;font-weight:900;color:var(--color-accent);line-height:1">${lvl}</span>
          <span style="font-size:0.75em;opacity:0.7;line-height:1">уровень</span>
        </div>
        <div style="text-align:right">
          <div style="font-size:0.75em;opacity:0.7">XP</div>
          <div style="font-size:1em;font-weight:700">
            <span style="color:var(--color-accent)">${xp}</span><span style="font-size:0.7em;opacity:0.6">/${need}</span>
          </div>
        </div>
      </div>
      <div style="height:6px;background:var(--color-bg);border-radius:3px;overflow:hidden">
        <div class="w-xp-bar" style="height:100%;width:${pct}%;background:linear-gradient(90deg,var(--color-accent),var(--color-accent-light));border-radius:3px"></div>
      </div>
    `;

    // 2. Карточка приветствия — аватар 52×52, «Приветствую», счётчик справа.
    const greetCard = document.createElement('div');
    greetCard.className = 'home-card w-fade w-delay-1';
    greetCard.style.cssText = 'display:flex;align-items:center;gap:12px';

    const avWrap = document.createElement('div');
    avWrap.className = 'home-avatar';
    avWrap.style.cssText = 'width:52px;height:52px;border-radius:50%;border:2px solid var(--color-border-accent);background:var(--color-bg);display:flex;align-items:center;justify-content:center;flex-shrink:0;overflow:hidden';
    renderAvatar(avWrap, settings.avatar || null);

    const greetText = document.createElement('div');
    greetText.style.cssText = 'flex:1;min-width:0';
    const greeting = settings.name ? `Приветствую, ${settings.name}!` : 'Приветствую!';
    greetText.innerHTML = `
      <div style="font-size:1.1em;font-weight:600;color:var(--color-accent);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${greeting}</div>
      <div style="font-size:0.85em;opacity:0.7;margin-top:2px">Сегодня <strong>${dayName}</strong></div>
    `;

    const planCount = document.createElement('div');
    planCount.style.cssText = 'font-size:0.8em;color:var(--color-accent);text-align:right;flex-shrink:0;display:flex;align-items:center;gap:4px';
    planCount.innerHTML = `<i class="ph ph-list-checks"></i> ${planItems.length ? planItems.length + ' упр.' : 'нет плана'}`;

    greetCard.append(avWrap, greetText, planCount);

    // 3. Круглая кнопка старта — 4 состояния (как в v2 start-circle).
    const circleWrap = document.createElement('div');
    circleWrap.className = 'w-fade w-delay-2';
    circleWrap.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:16px;margin-bottom:16px';

    const startBtn = document.createElement('button');
    startBtn.type = 'button';
    startBtn.className = 'start-circle';

    const disAttr = isDoneToday ? 'disabled style="opacity:0.6;cursor:not-allowed"' : '';

    if (isDoneToday) {
      startBtn.disabled = true;
      startBtn.style.opacity = '0.6';
      startBtn.style.cursor = 'not-allowed';
      startBtn.innerHTML = '<i class="ph ph-check-circle"></i><span>Готово</span><small>закрыт</small>';
    } else if (isSkippedToday) {
      startBtn.style.borderColor = 'var(--color-warning)';
      startBtn.innerHTML = '<i class="ph ph-arrow-counterclockwise"></i><span>Вернуться</span><small>передумал?</small>';
    } else if (planItems.length > 0) {
      startBtn.innerHTML = `<i class="ph ph-play-circle"></i><span>Начать</span><small>${planItems.length} упр.</small>`;
    } else {
      startBtn.innerHTML = '<i class="ph ph-calendar-plus"></i><span>План</span>';
    }

    startBtn.addEventListener('click', async () => {
      if (isDoneToday) return;
      if (isSkippedToday) {
        const ok = await confirmation.confirm({
          title: 'Отменить пропуск',
          message: 'Отменить пропуск сегодняшней тренировки и начать заново?',
          confirmText: 'Вернуться'
        });
        if (!ok) return;
        sessionService.unskipToday();
        if (typeof onStartWorkout === 'function') onStartWorkout();
        return;
      }
      if (!planItems.length) {
        if (typeof onNavigate === 'function') onNavigate('plan');
        return;
      }
      if (typeof onStartWorkout === 'function') onStartWorkout();
    });

    circleWrap.append(startBtn);

    // 4. Кнопки «Позже» и «Пропустить».
    const smallButtons = document.createElement('div');
    smallButtons.className = 'w-fade w-delay-2';
    smallButtons.style.cssText = 'display:flex;gap:8px;width:100%;max-width:320px;margin:0 auto 16px';

    const laterBtn = document.createElement('button');
    laterBtn.type = 'button';
    laterBtn.className = 'btn w-btn btn-secondary';
    laterBtn.style.cssText = 'flex:1;min-width:0;padding:10px;font-size:0.85em';
    laterBtn.innerHTML = '<i class="ph ph-clock"></i> Позже';
    laterBtn.disabled = isDoneToday || isSkippedToday;
    laterBtn.addEventListener('click', () => {
      gamificationService.deferToday();
      if (toastHost) showToast(toastHost, 'Напомню через 3 часа ⏰');
    });

    const skipBtn = document.createElement('button');
    skipBtn.type = 'button';
    skipBtn.className = 'btn w-btn w-skip';
    skipBtn.style.cssText = 'flex:1;min-width:0;padding:10px;font-size:0.85em';
    skipBtn.innerHTML = '<i class="ph ph-x"></i> Пропустить';
    skipBtn.disabled = isDoneToday || isSkippedToday;
    skipBtn.addEventListener('click', async () => {
      const ok = await confirmation.confirm({
        title: 'Пропустить тренировку',
        message: 'Пропустить сегодняшнюю тренировку? Текущий стрик обнулится.'
      });
      if (!ok) return;
      gamificationService.skipToday();
      if (toastHost) showToast(toastHost, 'День отмечен как пропущенный', { variant: 'error' });
    });

    smallButtons.append(laterBtn, skipBtn);

    // 5. Статус-баннер (только если есть статус).
    const statusBanner = buildStatusBanner(isDoneToday, isSkippedToday, isSessionInProgress, sessionProgress);

    // 6. Сетка метрик — auto-fit, иконки 1.5em, streak с w-pulse.
    const metricsGrid = document.createElement('div');
    metricsGrid.className = 'w-fade w-delay-3';
    metricsGrid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(100px,1fr));gap:8px;margin:16px 0';

    const metrics = [
      { icon: 'ph-flame w-pulse', val: st.streak || 0, label: 'стрик' },
      { icon: 'ph-barbell', val: st.workoutsCompleted || 0, label: 'тренировок' },
      { icon: 'ph-lightning', val: st.totalXp || 0, label: 'всего XP' }
    ];

    for (const m of metrics) {
      const box = document.createElement('div');
      box.className = 'home-card w-card w-fade w-delay-3';
      box.style.cssText = 'padding:12px 8px;text-align:center;margin-bottom:0';
      box.innerHTML = `
        <i class="ph ${m.icon}" style="font-size:1.5em;color:var(--color-accent);display:block;margin-bottom:4px"></i>
        <div style="font-size:1.3em;font-weight:700;color:var(--color-accent);margin-top:4px;line-height:1">${m.val}</div>
        <div style="font-size:0.7em;opacity:0.7;margin-top:3px">${m.label}</div>
      `;
      metricsGrid.append(box);
    }

    // 7. Мотивация — 7 порогов с иконками.
    const mot = getMotivation(st.streak, isDoneToday);
    const motCard = document.createElement('div');
    motCard.className = 'home-card w-fade w-delay-4';
    motCard.style.cssText = 'padding:12px 16px;border-left:3px solid var(--color-accent);font-size:0.9em;display:flex;align-items:center;gap:10px;margin-bottom:16px';
    motCard.innerHTML = `<i class="ph ${mot.icon} w-icon" style="font-size:1.3em;color:var(--color-accent)"></i><div style="color:var(--color-accent);font-weight:600">${mot.text}</div>`;

    // 8. Справка «Как получать XP» — нативный <details>, 5 пунктов.
    const helpCard = document.createElement('details');
    helpCard.className = 'home-card w-fade w-delay-4 app-hint';
    helpCard.style.cssText = 'padding:12px 16px;font-size:0.8em;opacity:0.85;margin-bottom:0';
    helpCard.innerHTML = `
      <summary style="font-weight:600;color:var(--color-accent);margin-bottom:8px;display:flex;align-items:center;gap:8px;cursor:pointer;list-style:none">
        <i class="ph ph-info"></i> Как получать XP
      </summary>
      <div style="margin-top:8px;line-height:1.6;display:flex;flex-direction:column;gap:4px">
        <div><i class="ph ph-check" style="color:var(--color-success)"></i> Подход: <strong>+5 XP</strong></div>
        <div><i class="ph ph-warning-circle" style="color:var(--color-warning)"></i> Частично: <strong>+3 XP</strong></div>
        <div><i class="ph ph-flag-checkered" style="color:var(--color-success)"></i> Упражнение: <strong>+15 XP</strong></div>
        <div><i class="ph ph-trophy" style="color:var(--color-success)"></i> День: <strong>+20 XP</strong></div>
        <div><i class="ph ph-chart-bar" style="color:var(--color-success)"></i> Опрос: <strong>+10 XP</strong></div>
      </div>
    `;

    element.append(lvlCard, greetCard, circleWrap, smallButtons);
    if (statusBanner) element.append(statusBanner);
    element.append(metricsGrid, motCard, helpCard);
  }

  render();

  const unsubGam = events.on('gamification:updated', render);
  // Видимость подсказок управляется через body.hints-hidden (CSS), поэтому
  // перерисовывать главную при изменении только disableHints не нужно — это
  // вызывало «прыжок» блоков (полный re-render с анимацией w-fade).
  // Перерисовываем, только если изменилось имя пользователя.
  let lastName = settingsService.getSettings().name;
  const unsubSet = events.on('settings:updated', () => {
    const newName = settingsService.getSettings().name;
    if (newName !== lastName) {
      lastName = newName;
      render();
    }
  });
  const unsubSession = events.on('session:set-recorded', render);
  const unsubDayFinished = events.on('session:day-finished', render);
  const unsubUnskipped = events.on('session:unskipped', render);

  return {
    element,
    destroy() {
      unsubGam();
      unsubSet();
      unsubSession();
      unsubDayFinished();
      unsubUnskipped();
      element.remove();
    }
  };
}
