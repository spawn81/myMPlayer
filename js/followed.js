import { FOLLOWED_STORAGE_VERSION, MAX_FOLLOWED, MAX_TITLE_LENGTH, PLAYLIST_ID_PATTERN } from './config.js';
import { cleanText, isRecord, own } from './playlists.js';
import { safeThumbnailUrl } from './url.js';
/**
 * Podcast seguiti (serie = playlist di YouTube), funzioni pure.
 * Lo stato è { items: [{ id, title, channel, thumb, followedAt, gone }] }: `thumb` è null o un indirizzo di i.ytimg.com,
 * `followedAt` in millisecondi, `gone` è true se l'ultimo tentativo ha trovato la serie rimossa o privata.
 * Il salvataggio ha la forma { v, items } ed è sempre ricostruito voce per voce.
 */
export function createFollowed() {
  return { items: [] };
}
export const isValidPlaylistId = (value) => typeof value === 'string' && PLAYLIST_ID_PATTERN.test(value);
const finiteNumber = (value) => typeof value === 'number' && Number.isFinite(value);
/** Voce pulita da un oggetto qualsiasi (titolo e canale troncati); null se l'id non è valido. */
function cleanItem(raw, now) {
  if (!isRecord(raw)) return null;
  const id = own(raw, 'id');
  if (!isValidPlaylistId(id)) return null;
  const title = cleanText(own(raw, 'title'), MAX_TITLE_LENGTH);
  const followedAt = own(raw, 'followedAt');
  return {
    id,
    title: title === '' ? id : title,
    channel: cleanText(own(raw, 'channel'), MAX_TITLE_LENGTH),
    thumb: safeThumbnailUrl(own(raw, 'thumb')),
    followedAt: finiteNumber(followedAt) && followedAt >= 0 ? followedAt : now,
    gone: own(raw, 'gone') === true,
  };
}
export function getFollowed(state, id) {
  return state.items.find((item) => item.id === id) ?? null;
}
export function isFollowing(state, id) {
  return getFollowed(state, id) !== null;
}
/** Ordine alfabetico del titolo (senza distinguere maiuscole e accenti), poi per id. */
export function sortedFollowed(state) {
  return state.items.slice().sort((a, b) => a.title.localeCompare(b.title, 'it', { sensitivity: 'base' }) || a.id.localeCompare(b.id));
}
/**
 * Segue una serie: `info` = { id, title, channel, thumb }.
 * Esito: { ok: true, state, item } oppure { ok: false, reason: 'invalid' | 'duplicate' | 'full' }.
 */
export function follow(state, info, now = Date.now(), max = MAX_FOLLOWED) {
  const item = cleanItem({ ...(isRecord(info) ? info : {}), followedAt: now, gone: false }, now);
  if (item === null) return { ok: false, reason: 'invalid' };
  if (isFollowing(state, item.id)) return { ok: false, reason: 'duplicate' };
  if (state.items.length >= max) return { ok: false, reason: 'full' };
  return { ok: true, state: { items: [...state.items, item] }, item };
}
/** Rimette una voce già seguita (annulla di "Non seguire più"): ne conserva data e stato. Stessi esiti di `follow`. */
export function restore(state, removed, max = MAX_FOLLOWED) {
  const item = cleanItem(removed, 0);
  if (item === null) return { ok: false, reason: 'invalid' };
  if (isFollowing(state, item.id)) return { ok: false, reason: 'duplicate' };
  if (state.items.length >= max) return { ok: false, reason: 'full' };
  return { ok: true, state: { items: [...state.items, item] }, item };
}
export function unfollow(state, id) {
  const removed = getFollowed(state, id);
  if (removed === null) return { ok: false, reason: 'not-found' };
  return { ok: true, state: { items: state.items.filter((item) => item.id !== id) }, removed };
}
/** Segna la serie come rimossa (o di nuovo disponibile). Stesso stato se nulla cambia. */
export function setGone(state, id, gone) {
  const current = getFollowed(state, id);
  if (current === null || current.gone === gone) return state;
  return { items: state.items.map((item) => (item.id === id ? { ...item, gone } : item)) };
}
/* ---------- salvataggio ---------- */
export function serializeFollowed(state) {
  return {
    v: FOLLOWED_STORAGE_VERSION,
    items: state.items.map((item) => ({ id: item.id, title: item.title, channel: item.channel, thumb: item.thumb, followedAt: item.followedAt, gone: item.gone })),
  };
}
/**
 * Ricostruisce lo stato da dati letti da localStorage. Contenitore anomalo o versione diversa: stato vuoto.
 * Una voce corrotta (id non valido, tipi sbagliati) o doppia si scarta da sola; oltre il tetto si tengono le prime.
 */
export function restoreFollowed(raw, max = MAX_FOLLOWED) {
  if (!isRecord(raw) || own(raw, 'v') !== FOLLOWED_STORAGE_VERSION) return createFollowed();
  const stored = own(raw, 'items');
  if (!Array.isArray(stored)) return createFollowed();
  const items = [];
  const seen = new Set();
  for (const entry of stored) {
    if (items.length >= max) break;
    const item = cleanItem(entry, 0);
    if (item === null || seen.has(item.id)) continue;
    seen.add(item.id);
    items.push(item);
  }
  return { items };
}
