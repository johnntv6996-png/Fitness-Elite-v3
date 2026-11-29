// modules/achievements-page.js
// Страница всех достижений: разблокированные + заблокированные.
// Раньше (reference) был только toast-баннер при разблокировке —
// пользователь не видел полного списка и прогресса.
// Теперь: отдельная страница с сеткой карточек.

import { showToast } from '../ui/primitives/toast.js';
import { ACHIEVEMENTS_LIST } from '../services/gamification-service.js';

export function createAchievementsPage({
  gamificationService,
  events,
  toastHost
} = {}) {
  if (!gamificationService) throw new Error('AchievementsPage: gamificationService is required');
  if (!events) throw new Error('AchievementsPage: events is required');

  const element = document.createElement('section');
  element.className = 'achievements-page';
  const unsubs = [];
  let gridEl;
  let summaryEl;

  function renderHeader() {
    const title = document.createElement('h1');
    title.className = 'page-title';
    title.innerHTML = '<i class="ph ph-trophy"></i> Достижения';
    element.append(title);
  }

  // Блок прогресса — inline (как в v2), НЕ в createCard: золотая рамка,
  // «Открыто наград: N из M» слева, процент справа, бар прогресса.
  function renderSummary() {
    const unlocked = gamificationService.getAchievements();
    const unlockedCount = Object.keys(unlocked).length;
    const total = ACHIEVEMENTS_LIST.length;
    const pct = total > 0 ? Math.round((unlockedCount / total) * 100) : 0;

    summaryEl = document.createElement('div');
    summaryEl.className = 'ach-progress';
    summaryEl.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
        <div style="font-size:0.9em">Открыто наград: <strong style="color:var(--color-accent)">${unlockedCount} из ${total}</strong></div>
        <div style="font-weight:700;color:var(--color-accent)">${pct}%</div>
      </div>
      <div class="ach-progress-bar"><div class="ach-progress-fill" style="width:${pct}%"></div></div>
    `;
    element.append(summaryEl);
  }

  // Сетка ачивок — .ach-grid с auto-fill, карточки .ach-card.
  function renderGrid() {
    const unlocked = gamificationService.getAchievements();
    const state = gamificationService.getState();

    gridEl = document.createElement('div');
    gridEl.className = 'ach-grid';

    for (const item of ACHIEVEMENTS_LIST) {
      const unlockInfo = unlocked[item.id];
      const isUnlocked = Boolean(unlockInfo);

      const card = document.createElement('div');
      card.className = isUnlocked ? 'ach-card unlocked' : 'ach-card';

      // Бейдж 46×46: залочено — ph outline серый; открыто — ph-fill золотой со свечением.
      const badge = document.createElement('div');
      badge.className = 'ach-badge';
      const badgeIcon = document.createElement('i');
      badgeIcon.className = isUnlocked
        ? `ph-fill ${item.icon || 'ph-trophy'}`
        : `ph ${item.icon || 'ph-trophy'}`;
      badge.append(badgeIcon);

      const info = document.createElement('div');
      info.style.cssText = 'flex:1;min-width:0';
      const name = document.createElement('div');
      name.className = 'ach-name';
      name.textContent = item.name;
      const desc = document.createElement('div');
      desc.className = 'ach-desc';
      desc.textContent = item.desc;
      info.append(name, desc);

      if (isUnlocked) {
        const dateEl = document.createElement('div');
        dateEl.className = 'ach-date';
        dateEl.innerHTML = `<i class="ph ph-check-circle"></i> Получено ${unlockInfo.date || ''}`;
        info.append(dateEl);
      }

      card.append(badge, info);
      gridEl.append(card);
    }

    element.append(gridEl);
  }

  function rerender() {
    summaryEl?.remove();
    gridEl?.remove();
    summaryEl = null;
    gridEl = null;
    renderSummary();
    renderGrid();
  }

  renderHeader();
  renderSummary();
  renderGrid();

  unsubs.push(
    events.on('achievement:unlocked', () => rerender()),
    events.on('gamification:updated', () => rerender()),
    events.on('data:cleared', () => rerender()),
    events.on('data:imported', () => rerender())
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
