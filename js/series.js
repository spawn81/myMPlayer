import { MAX_PUBLISHED_MS, MAX_TITLE_LENGTH, MIN_PUBLISHED_MS, PLAYLIST_ITEMS_PAGE_SIZE, SERIES_MAX_EPISODES } from './config.js';
import { categoryOf, getEntry } from './progress.js';
import { isRecord, own } from './playlists.js';
import { isValidVideoId } from './url.js';
/**
 * Episodi di una serie (playlist YouTube), funzioni pure.
 * Un episodio è { id, title, channel, publishedAt } con publishedAt in millisecondi (0 = senza data).
 * L'elenco in cache è { items: [episodio], truncated } (la forma { items } serve alla cache generica).
 */
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const MAX_TEXT = MAX_TITLE_LENGTH;
export const seriesCacheKey = (playlistId) => `series|${playlistId}`;
export function isValidEpisode(value) {
  if (!isRecord(value)) return false;
  const id = own(value, 'id');
  const title = own(value, 'title');
  const channel = own(value, 'channel');
  const published = own(value, 'publishedAt');
  return (
    isValidVideoId(id) &&
    typeof title === 'string' &&
    title !== '' &&
    title.length <= MAX_TEXT &&
    typeof channel === 'string' &&
    channel.length <= MAX_TEXT &&
    Number.isSafeInteger(published) &&
    (published === 0 || (published >= MIN_PUBLISHED_MS && published < MAX_PUBLISHED_MS))
  );
}
/** Dati letti dalla cache (localStorage): contenuto rigoroso, nessun episodio fuori forma, mai oltre il tetto. */
export function isValidSeriesData(data) {
  return (
    isRecord(data) &&
    typeof own(data, 'truncated') === 'boolean' &&
    Array.isArray(own(data, 'items')) &&
    data.items.length <= SERIES_MAX_EPISODES &&
    data.items.every(isValidEpisode)
  );
}
export function toSeriesData(episodes, truncated) {
  return { items: episodes.slice(0, SERIES_MAX_EPISODES), truncated };
}
/** Dal più recente; senza data in fondo; a parità resta l'ordine di arrivo. Non modifica l'elenco ricevuto. */
export function sortEpisodes(episodes) {
  return episodes
    .map((episode, index) => ({ episode, index }))
    .sort((a, b) => {
      const aMissing = a.episode.publishedAt === 0;
      const bMissing = b.episode.publishedAt === 0;
      if (aMissing !== bMissing) return aMissing ? 1 : -1;
      if (a.episode.publishedAt !== b.episode.publishedAt) return b.episode.publishedAt - a.episode.publishedAt;
      return a.index - b.index;
    })
    .map((entry) => entry.episode);
}
/** Unisce le pagine nell'ordine di arrivo, senza duplicati (vale la prima comparsa), e ordina. */
export function mergeEpisodes(pages) {
  const seen = new Set();
  const all = [];
  for (const page of pages) {
    for (const episode of page) {
      if (seen.has(episode.id)) continue;
      seen.add(episode.id);
      all.push(episode);
    }
  }
  return sortEpisodes(all);
}
/**
 * Dopo una pagina: 'done' (finita), 'more' (c'è un'altra pagina) o 'truncated' (c'è altro ma si è raggiunto il tetto di episodi).
 * `received` = voci ricevute finora (anche quelle scartate), `nextPageToken` della pagina appena letta.
 */
export function nextStep(received, nextPageToken) {
  if (nextPageToken === null || nextPageToken === undefined) return 'done';
  return received >= SERIES_MAX_EPISODES ? 'truncated' : 'more';
}
/** Richieste necessarie per scaricare `known` episodi (da 1 al massimo consentito). Senza numero noto, il massimo. */
export function requestsFor(known) {
  const max = Math.ceil(SERIES_MAX_EPISODES / PLAYLIST_ITEMS_PAGE_SIZE);
  if (!Number.isFinite(known) || known <= 0) return known === 0 ? 1 : max;
  return Math.min(max, Math.max(1, Math.ceil(known / PLAYLIST_ITEMS_PAGE_SIZE)));
}
/**
 * Divide gli episodi (già nell'ordine da mostrare) secondo lo stato di ascolto:
 * { inProgress, toListen, listened }. `progressState` è lo stato di progress.js.
 */
