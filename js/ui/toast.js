import { TOAST_MS } from '../config.js';
import { el } from './dom.js';
/**
 * Un solo toast per volta (gli altri in fila), dentro .stage: non copre mai
 * video, mini-player o barra. `host` è una regione persistente role="status" aria-live="polite" (in index.html).
 * `announce` scrive nella regione aria-live `live`.
 *
 * `toast(message, { urgent, action, durationMs })` restituisce { dismiss }.
 * Con `action: { label, onAction }` il toast contiene un pulsante: si chiude
 * solo con il pulsante, allo scadere del tempo o con `dismiss()` (non al tocco
 * sul testo). Il tempo si ferma mentre il puntatore o il focus sono sul toast.
 */
export function createFeedback(host, live) {
  const pending = [];
  let showing = false;
  let closeCurrent = null;
  function next() {
    const entry = pending.shift();
    if (!entry) {
      showing = false;
      closeCurrent = null;
      return;
    }
    showing = true;
    const { message, urgent, action, durationMs } = entry;
    // Il contenitore #toast-host è già una regione role="status": solo i toast urgenti hanno un proprio role="alert".
    const node = el('div', { class: action ? 'toast toast--action' : 'toast', attrs: urgent ? { role: 'alert' } : {} }, [el('span', { text: message })]);
    let timer = 0;
    const close = () => {
      clearTimeout(timer);
      node.remove();
      entry.closed = true;
      next();
    };
    const start = () => {
      clearTimeout(timer);
      timer = setTimeout(close, durationMs);
    };
    closeCurrent = close;
    if (action) {
      const button = el('button', { class: 'btn toast__action', text: action.label, attrs: { type: 'button' } });
      button.addEventListener('click', () => {
        close();
        action.onAction();
      });
      node.append(button);
      node.addEventListener('pointerenter', () => clearTimeout(timer));
      node.addEventListener('pointerleave', start);
      node.addEventListener('focusin', () => clearTimeout(timer));
      node.addEventListener('focusout', start);
    } else {
      node.addEventListener('click', close);
    }
    start();
    host.replaceChildren(node);
  }
  return {
    toast(message, { urgent = false, action = null, durationMs = TOAST_MS } = {}) {
      const entry = { message, urgent, action, durationMs, closed: false };
      pending.push(entry);
      if (!showing) next();
      return {
        dismiss() {
          if (entry.closed) return;
          const waiting = pending.indexOf(entry);
          if (waiting >= 0) {
            pending.splice(waiting, 1);
            entry.closed = true;
          } else if (closeCurrent) {
            closeCurrent();
          }
        },
      };
    },
    announce(message) {
      live.textContent = '';
      live.textContent = message;
    },
  };
}
