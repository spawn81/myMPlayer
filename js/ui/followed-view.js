import * as service from '../service.js';
import { summarizeFollowed } from '../series.js';
import { safeThumbnailUrl } from '../url.js';
import { el, icon } from './dom.js';
import { quoted } from './messages.js';
import { detailHash } from './podcast-nav.js';
const COVER_WIDTH = 80;
const COVER_HEIGHT = 45;
function cover(item) {
  const src = safeThumbnailUrl(item.thumb);
  const box = el('span', { class: 'row__cover' });
  if (src) box.append(el('img', { attrs: { src, alt: '', width: COVER_WIDTH, height: COVER_HEIGHT, loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' } }));
  return box;
}
function summaryLine(summary) {
  if (summary.state === 'unopened') return el('span', { class: 'row__meta row__meta--wrap', text: summary.text });
  if (summary.state === 'gone') return el('span', { class: 'row__flag' }, [icon('alert'), el('span', { text: summary.text })]);
  if (summary.state === 'ok') return el('span', { class: 'row__flag row__flag--ok' }, [icon('check'), el('span', { text: summary.text })]);
  return el('span', { class: 'row__count', text: summary.text });
}
function accessibleLabel(item, summary) {
  const state = summary.state === 'unopened' ? 'Mai aperto: tocca per vedere gli episodi' : [summary.text, summary.ageText].filter(Boolean).join('. ');
  return `Apri ${quoted(item.title)}. ${state}`;
}
/** Dati di ogni riga: serve anche a chi decide se ridisegnare (se non cambia, non si ridisegna). */
export function followedSummaries(ctx, now = Date.now()) {
  const cached = service.peekAllSeries();
  const progressState = ctx.progress.get();
  return ctx.followed.list().map((item) => ({ item, summary: summarizeFollowed(item, cached.get(item.id) ?? null, progressState, now) }));
}
/**
 * Gruppo "Seguiti (n)" di Libreria > Podcast: serie in ordine alfabetico; il tocco apre il dettaglio in linea.
 * Il conteggio viene solo da cache e progressi: nessuna richiesta. Vuoto: blocco con "Cerca un podcast" (data-focus="cta").
 */
export function followedGroup(rows) {
  const title = el('h2', { class: 'group__title', text: `Seguiti (${rows.length})` });
  if (rows.length === 0) {
    const search = el('a', { class: 'btn btn--primary', text: 'Cerca un podcast', attrs: { href: '#/cerca', 'data-focus': 'cta' } });
    const block = el('div', { class: 'block' }, [el('p', { text: 'Non segui ancora nessun podcast.' }), el('p', { class: 'hint', text: 'In Cerca, scheda Podcast, Serie, tocca Segui.' }), search]);
    return el('section', { class: 'group', attrs: { 'aria-label': 'Seguiti' } }, [title, block]);
  }
  const items = rows.map(({ item, summary }) => {
    const text = [el('span', { class: 'row__title', text: item.title }), summaryLine(summary)];
    if (summary.ageText !== '') text.push(el('span', { class: 'row__meta', text: summary.ageText }));
    const open = el('button', { class: 'row__main', attrs: { type: 'button', 'aria-label': accessibleLabel(item, summary), 'data-focus': `${item.id}:open` } }, [cover(item), el('span', { class: 'row__text' }, text)]);
    open.addEventListener('click', () => {
      location.hash = detailHash(item.id);
    });
    return el('li', { class: 'row', attrs: { 'data-id': item.id } }, [open]);
  });
  return el('section', { class: 'group', attrs: { 'aria-label': 'Seguiti' } }, [title, el('ul', { class: 'rows card' }, items)]);
}
