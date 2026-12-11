import { eventLog } from '../diagnostics.js';
import { formatEntry } from '../event-log.js';
import { el } from './dom.js';

const TEXT = Object.freeze({
  empty: 'Nessun evento registrato.',
  hint: 'Strumento di diagnostica: ultimi 200 eventi di riproduzione, con ora e stato dello schermo. Contiene gli id dei video riprodotti: non pubblicarlo. Nessuna chiave API.',
  cleared: 'Registro svuotato.',
  copied: 'Registro copiato.',
  copyFailed: 'Non riesco a copiare: seleziona il testo dell’elenco e copialo a mano.',
  listLabel: 'Eventi registrati',
});

/** Contenuto del gruppo "Registro eventi" delle Impostazioni (vedi js/event-log.js). */
export function eventLogPanel() {
  const list = el('ol', { class: 'event-log__list' });
  const box = el('div', { class: 'event-log', attrs: { role: 'region', tabindex: '0', 'aria-label': TEXT.listLabel } }, [list]);
  const message = el('p', { class: 'form-message', attrs: { role: 'status' } });
  const copy = el('button', { class: 'btn', text: 'Copia', attrs: { type: 'button' } });
  const clear = el('button', { class: 'btn btn--danger', text: 'Svuota', attrs: { type: 'button' } });

  function paint() {
    const entries = eventLog.entries();
    if (entries.length === 0) list.replaceChildren(el('li', { class: 'event-log__empty', text: TEXT.empty }));
    else list.replaceChildren(...entries.map((entry) => el('li', { class: 'event-log__item', text: formatEntry(entry) })));
    copy.disabled = entries.length === 0;
    clear.disabled = entries.length === 0;
    box.scrollTop = box.scrollHeight;
  }

  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(eventLog.text());
      message.textContent = TEXT.copied;
    } catch {
      message.textContent = TEXT.copyFailed;
    }
  });
  clear.addEventListener('click', () => {
    eventLog.clear();
    message.textContent = TEXT.cleared;
    paint();
  });
  paint();
  return [
    el('p', { class: 'hint', text: TEXT.hint }),
    box,
    el('div', { class: 'button-row' }, [copy, clear]),
    message,
  ];
}
