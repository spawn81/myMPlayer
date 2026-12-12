import { hasVideo, stateOf, unmatchedReason } from '../playlist-match.js';
import { thumbnailUrl } from '../url.js';
import { el, icon, iconButton, uniqueId } from './dom.js';
import { ROW_TEXT, rowLabel, searchHint, STATE_LABELS, unmatchedReasonText, videoLine } from './match-messages.js';
import { quoted } from './messages.js';
import { createPlaylistPicker } from './playlist-picker.js';
/**
 * Riga di un brano di una playlist importata (o di un brano normale dentro una di esse) e il suo pannello Azioni ⋯ in linea.
 * Tutto il testo entra con textContent. Il chiamante passa lo stato in `c` e i comportamenti in `c.h`:
 *   c = { ctx, item, position, key, isCurrent, menuOpen, form: 'search' | 'link' | null, outcome: { text, role } | null,
 *         search: { allowed, reason, left, defaultQuery }, h }   (`allowed` false = niente nuove ricerche, `reason` dice perché)
 *   h = { play(position), toggleMenu(key), confirm(item), useAlternative(item, alt), runSearch(item, query), submitLink(item, text) -> errore | null,
 *         openForm(key, kind | null), remove(item, position), listen(alt), addToQueue(item), closeMenu(key) }
 * Le chiavi data-focus sono `row:<key>:more`, `row:<key>:menu` (primo elemento del pannello), `row:<key>:confirm`, `row:<key>:outcome`, `row:<key>:btn-search|btn-link` (pulsanti che aprono i moduli), `row:<key>:search|link` (campi dei moduli).
 */
export const rowKey = (item) => item.spotify?.uid ?? `v-${item.id}`;
const focusKey = (key, part) => `row:${key}:${part}`;

function cover(item, state) {
  if (state === 'da-abbinare' || !hasVideo(item)) return el('span', { class: 'row__cover row__cover--glyph' }, [icon('playlist')]);
  return el('span', { class: 'row__cover' }, [
    el('img', { attrs: { src: thumbnailUrl(item.id), alt: '', width: 80, height: 45, loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' } }),
  ]);
}
const button = (label, { primary = false, danger = false, attrs = {}, iconName = null } = {}) => {
  const node = el('button', { class: `btn${primary ? ' btn--primary' : ''}${danger ? ' btn--danger' : ''}`, text: label, attrs: { type: 'button', ...attrs } });
  if (iconName !== null) node.prepend(icon(iconName, iconName === 'play'));
  return node;
};
const disabled = (node, reason) => {
  node.setAttribute('aria-disabled', 'true');
  if (reason) node.setAttribute('aria-describedby', reason);
  return node;
};
const isDisabled = (node) => node.getAttribute('aria-disabled') === 'true';

function alternativeItem(c, alt, { showLive }) {
  const { item, h } = c;
  const listen = button('Ascolta', { iconName: 'play', attrs: { 'aria-label': `Ascolta ${quoted(alt.title)}`, 'data-focus': focusKey(c.key, `listen-${alt.id}`) } });
  const use = button('Usa questo', { attrs: { 'aria-label': `Usa ${quoted(alt.title)} per ${quoted(item.title)}`, 'data-focus': focusKey(c.key, `use-${alt.id}`) } });
  listen.addEventListener('click', () => h.listen(alt));
  use.addEventListener('click', () => h.useAlternative(item, alt));
  const title = [el('span', { class: 'row__title', text: alt.title })];
  const meta = [];
  if (alt.channel !== '') meta.push(el('span', { class: 'row__meta', text: alt.channel }));
  if (showLive && alt.live) meta.push(el('span', { class: 'row__flag' }, [icon('alert'), el('span', { text: 'Live' })]));
  return el('li', { class: 'alt' }, [
    el('div', { class: 'alt__top' }, [
      el('span', { class: 'row__cover' }, [el('img', { attrs: { src: thumbnailUrl(alt.id), alt: '', width: 80, height: 45, loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' } })]),
      el('span', { class: 'row__text' }, [...title, ...meta]),
    ]),
    el('div', { class: 'button-row' }, [listen, use]),
  ]);
}
function alternativesBlock(c, alternatives, heading, help, showLive) {
  const nodes = [el('h3', { class: 'alts__title', text: heading }), el('p', { class: 'hint', text: help })];
  nodes.push(el('ul', { class: 'alts' }, alternatives.map((alt) => alternativeItem(c, alt, { showLive }))));
  return nodes;
}

function searchForm(c) {
  const { item, h, key } = c;
  const id = uniqueId('match-q');
  const input = el('input', { class: 'field', attrs: { id, type: 'search', maxlength: 100, autocomplete: 'off', enterkeyhint: 'search', 'data-focus': focusKey(key, 'search') } });
  input.value = c.search.defaultQuery;
  const submit = button('Cerca', { primary: true, attrs: { type: 'submit' } });
  const cancel = button('Annulla');
  const form = el('form', { class: 'panel panel--raised', attrs: { novalidate: true } }, [
    el('label', { class: 'label', text: ROW_TEXT.searchLabel, attrs: { for: id } }),
    input,
    el('p', { class: 'hint', text: searchHint(c.search.left) }),
    el('div', { class: 'button-row' }, [submit, cancel]),
  ]);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    h.runSearch(item, input.value);
  });
  cancel.addEventListener('click', () => h.openForm(key, null));
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    h.openForm(key, null);
  });
  return form;
}
function linkForm(c) {
  const { item, h, key } = c;
  const id = uniqueId('match-link');
  const input = el('input', { class: 'field', attrs: { id, type: 'url', inputmode: 'url', autocomplete: 'off', 'aria-describedby': `${id}-error`, 'data-focus': focusKey(key, 'link') } });
  const error = el('p', { class: 'field-error', attrs: { id: `${id}-error` } });
  const submit = button('Usa questo link', { primary: true, attrs: { type: 'submit' } });
  const cancel = button('Annulla');
  const form = el('form', { class: 'panel panel--raised', attrs: { novalidate: true } }, [
    el('label', { class: 'label', text: ROW_TEXT.linkLabel, attrs: { for: id } }),
    input,
    error,
    el('div', { class: 'button-row' }, [submit, cancel]),
  ]);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const failure = h.submitLink(item, input.value);
    if (failure === null) return;
    error.replaceChildren(icon('alert'), el('span', { text: failure }));
    error.setAttribute('role', 'alert');
    input.setAttribute('aria-invalid', 'true');
    input.focus();
  });
  input.addEventListener('input', () => {
    if (input.getAttribute('aria-invalid') !== 'true') return;
    input.removeAttribute('aria-invalid');
    error.removeAttribute('role');
    error.replaceChildren();
  });
  cancel.addEventListener('click', () => h.openForm(key, null));
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    h.openForm(key, null);
  });
  return form;
}

