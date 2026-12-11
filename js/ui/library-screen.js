import { MAX_QUEUE_LENGTH } from '../config.js';
import { thumbnailUrl } from '../url.js';
import { el, icon } from './dom.js';
import { quoted } from './messages.js';
import { pageHeading } from './router.js';

const UNPLAYABLE_LABEL = 'Non riproducibile';

function iconButton(name, label, key, action, disabled = false) {
  const button = el('button', {
    class: 'icon-btn',
    attrs: { type: 'button', 'aria-label': label, 'aria-disabled': disabled ? 'true' : null, 'data-focus': key, 'data-action': action },
  });
  button.append(icon(name));
  return button;
}

function mount(outlet, ctx) {
  let reordering = false;
  let confirming = false;
  let wantFocus = null;
  let shown = '';

  const count = el('p', { class: 'hint', attrs: { id: 'queue-count' } });
  const reorderButton = el('button', { class: 'btn', text: 'Riordina', attrs: { type: 'button', 'aria-pressed': 'false', 'data-focus': 'reorder' } });
  const clearButton = el('button', { class: 'btn', text: 'Svuota', attrs: { type: 'button', 'data-focus': 'clear' } });
  const tools = el('div', { class: 'button-row' }, [reorderButton, clearButton]);
  const confirmBox = el('div', { class: 'block', attrs: { role: 'group', 'aria-label': 'Conferma', hidden: true } });
  const body = el('div');
  const head = el('div', { class: 'group-head' }, [el('h2', { class: 'section-title', text: 'Coda' }), tools]);
  outlet.replaceChildren(pageHeading('Libreria'), el('section', { class: 'group' }, [head, count, confirmBox, body]));

  function say(message) {
    ctx.announce(message);
  }

  function focusAfterPaint() {
    if (wantFocus === null) return;
    const target = outlet.querySelector(`[data-focus="${CSS.escape(wantFocus)}"]`) ?? outlet.querySelector('[data-focus="fallback"]');
    wantFocus = null;
    target?.focus();
  }

  function queueRow(item, position, queue) {
    const isCurrent = position === queue.index;
    const meta = [];
    if (isCurrent) {
      const bars = el('span', { class: 'eq', attrs: { 'aria-hidden': 'true' } }, [el('i'), el('i'), el('i')]);
      meta.push(el('span', { class: 'row__now' }, [bars, el('span', { text: 'In riproduzione' })]));
    }
    if (item.channel !== '') meta.push(el('span', { class: 'row__meta', text: item.channel }));
    if (item.unplayable === true) {
      const flag = el('span', { class: 'row__flag' }, [icon('alert'), el('span', { text: UNPLAYABLE_LABEL })]);
      meta.push(flag);
    }
    const details = [
      el('span', { class: 'row__cover' }, [
        el('img', { attrs: { src: thumbnailUrl(item.id), alt: '', width: 80, height: 45, loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' } }),
      ]),
      el('span', { class: 'row__text' }, [el('span', { class: 'row__title', text: item.title }), ...meta]),
    ];
    const context = `${quoted(item.title)}${item.channel ? `, ${item.channel}` : ''}${item.unplayable === true ? `. ${UNPLAYABLE_LABEL}` : ''}`;
    const row = el('li', { class: 'row row--queue', attrs: { 'data-id': item.id, 'aria-current': isCurrent ? 'true' : null } });
    if (reordering) {
      const up = iconButton('up', `Sposta su ${quoted(item.title)}`, `${item.id}:up`, 'up', position === 0);
      const down = iconButton('down', `Sposta giù ${quoted(item.title)}`, `${item.id}:down`, 'down', position === queue.items.length - 1);
      row.append(el('div', { class: 'row__main row__main--static' }, details), up, down);
      for (const [button, delta, edge] of [[up, -1, 'in cima'], [down, 1, 'in fondo']]) {
        button.addEventListener('click', () => {
          const to = position + delta;
          if (to < 0 || to >= queue.items.length) {
            say(`${quoted(item.title)} è già ${edge}.`);
            return;
          }
          wantFocus = `${item.id}:${button.dataset.action}`;
          if (ctx.moveItem(position, to)) say(`${quoted(item.title)} spostato in posizione ${to + 1} di ${queue.items.length}`);
        });
      }
      return row;
    }
    const play = el('button', { class: 'row__main', attrs: { type: 'button', 'aria-label': `Riproduci ${context}`, 'data-focus': `${item.id}:play` } }, details);
    play.addEventListener('click', () => ctx.playQueueAt(position));
    const remove = iconButton('close', `Rimuovi ${quoted(item.title)} dalla coda`, `${item.id}:remove`, 'remove');
    remove.addEventListener('click', () => {
      const neighbour = queue.items[position + 1] ?? queue.items[position - 1];
      wantFocus = neighbour ? `${neighbour.id}:remove` : 'fallback';
      const result = ctx.removeAt(position);
      if (result === null) return;
      const left = ctx.getQueue().items.length;
      const tail = result.ended && left > 0 ? ' Fine della coda.' : '';
      say(`${quoted(result.removed.title)} rimosso dalla coda. ${left === 1 ? '1 brano' : `${left} brani`}.${tail}`);
    });
    row.append(play, remove);
    return row;
  }

  function paintConfirm() {
    const noButton = el('button', { class: 'btn', text: 'Annulla', attrs: { type: 'button', 'data-focus': 'cancel-clear' } });
    const yesButton = el('button', { class: 'btn btn--danger', text: 'Svuota', attrs: { type: 'button' } });
    noButton.addEventListener('click', () => {
      confirming = false;
      wantFocus = 'clear';
      say('Operazione annullata');
      paint();
    });
    yesButton.addEventListener('click', () => {
      confirming = false;
      reordering = false;
      wantFocus = 'fallback';
      ctx.clearQueue();
      say('Coda svuotata');
      paint();
    });
    confirmBox.replaceChildren(el('p', { text: 'Svuotare la coda?' }), el('div', { class: 'button-row' }, [yesButton, noButton]));
  }

  function paint() {
    const queue = ctx.getQueue();
    const total = queue.items.length;
    const signature = JSON.stringify([queue.items.map((item) => [item.id, item.title, item.channel, item.unplayable === true]), queue.index, reordering, confirming]);
    count.textContent = `${total === 1 ? '1 brano' : `${total} brani`}${total >= MAX_QUEUE_LENGTH ? ` (massimo ${MAX_QUEUE_LENGTH})` : ''}`;
    tools.hidden = total === 0;
    reorderButton.setAttribute('aria-pressed', String(reordering));
    reorderButton.disabled = confirming;
    clearButton.disabled = confirming;
    if (signature === shown) return;
    shown = signature;
    // Se un aggiornamento (es. il titolo di un brano) ridisegna l'elenco, il focus resta sull'elemento in cui era.
    const active = document.activeElement;
    if (wantFocus === null && active instanceof HTMLElement && outlet.contains(active) && active.dataset.focus) wantFocus = active.dataset.focus;
    confirmBox.hidden = !confirming;
    if (confirming) paintConfirm();
    if (total === 0) {
      const search = el('a', { class: 'btn btn--primary', text: 'Cerca qualcosa da ascoltare', attrs: { href: '#/cerca', 'data-focus': 'fallback' } });
      body.replaceChildren(el('div', { class: 'block' }, [el('p', { text: 'La coda è vuota.' }), search]));
    } else {
      const list = el('ol', { class: 'rows card' });
      queue.items.forEach((item, position) => list.append(queueRow(item, position, queue)));
      body.replaceChildren(list);
    }
    if (confirming && wantFocus === null) wantFocus = 'cancel-clear';
    focusAfterPaint();
  }

  reorderButton.addEventListener('click', () => {
    reordering = !reordering;
    wantFocus = 'reorder';
    say(reordering ? 'Modalità Riordina attiva' : 'Modalità Riordina disattivata');
    paint();
  });
  clearButton.addEventListener('click', () => {
    confirming = true;
    paint();
  });

  paint();
  return ctx.subscribe(paint);
}

export const libraryRoute = { name: 'libreria', pattern: /^\/libreria/, title: 'Libreria', mount };
