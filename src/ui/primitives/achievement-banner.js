// ui/primitives/achievement-banner.js
// Полноэкранный баннер разблокировки достижения.
// Вынесен из main.js (там был inline на 16 строк с inline-стилями).
// showAchievementBanner(item) — показывает баннер и авто-скрывает через 4с.

export function showAchievementBanner(item) {
  if (!item) return;

  const banner = document.createElement('div');
  banner.className = 'achievement-banner';
  banner.setAttribute('role', 'alert');
  banner.setAttribute('aria-live', 'assertive');

  const icon = document.createElement('i');
  icon.className = `ph-fill ${item.icon || 'ph-trophy'} achievement-banner-icon`;
  icon.setAttribute('aria-hidden', 'true');

  const text = document.createElement('div');
  text.className = 'achievement-banner-text';

  const title = document.createElement('div');
  title.className = 'achievement-banner-title';
  title.textContent = 'Достижение разблокировано!';

  const desc = document.createElement('div');
  desc.className = 'achievement-banner-desc';
  // name и desc из ACHIEVEMENTS_LIST — доверенные данные, безопасно.
  const strong = document.createElement('strong');
  strong.textContent = item.name || '';
  desc.append(strong, document.createTextNode(` — ${item.desc || ''}`));

  text.append(title, desc);
  banner.append(icon, text);
  document.body.append(banner);

  requestAnimationFrame(() => banner.classList.add('is-visible'));

  const hideTimer = setTimeout(() => {
    banner.classList.remove('is-visible');
    setTimeout(() => banner.remove(), 550);
  }, 4000);

  // Клик по баннеру — закрыть раньше
  banner.addEventListener('click', () => {
    clearTimeout(hideTimer);
    banner.classList.remove('is-visible');
    setTimeout(() => banner.remove(), 550);
  });
}