export function groupEpisodes(episodes, progressState) {
  const groups = { inProgress: [], toListen: [], listened: [] };
  for (const episode of episodes) {
    const category = categoryOf(getEntry(progressState, episode.id));
    if (category === 'progress') groups.inProgress.push(episode);
    else if (category === 'done') groups.listened.push(episode);
    else groups.toListen.push(episode);
  }
  return groups;
}
/** Episodi non ascoltati (in corso inclusi), solo da cache e progressi: nessuna rete. */
export function countToListen(episodes, progressState) {
  const groups = groupEpisodes(episodes, progressState);
  return groups.inProgress.length + groups.toListen.length;
}
/** "ora", "5 min fa", "1 ora fa", "3 ore fa", "ieri", "4 giorni fa". */
export function formatAge(elapsedMs) {
  const elapsed = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0;
  if (elapsed < MINUTE) return 'ora';
  if (elapsed < HOUR) return `${Math.floor(elapsed / MINUTE)} min fa`;
  if (elapsed < DAY) {
    const hours = Math.floor(elapsed / HOUR);
    return hours === 1 ? '1 ora fa' : `${hours} ore fa`;
  }
  const days = Math.floor(elapsed / DAY);
  return days === 1 ? 'ieri' : `${days} giorni fa`;
}
const DATE_FORMAT = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short', year: 'numeric' });
/** "12 mar 2026" oppure '' senza data. */
export function formatPublished(publishedAt) {
  return Number.isFinite(publishedAt) && publishedAt > 0 ? DATE_FORMAT.format(new Date(publishedAt)).replace(/\./g, '') : '';
}
export function isoDate(publishedAt) {
  return Number.isFinite(publishedAt) && publishedAt > 0 ? new Date(publishedAt).toISOString().slice(0, 10) : '';
}
/** "5 da ascoltare" / "Nessun episodio" / "Tutto ascoltato" (il testo del conteggio nell'elenco e nel dettaglio). */
export function describeCount(total, toListen) {
  if (total === 0) return 'Nessun episodio';
  return toListen === 0 ? 'Tutto ascoltato' : `${toListen} da ascoltare`;
}
/**
 * Riepilogo di un podcast seguito per la riga dell'elenco "Seguiti", calcolato solo da cache e progressi (mai dalla rete).
 * `cached` è l'elenco in cache ({ episodes, fetchedAt }) o null. Esito:
 *  { state: 'gone' | 'unopened' | 'ok' | 'empty' | 'pending', text, ageText }
 *  - 'gone': l'ultimo tentativo ha trovato la serie rimossa ("Non più disponibile");
 *  - 'unopened': nessuna cache ("Tocca per vedere gli episodi");
 *  - 'ok': tutto ascoltato; 'empty': nessun episodio; 'pending': "N da ascoltare".
 * `ageText` è "Aggiornato 2 ore fa" oppure '' se non c'è cache.
 */
export function summarizeFollowed(followedItem, cached, progressState, now) {
  const ageText = cached === null ? '' : `Aggiornato ${formatAge(now - cached.fetchedAt)}`;
  if (followedItem.gone === true) return { state: 'gone', text: 'Non più disponibile', ageText };
  if (cached === null) return { state: 'unopened', text: 'Tocca per vedere gli episodi', ageText: '' };
  const total = cached.episodes.length;
  const toListen = countToListen(cached.episodes, progressState);
  const text = describeCount(total, toListen);
  if (total === 0) return { state: 'empty', text, ageText };
  return { state: toListen === 0 ? 'ok' : 'pending', text, ageText };
}
