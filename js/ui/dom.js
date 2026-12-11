const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Crea un elemento. Il testo entra solo come textContent, mai come HTML.
 * options: { class, text, attrs: { nome: valore } } (valore false/null/undefined = attributo assente, true = vuoto).
 */
export function el(tag, options = {}, children = []) {
  const node = document.createElement(tag);
  if (options.class) node.className = options.class;
  if (options.text !== undefined) node.textContent = options.text;
  for (const [name, value] of Object.entries(options.attrs ?? {})) {
    if (value === false || value === null || value === undefined) continue;
    node.setAttribute(name, value === true ? '' : String(value));
  }
  node.append(...children);
  return node;
}

export function icon(name, fill = false) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', fill ? 'icon icon--fill' : 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(SVG_NS, 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}

let idCounter = 0;
export function uniqueId(prefix) {
  idCounter += 1;
  return `${prefix}-${idCounter}`;
}

export function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '—:—';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}
/** Pulsante a icona 48×48. `key` e `action` servono a ritrovarlo dopo un ridisegno (data-focus, data-action). */
export function iconButton(name, label, key, action, disabled = false) {
  const button = el('button', {
    class: 'icon-btn',
    attrs: { type: 'button', 'aria-label': label, 'aria-disabled': disabled ? 'true' : null, 'data-focus': key, 'data-action': action },
  });
  button.append(icon(name));
  return button;
}
