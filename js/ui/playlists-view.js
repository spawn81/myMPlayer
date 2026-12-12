import { MAX_IMPORT_BYTES } from '../config.js';
import { createLatest } from '../latest.js';
import { exportFileName, parseImport, planImport, serializeExport } from '../playlist-io.js';
import { countStates, isMatchPlaylist } from '../playlist-match.js';
import { downloadText } from './download.js';
import { el, icon, iconButton, uniqueId } from './dom.js';
import { listRowLabel, listStatus, SPOTIFY_TEXT } from './match-messages.js';
import { importErrorMessage, importPreviewMessage, importReplaceConfirmMessage, importReplaceResultMessage, importResultMessage, nameErrorMessage, PLAYLIST_MESSAGES, playlistCount, quoted, trackCount } from './messages.js';
import { createDeleteConfirm, createNameForm, deletePlaylistWithUndo, offerUndo, reportSave, showFieldError } from './playlist-forms.js';
import { createSpotifyImport } from './spotify-import-view.js';
/**
 * Elenco delle playlist (Libreria > Playlist): crea, rinomina, elimina con conferma
 * in linea e Annulla, esporta e importa JSON. Restituisce la funzione che toglie gli ascoltatori.
 */
export function mountPlaylists(container, ctx) {
  const store = ctx.playlists;
  const ui = { creating: false, menu: null, renaming: null, deleting: null };
  let wantFocus = null;
  let pending = null; // { result } dopo la scelta di un file valido, in attesa di Unisci, Salta, Sostituisci o Annulla
  const selection = createLatest(); // vince l'ultimo file scelto: una lettura più lenta di un file precedente non conta
  /* ---------- struttura ---------- */
  const count = el('p', { class: 'hint', attrs: { id: uniqueId('playlist-count') } });
  const newButton = el('button', { class: 'btn', text: 'Nuova playlist', attrs: { type: 'button', 'aria-expanded': 'false', 'data-focus': 'new' } });
  const head = el('div', { class: 'group-head' }, [el('h2', { class: 'section-title', text: 'Le tue playlist', attrs: { tabindex: '-1', 'data-focus': 'fallback' } }), newButton]);
  const createSlot = el('div');
  const listSlot = el('div');
  const fileId = uniqueId('import');
  const exportButton = el('button', { class: 'btn', text: 'Esporta (JSON)', attrs: { type: 'button', 'data-focus': 'export' } });
  const fileInput = el('input', {
    class: 'field field--file',
    attrs: { id: fileId, type: 'file', accept: 'application/json,.json', 'aria-describedby': `${fileId}-error`, 'data-focus': 'file' },
  });
  const fileError = el('p', { class: 'field-error', attrs: { id: `${fileId}-error` } });
  const importSlot = el('div');
  const spotify = createSpotifyImport(ctx);
  const backup = el('section', { class: 'group', attrs: { 'aria-labelledby': `${fileId}-title` } }, [
    el('h2', { class: 'group__title', text: 'Backup', attrs: { id: `${fileId}-title` } }),
    el('div', { class: 'card' }, [
      el('div', { class: 'backup-row' }, [el('p', { text: 'Esporta tutte le playlist in un file.' }), el('div', { class: 'button-row' }, [exportButton])]),
      el('div', { class: 'backup-row' }, [
        el('label', { class: 'label', text: SPOTIFY_TEXT.backupLabel, attrs: { for: fileId } }),
        fileInput,
        fileError,
        importSlot,
      ]),
    ]),
  ]);
  container.replaceChildren(el('section', { class: 'group' }, [head, count, createSlot, listSlot]), spotify.element, backup);
  /* ---------- aiuti ---------- */
  function focusAfterPaint() {
    if (wantFocus === null) return;
    const target = container.querySelector(`[data-focus="${CSS.escape(wantFocus)}"]`) ?? container.querySelector('[data-focus="fallback"]');
    wantFocus = null;
    target?.focus();
  }
  const closeRows = () => {
    ui.menu = null;
    ui.renaming = null;
    ui.deleting = null;
  };
  /* ---------- creazione ---------- */
  function paintCreate() {
    newButton.setAttribute('aria-expanded', String(ui.creating));
    if (!ui.creating) {
      createSlot.replaceChildren();
      return;
    }
    const form = createNameForm({
      label: 'Nome',
      submitLabel: 'Crea',
      onSubmit(name) {
        const result = store.create(name);
        if (!result.ok) return result;
        ui.creating = false;
        wantFocus = `${result.playlist.id}:open`;
        ctx.announce(`Playlist ${quoted(result.playlist.name)} creata.`);
        reportSave(ctx, result);
        paintCreate();
        paintList();
        return result;
      },
      onCancel() {
        ui.creating = false;
        wantFocus = 'new';
        paintCreate();
        focusAfterPaint();
      },
    });
    createSlot.replaceChildren(form.element);
  }
  newButton.addEventListener('click', () => {
    ui.creating = !ui.creating;
    if (ui.creating) closeRows();
    wantFocus = ui.creating ? 'name-input' : 'new';
    paintCreate();
    paintList();
  });
  /* ---------- elenco ---------- */
  function playlistRow(playlist, all) {
    const li = el('li', { class: 'row row--playlist', attrs: { 'data-id': playlist.id } });
    if (ui.deleting === playlist.id) {
      li.append(
        createDeleteConfirm({
          name: playlist.name,
          onCancel() {
            ui.deleting = null;
            wantFocus = `${playlist.id}:menu`;
            ctx.announce('Operazione annullata');
            paintList();
          },
          onConfirm() {
            const index = all.indexOf(playlist);
            const neighbour = all[index + 1] ?? all[index - 1];
            ui.deleting = null;
            wantFocus = neighbour ? `${neighbour.id}:open` : 'fallback';
            deletePlaylistWithUndo(ctx, playlist.id);
            paintList();
          },
        }),
      );
      return li;
    }
    if (ui.renaming === playlist.id) {
      const form = createNameForm({
        label: `Nuovo nome per ${quoted(playlist.name)}`,
        submitLabel: 'Salva',
        value: playlist.name,
        onSubmit(name) {
          const result = store.rename(playlist.id, name);
          if (!result.ok) return result;
          ui.renaming = null;
          wantFocus = `${playlist.id}:open`;
          ctx.announce(`Playlist rinominata in ${quoted(result.playlist.name)}.`);
          reportSave(ctx, result);
          paintList();
          return result;
        },
        onCancel() {
          ui.renaming = null;
          wantFocus = `${playlist.id}:menu`;
          paintList();
        },
      });
      li.append(form.element);
      return li;
    }
    const cover = el('span', { class: 'row__cover row__cover--icon' }, [icon('playlist')]);
    const lines = [el('span', { class: 'row__title', text: playlist.name }), el('span', { class: 'row__meta', text: trackCount(playlist.items.length) })];
    let label = `Apri ${quoted(playlist.name)}, ${trackCount(playlist.items.length)}`;
    if (isMatchPlaylist(playlist)) {
      const counts = countStates(playlist.items);
      const status = listStatus(counts);
      lines.push(
        status === null
          ? el('span', { class: 'row__flag row__flag--ok' }, [icon('check'), el('span', { text: 'Tutti abbinati' })])
          : el('span', { class: 'row__count', text: status }),
      );
      label = listRowLabel(playlist.name, playlist.items.length, counts);
    }
    const text = el('span', { class: 'row__text' }, lines);
    const open = el('a', {
      class: 'row__main',
      attrs: { href: `#/libreria/playlist/${playlist.id}`, 'aria-label': label, 'data-focus': `${playlist.id}:open` },
    }, [cover, text]);
    const menu = iconButton('more', `Azioni per ${quoted(playlist.name)}`, `${playlist.id}:menu`, 'menu');
    menu.setAttribute('aria-expanded', String(ui.menu === playlist.id));
    menu.addEventListener('click', () => {
      ui.menu = ui.menu === playlist.id ? null : playlist.id;
      wantFocus = ui.menu === null ? `${playlist.id}:menu` : `${playlist.id}:rename`;
      paintList();
    });
    li.append(open, menu);
    if (ui.menu === playlist.id) {
      const rename = el('button', { class: 'btn', text: 'Rinomina', attrs: { type: 'button', 'aria-label': `Rinomina ${quoted(playlist.name)}`, 'data-focus': `${playlist.id}:rename` } });
      const remove = el('button', { class: 'btn btn--danger', text: 'Elimina', attrs: { type: 'button', 'aria-label': `Elimina ${quoted(playlist.name)}` } });
      rename.addEventListener('click', () => {
        closeRows();
        ui.renaming = playlist.id;
        wantFocus = 'name-input';
        paintList();
      });
      remove.addEventListener('click', () => {
        closeRows();
        ui.deleting = playlist.id;
        wantFocus = 'cancel-delete';
        paintList();
      });
      li.append(el('div', { class: 'row__actions' }, [rename, remove]));
    }
    return li;
  }
  function paintList() {
    const all = store.get().playlists;
    count.textContent = playlistCount(all.length);
    exportButton.setAttribute('aria-disabled', String(all.length === 0));
    if (all.length === 0) {
      const create = el('button', { class: 'btn btn--primary', text: 'Crea la prima', attrs: { type: 'button' } });
      create.addEventListener('click', () => {
        ui.creating = true;
        wantFocus = 'name-input';
        paintCreate();
        focusAfterPaint();
      });
      listSlot.replaceChildren(el('div', { class: 'block' }, [el('p', { text: 'Non hai ancora playlist.' }), create]));
    } else {
      const list = el('ul', { class: 'rows card' });
      for (const playlist of all) list.append(playlistRow(playlist, all));
      listSlot.replaceChildren(list);
    }
    focusAfterPaint();
  }
  /* ---------- esporta ---------- */
  exportButton.addEventListener('click', () => {
    const all = store.get().playlists;
    if (all.length === 0) {
      ctx.toast(PLAYLIST_MESSAGES.nothingToExport);
      return;
    }
    if (downloadText(exportFileName(new Date()), serializeExport(all))) ctx.toast(`Esportate ${playlistCount(all.length)}.`);
    else ctx.toast(PLAYLIST_MESSAGES.exportFailed, { urgent: true });
  });
  /* ---------- importa ---------- */
  function setFileError(reason) {
    showFieldError(fileError, reason === null ? '' : importErrorMessage(reason));
    if (reason === null) {
      fileError.removeAttribute('role');
      fileInput.removeAttribute('aria-invalid');
    } else {
      fileError.setAttribute('role', 'alert');
      fileInput.setAttribute('aria-invalid', 'true');
      fileInput.value = '';
    }
  }
  function resetImport(focusKey = null) {
    selection.cancel();
    pending = null;
    fileInput.value = '';
    setFileError(null);
    importSlot.replaceChildren();
    if (focusKey !== null) container.querySelector(`[data-focus="${focusKey}"]`)?.focus();
  }
  function finishImport(mode) {
    const { result } = pending;
    const plan = planImport(store.get(), result.playlists, { mode });
    if (plan.added === 0) {
      ctx.toast(plan.overflow > 0 ? PLAYLIST_MESSAGES.playlistFull : 'Tutte le playlist del file esistono già: non è stato importato nulla.');
      return;
    }
    const saved = store.append(plan.playlists);
    if (!saved.ok) {
      ctx.toast(nameErrorMessage(saved.reason), { urgent: true });
      return;
    }
    ctx.toast(importResultMessage(plan, result.stats));
    reportSave(ctx, saved);
    resetImport();
    wantFocus = 'fallback';
    paintList();
  }
  function finishReplace() {
    const { result } = pending;
    const plan = planImport(store.get(), result.playlists, { mode: 'replace' });
    const saved = store.replaceAll(plan.playlists);
    if (!saved.ok) {
      ctx.toast(nameErrorMessage(saved.reason), { urgent: true });
      return;
    }
    reportSave(ctx, saved);
    resetImport();
    wantFocus = 'fallback';
    paintList();
    offerUndo(ctx, saved, importReplaceResultMessage(plan, result.stats));
  }
  function paintReplaceConfirm() {
    const yes = el('button', { class: 'btn btn--danger', text: 'Sostituisci tutto', attrs: { type: 'button' } });
    const no = el('button', { class: 'btn', text: 'Annulla', attrs: { type: 'button', 'data-focus': 'cancel-replace' } });
    yes.addEventListener('click', finishReplace);
    no.addEventListener('click', () => {
      paintImportSummary('import-replace');
      ctx.announce('Operazione annullata');
    });
    no.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      no.click();
    });
    importSlot.replaceChildren(
      el('div', { class: 'row__confirm', attrs: { role: 'group', 'aria-label': 'Conferma sostituzione' } }, [
        el('p', { text: importReplaceConfirmMessage(store.get().playlists.length) }),
        el('div', { class: 'button-row' }, [yes, no]),
      ]),
    );
    no.focus();
  }
  function paintImportSummary(focusKey = 'import-merge') {
    const merge = el('button', { class: 'btn btn--primary', text: 'Unisci', attrs: { type: 'button', 'data-focus': 'import-merge' } });
    const skip = el('button', { class: 'btn', text: 'Salta i nomi già presenti', attrs: { type: 'button' } });
    const replace = el('button', { class: 'btn btn--danger', text: 'Sostituisci tutto…', attrs: { type: 'button', 'data-focus': 'import-replace' } });
    const cancel = el('button', { class: 'btn', text: 'Annulla', attrs: { type: 'button' } });
    merge.addEventListener('click', () => finishImport('merge'));
    replace.addEventListener('click', paintReplaceConfirm);
    skip.addEventListener('click', () => finishImport('skip'));
    cancel.addEventListener('click', () => {
      resetImport('file');
      ctx.announce('Importazione annullata');
    });
    importSlot.replaceChildren(
      el('div', { class: 'row__confirm', attrs: { role: 'group', 'aria-label': 'Riepilogo importazione' } }, [
        el('p', { text: importPreviewMessage(pending.result.stats) }),
        el('p', { class: 'hint', text: 'Con Unisci, i nomi uguali a playlist già presenti diventano «Nome (2)». Le playlist esistenti non cambiano. Con Sostituisci tutto le playlist attuali vengono tolte (puoi annullare per qualche secondo).' }),
        el('div', { class: 'button-row' }, store.get().playlists.length > 0 ? [merge, skip, replace, cancel] : [merge, skip, cancel]),
      ]),
    );
    importSlot.querySelector(`[data-focus="${focusKey}"]`)?.focus();
  }
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    const token = selection.next();
    resetImportKeepInput();
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) {
      setFileError('too-large');
      return;
    }
    ctx.announce(PLAYLIST_MESSAGES.importWorking);
    let text;
    try {
      text = await file.text();
    } catch {
      if (selection.isCurrent(token)) setFileError('read');
      return;
    }
    if (!selection.isCurrent(token)) return;
    const result = parseImport(text);
    if (!result.ok) {
      setFileError(result.reason);
      return;
    }
    pending = { result };
    paintImportSummary();
  });
  function resetImportKeepInput() {
    pending = null;
    setFileError(null);
    importSlot.replaceChildren();
  }
  /* ---------- avvio ---------- */
  paintCreate();
  paintList();
  const stop = store.subscribe(() => {
    for (const key of ['menu', 'renaming', 'deleting']) {
      if (ui[key] !== null && store.find(ui[key]) === null) ui[key] = null;
    }
    paintList();
  });
  return () => {
    selection.cancel();
    spotify.destroy();
    stop();
  };
}
