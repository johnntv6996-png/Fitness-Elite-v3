// ui/primitives/achievement-banner.js
// Перенос window.showAchievementToast из reference/app/bootstrap.js.
// Тост достижения + конфетти-частицы (achievement-particles).
// CSS-классы (.achievement-toast, .achievement-particle) — те же,
// что в components.css reference, стили визуала — в темах.
// Отличия: ES-модуль, без глобальных функций.

const MAX_TOASTS = 3;

function ensureParticles() {
  let el = document.getElementById('achievementParticles');
  if (!el) {
    el = document.createElement('div');
    el.className = 'achievement-particles';
    el.id = 'achievementParticles';
    document.body.appendChild(el);
  }
  return el;
}

function spawnParticles(count = 24) {
  const host = ensureParticles();
  const colors = ['#d4af37', '#f4d03f', '#4ade80', '#60a5fa', '#ff2bd6'];
  for (let i = 0; i < count; i++) {
    const p = document.createElement('div');
    p.className = 'achievement-particle';
    p.style.left = `${Math.random() * 100}%`;
    p.style.top = `${Math.random() * 30}%`;
    p.style.background = colors[Math.floor(Math.random() * colors.length)];
    p.style.animationDelay = `${Math.random() * 0.4}s`;
    p.style.animationDuration = `${1.2 + Math.random() * 0.8}s`;
    host.appendChild(p);
    setTimeout(() => p.remove(), 2200);
  }
}

export function showAchievementBanner(name, description, icon) {
  icon = icon || 'ph-trophy';

  let container = document.getElementById('achievementContainer');
  if (!container) {
    container = document.createElement('div');
    container.id = 'achievementContainer';
    document.body.appendChild(container);
  }
  if (container.children.length >= MAX_TOASTS) container.firstChild.remove();

  const toast = document.createElement('div');
  toast.className = 'achievement-toast';
  toast.innerHTML =
    `<i class="ph-fill ${icon} ach-icon"></i>` +
    '<div class="ach-text">' +
      '<div class="ach-title">🏆 Достижение разблокировано!</div>' +
      `<div class="ach-desc"><strong>${name || ''}</strong> — ${description || ''}</div>` +
    '</div>';
  container.appendChild(toast);

  setTimeout(() => toast.classList.add('show'), 50);
  spawnParticles();
  setTimeout(() => {
    toast.classList.remove('show');
    setTimeout(() => toast.remove(), 600);
  }, 4000);
}
