import { MAX_FOLLOWED } from './config.js';
import * as ops from './followed.js';
/**
 * Archivio dei podcast seguiti: stato in memoria, salvato a ogni modifica, con chi ascolta avvisato.
 * `io` = { read() -> dati letti o null, write(dati) -> 'ok' | 'full' | 'unavailable' }.
 *
 * Esiti: { ok: true, saved, ... } oppure { ok: false, reason }, con reason
 * 'invalid' | 'duplicate' | 'full' (troppi seguiti) | 'not-found' | 'storage-full' (spazio del browser esaurito: la modifica non vale).
 * Se il salvataggio non è disponibile ('unavailable') la modifica resta in memoria e `saved` è false.
 */
export function createFollowedStore(io, { now = Date.now, max = MAX_FOLLOWED } = {}) {
  let state = ops.restoreFollowed(io.read(), max);
  const listeners = new Set();
  function commit(next) {
    if (next === state) return { ok: true, saved: true };
    const outcome = io.write(ops.serializeFollowed(next));
    if (outcome === 'full') return { ok: false, reason: 'storage-full' };
    state = next;
    for (const listener of listeners) listener();
    return { ok: true, saved: outcome === 'ok' };
  }
  function apply(result, extra) {
    if (!result.ok) return result;
    const saved = commit(result.state);
    return saved.ok ? { ok: true, saved: saved.saved, ...extra(result) } : saved;
  }
  const api = {
    get: () => state,
    list: () => ops.sortedFollowed(state),
    find: (id) => ops.getFollowed(state, id),
    isFollowing: (id) => ops.isFollowing(state, id),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    follow: (info) => apply(ops.follow(state, info, now(), max), (result) => ({ item: result.item })),
    /** Esito: { ok: true, removed, undo() } oppure { ok: false, reason }. `undo()` rimette la voce (data e stato compresi) e restituisce l'esito di `restore`. */
    unfollow(id) {
      return apply(ops.unfollow(state, id), (result) => ({
        removed: result.removed,
        undo: () => api.restore(result.removed),
      }));
    },
    restore: (removed) => apply(ops.restore(state, removed, max), (result) => ({ item: result.item })),
    /** Ricorda se l'ultimo tentativo ha trovato la serie rimossa. Non cambia nulla se la serie non è seguita. */
    setGone(id, gone) {
      const saved = commit(ops.setGone(state, id, gone));
      return saved.ok ? saved.saved : false;
    },
  };
  return api;
}
