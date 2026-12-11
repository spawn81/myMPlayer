import { MAX_PROGRESS_ENTRIES } from './config.js';
import * as ops from './progress.js';
/**
 * Archivio di posizione e "ascoltato" degli episodi: tiene lo stato in memoria, lo salva a ogni
 * modifica e avvisa chi ascolta solo quando cambia ciò che si vede (un episodio entra o esce da
 * "In corso" o "Ascoltati"), non a ogni aggiornamento della posizione.
 * `io` = { read() -> dati letti o null, write(dati) -> 'ok' | 'full' | 'unavailable' }.
 * Se lo spazio è esaurito si potano le voci meno recenti (metà) e si riprova una volta; se non basta
 * la modifica resta in memoria e `saved` è false.
 */
export function createProgressStore(io, { now = Date.now, max = MAX_PROGRESS_ENTRIES } = {}) {
  let state = ops.restoreProgress(io.read(), max);
  const listeners = new Set();
  function persist() {
    let outcome = io.write(ops.serializeProgress(state));
    if (outcome === 'full') {
      state = ops.prune(state, Math.max(1, Math.floor(state.entries.size / 2)));
      outcome = io.write(ops.serializeProgress(state));
    }
    return outcome === 'ok';
  }
  function change(next, id) {
    if (next === state) return { saved: true, changed: false };
    const before = ops.categoryOf(ops.getEntry(state, id));
    state = next;
    const saved = persist();
    if (before !== ops.categoryOf(ops.getEntry(state, id))) for (const listener of listeners) listener();
    return { saved, changed: true };
  }
  return {
    get: () => state,
    entry: (id) => ops.getEntry(state, id),
    isListened: (id) => ops.getEntry(state, id)?.done === true,
    /** Secondi da cui riprendere l'episodio (0 = dall'inizio). */
    resumeAt: (id) => ops.resumePosition(ops.getEntry(state, id)),
    groups: () => ops.listGroups(state),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    /** Registra la posizione. Esito: { becameListened, saved }. */
    record(trackInfo, position, duration) {
      const result = ops.recordPosition(state, trackInfo, position, duration, now(), max);
      const outcome = change(result.state, trackInfo?.id);
      return { becameListened: result.becameListened, saved: outcome.saved };
    },
    /** Segna come ascoltato (a fine riproduzione o a mano). */
    markListened(trackInfo, duration = 0) {
      return change(ops.markListened(state, trackInfo, duration, now(), max), trackInfo?.id);
    },
    /** Toglie dallo storico: l'episodio torna "da ascoltare", senza posizione. */
    remove: (id) => change(ops.removeEntry(state, id), id),
    /** Ricomincia dall'inizio: cancella la posizione salvata di un episodio non finito. */
    reset: (id) => change(ops.resetPosition(state, id), id),
  };
}