/** Pannello Azioni ⋯ di un brano. */
function buildMenu(c) {
  const { item, h, key } = c;
  const meta = item.spotify;
  const state = stateOf(item);
  const nodes = [];
  const body = [];
  if (meta === undefined) {
    // Brano normale (aggiunto da Cerca): nessun abbinamento da gestire.
  } else if (state === 'da-abbinare') {
    const reason = unmatchedReason(item);
    body.push(el('p', { text: unmatchedReasonText(reason) }));
    if (meta.searched && meta.query !== '') body.push(el('p', { class: 'hint', text: `Cercato come: ${quoted(meta.query)}` }));
  } else {
    body.push(el('p', { text: `${videoLine(meta).replace('Video:', 'Video abbinato:')}` }));
  }
  if (c.outcome !== null) {
    body.push(el('p', { class: 'row__outcome', text: c.outcome.text, attrs: { tabindex: '-1', role: c.outcome.role, 'data-focus': focusKey(key, 'outcome') } }));
  }
  body[0]?.setAttribute('tabindex', '-1');
  body[0]?.setAttribute('data-focus', focusKey(key, 'menu'));
  nodes.push(el('div', { class: 'row__menu-body' }, body));
  if (meta !== undefined) {
    if (state === 'da-abbinare') {
      const live = meta.alternatives.filter((alt) => alt.live);
      if (live.length > 0) nodes.push(el('div', { class: 'row__menu-body' }, alternativesBlock(c, live, ROW_TEXT.liveTitle, ROW_TEXT.liveHelp, true)));
    } else {
      const others = meta.alternatives.filter((alt) => alt.id !== item.id).slice(0, 4);
      nodes.push(
        el(
          'div',
          { class: 'row__menu-body' },
          others.length > 0 ? alternativesBlock(c, others, 'Altre versioni', ROW_TEXT.sameQuota, true) : [el('p', { class: 'hint', text: ROW_TEXT.noOther })],
        ),
      );
    }
    const reasonId = uniqueId('match-reason');
    const searchLabel = state === 'da-abbinare' && !meta.searched ? 'Cerca ora (1 ricerca)' : 'Cerca di nuovo (1 ricerca)';
    const direct = state === 'da-abbinare' && !meta.searched;
    const search = button(searchLabel, { primary: direct, attrs: { 'aria-expanded': direct ? null : String(c.form === 'search'), 'data-focus': focusKey(key, 'btn-search') } });
    const link = button('Incolla un link', { attrs: { 'aria-expanded': String(c.form === 'link'), 'data-focus': focusKey(key, 'btn-link') } });
    if (!c.search.allowed) disabled(search, reasonId);
    search.addEventListener('click', () => {
      if (isDisabled(search)) return;
      if (direct) h.runSearch(item, c.search.defaultQuery);
      else h.openForm(key, c.form === 'search' ? null : 'search');
    });
    link.addEventListener('click', () => h.openForm(key, c.form === 'link' ? null : 'link'));
    const row = [search, link];
    nodes.push(el('div', { class: 'row__actions row__actions--flat' }, [el('div', { class: 'button-row' }, row)]));
    if (!c.search.allowed) nodes.push(el('p', { class: 'hint row__menu-note', text: c.search.reason, attrs: { id: reasonId } }));
    if (c.form === 'search') nodes.push(searchForm(c));
    if (c.form === 'link') nodes.push(linkForm(c));
  }
  if (state !== 'da-abbinare') {
    const queue = button('Aggiungi in coda', { attrs: { 'aria-label': `Aggiungi in coda ${quoted(item.title)}` } });
    const toPlaylist = button('Aggiungi a playlist…', { attrs: { 'aria-expanded': 'false', 'aria-label': `Aggiungi a playlist ${quoted(item.title)}` } });
    const slot = el('div');
    queue.addEventListener('click', () => h.addToQueue(item));
    toPlaylist.addEventListener('click', () => {
      if (toPlaylist.getAttribute('aria-expanded') === 'true') {
        slot.replaceChildren();
        toPlaylist.setAttribute('aria-expanded', 'false');
        toPlaylist.focus();
        return;
      }
      const picker = createPlaylistPicker(c.ctx, { id: item.id, title: item.title, channel: item.channel }, () => h.closeMenu(key));
      slot.replaceChildren(picker);
      toPlaylist.setAttribute('aria-expanded', 'true');
      picker.querySelector('[data-focus="picker"]')?.focus();
    });
    nodes.push(el('div', { class: 'row__actions row__actions--flat' }, [el('div', { class: 'button-row' }, [queue, toPlaylist])]), slot);
  }
  const remove = button('Rimuovi dalla playlist', { danger: true, attrs: { 'aria-label': `Rimuovi ${quoted(item.title)} dalla playlist` } });
  remove.addEventListener('click', () => h.remove(item, c.position));
  nodes.push(el('div', { class: 'row__actions row__actions--flat' }, [el('div', { class: 'button-row' }, [remove])]));
  return el('div', { class: 'row__menu' }, nodes);
}

