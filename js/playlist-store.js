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
  /**
   * Aggiunge `undo()` a un esito riuscito: rimette lo stato com'era e vale solo finché le
   * playlist non cambiano (restituisce true se ha funzionato).
   */
  function withUndo(result, before) {
    if (!result.ok) return result;
    const after = state;
    return {
      ...result,
      undo() {
        if (state !== after) return false;
        return commit(before) !== null;
      },
    };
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
    /** Aggiunge molti brani con una sola scrittura. Esito di `ops.addItemsToPlaylist` più `saved`. */
    addItems: (id, items) => apply(ops.addItemsToPlaylist(state, id, items)),
    /** Esito: { ok: true, removed, undo() } oppure { ok: false, reason }. `undo()` vale finché le playlist non cambiano. */
    removeTrack(id, position) {
      const before = state;
      return withUndo(apply(ops.removeTrack(state, id, position)), before);
    },
    setTrackKind: (id, itemId, kind) => apply(ops.setTrackKind(state, id, itemId, kind)),
    moveTrack: (id, from, to) => apply(ops.moveTrack(state, id, from, to)),
    /**
     * Elimina una playlist. Esito: { ok: true, removed, undo() } oppure { ok: false, reason }.
     * `undo()` rimette tutto com'era e vale solo finché le playlist non cambiano: restituisce true se ha funzionato.
     */
    remove(id) {
      const before = state;
      return withUndo(apply(ops.deletePlaylist(state, id)), before);
    },
    /**
     * Aggiunge playlist già pulite (da planImport o planSpotifyImport). Esito: { ok: true, added, overflow, saved, undo() }
     * oppure { ok: false, reason: 'storage-full' } (nulla cambia). `undo()` toglie le playlist appena aggiunte e vale solo finché le playlist non cambiano.
     */
    append(playlists) {
      const before = state;
      const result = ops.appendPlaylists(state, playlists);
      const saved = commit(result.state);
      if (saved === null) return { ok: false, reason: 'storage-full' };
      return withUndo({ ok: true, added: result.added, overflow: result.overflow, saved: saved.saved }, before);
    },
    /**
     * Applica una funzione pura sullo stato (es. quelle di playlist-match.js): `op(state)` restituisce { ok: true, state, ... }
     * oppure { ok: false, reason }. Con lo spazio esaurito non cambia nulla ('storage-full'). Esito: quello di `op` più `saved`.
     */
    update: (op) => apply(op(state)),
    /**
     * Sostituisce TUTTE le playlist con quelle date (già pulite, da planImport). Esito: { ok: true, added, overflow, replaced, saved, undo() }
     * oppure { ok: false, reason: 'storage-full' }. `undo()` ripristina le precedenti finché le playlist non cambiano.
     */
    replaceAll(playlists) {
      const before = state;
      const result = ops.replacePlaylists(state, playlists);
      const saved = commit(result.state);
      if (saved === null) return { ok: false, reason: 'storage-full' };
      return withUndo({ ok: true, added: result.added, overflow: result.overflow, replaced: result.replaced, saved: saved.saved }, before);
    },
  };
}
