import { exportFileName, serializeExport } from '../playlist-io.js';
import { thumbnailUrl } from '../url.js';
import { downloadText } from './download.js';
import { el, icon, iconButton } from './dom.js';
import { nameErrorMessage, PLAYLIST_MESSAGES, quoted, trackCount } from './messages.js';
import { createDeleteConfirm, createNameForm, deletePlaylistWithUndo, reportSave } from './playlist-forms.js';
const LIST_HASH = '#/libreria/playlist';
/**
 * Dettaglio di una playlist: Riproduci tutti, Aggiungi tutto in coda, elenco con Rimuovi e Riordina,
 * e "Gestisci playlist" (Rinomina, Esporta, Elimina con conferma in linea).
 * Una playlist è solo un elenco: per riprodurla i brani vanno nella coda del player (ctx.playAll).
 * Restituisce la funzione che toglie gli ascoltatori.
 */
export function mountPlaylistDetail(container, ctx, id) {
  const store = ctx.playlists;
  let reordering = false;
  let renaming = false;
  let deleting = false;
  let leaving = false;
  let wantFocus = null;
  let shown = '';
  function focusAfterPaint() {
    if (wantFocus === null) return;
    const target = container.querySelector(`[data-focus="${CSS.escape(wantFocus)}"]`) ?? container.querySelector('[data-focus="fallback"]');
    wantFocus = null;
    target?.focus();
  }
  const backLink = (fallback) => el('a', { class: 'btn btn--ghost', text: '‹ Playlist', attrs: { href: LIST_HASH, 'aria-label': 'Torna alle playlist', 'data-focus': fallback ? 'fallback' : null } });
  function trackRow(playlist, item, position, currentId) {
    const isCurrent = item.id === currentId;
    const meta = [];
    if (isCurrent) {
      const bars = el('span', { class: 'eq', attrs: { 'aria-hidden': 'true' } }, [el('i'), el('i'), el('i')]);
      meta.push(el('span', { class: 'row__now' }, [bars, el('span', { text: 'In riproduzione' })]));
    }
    if (item.channel !== '') meta.push(el('span', { class: 'row__meta', text: item.channel }));
    const details = [
      el('span', { class: 'row__cover' }, [
        el('img', { attrs: { src: thumbnailUrl(item.id), alt: '', width: 80, height: 45, loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' } }),
      ]),
      el('span', { class: 'row__text' }, [el('span', { class: 'row__title', text: item.title }), ...meta]),
    ];
    const row = el('li', { class: 'row row--queue', attrs: { 'data-id': item.id, 'aria-current': isCurrent ? 'true' : null } });
    const total = playlist.items.length;
    if (reordering) {
      const up = iconButton('up', `Sposta su ${quoted(item.title)}`, `${item.id}:up`, 'up', position === 0);
      const down = iconButton('down', `Sposta giù ${quoted(item.title)}`, `${item.id}:down`, 'down', position === total - 1);
      row.append(el('div', { class: 'row__main row__main--static' }, details), up, down);
      for (const [button, delta, edge] of [[up, -1, 'in cima'], [down, 1, 'in fondo']]) {
        button.addEventListener('click', () => {
          const to = position + delta;
          if (to < 0 || to >= total) {
            ctx.announce(`${quoted(item.title)} è già ${edge}.`);
            return;
          }
          wantFocus = `${item.id}:${button.dataset.action}`;
          const result = store.moveTrack(id, position, to);
          if (result.ok) {
            ctx.announce(`${quoted(item.title)} spostato in posizione ${to + 1} di ${total}`);
            reportSave(ctx, result);
          } else {
            ctx.toast(nameErrorMessage(result.reason), { urgent: true });
          }
        });
      }
      return row;
    }
    const play = el('button', { class: 'row__main', attrs: { type: 'button', 'aria-label': `Riproduci da ${quoted(item.title)}${item.channel ? `, ${item.channel}` : ''}`, 'data-focus': `${item.id}:play` } }, details);
    play.addEventListener('click', () => ctx.playAll(playlist.items.slice(position)));
    const remove = iconButton('close', `Rimuovi ${quoted(item.title)} da ${quoted(playlist.name)}`, `${item.id}:remove`, 'remove');
    remove.addEventListener('click', () => {
      const neighbour = playlist.items[position + 1] ?? playlist.items[position - 1];
      wantFocus = neighbour ? `${neighbour.id}:remove` : 'fallback';
      const result = store.removeTrack(id, position);
      if (!result.ok) {
        ctx.toast(nameErrorMessage(result.reason), { urgent: true });
        return;
      }
      reportSave(ctx, result);
      ctx.announce(`${quoted(result.removed.title)} rimosso dalla playlist. ${trackCount(playlist.items.length - 1)}.`);
    });
    row.append(play, remove);
    return row;
  }
  function manageGroup(playlist) {
    const rename = el('button', { class: 'btn', text: 'Rinomina', attrs: { type: 'button', 'aria-expanded': String(renaming), 'data-focus': 'rename' } });
    const exportOne = el('button', { class: 'btn', text: 'Esporta (JSON)', attrs: { type: 'button', 'aria-label': `Esporta ${quoted(playlist.name)} in un file JSON`, 'data-focus': 'export' } });
    const remove = el('button', { class: 'btn btn--danger', text: 'Elimina', attrs: { type: 'button', 'aria-label': `Elimina ${quoted(playlist.name)}`, 'data-focus': 'delete' } });
    rename.disabled = deleting;
    remove.disabled = renaming || deleting;
    rename.addEventListener('click', () => {
      renaming = !renaming;
      wantFocus = renaming ? 'name-input' : 'rename';
      paint(true);
    });
    exportOne.addEventListener('click', () => {
      const current = store.find(id);
      if (current === null) return;
      if (downloadText(exportFileName(new Date(), current.name), serializeExport([current]))) ctx.toast(`Esportata la playlist ${quoted(current.name)}.`);
      else ctx.toast(PLAYLIST_MESSAGES.exportFailed, { urgent: true });
    });
    remove.addEventListener('click', () => {
      deleting = true;
      wantFocus = 'cancel-delete';
      paint(true);
    });
    const children = [el('h2', { class: 'group__title', text: 'Gestisci playlist' }), el('div', { class: 'button-row' }, [rename, exportOne, remove])];
    if (renaming) {
      children.push(
        createNameForm({
          label: `Nuovo nome per ${quoted(playlist.name)}`,
          submitLabel: 'Salva',
          value: playlist.name,
          onSubmit(name) {
            const result = store.rename(id, name);
            if (!result.ok) return result;
            renaming = false;
            wantFocus = 'rename';
            ctx.announce(`Playlist rinominata in ${quoted(result.playlist.name)}.`);
            reportSave(ctx, result);
            paint(true);
            return result;
          },
          onCancel() {
            renaming = false;
            wantFocus = 'rename';
            paint(true);
          },
        }).element,
      );
    }
    if (deleting) {
      children.push(
        el('div', { class: 'panel panel--raised' }, [
          createDeleteConfirm({
            name: playlist.name,
            onCancel() {
              deleting = false;
              wantFocus = 'delete';
              ctx.announce('Operazione annullata');
              paint(true);
            },
            onConfirm() {
              leaving = true;
              deletePlaylistWithUndo(ctx, id);
              location.hash = LIST_HASH;
            },
          }),
        ]),
      );
    }
    return el('section', { class: 'group' }, children);
  }
  function paint(force = false) {
    if (leaving) return;
    const playlist = store.find(id);
    if (playlist === null) {
      const signature = 'missing';
      if (!force && shown === signature) return;
      shown = signature;
      container.replaceChildren(el('div', { class: 'group' }, [el('div', { class: 'block' }, [el('p', { text: PLAYLIST_MESSAGES.notFound }), backLink(true)])]));
      return;
    }
    if (playlist.items.length === 0) reordering = false;
    const queue = ctx.getQueue();
    const current = queue.items[queue.index]?.id ?? '';
    const currentId = playlist.items.some((item) => item.id === current) ? current : '';
    const signature = JSON.stringify([playlist, currentId, reordering, renaming, deleting]);
    if (!force && signature === shown) return;
    shown = signature;
    const active = document.activeElement;
    if (wantFocus === null && active instanceof HTMLElement && container.contains(active) && active.dataset.focus) wantFocus = active.dataset.focus;
    const empty = playlist.items.length === 0;
    const label = `Riproduci tutti i brani di ${quoted(playlist.name)}`;
    const playAll = el('button', { class: 'btn btn--primary', text: 'Riproduci tutti', attrs: { type: 'button', 'aria-label': label, 'aria-disabled': empty ? 'true' : null, 'data-focus': 'play-all' } });
    playAll.prepend(icon('play', true));
    const addAll = el('button', {
      class: 'btn',
      text: 'Aggiungi tutto in coda',
      attrs: { type: 'button', 'aria-label': `Aggiungi in coda tutti i brani di ${quoted(playlist.name)}`, 'aria-disabled': empty ? 'true' : null },
    });
    playAll.addEventListener('click', () => {
      const now = store.find(id);
      if (now === null || now.items.length === 0) ctx.toast(PLAYLIST_MESSAGES.playlistEmpty);
      else ctx.playAll(now.items);
    });
    addAll.addEventListener('click', () => {
      const now = store.find(id);
      if (now === null || now.items.length === 0) ctx.toast(PLAYLIST_MESSAGES.playlistEmpty);
      else ctx.addToQueue(now.items);
    });
    const reorder = el('button', { class: 'btn', text: 'Riordina', attrs: { type: 'button', 'aria-pressed': String(reordering), 'data-focus': 'reorder' } });
    reorder.addEventListener('click', () => {
      reordering = !reordering;
      wantFocus = 'reorder';
      ctx.announce(reordering ? 'Modalità Riordina attiva' : 'Modalità Riordina disattivata');
      paint(true);
    });
    let body;
    if (empty) {
      const search = el('a', { class: 'btn btn--primary', text: 'Vai a Cerca', attrs: { href: '#/cerca' } });
      body = el('div', { class: 'block' }, [el('p', { text: 'Questa playlist è vuota. Aggiungi brani da Cerca.' }), search]);
    } else {
      body = el('ol', { class: 'rows card' });
      playlist.items.forEach((item, position) => body.append(trackRow(playlist, item, position, currentId)));
    }
    const title = el('h2', { class: 'detail-title', text: playlist.name, attrs: { tabindex: '-1', 'data-focus': 'fallback' } });
    const tracksHead = el('div', { class: 'group-head' }, [el('h2', { class: 'group__title', text: 'Brani' }), ...(empty ? [] : [reorder])]);
    container.replaceChildren(
      backLink(false),
      el('div', { class: 'group' }, [title, el('p', { class: 'hint', text: trackCount(playlist.items.length) })]),
      el('div', { class: 'button-row' }, [playAll, addAll]),
      el('section', { class: 'group' }, [tracksHead, body]),
      manageGroup(playlist),
    );
    focusAfterPaint();
  }
  paint(true);
  const stopStore = store.subscribe(() => paint());
  const stopQueue = ctx.subscribe(() => paint());
  return () => {
    stopStore();
    stopQueue();
  };
}
