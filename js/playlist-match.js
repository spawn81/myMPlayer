import { SPOTIFY_SOURCE } from './config.js';
import { getPlaylist, isRecord, parseSpotifyMeta } from './playlists.js';
import { isValidVideoId } from './url.js';
/**
 * Stato di abbinamento dei brani importati da Spotify, funzioni pure sullo stato delle playlist.
 * Un brano è 'da-abbinare' (nessun video), 'da-confermare' (video scelto dall'app, si riproduce) o 'abbinato'.
 * Un brano senza campo `spotify` (aggiunto da Cerca) con un id valido conta come 'abbinato'.
 * Le funzioni che cambiano un brano lo cercano per `uid` e restituiscono
 * { ok: true, state, item } oppure { ok: false, reason: 'not-found' | 'no-alternative' | 'invalid' }.
 */
export const isMatchPlaylist = (playlist) => isRecord(playlist) && playlist.source === SPOTIFY_SOURCE;
export const hasVideo = (item) => isRecord(item) && isValidVideoId(item.id);
export function stateOf(item) {
  if (isRecord(item) && isRecord(item.spotify)) return item.spotify.state;
  return hasVideo(item) ? 'abbinato' : 'da-abbinare';
}
/** Mai cercato: senza video e senza una ricerca già fatta. Solo questi entrano nei lotti. */
export const isNeverSearched = (item) => stateOf(item) === 'da-abbinare' && item.spotify?.searched !== true;
/** Conteggi di una lista di brani: { total, matched, confirm, unmatched, neverSearched, withVideo }. */
export function countStates(items) {
  const counts = { total: items.length, matched: 0, confirm: 0, unmatched: 0, neverSearched: 0, withVideo: 0 };
  for (const item of items) {
    const state = stateOf(item);
    if (state === 'abbinato') counts.matched += 1;
    else if (state === 'da-confermare') counts.confirm += 1;
    else {
      counts.unmatched += 1;
      if (isNeverSearched(item)) counts.neverSearched += 1;
    }
    if (hasVideo(item)) counts.withVideo += 1;
  }
  return counts;
}
/** Brani con un video, nell'ordine della playlist (gli unici che si riproducono e vanno in coda). */
export const playableItems = (items) => items.filter(hasVideo);
/** Quanti brani abbinare davvero: il minimo tra la scelta, i brani mai cercati e le ricerche rimaste (mai negativo). */
export function effectiveBatchSize(chosen, neverSearched, searchesLeft) {
  return Math.max(0, Math.min(chosen, neverSearched, searchesLeft));
}
/** I primi `count` brani mai cercati, nell'ordine della playlist: [{ uid, track: { title, artist } }]. */
export function pickBatch(playlist, count) {
  const picked = [];
  for (const item of playlist.items) {
    if (picked.length >= count) break;
    if (isNeverSearched(item)) picked.push({ uid: item.spotify.uid, track: { title: item.title, artist: item.channel } });
  }
  return picked;
}
export function indexOfUid(playlist, uid) {
  return playlist.items.findIndex((item) => isRecord(item.spotify) && item.spotify.uid === uid);
}
/** Cerca `uid` e applica `change(item) -> item | null`; null = non valido. Ricostruisce il campo `spotify` con le solite regole. */
function update(state, playlistId, uid, change) {
  const playlist = getPlaylist(state, playlistId);
  if (playlist === null) return { ok: false, reason: 'not-found' };
  const position = indexOfUid(playlist, uid);
  if (position < 0) return { ok: false, reason: 'not-found' };
  const changed = change(playlist.items[position]);
  if (changed === null) return { ok: false, reason: 'no-alternative' };
  const meta = parseSpotifyMeta(changed.spotify, changed.id);
  if (meta === null) return { ok: false, reason: 'invalid' };
  const item = { ...changed, id: meta.state === 'da-abbinare' ? null : changed.id, spotify: meta };
  const items = playlist.items.slice();
  items[position] = item;
  return { ok: true, state: { playlists: state.playlists.map((entry) => (entry.id === playlistId ? { ...playlist, items } : entry)) }, item };
}
/** Esito di una ricerca: `outcome` è il risultato di chooseMatch, `query` il testo cercato. Il brano risulta "cercato". */
export function applySearchOutcome(state, playlistId, uid, query, outcome) {
  return update(state, playlistId, uid, (item) => {
    const base = { ...item.spotify, searched: true, query, alternatives: outcome.alternatives };
    if (outcome.chosen !== null) {
      return { ...item, id: outcome.chosen.id, spotify: { ...base, state: 'da-confermare', videoTitle: outcome.chosen.title, videoChannel: outcome.chosen.channel } };
    }
    // Nessun risultato adatto: un brano che aveva già un video lo tiene.
    return { ...item, spotify: base };
  });
}
/** "Conferma": un brano da confermare diventa abbinato (gli altri non cambiano). */
export function confirmItem(state, playlistId, uid) {
  return update(state, playlistId, uid, (item) => (item.spotify.state === 'da-confermare' ? { ...item, spotify: { ...item.spotify, state: 'abbinato' } } : item));
}
/** "Usa questo": sceglie una delle alternative salvate (anche una scartata perché live); il brano diventa abbinato. */
export function useAlternative(state, playlistId, uid, videoId) {
  return update(state, playlistId, uid, (item) => {
    const alt = item.spotify.alternatives.find((entry) => entry.id === videoId);
    if (alt === undefined) return null;
    return { ...item, id: alt.id, spotify: { ...item.spotify, state: 'abbinato', videoTitle: alt.title, videoChannel: alt.channel } };
  });
}
/** "Incolla un link": un video scelto dall'utente (id già validato con parseVideoLink); il titolo del video non è noto. */
export function useVideoLink(state, playlistId, uid, videoId) {
  if (!isValidVideoId(videoId)) return { ok: false, reason: 'invalid' };
  return update(state, playlistId, uid, (item) => ({ ...item, id: videoId, spotify: { ...item.spotify, state: 'abbinato', videoTitle: '', videoChannel: '' } }));
}
/** Motivo di un "Da abbinare": 'never' | 'none' (cercato, nessun risultato) | 'live' (cercato, solo live). */
export function unmatchedReason(item) {
  const meta = item.spotify;
  if (!isRecord(meta) || meta.searched !== true) return { kind: 'never', live: 0 };
  const live = meta.alternatives.filter((alt) => alt.live).length;
  return live > 0 ? { kind: 'live', live } : { kind: 'none', live: 0 };
}
