import { MAX_QUEUE_LENGTH } from '../config.js';
import { isEpisode } from '../kind.js';
import { thumbnailUrl } from '../url.js';
import { el, icon, iconButton } from './dom.js';
import { quoted, trackCount } from './messages.js';
import { createNameForm, reportSave } from './playlist-forms.js';
import { createPlaylistPicker } from './playlist-picker.js';
const UNPLAYABLE_LABEL = 'Non riproducibile';
/** Coda: elenco, riordino, svuotamento, salvataggio come playlist e "Aggiungi a playlist" per riga. Restituisce la funzione che toglie gli ascoltatori. */
export function mountQueue(outlet, ctx) {
  let reordering = false;
  let confirming = false;
  let saving = false;
  let menuFor = null;
  let pickerFor = null;
  let wantFocus = null;
  let shown = '';

  const count = el('p', { class: 'hint', attrs: { id: 'queue-count' } });
  const reorderButton = el('button', { class: 'btn', text: 'Riordina', attrs: { type: 'button', 'aria-pressed': 'false', 'data-focus': 'reorder' } });
  const clearButton = el('button', { class: 'btn', text: 'Svuota', attrs: { type: 'button', 'data-focus': 'clear' } });
  const saveButton = el('button', { class: 'btn', text: 'Salva come playlist', attrs: { type: 'button', 'aria-expanded': 'false', 'data-focus': 'save' } });
  const tools = el('div', { class: 'button-row' }, [reorderButton, clearButton, saveButton]);
  const saveBox = el('div', { attrs: { hidden: true } });
  const confirmBox = el('div', { class: 'block', attrs: { role: 'group', 'aria-label': 'Conferma', hidden: true } });
  const body = el('div');
  const head = el('div', { class: 'group-head' }, [el('h2', { class: 'section-title', text: 'Coda' }), tools]);
  outlet.replaceChildren(el('section', { class: 'group' }, [head, count, confirmBox, saveBox, body]));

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
    if (isEpisode(item)) meta.push(el('span', { class: 'row__meta', text: ctx.progress.isListened(item.id) ? 'Podcast · Ascoltato' : 'Podcast' }));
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
    const menu = iconButton('more', `Azioni per ${quoted(item.title)}`, `${item.id}:menu`, 'menu');
    menu.setAttribute('aria-expanded', String(menuFor === item.id));
    menu.addEventListener('click', () => {
      menuFor = menuFor === item.id ? null : item.id;
      pickerFor = null;
      wantFocus = menuFor === null ? `${item.id}:menu` : `${item.id}:kind`;
      paint();
    });
    row.append(play, menu, remove);
    if (menuFor === item.id) {
      const episode = isEpisode(item);
      const kind = el('button', {
        class: 'btn',
        text: episode ? 'Segna come musica' : 'Segna come podcast',
        attrs: { type: 'button', 'aria-label': `${episode ? 'Segna come musica' : 'Segna come podcast'}: ${quoted(item.title)}`, 'data-focus': `${item.id}:kind` },
      });
      kind.addEventListener('click', () => {
        wantFocus = `${item.id}:kind`;
        ctx.setKind(item.id, episode ? 'video' : 'episode');
        say(`${quoted(item.title)}: ${episode ? 'musica' : 'podcast'}`);
      });
      const toPlaylist = el('button', {
        class: 'btn',
        text: 'Aggiungi a playlist',
        attrs: { type: 'button', 'aria-expanded': String(pickerFor === item.id), 'aria-label': `Aggiungi ${quoted(item.title)} a una playlist`, 'data-focus': `${item.id}:addpl` },
      });
      toPlaylist.addEventListener('click', () => {
        pickerFor = pickerFor === item.id ? null : item.id;
        wantFocus = pickerFor === null ? `${item.id}:addpl` : 'picker';
        paint();
      });
      row.append(el('div', { class: 'row__actions' }, [kind, toPlaylist]));
      if (pickerFor === item.id) {
        row.append(
          createPlaylistPicker(ctx, item, () => {
            pickerFor = null;
            wantFocus = `${item.id}:addpl`;
            paint();
          }),
        );
      }
    }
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

  function paintSave() {
    saveBox.hidden = !saving;
    if (!saving) {
      saveBox.replaceChildren();
      return;
    }
    const form = createNameForm({
      label: 'Nome della nuova playlist',
      submitLabel: 'Salva',
      onSubmit(name) {
        const items = ctx.getQueue().items;
        const result = ctx.playlists.create(name, items);
        if (!result.ok) return result;
        saving = false;
        wantFocus = 'save';
        ctx.toast(`Coda salvata come ${quoted(result.playlist.name)}: ${trackCount(result.playlist.items.length)}.`);
        reportSave(ctx, result);
        paint();
        return result;
      },
      onCancel() {
        saving = false;
        wantFocus = 'save';
        paint();
      },
    });
    saveBox.replaceChildren(form.element);
  }
  function paint() {
    const queue = ctx.getQueue();
    const total = queue.items.length;
    if (total === 0) saving = false;
    const signature = JSON.stringify([queue.items.map((item) => [item.id, item.title, item.channel, item.unplayable === true, item.kind ?? 'video', ctx.progress.isListened(item.id)]), queue.index, reordering, confirming, saving, menuFor, pickerFor]);
    count.textContent = `${total === 1 ? '1 brano' : `${total} brani`}${total >= MAX_QUEUE_LENGTH ? ` (massimo ${MAX_QUEUE_LENGTH})` : ''}`;
    tools.hidden = total === 0;
    reorderButton.setAttribute('aria-pressed', String(reordering));
    reorderButton.disabled = confirming;
    clearButton.disabled = confirming;
    saveButton.setAttribute('aria-expanded', String(saving));
    if (signature === shown) return;
    shown = signature;
    // Se un aggiornamento (es. il titolo di un brano) ridisegna l'elenco, il focus resta sull'elemento in cui era.
    const active = document.activeElement;
    if (wantFocus === null && active instanceof HTMLElement && outlet.contains(active) && active.dataset.focus) wantFocus = active.dataset.focus;
    confirmBox.hidden = !confirming;
    if (confirming) paintConfirm();
    paintSave();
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
    saving = false;
    paint();
  });
  saveButton.addEventListener('click', () => {
    saving = !saving;
    wantFocus = saving ? 'name-input' : 'save';
    paint();
  });

  paint();
  const stopQueue = ctx.subscribe(paint);
  const stopProgress = ctx.progress.subscribe(paint);
  return () => {
    stopQueue();
    stopProgress();
  };
}

