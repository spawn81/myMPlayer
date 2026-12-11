import { thumbnailUrl } from '../url.js';
import { el, formatTime, icon } from './dom.js';
import { followedGroup, followedSummaries } from './followed-view.js';
import { quoted } from './messages.js';
import { peekListFocus, takeListFocus } from './podcast-nav.js';
const COVER_WIDTH = 80;
const COVER_HEIGHT = 45;
/**
 * Libreria > Podcast: "Seguiti" (serie seguite, vedi followed-view.js), "In corso" (con posizione) e "Finiti", ciascuno con titolo fuori e card sotto.
 * Lo stato è sempre testuale ("In corso · 12:30 di 45:10", "Ascoltato"); la barretta è solo un di più.
 * Azioni in linea: Riprendi / Riproduci, Segna come ascoltato, Rimuovi dallo storico.
 * `claimFocus()` si chiama se questa vista decide da sola il focus (ritorno dal dettaglio di un podcast): il router non lo sposta sul titolo.
 * Restituisce la funzione che toglie gli ascoltatori.
 */
export function mountListened(container, ctx, claimFocus = () => {}) {
  const store = ctx.progress;
  let wantFocus = null;
  let shown = '';
  function focusAfterPaint() {
    if (wantFocus === null) return;
    const target = container.querySelector(`[data-focus="${CSS.escape(wantFocus)}"]`) ?? container.querySelector('[data-focus="fallback"]');
    wantFocus = null;
    target?.focus();
  }
  const trackOf = (entry) => ({ id: entry.id, title: entry.title, channel: entry.channel, kind: 'episode' });
  function row(entry, group, all, currentId) {
    const done = group === 'done';
    const isCurrent = entry.id === currentId;
    const title = quoted(entry.title);
    const status = done
      ? el('span', { class: 'row__flag row__flag--ok' }, [icon('check'), el('span', { text: 'Ascoltato' })])
      : el('span', { class: 'row__meta', text: `In corso · ${formatTime(entry.position)}${entry.duration > 0 ? ` di ${formatTime(entry.duration)}` : ''}` });
    const text = [el('span', { class: 'row__title', text: entry.title }), status];
    if (isCurrent) text.splice(1, 0, el('span', { class: 'row__now' }, [el('span', { class: 'eq', attrs: { 'aria-hidden': 'true' } }, [el('i'), el('i'), el('i')]), el('span', { text: 'In riproduzione' })]));
    if (entry.channel !== '') text.push(el('span', { class: 'row__meta', text: entry.channel }));
    if (!done && entry.duration > 0) {
      const bar = el('i');
      bar.style.width = `${Math.min(100, Math.round((entry.position / entry.duration) * 100))}%`;
      text.push(el('span', { class: 'row__progress', attrs: { 'aria-hidden': 'true' } }, [bar]));
    }
    const cover = el('span', { class: 'row__cover' }, [
      el('img', { attrs: { src: thumbnailUrl(entry.id), alt: '', width: COVER_WIDTH, height: COVER_HEIGHT, loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' } }),
    ]);
    const label = done ? `Riproduci ${title}` : `Riprendi ${title} da ${formatTime(entry.position)}`;
    const play = el('button', { class: 'btn btn--primary', text: done ? 'Riproduci' : 'Riprendi', attrs: { type: 'button', 'aria-label': label, 'data-focus': `${entry.id}:play` } });
    play.addEventListener('click', () => ctx.playNow(trackOf(entry)));
    const buttons = [play];
    if (!done) {
      const mark = el('button', { class: 'btn', text: 'Segna come ascoltato', attrs: { type: 'button', 'aria-label': `Segna come ascoltato ${title}`, 'data-focus': `${entry.id}:mark` } });
      mark.addEventListener('click', () => {
        wantFocus = `${entry.id}:play`;
        store.markListened(trackOf(entry), entry.duration);
        ctx.announce(`${quoted(entry.title)}: ascoltato`);
      });
      buttons.push(mark);
    }
    const remove = el('button', {
      class: 'btn',
      text: 'Rimuovi dallo storico',
      attrs: { type: 'button', 'aria-label': `Rimuovi ${title} dallo storico`, 'data-focus': `${entry.id}:remove` },
    });
    remove.addEventListener('click', () => {
      const index = all.indexOf(entry);
      const neighbour = all[index + 1] ?? all[index - 1];
      wantFocus = neighbour ? `${neighbour.id}:remove` : 'fallback';
      store.remove(entry.id);
      ctx.announce(`${quoted(entry.title)} rimosso dallo storico`);
    });
    buttons.push(remove);
    return el('li', { class: 'row row--playlist', attrs: { 'data-id': entry.id, 'aria-current': isCurrent ? 'true' : null } }, [
      el('div', { class: 'row__main row__main--static' }, [cover, el('span', { class: 'row__text' }, text)]),
      el('div', { class: 'row__actions' }, buttons),
    ]);
  }
  function group(titleText, list, kind, currentId) {
    return el('section', { class: 'group', attrs: { 'aria-label': titleText } }, [
      el('h2', { class: 'group__title', text: `${titleText} (${list.length})` }),
      el('ul', { class: 'rows card' }, list.map((entry) => row(entry, kind, list, currentId))),
    ]);
  }
  function paint() {
    const { inProgress, done } = store.groups();
    const current = ctx.getQueue();
    const currentId = current.items[current.index]?.id ?? '';
    const followedRows = followedSummaries(ctx);
    const signature = JSON.stringify([followedRows, inProgress, done, currentId]);
    if (signature === shown) return;
    shown = signature;
    const queued = takeListFocus();
    if (queued !== null) wantFocus = queued;
    const active = document.activeElement;
    if (wantFocus === null && active instanceof HTMLElement && container.contains(active) && active.dataset.focus) wantFocus = active.dataset.focus;
    const nodes = [el('h2', { class: 'section-title', text: 'Podcast', attrs: { tabindex: '-1', 'data-focus': 'fallback' } }), followedGroup(followedRows)];
    if (inProgress.length > 0) nodes.push(group('In corso', inProgress, 'progress', currentId));
    if (done.length > 0) nodes.push(group('Finiti', done, 'done', currentId));
    container.replaceChildren(...nodes);
    focusAfterPaint();
  }
  if (peekListFocus() !== null) claimFocus();
  paint();
  const stopStore = store.subscribe(paint);
  const stopQueue = ctx.subscribe(paint);
  const stopFollowed = ctx.followed.subscribe(paint);
  return () => {
    stopStore();
    stopQueue();
    stopFollowed();
  };
}
