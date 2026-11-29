export class BaseComponent {
  #element;

  constructor(tagName = 'div', className = '') {
    this.#element = document.createElement(tagName);

    if (className) {
      this.#element.className = className;
    }
  }

  get element() {
    return this.#element;
  }

  mount(parent) {
    parent.append(this.#element);
    return this;
  }

  unmount() {
    this.#element.remove();
    return this;
  }

  setText(text) {
    this.#element.textContent = text;
    return this;
  }

  addClass(className) {
    this.#element.classList.add(className);
    return this;
  }

  removeClass(className) {
    this.#element.classList.remove(className);
    return this;
  }

  append(child) {
    this.#element.append(child);
    return this;
  }
}