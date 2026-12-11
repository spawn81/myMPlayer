import { TOAST_MS } from '../config.js';
import { el } from './dom.js';

/**
 * Un solo toast per volta (gli altri in fila), dentro .stage: non copre mai
 * video, mini-player o barra. `announce` scrive nella regione aria-live.
 */
export function createFeedback(host, live) {
  const pending = [];
  let showing = false;

  function next() {
    const entry = pending.shift();
    if (!entry) {
      showing = false;
      return;
    }
    showing = true;
    const node = el('p', { class: 'toast', text: entry.message, attrs: { role: entry.urgent ? 'alert' : 'status' } });
    let timer = 0;
    const close = () => {
      clearTimeout(timer);
      node.remove();
      next();
    };
    node.addEventListener('click', close);
    timer = setTimeout(close, TOAST_MS);
    host.replaceChildren(node);
  }

  return {
    toast(message, { urgent = false } = {}) {
      pending.push({ message, urgent });
      if (!showing) next();
    },
    announce(message) {
      live.textContent = '';
      live.textContent = message;
    },
  };
}
