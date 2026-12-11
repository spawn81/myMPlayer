import { el } from './dom.js';
import { pageHeading } from './router.js';
import { thumbnailUrl } from '../url.js';

function queueRow(item, onPlay) {
  const button = el(
    'button',
    { class: 'row__main', attrs: { type: 'button' } },
    [
      el('span', { class: 'row__cover' }, [
        el('img', { attrs: { src: thumbnailUrl(item.id), alt: '', width: 80, height: 45, loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' } }),
      ]),
      el('span', { class: 'row__text' }, [
        el('span', { class: 'row__title', text: item.title }),
        el('span', { class: 'row__meta', text: item.channel }),
      ]),
    ],
  );
  button.addEventListener('click', onPlay);
  return el('li', { class: 'row', attrs: { 'data-id': item.id } }, [button]);
}

function mount(outlet, ctx) {
  const count = el('p', { class: 'hint' });
  const body = el('div');
  outlet.replaceChildren(pageHeading('Libreria'), el('h2', { class: 'section-title', text: 'Coda' }), count, body);
  let renderedIds = '';

  function paint() {
    const queue = ctx.getQueue();
    count.textContent = queue.items.length === 1 ? '1 brano' : `${queue.items.length} brani`;
    const ids = queue.items.map((item) => item.id).join(',');
    if (ids !== renderedIds) {
      renderedIds = ids;
      if (queue.items.length === 0) {
        const search = el('a', { class: 'btn btn--primary', text: 'Cerca qualcosa da ascoltare', attrs: { href: '#/cerca' } });
        body.replaceChildren(el('div', { class: 'block' }, [el('p', { text: 'La coda è vuota.' }), search]));
      } else {
        const list = el('ol', { class: 'rows' });
        queue.items.forEach((item, index) => list.append(queueRow(item, () => ctx.playQueueAt(index))));
        body.replaceChildren(list);
      }
    }
    body.querySelectorAll('.row').forEach((row, index) => {
      const current = index === queue.index;
      if (current) row.setAttribute('aria-current', 'true');
      else row.removeAttribute('aria-current');
      const item = queue.items[index];
      row.querySelector('.row__title').textContent = item.title;
      row.querySelector('.row__meta').textContent = item.channel;
      row.querySelector('button').setAttribute('aria-label', `Riproduci «${item.title}»${item.channel ? `, ${item.channel}` : ''}`);
    });
  }

  paint();
  return ctx.subscribe(paint);
}

export const libraryRoute = { name: 'libreria', pattern: /^\/libreria/, title: 'Libreria', mount };
