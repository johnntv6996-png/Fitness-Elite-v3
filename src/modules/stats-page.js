// modules/stats-page.js
// Приведено к v2 (modules/stats.js): 4 метрики + недельный бар-чарт подходов +
// календарь месяца + история тренировок (12 последних). Без canvas — всё div+CSS.
// Данные: gamificationService.getState() для метрик, storage.get('history') для
// записей по дням ({date, dayName, exercises, details, skipped, xpDayAwarded}).

import { createCard } from '../ui/primitives/card.js';
import { createModal } from '../ui/primitives/modal.js';
import { todayStr, getDayName, getTodayIndex } from '../core/math.js';

const SHORT_DAYS = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];

// Локальная дата YYYY-MM-DD (без UTC-сдвига).
function fmtDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDays(dateStr, delta) {
  const d = new Date(dateStr + 'T00:00:00');
  d.setDate(d.getDate() + delta);
  return fmtDate(d);
}

// Статус дня из записи истории (как в v2 getDayStatus).
function getDayStatus(rec) {
  if (!rec) return 'none';
  if (rec.skipped) return 'skipped';
  if (rec.xpDayAwarded) return 'done';
  if ((rec.exercises && rec.exercises.length > 0) || countCompletedSets(rec) > 0) return 'partial';
  return 'none';
}

function countCompletedSets(rec) {
  if (!rec || !Array.isArray(rec.details)) return 0;
  let n = 0;
  for (const det of rec.details) {
    if (Array.isArray(det.sets)) {
      for (const s of det.sets) {
        if (s === 'done' || s === 'partial') n += 1;
      }
    }
  }
  return n;
}

