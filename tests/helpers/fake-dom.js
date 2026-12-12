// DOM minimo per provare le schermate in Node (nessuna dipendenza): elementi, attributi, eventi, ricerca per selettore semplice e focus.
// Supporta solo ciò che usano js/ui/*.js nei test; non è un browser.
class FakeNode {
  constructor(tag) {
    this.localName = tag;
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.parentNode = null;
    this.attrs = new Map();
    this.listeners = {};
    this.hidden = false;
    this.value = '';
    this.checked = false;
    this.disabled = false;
    this.className = '';
    this.tabIndex = 0;
  }
  get dataset() {
    const out = {};
    for (const [key, value] of this.attrs) if (key.startsWith('data-')) out[key.slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase())] = value;
    return out;
  }
  setAttribute(key, value) {
    this.attrs.set(key, String(value));
    if (key === 'class') this.className = String(value);
  }
  getAttribute(key) {
    return this.attrs.has(key) ? this.attrs.get(key) : null;
  }
  removeAttribute(key) {
    this.attrs.delete(key);
  }
  adopt(node) {
    const child = typeof node === 'string' ? Object.assign(new FakeNode('#text'), { own: node }) : node;
    child.remove();
    child.parentNode = this;
    return child;
  }
  append(...nodes) {
    for (const node of nodes) this.children.push(this.adopt(node));
  }
  prepend(...nodes) {
    this.children.unshift(...nodes.map((node) => this.adopt(node)));
  }
  replaceChildren(...nodes) {
    for (const child of this.children) child.parentNode = null;
    this.children = [];
    this.append(...nodes);
  }
  remove() {
    if (this.parentNode === null) return;
    this.parentNode.children.splice(this.parentNode.children.indexOf(this), 1);
    this.parentNode = null;
  }
  replaceWith(node) {
    const parent = this.parentNode;
    const index = parent.children.indexOf(this);
    node.remove();
    parent.children[index] = node;
    node.parentNode = parent;
    this.parentNode = null;
  }
  get firstChild() {
    return this.children[0] ?? null;
  }
  get textContent() {
    return this.localName === '#text' ? this.own : this.children.map((child) => child.textContent).join('');
  }
  set textContent(value) {
    this.replaceChildren(...(value === '' ? [] : [String(value)]));
  }
  contains(node) {
    for (let current = node; current; current = current.parentNode) if (current === this) return true;
    return false;
  }
  addEventListener(type, listener) {
    (this.listeners[type] ??= []).push(listener);
  }
  removeEventListener(type, listener) {
    this.listeners[type] = (this.listeners[type] ?? []).filter((known) => known !== listener);
  }
  dispatch(type, extra = {}) {
    const event = { type, target: this, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, ...extra };
    for (let node = this; node; node = node.parentNode) for (const listener of node.listeners[type] ?? []) listener(event);
    return event;
  }
  click() {
    if (this.getAttribute('type') === 'submit') {
      for (let node = this.parentNode; node; node = node.parentNode) if (node.localName === 'form') return node.dispatch('submit', { submitter: this });
    }
    return this.dispatch('click');
  }
  focus() {
    if (fakeDocument.body.contains(this)) fakeDocument.activeElement = this;
  }
  matches(selector) {
    const parts = selector.match(/(\.[\w-]+)|(\[[^\]]+\])|^[a-z0-9]+/gi) ?? [];
    return parts.every((part) => {
      if (part.startsWith('.')) return this.className.split(/\s+/).includes(part.slice(1));
      if (part.startsWith('[')) {
        const [, name, op = '', wanted] = part.match(/\[([\w-]+)(?:([\^$]?)="(.*)")?\]/);
        const value = this.attrs.get(name);
        if (wanted === undefined) return value !== undefined;
        if (value === undefined) return false;
        return op === '^' ? value.startsWith(wanted) : op === '$' ? value.endsWith(wanted) : value === wanted;
      }
      return this.localName === part;
    });
  }
  all() {
    const out = [];
    const walk = (node) => {
      for (const child of node.children) {
        out.push(child);
        walk(child);
      }
    };
    walk(this);
    return out;
  }
  querySelectorAll(selector) {
    const options = selector.split(',').map((part) => part.trim());
    return this.all().filter((node) => options.some((option) => node.matches(option)));
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] ?? null;
  }
  get id() {
    return this.getAttribute('id');
  }
}
const body = new FakeNode('body');
export const fakeDocument = {
  body,
  activeElement: null,
  hidden: false,
  title: '',
  listeners: {},
  getElementById: (id) => body.all().find((node) => node.id === id) ?? null,
  createElement: (tag) => new FakeNode(tag),
  createElementNS: (ns, tag) => new FakeNode(tag),
  addEventListener(type, listener) {
    (this.listeners[type] ??= []).push(listener);
  },
  removeEventListener(type, listener) {
    this.listeners[type] = (this.listeners[type] ?? []).filter((known) => known !== listener);
  },
};
const storage = new Map();
/** Installa i globali del browser usati dalle schermate. Va chiamata prima di importare i moduli di js/ui. */
export function installFakeDom() {
  globalThis.document = fakeDocument;
  globalThis.HTMLElement = FakeNode;
  globalThis.CSS = { escape: (text) => String(text) };
  globalThis.window = { addEventListener() {}, removeEventListener() {} };
  Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
  globalThis.location = { hash: '' };
  globalThis.localStorage = {
    getItem: (key) => (storage.has(key) ? storage.get(key) : null),
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: (key) => storage.delete(key),
  };
}
export const text = (node) => node.textContent.replace(/\s+/g, ' ').trim();
export const buttonWithText = (container, label) => container.querySelectorAll('button').find((node) => text(node) === label) ?? null;
export const tick = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));
export async function until(condition, tries = 200) {
  for (let i = 0; i < tries; i += 1) {
    if (condition()) return;
    await tick();
  }
  throw new Error('condizione non raggiunta');
}
