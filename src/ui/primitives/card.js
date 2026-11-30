// ui/primitives/card.js
// Карточка — базовый визуальный контейнер модулей.
// В v3 модули создавали .card div вручную через document.createElement
// и писали inline-стили. Здесь — единый контракт.

/**
 * @param {{title?:string, icon?:string, subtitle?:string, body?:HTMLElement|HTMLElement[], actions?:HTMLElement|HTMLElement[], accent?:boolean}} opts
 */
export function createCard({
  title = null,
  icon = null,
  subtitle = null,
  body = null,
  actions = null,
  accent = false
} = {}) {
  const card = document.createElement('section');
  card.className = accent ? 'card card--accent' : 'card';

  if (title || icon) {
    const header = document.createElement('header');
    header.className = 'card-header';

    if (icon) {
      const iconEl = document.createElement('i');
      iconEl.className = `ph ${icon}`;
      iconEl.setAttribute('aria-hidden', 'true');
      header.append(iconEl);
    }

    const titles = document.createElement('div');
    titles.className = 'card-titles';
    if (title) {
      const h = document.createElement('h3');
      h.className = 'card-title';
      h.textContent = title;
      titles.append(h);
    }
    if (subtitle) {
      const s = document.createElement('p');
      s.className = 'card-subtitle';
      s.textContent = subtitle;
      titles.append(s);
    }
    header.append(titles);
    card.append(header);
  }

  if (body) {
    const bodyEl = document.createElement('div');
    bodyEl.className = 'card-body';
    if (Array.isArray(body)) {
      bodyEl.append(...body.filter(Boolean));
    } else {
      bodyEl.append(body);
    }
    card.append(bodyEl);
  }

  if (actions) {
    const actionsEl = document.createElement('div');
    actionsEl.className = 'card-actions';
    if (Array.isArray(actions)) {
      actionsEl.append(...actions.filter(Boolean));
    } else {
      actionsEl.append(actions);
    }
    card.append(actionsEl);
  }

  return card;
}
