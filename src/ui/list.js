import { BaseComponent } from './base-component.js';

export class List extends BaseComponent {
  constructor({ className = 'list' } = {}) {
    super('div', className);
  }

  render(items, renderItem) {
    this.element.innerHTML = '';

    if (!items.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'Нет данных';
      this.append(empty);
      return;
    }

    for (const item of items) {
      const node = renderItem(item);

      if (node instanceof Node) {
        this.append(node);
      }
    }
  }
}