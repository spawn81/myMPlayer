import { el } from './dom.js';
import { toPlaylistItem } from '../playlists.js';
import { nameErrorMessage, playlistAddAllMessage, playlistAddMessage, playlistCreatedAllMessage, quoted, trackCount } from './messages.js';
import { createNameForm, reportSave } from './playlist-forms.js';
/**
 * Scelta in linea della playlist a cui aggiungere un brano (nessuna finestra
 * sopra il video). Mostra le playlist esistenti e, se servono, il modulo per crearne una.
 * `onClose(done)` viene chiamato quando il pannello va chiuso; `done` è true se il brano è stato aggiunto.
 * Il primo controllo ha data-focus="picker": il chiamante gli dà il focus all'apertura.
 */
export function createPlaylistPicker(ctx, track, onClose) {
  const store = ctx.playlists;
  const title = track.title || track.id;
  const root = el('div', { class: 'picker', attrs: { role: 'group', 'aria-label': `Aggiungi ${quoted(title)} a una playlist` } });
  let showForm = store.get().playlists.length === 0;
  function choose(playlist) {
    const result = store.addTracks(playlist.id, [track]);
    if (!result.ok) {
      ctx.toast(nameErrorMessage(result.reason), { urgent: true });
      return;
    }
    ctx.toast(playlistAddMessage(result, playlist.name, track));
    reportSave(ctx, result);
    onClose(result.added.length > 0);
  }
  function paint() {
    const playlists = store.get().playlists;
    const children = [el('p', { class: 'picker__title', text: `Aggiungi ${quoted(title)} a:` })];
    if (playlists.length > 0) {
      const list = el('ul', { class: 'picker__list' });
      for (const playlist of playlists) {
        const has = playlist.items.some((item) => item.id === track.id);
        const button = el('button', { class: 'btn picker__choice', attrs: { type: 'button', 'aria-label': `Aggiungi a ${quoted(playlist.name)}${has ? ' (già presente)' : ''}` } }, [
          el('span', { class: 'picker__name', text: playlist.name }),
          el('span', { class: 'picker__meta', text: `${trackCount(playlist.items.length)}${has ? ' · già presente' : ''}` }),
        ]);
        button.addEventListener('click', () => choose(playlist));
        list.append(el('li', {}, [button]));
      }
      children.push(list);
    }
    if (showForm) {
      const form = createNameForm({
        label: 'Nome della nuova playlist',
        submitLabel: 'Crea e aggiungi',
        onSubmit(name) {
          const result = store.create(name, [track]);
          if (!result.ok) return result;
          ctx.toast(`Playlist ${quoted(result.playlist.name)} creata con ${quoted(title)}.`);
          reportSave(ctx, result);
          onClose(true);
          return result;
        },
        onCancel() {
          if (store.get().playlists.length === 0) {
            onClose(false);
            return;
          }
          showForm = false;
          paint();
          root.querySelector('[data-action="new"]')?.focus();
        },
      });
      children.push(form.element);
    } else {
      const create = el('button', { class: 'btn', text: 'Nuova playlist…', attrs: { type: 'button', 'data-action': 'new' } });
      create.addEventListener('click', () => {
        showForm = true;
        paint();
        root.querySelector('[data-focus="name-input"]')?.focus();
      });
      children.push(create);
    }
    const close = el('button', { class: 'btn btn--ghost', text: 'Chiudi', attrs: { type: 'button' } });
    close.addEventListener('click', () => onClose(false));
    children.push(close);
    root.replaceChildren(...children);
    const first = root.querySelector('.picker__choice, input');
    first?.setAttribute('data-focus', 'picker');
  }
  paint();
  return root;
}
/**
 * Come createPlaylistPicker, ma per un elenco di brani (nell'ordine dato): "Aggiungi tutti".
 * Una sola scrittura nell'archivio; `label` descrive l'elenco per chi usa lo screen reader.
 * `onClose(done)` e data-focus="picker" funzionano come nell'altro selettore.
 */
export function createBulkPlaylistPicker(ctx, tracks, label, onClose) {
  const store = ctx.playlists;
  const total = new Set(tracks.map(toPlaylistItem).filter((item) => item !== null).map((item) => item.id)).size;
  const heading = `Aggiungi ${trackCount(total)} a:`;
  const root = el('div', { class: 'picker', attrs: { role: 'group', 'aria-label': `Aggiungi tutti i brani (${label}) a una playlist` } });
  let showForm = store.get().playlists.length === 0;
  function choose(playlist) {
    const result = store.addItems(playlist.id, tracks);
    if (!result.ok) {
      ctx.toast(nameErrorMessage(result.reason), { urgent: true });
      return;
    }
    ctx.toast(playlistAddAllMessage(result, playlist.name));
    reportSave(ctx, result);
    onClose(result.added.length > 0);
  }
  function paint() {
    const playlists = store.get().playlists;
    const children = [el('p', { class: 'picker__title', text: heading })];
    if (playlists.length > 0) {
      const list = el('ul', { class: 'picker__list' });
      for (const playlist of playlists) {
        const button = el('button', { class: 'btn picker__choice', attrs: { type: 'button', 'aria-label': `Aggiungi tutti a ${quoted(playlist.name)}, ${trackCount(playlist.items.length)}` } }, [
          el('span', { class: 'picker__name', text: playlist.name }),
          el('span', { class: 'picker__meta', text: trackCount(playlist.items.length) }),
        ]);
        button.addEventListener('click', () => choose(playlist));
        list.append(el('li', {}, [button]));
      }
      children.push(list);
    }
    if (showForm) {
      const form = createNameForm({
        label: 'Nome della nuova playlist',
        submitLabel: 'Crea e aggiungi',
        onSubmit(name) {
          const result = store.create(name, tracks);
          if (!result.ok) return result;
          ctx.toast(playlistCreatedAllMessage(result.playlist.name, result.playlist.items.length, total));
          reportSave(ctx, result);
          onClose(true);
          return result;
        },
        onCancel() {
          if (store.get().playlists.length === 0) {
            onClose(false);
            return;
          }
          showForm = false;
          paint();
          root.querySelector('[data-action="new"]')?.focus();
        },
      });
      children.push(form.element);
    } else {
      const create = el('button', { class: 'btn', text: 'Nuova playlist…', attrs: { type: 'button', 'data-action': 'new' } });
      create.addEventListener('click', () => {
        showForm = true;
        paint();
        root.querySelector('[data-focus="name-input"]')?.focus();
      });
      children.push(create);
    }
    const close = el('button', { class: 'btn btn--ghost', text: 'Chiudi', attrs: { type: 'button' } });
    close.addEventListener('click', () => onClose(false));
    children.push(close);
    root.replaceChildren(...children);
    root.querySelector('.picker__choice, input')?.setAttribute('data-focus', 'picker');
  }
  paint();
  return root;
}
