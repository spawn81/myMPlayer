import { el, uniqueId } from './dom.js';

/**
 * Schede (APG tabs). manual=true: le frecce spostano solo il focus e si
 * attiva con Invio/Spazio; manual=false: la scheda si attiva col focus.
 * Il pannello controllato va creato dal chiamante con `panelId`.
 * `onReselect(id)`, facoltativo: tocco (o Invio/Spazio) sulla scheda già attiva, es. per tornare all'elenco da un dettaglio.
 * Una scheda può avere `detail` (testo breve, es. un conteggio) che compare sotto il nome; `className` aggiunge classi al contenitore.
 */
export function createTabs({ label, tabs, selected, manual, panelId, onSelect, onReselect, className = '' }) {
  const prefix = uniqueId('tab');
  const list = el('div', { class: `tabs${className === '' ? '' : ` ${className}`}`, attrs: { role: 'tablist', 'aria-label': label } });
  const buttons = new Map();
  let current = selected;

  function paint() {
    for (const [id, button] of buttons) {
      const active = id === current;
      button.setAttribute('aria-selected', String(active));
      button.tabIndex = active ? 0 : -1;
    }
  }

  function choose(id) {
    if (id === current) return;
    current = id;
    paint();
    onSelect(id);
  }

  function move(fromId, delta) {
    const ids = tabs.map((tab) => tab.id);
    const index = (ids.indexOf(fromId) + delta + ids.length) % ids.length;
    const target = buttons.get(ids[index]);
    target.focus();
    if (!manual) choose(ids[index]);
  }

  for (const tab of tabs) {
    const button = el(
      'button',
      {
        class: 'tab',
        text: tab.detail === undefined ? tab.label : undefined,
        attrs: { type: 'button', role: 'tab', id: `${prefix}-${tab.id}`, 'aria-controls': panelId },
      },
      tab.detail === undefined ? [] : [el('span', { text: tab.label }), el('span', { class: 'tab__detail', text: tab.detail })],
    );
    button.addEventListener('click', () => {
      if (tab.id === current) onReselect?.(tab.id);
      else choose(tab.id);
    });
    button.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowRight') move(tab.id, 1);
      else if (event.key === 'ArrowLeft') move(tab.id, -1);
      else if (event.key === 'Home') move(tabs[0].id, 0);
      else if (event.key === 'End') move(tabs[tabs.length - 1].id, 0);
      else return;
      event.preventDefault();
    });
    buttons.set(tab.id, button);
    list.append(button);
  }
  paint();

  return { element: list, tabButtonId: (id) => `${prefix}-${id}` };
}
