import { MAX_IMPORT_BYTES, MAX_SPOTIFY_FILES } from '../config.js';
import { createLatest } from '../latest.js';
import { combineSpotifyFiles, parseSpotifyFile, planSpotifyImport } from '../spotify-import.js';
import { el, icon, uniqueId } from './dom.js';
import { spotifyAnnounce, spotifyFileError, spotifyImportedMessage, spotifySummaryHead, spotifySummaryNotes, SPOTIFY_TEXT } from './match-messages.js';
import { nameErrorMessage, PLAYLIST_MESSAGES } from './messages.js';
import { offerUndo, reportSave } from './playlist-forms.js';

/**
 * Gruppo "Importa da Spotify" di Libreria > Playlist (brief §6.6.A): campo file multiplo, riepilogo in linea (nessuna rete,
 * nessuna finestra) con Importa/Annulla, errori per file, Annulla nel toast dopo l'importazione.
 * Ogni file si legge da solo (`file.text()`), si controlla `file.size` prima e i byte reali dopo, e `parseSpotifyFile` lo valida.
 * Vince l'ultima scelta: una lettura più lenta di una selezione precedente non conta.
 * Restituisce { element, destroy }.
 */
export function createSpotifyImport(ctx) {
  const store = ctx.playlists;
  const selection = createLatest();
  const id = uniqueId('spotify');
  let pending = null; // { combined }
  const fileInput = el('input', {
    class: 'field field--file',
    attrs: { id: `${id}-file`, type: 'file', accept: 'application/json,.json', multiple: true, 'aria-describedby': `${id}-error`, 'data-focus': 'spotify-file' },
  });
  const error = el('div', { class: 'field-error', attrs: { id: `${id}-error` } });
  const summarySlot = el('div');
  const element = el('section', { class: 'group', attrs: { 'aria-labelledby': `${id}-title` } }, [
    el('h2', { class: 'group__title', text: SPOTIFY_TEXT.groupTitle, attrs: { id: `${id}-title` } }),
    el('div', { class: 'panel' }, [
      el('p', { text: SPOTIFY_TEXT.intro }),
      el('details', { class: 'howto' }, [el('summary', { text: SPOTIFY_TEXT.howTitle }), el('p', { text: SPOTIFY_TEXT.howBody })]),
      el('div', {}, [el('label', { class: 'label', text: SPOTIFY_TEXT.fileLabel, attrs: { for: `${id}-file` } }), fileInput, error]),
      summarySlot,
      el('p', { class: 'hint', text: SPOTIFY_TEXT.privacy }),
    ]),
  ]);

  function showErrors(messages) {
    error.replaceChildren();
    if (messages.length === 0) {
      error.removeAttribute('role');
      fileInput.removeAttribute('aria-invalid');
      return;
    }
    error.setAttribute('role', 'alert');
    fileInput.setAttribute('aria-invalid', 'true');
    const lines = messages.map((message) => el('li', {}, [icon('alert'), el('span', { text: message })]));
    error.append(el('ul', { class: 'field-error__list' }, lines));
  }
  function reset(focus) {
    selection.cancel();
    pending = null;
    fileInput.value = '';
    showErrors([]);
    summarySlot.replaceChildren();
    if (focus) fileInput.focus();
  }
  function paintSummary(combined, rejected) {
    const plan = planSpotifyImport(store.get(), combined);
    const notes = spotifySummaryNotes(combined.stats, plan);
    const children = [];
    const cancel = el('button', { class: 'btn', text: 'Annulla', attrs: { type: 'button' } });
    cancel.addEventListener('click', () => {
      reset(true);
      ctx.announce(SPOTIFY_TEXT.cancelled);
    });
    if (plan.items === 0) {
      children.push(el('p', { text: SPOTIFY_TEXT.nothing }, []), ...notes.map((text) => el('p', { class: 'hint', text })), el('div', { class: 'button-row' }, [cancel]));
      summarySlot.replaceChildren(el('div', { class: 'row__confirm', attrs: { role: 'group', 'aria-label': SPOTIFY_TEXT.summaryLabel } }, children));
      if (rejected.length === 0) ctx.announce(SPOTIFY_TEXT.nothing);
      return;
    }
    const run = el('button', { class: 'btn btn--primary', text: 'Importa', attrs: { type: 'button', 'data-focus': 'spotify-run' } });
    run.addEventListener('click', importNow);
    children.push(
      el('p', { text: spotifySummaryHead({ ...combined.stats, playlists: plan.added, tracks: plan.items }) }),
      ...notes.map((text) => el('p', { class: 'hint', text })),
      el('div', { class: 'button-row' }, [run, cancel]),
    );
    summarySlot.replaceChildren(el('div', { class: 'row__confirm', attrs: { role: 'group', 'aria-label': SPOTIFY_TEXT.summaryLabel } }, children));
    run.focus();
    ctx.announce(spotifyAnnounce(plan));
  }
  function importNow() {
    if (pending === null) return;
    // Il piano si rifà adesso: nel frattempo le playlist possono essere cambiate (nomi, limite di 50).
    const plan = planSpotifyImport(store.get(), pending.combined);
    if (plan.added === 0) {
      ctx.toast(plan.overflow > 0 ? PLAYLIST_MESSAGES.playlistFull : SPOTIFY_TEXT.nothing);
      return;
    }
    const saved = store.append(plan.playlists);
    if (!saved.ok) {
      // Spazio esaurito: nulla è cambiato, il riepilogo resta e i dati esistenti sono intatti.
      ctx.toast(nameErrorMessage(saved.reason), { urgent: true });
      return;
    }
    reportSave(ctx, saved);
    reset(true);
    offerUndo(ctx, saved, spotifyImportedMessage(plan));
  }
  fileInput.addEventListener('change', async () => {
    const files = Array.from(fileInput.files ?? []);
    const token = selection.next();
    pending = null;
    summarySlot.replaceChildren();
    showErrors([]);
    if (files.length === 0) return;
    if (files.length > MAX_SPOTIFY_FILES) {
      showErrors([SPOTIFY_TEXT.tooManyFiles]);
      fileInput.value = '';
      return;
    }
    ctx.announce(SPOTIFY_TEXT.working);
    const entries = [];
    for (const file of files) {
      const name = file.name.length > 60 ? `${file.name.slice(0, 60)}…` : file.name;
      if (file.size > MAX_IMPORT_BYTES) {
        entries.push({ name, result: { ok: false, reason: 'too-large' } });
        continue;
      }
      let text;
      try {
        text = await file.text();
      } catch {
        entries.push({ name, result: { ok: false, reason: 'read' } });
        continue;
      }
      if (!selection.isCurrent(token)) return;
      entries.push({ name, result: parseSpotifyFile(text) });
    }
    if (!selection.isCurrent(token)) return;
    const combined = combineSpotifyFiles(entries);
    const rejected = combined.rejected;
    showErrors(rejected.map((entry) => spotifyFileError(entry.name, entry.reason)));
    if (combined.stats.files === 0) {
      fileInput.value = '';
      return;
    }
    pending = { combined };
    paintSummary(combined, rejected);
  });
  return {
    element,
    destroy() {
      selection.cancel();
    },
  };
}
