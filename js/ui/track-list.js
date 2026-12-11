import { safeThumbnailUrl, thumbnailUrl } from '../url.js';
import { el } from './dom.js';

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
 * handlers: { onPlay(item), onAdd(item), onOpen(item) }.
 */
export function renderTrackList(items, handlers) {
  const list = el('ul', { class: 'rows card' });
  for (const item of items) {
    const isSeries = item.kind === 'playlist';
    const meta = item.channel === '' ? [] : [el('span', { class: 'row__meta', text: item.channel })];
    const details = [cover(item), el('span', { class: 'row__text' }, [el('span', { class: 'row__title', text: item.title }), ...meta])];
    const context = `«${item.title}»${item.channel ? `, ${item.channel}` : ''}`;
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
    list.append(el('li', { class: 'row', attrs: { 'data-id': item.id } }, [tap, el('div', { class: 'row__actions' }, [play, add])]));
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
