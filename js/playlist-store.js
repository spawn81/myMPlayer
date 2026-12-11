import * as ops from './playlists.js';
/**
 * Archivio delle playlist: tiene lo stato in memoria, lo salva a ogni modifica e avvisa chi ascolta.
 * `io` = { read() -> dati letti o null, write(dati) -> 'ok' | 'full' | 'unavailable' }.
 *
 * Ogni modifica restituisce l'esito della funzione pura più `saved`:
 *  - spazio esaurito ('full'): la modifica viene annullata e l'esito è { ok: false, reason: 'storage-full' };
 *  - salvataggio non disponibile ('unavailable'): la modifica resta in memoria e `saved` è false.
 */
export function createPlaylistStore(io, makeId = ops.generateId) {
  let state = ops.restorePlaylists(io.read());
  const listeners = new Set();
  function commit(next) {
    if (next === state) return { saved: true };
    const outcome = io.write(ops.serializePlaylists(next));
    if (outcome === 'full') return null;
    state = next;
    for (const listener of listeners) listener();
    return { saved: outcome === 'ok' };
  }
  /** Applica `result.state` (se c'è) e aggiunge `saved`; in caso di spazio esaurito sostituisce l'esito. */
  function apply(result) {
    if (!result.ok) return result;
    const saved = commit(result.state);
    return saved === null ? { ok: false, reason: 'storage-full' } : { ...result, saved: saved.saved };
  }
  return {
    get: () => state,
    find: (id) => ops.getPlaylist(state, id),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    validateName: (name, exceptId) => ops.validateName(state, name, exceptId),
    create: (name, items = []) => apply(ops.createPlaylist(state, name, items, makeId)),
    rename: (id, name) => apply(ops.renamePlaylist(state, id, name)),
    addTracks: (id, tracks) => apply(ops.addTracks(state, id, tracks)),
    removeTrack: (id, position) => apply(ops.removeTrack(state, id, position)),
    moveTrack: (id, from, to) => apply(ops.moveTrack(state, id, from, to)),
    /**
     * Elimina una playlist. Esito: { ok: true, removed, undo() } oppure { ok: false, reason }.
     * `undo()` rimette tutto com'era e vale solo finché le playlist non cambiano: restituisce true se ha funzionato.
     */
    remove(id) {
      const before = state;
      const result = apply(ops.deletePlaylist(state, id));
      if (!result.ok) return result;
      const after = state;
      return {
        ...result,
        undo() {
          if (state !== after) return false;
          return commit(before) !== null;
        },
      };
    },
    /** Aggiunge playlist già pulite (da planImport). Esito: { ok: true, added, overflow, saved } oppure { ok: false, reason: 'storage-full' }. */
    append(playlists) {
      const result = ops.appendPlaylists(state, playlists);
      const saved = commit(result.state);
      return saved === null ? { ok: false, reason: 'storage-full' } : { ok: true, added: result.added, overflow: result.overflow, saved: saved.saved };
    },
  };
}
