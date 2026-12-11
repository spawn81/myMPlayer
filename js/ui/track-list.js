import { safeThumbnailUrl, thumbnailUrl } from '../url.js';
import { el, icon } from './dom.js';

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
 * Elenco di risultati. Un video ha due pulsanti, "Riproduci" e "Aggiungi in
 * coda". Anche il tocco su copertina e titolo riproduce, ma solo per chi tocca:
 * per tastiera e screen reader ci sono i due pulsanti, quindi quell'area è fuori
 * dall'ordine di tabulazione e nascosta alle tecnologie assistive.
 * Una serie ha un solo pulsante, "Apri".
 * Con `createPicker(item, close)` ogni video ha anche "Aggiungi a playlist": il pannello
 * restituito si apre in linea sotto la riga (uno alla volta) e `close()` lo richiude
 * riportando il focus sul pulsante.
 * Per gli episodi, `isListened(item)` mostra il segno "Ascoltato" (icona e testo) e `onToggleListened(item)` aggiunge
 * il pulsante "Segna come ascoltato" / "Segna come da ascoltare" (data-action="listened", per ritrovare il focus dopo il ridisegno).
 * handlers: { onPlay(item), onAdd(item), onOpen(item), createPicker?(item, close), isListened?(item), onToggleListened?(item) }.
 */
export function renderTrackList(items, handlers) {
  const list = el('ul', { class: 'rows card' });
  let open = null; // { panel, button }
  function closeOpen(refocus) {
    if (open === null) return;
    const { panel, button } = open;
    open = null;
    panel.remove();
    button.setAttribute('aria-expanded', 'false');
    if (refocus) button.focus();
  }
  for (const item of items) {
    const isSeries = item.kind === 'playlist';
    const listened = !isSeries && handlers.isListened?.(item) === true;
    const meta = [];
    if (listened) meta.push(el('span', { class: 'row__flag row__flag--ok' }, [icon('check'), el('span', { text: 'Ascoltato' })]));
    if (item.channel !== '') meta.push(el('span', { class: 'row__meta', text: item.channel }));
    const details = [cover(item), el('span', { class: 'row__text' }, [el('span', { class: 'row__title', text: item.title }), ...meta])];
    const context = `«${item.title}»${item.channel ? `, ${item.channel}` : ''}${listened ? '. Ascoltato' : ''}`;
    if (isSeries) {
      const open = el('button', { class: 'row__main', attrs: { type: 'button', 'aria-label': `Apri la serie ${context}` } }, details);
      open.addEventListener('click', () => handlers.onOpen(item));
      list.append(el('li', { class: 'row', attrs: { 'data-id': item.id } }, [open]));
      continue;
    }
    const tap = el('button', { class: 'row__main', attrs: { type: 'button', tabindex: '-1', 'aria-hidden': 'true' } }, details);
    tap.addEventListener('click', () => handlers.onPlay(item));
    const play = el('button', { class: 'btn', text: 'Riproduci', attrs: { type: 'button', 'aria-label': `Riproduci ${context}` } });
    play.addEventListener('click', () => handlers.onPlay(item));
    const add = el('button', { class: 'btn', text: 'Aggiungi in coda', attrs: { type: 'button', 'aria-label': `Aggiungi in coda ${context}` } });
    add.addEventListener('click', () => handlers.onAdd(item));
    const buttons = [play, add];
    if (handlers.onToggleListened) {
      const label = listened ? 'Segna come da ascoltare' : 'Segna come ascoltato';
      const toggle = el('button', { class: 'btn', text: label, attrs: { type: 'button', 'aria-label': `${label}: «${item.title}»`, 'data-action': 'listened' } });
      toggle.addEventListener('click', () => handlers.onToggleListened(item));
      buttons.push(toggle);
    }
    const li = el('li', { class: 'row', attrs: { 'data-id': item.id } }, [tap]);
    if (handlers.createPicker) {
      const toPlaylist = el('button', { class: 'btn', text: 'Aggiungi a playlist', attrs: { type: 'button', 'aria-expanded': 'false', 'aria-label': `Aggiungi a playlist ${context}` } });
      toPlaylist.addEventListener('click', () => {
        const wasOpen = open !== null && open.button === toPlaylist;
        closeOpen(false);
        if (wasOpen) {
          toPlaylist.focus();
          return;
        }
        const panel = handlers.createPicker(item, () => closeOpen(true));
        li.append(panel);
        open = { panel, button: toPlaylist };
        toPlaylist.setAttribute('aria-expanded', 'true');
        panel.querySelector('[data-focus="picker"]')?.focus();
      });
      buttons.push(toPlaylist);
    }
    li.append(el('div', { class: 'row__actions' }, buttons));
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