/** La riga (li) con il suo pannello, se aperto. */
export function buildMatchRow(c) {
  const { item, key, h } = c;
  const meta = item.spotify;
  const state = stateOf(item);
  const reason = unmatchedReason(item);
  const sub = [item.channel, meta?.album ?? ''].filter((part) => part !== '').join(' · ');
  const text = [el('span', { class: 'row__title', text: item.title }), el('span', { class: 'row__meta', text: sub })];
  if (c.isCurrent) text.push(el('span', { class: 'row__now' }, [el('span', { class: 'eq', attrs: { 'aria-hidden': 'true' } }, [el('i'), el('i'), el('i')]), el('span', { text: 'In riproduzione' })]));
  if (meta !== undefined) {
    if (state !== 'da-abbinare') text.push(el('span', { class: 'row__match-video', text: videoLine(meta) }));
    const ok = state === 'abbinato';
    text.push(el('span', { class: ok ? 'row__flag row__flag--ok' : 'row__flag' }, [icon(ok ? 'check' : 'alert'), el('span', { text: STATE_LABELS[state] })]));
    if (state === 'da-abbinare') text.push(el('span', { class: 'row__meta row__meta--wrap', text: unmatchedReasonText(reason) }));
  }
  const unmatched = meta !== undefined && state === 'da-abbinare';
  const label = meta === undefined ? `Riproduci da ${quoted(item.title)}${item.channel === '' ? '' : `, ${item.channel}`}` : rowLabel(item, state, reason);
  const main = el('button', { class: 'row__main', attrs: { type: 'button', 'aria-label': label, 'aria-expanded': unmatched ? String(c.menuOpen) : null } }, [cover(item, state), el('span', { class: 'row__text' }, text)]);
  main.addEventListener('click', () => (unmatched ? h.toggleMenu(key) : h.play(c.position)));
  const more = iconButton('more', `Azioni per ${quoted(item.title)}`, focusKey(key, 'more'), 'more');
  more.setAttribute('aria-expanded', String(c.menuOpen));
  more.addEventListener('click', () => h.toggleMenu(key));
  const li = el('li', { class: 'row row--match', attrs: { 'data-id': key, 'aria-current': c.isCurrent ? 'true' : null } }, [main, more]);
  if (state === 'da-confermare') {
    const confirm = button('Conferma', { iconName: 'check', attrs: { 'aria-label': `Conferma il video per ${quoted(item.title)}`, 'data-focus': focusKey(key, 'confirm') } });
    confirm.addEventListener('click', () => h.confirm(item));
    li.append(el('div', { class: 'row__follow' }, [el('div', { class: 'button-row' }, [confirm])]));
  }
  if (c.menuOpen) li.append(buildMenu(c));
  li.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !c.menuOpen || event.defaultPrevented) return;
    event.preventDefault();
    h.toggleMenu(key);
  });
  return li;
}