export function createStatsPage({
  statsService,
  gamificationService,
  storage,
  events,
  diagnostics,
  toastHost
} = {}) {
  if (!gamificationService) throw new Error('StatsPage: gamificationService is required');
  if (!storage) throw new Error('StatsPage: storage is required');
  if (!events) throw new Error('StatsPage: events is required');

  const element = document.createElement('section');
  element.className = 'stats-page';

  let calMonth = new Date().getMonth();
  let calYear = new Date().getFullYear();
  const unsubs = [];

  function getHistory() {
    const h = storage.get('history');
    return Array.isArray(h) ? h : [];
  }

  function findRecord(history, dateStr) {
    return history.find((r) => r && r.date === dateStr) || null;
  }

  function renderHeader() {
    const title = document.createElement('h1');
    title.className = 'page-title';
    title.innerHTML = '<i class="ph ph-chart-line-up"></i> Статистика';
    element.append(title);
  }

  // === 4 метрики ===
  function renderMetrics() {
    const st = gamificationService.getState();
    const yes = st.workoutsCompleted || 0;
    const no = st.skippedDates?.length || 0;
    const regularity = (yes + no) > 0 ? Math.round((yes / (yes + no)) * 100) : 0;
    const totalXp = st.totalXp || 0;
    const streak = st.streak || 0;

    const grid = document.createElement('div');
    grid.className = 'stats-grid';
    const metrics = [
      { val: yes, lbl: 'тренировок' },
      { val: streak, lbl: 'стрик' },
      { val: regularity + '%', lbl: 'регулярность' },
      { val: totalXp, lbl: 'всего XP' }
    ];
    for (const m of metrics) {
      const box = document.createElement('div');
      box.className = 'stat-box';
      box.innerHTML = `<div class="val">${m.val}</div><div class="lbl">${m.lbl}</div>`;
      grid.append(box);
    }
    element.append(grid);
  }

  // === Недельный бар-чарт подходов ===
  function renderWeeklyChart() {
    const history = getHistory();
    const today = todayStr();
    const maxSets = 1;

    const card = document.createElement('div');
    card.className = 'cal-card';
    const head = document.createElement('div');
    head.className = 'cal-head';
    head.innerHTML = '<span style="display:flex;align-items:center;gap:8px;font-weight:600;font-size:0.95em"><i class="ph ph-chart-bar" style="color:var(--color-accent)"></i> Подходы за 7 дней</span><span style="font-size:0.75em;opacity:0.6">объём работы</span>';
    card.append(head);

    const chart = document.createElement('div');
    chart.style.cssText = 'display:flex;align-items:flex-end;justify-content:space-between;gap:6px;height:100px;padding:8px 4px 0';
    let maxVal = 1;
    const dayData = [];
    for (let i = 6; i >= 0; i--) {
      const dateStr = addDays(today, -i);
      const rec = findRecord(history, dateStr);
      const sets = countCompletedSets(rec);
      dayData.push({ dateStr, sets, status: getDayStatus(rec) });
      if (sets > maxVal) maxVal = sets;
    }
    for (let i = 0; i < dayData.length; i++) {
      const d = dayData[i];
      const col = document.createElement('div');
      col.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:4px;flex:1;min-width:0';
      const barWrap = document.createElement('div');
      barWrap.style.cssText = 'width:100%;max-width:32px;height:84px;display:flex;align-items:flex-end';
      const bar = document.createElement('div');
      const heightPct = d.sets > 0 ? Math.max(14, Math.round((d.sets / maxVal) * 100)) : 6;
      let bg = 'rgba(255,255,255,0.08)';
      if (d.status === 'done') bg = 'linear-gradient(180deg,var(--color-success),#16a34a)';
      else if (d.status === 'partial') bg = 'linear-gradient(180deg,var(--color-warning),#d97706)';
      else if (d.status === 'skipped') bg = 'var(--color-danger)';
      bar.style.cssText = `width:100%;height:${heightPct}%;background:${bg};border-radius:4px 4px 0 0;transition:height 0.3s ease`;
      barWrap.append(bar);
      const num = document.createElement('div');
      num.style.cssText = 'font-size:0.72em;font-weight:600;color:var(--color-text)';
      num.textContent = d.sets > 0 ? d.sets : '';
      const dow = new Date(d.dateStr + 'T00:00:00').getDay();
      const lbl = document.createElement('div');
      lbl.style.cssText = `font-size:0.7em;opacity:0.7;${d.dateStr === today ? 'color:var(--color-accent);font-weight:700' : ''}`;
      lbl.textContent = SHORT_DAYS[dow];
      col.append(num, barWrap, lbl);
      chart.append(col);
    }
    card.append(chart);
    element.append(card);
  }

  // === Календарь месяца ===
  function renderCalendar() {
    const history = getHistory();
    const today = todayStr();

    const card = document.createElement('div');
    card.className = 'cal-card';
    const head = document.createElement('div');
    head.className = 'cal-head';
    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'cal-nav-btn';
    prevBtn.innerHTML = '<i class="ph ph-caret-left"></i>';
    prevBtn.addEventListener('click', () => {
      calMonth -= 1;
      if (calMonth < 0) { calMonth = 11; calYear -= 1; }
      rerender();
    });
    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'cal-nav-btn';
    nextBtn.innerHTML = '<i class="ph ph-caret-right"></i>';
    nextBtn.addEventListener('click', () => {
      calMonth += 1;
      if (calMonth > 11) { calMonth = 0; calYear += 1; }
      rerender();
    });
    const monthLabel = document.createElement('span');
    monthLabel.style.cssText = 'font-weight:600;font-size:0.95em';
    monthLabel.textContent = `${MONTHS[calMonth]} ${calYear}`;
    head.append(prevBtn, monthLabel, nextBtn);
    card.append(head);

    const weekdays = document.createElement('div');
    weekdays.className = 'cal-weekdays';
    for (const wd of ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']) {
      const w = document.createElement('div');
      w.textContent = wd;
      weekdays.append(w);
    }
    card.append(weekdays);

    const daysGrid = document.createElement('div');
    daysGrid.className = 'cal-days';
    const firstDate = new Date(calYear, calMonth, 1);
    const startOffset = (firstDate.getDay() + 6) % 7;
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    for (let i = 0; i < startOffset; i++) {
      const empty = document.createElement('div');
      empty.className = 'cal-day empty';
      daysGrid.append(empty);
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const rec = findRecord(history, dateStr);
      const status = getDayStatus(rec);
      const cell = document.createElement('div');
      cell.className = 'cal-day' + (status !== 'none' ? ' ' + status : '') + (dateStr === today ? ' today' : '');
      cell.dataset.date = dateStr;
      cell.textContent = String(day);
      cell.addEventListener('click', () => openDayModal(dateStr, rec));
      daysGrid.append(cell);
    }
    card.append(daysGrid);
    element.append(card);
  }

  // === История тренировок (12 последних) ===
  function renderHistory() {
    const history = getHistory();
    const recent = history.slice().reverse().slice(0, 12);

    const card = document.createElement('div');
    card.className = 'cal-card';
    const h3 = document.createElement('h3');
    h3.style.cssText = 'margin:0 0 12px;font-family:var(--font-display);color:var(--color-accent);font-size:1.1em';
    h3.innerHTML = '<i class="ph ph-clock-countdown"></i> История тренировок';
    card.append(h3);

    if (!recent.length) {
      const empty = document.createElement('div');
      empty.style.cssText = 'text-align:center;padding:24px 8px;opacity:0.6;font-size:0.9em';
      empty.textContent = 'Пока нет записей. Заверши первую тренировку!';
      card.append(empty);
      element.append(card);
      return;
    }

    for (const rec of recent) {
      const status = getDayStatus(rec);
      const item = document.createElement('div');
      item.className = 'hist-item ' + status;
      const left = document.createElement('div');
      left.style.cssText = 'min-width:0';
      const dateLine = document.createElement('div');
      dateLine.style.cssText = 'font-weight:600;font-size:0.9em';
      const d = rec.date ? new Date(rec.date + 'T00:00:00') : null;
      const dLabel = d ? `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3).toLowerCase()}` : rec.date;
      dateLine.textContent = `${dLabel} · ${rec.dayName || ''}`;
      left.append(dateLine);
      const right = document.createElement('div');
      right.style.cssText = 'font-size:0.8em;opacity:0.8;text-align:right;flex-shrink:0';
      let label = 'В процессе';
      if (status === 'done') label = 'Завершено';
      else if (status === 'skipped') label = 'Пропущено';
      const sets = countCompletedSets(rec);
      right.textContent = status === 'skipped' ? label : `${label} · ${sets} подх.`;
      item.append(left, right);
      item.addEventListener('click', () => openDayModal(rec.date, rec));
      card.append(item);
    }
    element.append(card);
  }

  // === Модалка дня ===
  function openDayModal(dateStr, rec) {
    const d = new Date(dateStr + 'T00:00:00');
    const dayName = getDayName((d.getDay() + 6) % 7);
    const wrap = document.createElement('div');
    wrap.style.cssText = 'display:flex;flex-direction:column;gap:10px;margin:8px 0';

    const dateHead = document.createElement('div');
    dateHead.style.cssText = 'font-family:var(--font-display);color:var(--color-accent);font-size:1.1em';
    dateHead.textContent = `${dateStr} · ${dayName}`;
    wrap.append(dateHead);

    if (!rec) {
      const empty = document.createElement('div');
      empty.style.cssText = 'opacity:0.7;text-align:center;padding:16px';
      empty.textContent = 'В этот день тренировки не было.';
      wrap.append(empty);
    } else if (rec.skipped) {
      const skipped = document.createElement('div');
      skipped.style.cssText = 'color:var(--color-danger);display:flex;align-items:center;gap:8px;padding:12px;background:rgba(248,113,113,0.1);border-radius:10px';
      skipped.innerHTML = '<i class="ph ph-x-circle"></i> День пропущен';
      wrap.append(skipped);
    } else if (Array.isArray(rec.details) && rec.details.length) {
      for (const det of rec.details) {
        const exCard = document.createElement('div');
        exCard.style.cssText = 'background:var(--color-bg);padding:12px;border-radius:10px';
        const name = document.createElement('div');
        name.style.cssText = 'font-weight:600;color:var(--color-accent);margin-bottom:8px;font-size:0.95em';
        name.textContent = det.name || det.exerciseId || 'Упражнение';
        exCard.append(name);
        const setsRow = document.createElement('div');
        setsRow.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap';
        const sets = Array.isArray(det.sets) ? det.sets : [];
        for (let i = 0; i < sets.length; i++) {
          const dot = document.createElement('span');
          const s = sets[i];
          dot.style.cssText = 'width:26px;height:26px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:0.7em;font-weight:700;border:1px solid var(--color-border)';
          if (s === 'done') { dot.style.background = 'var(--color-success)'; dot.style.color = '#000'; dot.textContent = '✓'; }
          else if (s === 'partial') { dot.style.background = 'var(--color-warning)'; dot.style.color = '#000'; dot.textContent = '~'; }
          else if (s === 'missed') { dot.style.background = 'var(--color-danger)'; dot.style.color = '#fff'; dot.textContent = '×'; }
          else { dot.textContent = String(i + 1); }
          setsRow.append(dot);
        }
        exCard.append(setsRow);
        wrap.append(exCard);
      }
    } else {
      const empty = document.createElement('div');
      empty.style.cssText = 'opacity:0.7;text-align:center;padding:16px';
      empty.textContent = 'Нет данных о подходах.';
      wrap.append(empty);
    }

    createModal({ title: 'День', content: wrap, closeOnOverlay: true, closeOnEscape: true });
  }

  function rerender() {
    element.innerHTML = '';
    renderHeader();
    renderMetrics();
    renderWeeklyChart();
    renderCalendar();
    renderHistory();
  }

  rerender();

  unsubs.push(
    events.on('gamification:updated', () => rerender()),
    events.on('session:day-finished', () => rerender()),
    events.on('session:set-recorded', () => rerender()),
    events.on('data:imported', () => rerender()),
    events.on('data:cleared', () => rerender())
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
