import { BaseComponent } from './base-component.js';

export class Button extends BaseComponent {
  constructor({
    text = '',
    variant = 'secondary',
    type = 'button',
    onClick = null
  } = {}) {
    super('button', `btn btn--${variant}`);

    this.element.type = type;
    this.setText(text);

    if (onClick) {
      this.element.addEventListener('click', onClick);
    }
  }

  setDisabled(disabled) {
    this.element.disabled = Boolean(disabled);
    return this;
  }
}