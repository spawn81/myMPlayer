import { safeThumbnailUrl, thumbnailUrl } from '../url.js';
import { el, icon, iconButton } from './dom.js';

const SKELETON_ROWS = 5;
const COVER_WIDTH = 80;
const COVER_HEIGHT = 45;

function cover(item) {
  const src = item.kind === 'playlist' ? safeThumbnailUrl(item.thumb) : thumbnailUrl(item.id);
  const box = el('span', { class: 'row__cover' });
  if (src) {
    box.append(
      el('img', {
        attrs: { src, alt: '', width: COVER_WIDTH, height: COVER_HEIGHT, loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' },
      }),
    );
  }
  return box;
}

/**
 * Elenco di risultati. Un video è una riga: il tocco sulla riga (un vero pulsante, con etichetta
 * "Riproduci «titolo», canale") è "Riproduci ora". A destra il pulsante "Azioni" (⋯, aria-expanded)
 * apre in linea sotto la riga, mai sopra il video, un pannello con "Aggiungi in coda", "Aggiungi a playlist…"
 * (il selettore si apre dentro lo stesso pannello) e, per gli episodi, "Segna come ascoltato" / "Segna come da ascoltare".
 * Un solo pannello aperto per elenco; Escape o un secondo tocco su "Azioni" lo chiudono, e dopo un'azione
 * il pannello si chiude e il focus torna su "Azioni". "Riproduci dopo" non esiste come funzione e non è offerto.
 * Una serie è una riga con il pulsante "Apri" e, se c'è `createFollow(item)`, sotto il titolo il pulsante "Segui" (in una .button-row).
 * Per gli elenchi di episodi di un podcast seguito: `extraMeta(item)` aggiunge righe di testo (data, posizione),
 * `playLabel(item, context)` cambia il nome accessibile del tocco sulla riga e `isCurrent(item)` evidenzia l'episodio in riproduzione.
 * Per gli episodi, `isListened(item)` mostra il segno "Ascoltato" (icona e testo) e `onToggleListened(item)` aggiunge
 * la voce di segno; "Azioni" ha data-action="more" per ritrovare il focus dopo il ridisegno.
 * handlers: { onPlay(item), onAdd(item), onOpen(item), createPicker?(item, close), isListened?(item), onToggleListened?(item),
 *   createFollow?(item), extraMeta?(item), playLabel?(item, context), isCurrent?(item) }.
 */
export function renderTrackList(items, handlers) {
  const list = el('ul', { class: 'rows card' });
  let open = null; // { menu, button }
  function closeOpen(refocus) {
    if (open === null) return;
    const { menu, button } = open;
    open = null;
    menu.remove();
    button.setAttribute('aria-expanded', 'false');
    if (refocus) button.focus();
  }
  function buildMenu(item, context, button) {
    const actions = [];
    const add = el('button', { class: 'btn', text: 'Aggiungi in coda', attrs: { type: 'button', 'aria-label': `Aggiungi in coda ${context}` } });
    add.addEventListener('click', () => {
      handlers.onAdd(item);
      closeOpen(true);
    });
    actions.push(add);
    const slot = el('div');
    if (handlers.createPicker) {
      const toPlaylist = el('button', { class: 'btn', text: 'Aggiungi a playlist…', attrs: { type: 'button', 'aria-expanded': 'false', 'aria-label': `Aggiungi a playlist ${context}` } });
      toPlaylist.addEventListener('click', () => {
        if (toPlaylist.getAttribute('aria-expanded') === 'true') {
          slot.replaceChildren();
          toPlaylist.setAttribute('aria-expanded', 'false');
          toPlaylist.focus();
          return;
        }
        const picker = handlers.createPicker(item, () => closeOpen(true));
        slot.replaceChildren(picker);
        toPlaylist.setAttribute('aria-expanded', 'true');
        picker.querySelector('[data-focus="picker"]')?.focus();
      });
      actions.push(toPlaylist);
    }
    if (handlers.onToggleListened) {
      const label = handlers.isListened?.(item) === true ? 'Segna come da ascoltare' : 'Segna come ascoltato';
      const toggle = el('button', { class: 'btn', text: label, attrs: { type: 'button', 'aria-label': `${label}: «${item.title}»` } });
      toggle.addEventListener('click', () => {
        closeOpen(false);
        handlers.onToggleListened(item);
      });
      actions.push(toggle);
    }
    const menu = el('div', { class: 'row__menu' }, [el('div', { class: 'row__actions' }, actions), slot]);
    open = { menu, button };
    return menu;
  }
  for (const item of items) {
    const isSeries = item.kind === 'playlist';
    const listened = !isSeries && handlers.isListened?.(item) === true;
    const meta = [];
    if (listened) meta.push(el('span', { class: 'row__flag row__flag--ok' }, [icon('check'), el('span', { text: 'Ascoltato' })]));
    const isCurrent = !isSeries && handlers.isCurrent?.(item) === true;
    if (isCurrent) meta.push(el('span', { class: 'row__now' }, [el('span', { class: 'eq', attrs: { 'aria-hidden': 'true' } }, [el('i'), el('i'), el('i')]), el('span', { text: 'In riproduzione' })]));
    if (item.channel !== '') meta.push(el('span', { class: 'row__meta', text: item.channel }));
    if (!isSeries) meta.push(...(handlers.extraMeta?.(item) ?? []));
    const details = [cover(item), el('span', { class: 'row__text' }, [el('span', { class: 'row__title', text: item.title }), ...meta])];
    const context = `«${item.title}»${item.channel ? `, ${item.channel}` : ''}${listened ? '. Ascoltato' : ''}`;
    if (isSeries) {
      const openSeries = el('button', { class: 'row__main', attrs: { type: 'button', 'aria-label': `Apri la serie ${context}` } }, details);
      openSeries.addEventListener('click', () => handlers.onOpen(item));
      const follow = handlers.createFollow?.(item);
      const children = follow ? [openSeries, el('div', { class: 'row__follow' }, [el('div', { class: 'button-row' }, [follow])])] : [openSeries];
      list.append(el('li', { class: 'row row--series', attrs: { 'data-id': item.id } }, children));
      continue;
    }
    const play = el('button', { class: 'row__main', attrs: { type: 'button', 'aria-label': handlers.playLabel?.(item, context) ?? `Riproduci ${context}` } }, details);
    play.addEventListener('click', () => handlers.onPlay(item));
    const more = iconButton('more', `Azioni per «${item.title}»`, `${item.id}:more`, 'more');
    more.setAttribute('aria-expanded', 'false');
    const li = el('li', { class: 'row row--result', attrs: { 'data-id': item.id, 'aria-current': isCurrent ? 'true' : null } }, [play, more]);
    more.addEventListener('click', () => {
      const wasOpen = open !== null && open.button === more;
      closeOpen(false);
      if (wasOpen) return;
      li.append(buildMenu(item, context, more));
      more.setAttribute('aria-expanded', 'true');
    });
    li.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || open === null || open.button !== more) return;
      event.preventDefault();
      closeOpen(true);
    });
    list.append(li);
  }
  return list;
}

export function renderSkeleton() {
  const list = el('ul', { class: 'rows card', attrs: { 'aria-busy': 'true' } });
  for (let i = 0; i < SKELETON_ROWS; i += 1) {
    list.append(
      el('li', { class: 'row row--skeleton' }, [
        el('span', { class: 'row__cover' }),
        el('span', { class: 'row__text' }, [el('span', { class: 'skeleton-line' }), el('span', { class: 'skeleton-line skeleton-line--short' })]),
      ]),
    );
  }
  return list;
}
