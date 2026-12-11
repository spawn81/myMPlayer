import { MAX_PLAYLIST_NAME_LENGTH, UNDO_CLEAR_MS } from '../config.js';
import { el, icon, uniqueId } from './dom.js';
import { nameErrorMessage, PLAYLIST_MESSAGES, quoted } from './messages.js';
let warnedNotSaved = false;
/** Avvisa (una volta per sessione) se il browser non ha salvato la modifica. */
export function reportSave(ctx, result) {
  if (!result.ok || result.saved !== false || warnedNotSaved) return;
  warnedNotSaved = true;
  ctx.toast(PLAYLIST_MESSAGES.notSaved, { urgent: true });
}
/** Mostra un errore sotto un campo: icona e testo (mai solo colore). */
export function showFieldError(node, message) {
  node.replaceChildren();
  if (message === '') return;
  node.append(icon('alert'), el('span', { text: message }));
}
/**
 * Modulo in linea con un campo "Nome". `onSubmit(nome)` restituisce { ok } oppure { ok: false, reason }:
 * l'errore compare sotto il campo con aria-invalid e il focus resta nel campo.
 * Esc annulla. Il campo ha data-focus="name-input".
 * Restituisce { element, input }.
 */
export function createNameForm({ label, submitLabel, value = '', onSubmit, onCancel }) {
  const id = uniqueId('name');
  const input = el('input', {
    class: 'field',
    attrs: {
      id,
      type: 'text',
      maxlength: MAX_PLAYLIST_NAME_LENGTH,
      autocomplete: 'off',
      enterkeyhint: 'done',
      'aria-describedby': `${id}-error`,
      'data-focus': 'name-input',
    },
  });
  input.value = value;
  const error = el('p', { class: 'field-error', attrs: { id: `${id}-error` } });
  const submit = el('button', { class: 'btn btn--primary', text: submitLabel, attrs: { type: 'submit' } });
  const cancel = el('button', { class: 'btn', text: 'Annulla', attrs: { type: 'button' } });
  const element = el('form', { class: 'panel panel--raised', attrs: { novalidate: true } }, [
    el('label', { class: 'label', text: label, attrs: { for: id } }),
    input,
    error,
    el('div', { class: 'button-row' }, [submit, cancel]),
  ]);
  element.addEventListener('submit', (event) => {
    event.preventDefault();
    const result = onSubmit(input.value);
    if (result.ok) return;
    showFieldError(error, nameErrorMessage(result.reason));
    error.setAttribute('role', 'alert');
    input.setAttribute('aria-invalid', 'true');
    input.focus();
  });
  input.addEventListener('input', () => {
    if (input.getAttribute('aria-invalid') !== 'true') return;
    input.removeAttribute('aria-invalid');
    error.removeAttribute('role');
    showFieldError(error, '');
  });
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    onCancel();
  });
  cancel.addEventListener('click', onCancel);
  return { element, input };
}
/** Conferma in linea per eliminare una playlist; il focus parte su "Annulla" (data-focus="cancel-delete"). */
export function createDeleteConfirm({ name, onConfirm, onCancel }) {
  const yes = el('button', { class: 'btn btn--danger', text: 'Elimina', attrs: { type: 'button', 'aria-label': `Elimina ${quoted(name)}` } });
  const no = el('button', { class: 'btn', text: 'Annulla', attrs: { type: 'button', 'data-focus': 'cancel-delete' } });
  yes.addEventListener('click', onConfirm);
  no.addEventListener('click', onCancel);
  no.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') onCancel();
  });
  return el('div', { class: 'row__confirm', attrs: { role: 'group', 'aria-label': `Conferma eliminazione di ${quoted(name)}` } }, [
    el('p', { text: `Eliminare ${quoted(name)}? I brani non vengono cancellati da YouTube.` }),
    el('div', { class: 'button-row' }, [yes, no]),
  ]);
}
/**
 * Mostra un avviso con "Annulla" per un'operazione già eseguita (`result.undo` rimette tutto com'era).
 * L'annullamento vale finché le playlist non cambiano: alla prima altra modifica l'avviso si chiude;
 * si chiude anche dopo UNDO_CLEAR_MS. Restituisce { dismiss }.
 */
export function offerUndo(ctx, result, message) {
  const store = ctx.playlists;
  let stopListening = () => {};
  const toast = ctx.toast(message, {
    durationMs: UNDO_CLEAR_MS,
    action: {
      label: 'Annulla',
      onAction() {
        stopListening();
        if (result.undo()) {
          ctx.announce(PLAYLIST_MESSAGES.restored);
          document.getElementById('main')?.focus();
        } else {
          ctx.toast(PLAYLIST_MESSAGES.storageFull, { urgent: true });
        }
      },
    },
  });
  stopListening = store.subscribe(() => {
    stopListening();
    toast.dismiss();
  });
  return toast;
}
/** Elimina una playlist e mostra un avviso con "Annulla". Restituisce l'esito di `ctx.playlists.remove`. */
export function deletePlaylistWithUndo(ctx, id) {
  const result = ctx.playlists.remove(id);
  if (!result.ok) {
    ctx.toast(nameErrorMessage(result.reason), { urgent: true });
    return result;
  }
  reportSave(ctx, result);
  offerUndo(ctx, result, `Playlist ${quoted(result.removed.name)} eliminata.`);
  return result;
}
/** Toglie un brano da una playlist e mostra un avviso con "Annulla". Restituisce l'esito di `ctx.playlists.removeTrack`. */
export function removeTrackWithUndo(ctx, id, position) {
  const result = ctx.playlists.removeTrack(id, position);
  if (!result.ok) {
    ctx.toast(nameErrorMessage(result.reason), { urgent: true });
    return result;
  }
  reportSave(ctx, result);
  const playlist = ctx.playlists.find(id);
  offerUndo(ctx, result, `${quoted(result.removed.title)} rimosso da ${quoted(playlist?.name ?? '')}.`);
  return result;
}
