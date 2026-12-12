import { exportFileName, serializeExport } from '../playlist-io.js';
import { downloadText } from './download.js';
import { el } from './dom.js';
import { PLAYLIST_MESSAGES, quoted } from './messages.js';
import { createDeleteConfirm, createNameForm, deletePlaylistWithUndo, reportSave } from './playlist-forms.js';
const LIST_HASH = '#/libreria/playlist';
/**
 * Gruppo "Gestisci playlist" di un dettaglio: Rinomina (campo in linea), Esporta (JSON) ed Elimina (conferma in linea, poi Annulla per 8 s).
 * Lo stato del modulo vive nel chiamante: `renaming` e `deleting` dicono cosa mostrare; `set({ renaming?, deleting?, focus? })`
 * lo cambia (`focus` è la chiave data-focus da riprendere dopo il ridisegno); `repaint()` ridisegna; `leave()` si chiama prima di tornare all'elenco.
 */
export function createManageGroup({ ctx, id, playlist, renaming, deleting, set, repaint, leave }) {
  const store = ctx.playlists;
  const rename = el('button', { class: 'btn', text: 'Rinomina', attrs: { type: 'button', 'aria-expanded': String(renaming), 'data-focus': 'rename' } });
  const exportOne = el('button', { class: 'btn', text: 'Esporta (JSON)', attrs: { type: 'button', 'aria-label': `Esporta ${quoted(playlist.name)} in un file JSON`, 'data-focus': 'export' } });
  const remove = el('button', { class: 'btn btn--danger', text: 'Elimina', attrs: { type: 'button', 'aria-label': `Elimina ${quoted(playlist.name)}`, 'data-focus': 'delete' } });
  rename.disabled = deleting;
  remove.disabled = renaming || deleting;
  rename.addEventListener('click', () => {
    set({ renaming: !renaming, focus: renaming ? 'rename' : 'name-input' });
    repaint();
  });
  exportOne.addEventListener('click', () => {
    const current = store.find(id);
    if (current === null) return;
    if (downloadText(exportFileName(new Date(), current.name), serializeExport([current]))) ctx.toast(`Esportata la playlist ${quoted(current.name)}.`);
    else ctx.toast(PLAYLIST_MESSAGES.exportFailed, { urgent: true });
  });
  remove.addEventListener('click', () => {
    set({ deleting: true, focus: 'cancel-delete' });
    repaint();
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
          set({ renaming: false, focus: 'rename' });
          ctx.announce(`Playlist rinominata in ${quoted(result.playlist.name)}.`);
          reportSave(ctx, result);
          repaint();
          return result;
        },
        onCancel() {
          set({ renaming: false, focus: 'rename' });
          repaint();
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
            set({ deleting: false, focus: 'delete' });
            ctx.announce('Operazione annullata');
            repaint();
          },
          onConfirm() {
            leave();
            deletePlaylistWithUndo(ctx, id);
            location.hash = LIST_HASH;
          },
        }),
      ]),
    );
  }
  return el('section', { class: 'group' }, children);
}
