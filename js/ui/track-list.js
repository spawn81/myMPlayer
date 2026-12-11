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
 * Elenco di risultati. Ogni riga è un pulsante: per un video "Riproduci", per
 * una serie "Apri". handlers: { onPlay(item), onOpen(item) } (onOpen solo se ci sono serie).
 * Lascia spazio ad altri pulsanti nella riga (azioni in coda, fase 2).
 */
export function renderTrackList(items, handlers) {
  const list = el('ul', { class: 'rows' });
  for (const item of items) {
    const isSeries = item.kind === 'playlist';
    const meta = item.channel === '' ? [] : [el('span', { class: 'row__meta', text: item.channel })];
    const button = el(
      'button',
      {
        class: 'row__main',
        attrs: {
          type: 'button',
          'aria-label': `${isSeries ? 'Apri la serie' : 'Riproduci'} «${item.title}»${item.channel ? `, ${item.channel}` : ''}`,
        },
      },
      [cover(item), el('span', { class: 'row__text' }, [el('span', { class: 'row__title', text: item.title }), ...meta])],
    );
    button.addEventListener('click', () => (isSeries ? handlers.onOpen(item) : handlers.onPlay(item)));
    list.append(el('li', { class: 'row', attrs: { 'data-id': item.id } }, [button]));
  }
  return list;
}

export function renderSkeleton() {
  const list = el('ul', { class: 'rows', attrs: { 'aria-busy': 'true' } });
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
