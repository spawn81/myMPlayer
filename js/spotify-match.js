import { MATCH_ALT_TEXT, MATCH_RESULTS, MAX_QUERY_LENGTH } from './config.js';
import { cleanText } from './playlists.js';
/**
 * Abbinamento di un brano di Spotify a un video di YouTube, funzioni pure (nessuna rete).
 * La ricerca la fa `service.searchForMatch`; qui si costruisce la query e si scelgono i risultati.
 */

/* ---------- query ---------- */
// Suffissi di Spotify che non aiutano la ricerca: " - Remastered 2011", " - 2011 Remaster", " - Remastered Version", "(Remastered 2011)", "[2011 Remaster]".
const REMASTER_DASH = /\s+-\s+(?:\d{4}\s+)?remaster(?:ed)?(?:\s+(?:version|\d{4}))*\s*$/iu;
const REMASTER_BRACKET = /\s*[([]\s*(?:\d{4}\s+)?remaster(?:ed)?(?:\s+(?:version|\d{4}))*\s*[)\]]\s*$/iu;
/** Titolo da usare nella query: senza i suffissi "Remaster(ed)" in coda. Non cambia il titolo mostrato. */
export function queryTitle(title) {
  const text = cleanText(title, Number.POSITIVE_INFINITY);
  const stripped = text.replace(REMASTER_DASH, '').replace(REMASTER_BRACKET, '').trim();
  return stripped === '' ? text : stripped;
}
/** Query predefinita per un brano: "artista titolo", al massimo MAX_QUERY_LENGTH caratteri. */
export function buildQuery(track) {
  const artist = cleanText(track?.artist, MAX_QUERY_LENGTH);
  const title = queryTitle(track?.title);
  return cleanText(`${artist} ${title}`, MAX_QUERY_LENGTH);
}
/** Query scritta a mano dall'utente: normalizzata e troncata come ogni ricerca. */
export function cleanQuery(text) {
  return cleanText(text, MAX_QUERY_LENGTH);
}

/* ---------- filtro "live" ---------- */
// "live" come parola intera: confini Unicode (né lettera, né cifra, né sottolineatura prima e dopo).
const LIVE_WORD = /(?<![\p{L}\p{N}_])live(?![\p{L}\p{N}_])/iu;
export function isLiveTitle(title) {
  return typeof title === 'string' && LIVE_WORD.test(title);
}

/* ---------- scelta dei risultati ---------- */
const trimAlt = (result, live) => ({
  id: result.id,
  title: cleanText(result.title, MATCH_ALT_TEXT) || result.id,
  channel: cleanText(result.channel, MATCH_ALT_TEXT),
  live,
});
/**
 * Sceglie tra i risultati della ricerca (elementi { id, title, channel }, al massimo MATCH_RESULTS, senza id ripetuti).
 * I risultati con "live" nel titolo si scartano, salvo che anche il titolo di Spotify sia live.
 * Esito: { state: 'da-confermare', chosen, alternatives } se uno passa il filtro (il primo, nell'ordine di YouTube);
 * { state: 'da-abbinare', chosen: null, alternatives } se non ci sono risultati o sono tutti live (le alternative
 * restano, ciascuna con `live: true` se è stata scartata). `alternatives` contiene tutti i risultati salvati.
 */
export function chooseMatch(track, results) {
  const allowLive = isLiveTitle(track?.title);
  const seen = new Set();
  const saved = [];
  for (const result of Array.isArray(results) ? results : []) {
    if (saved.length >= MATCH_RESULTS) break;
    if (result === null || typeof result !== 'object' || typeof result.id !== 'string' || seen.has(result.id)) continue;
    seen.add(result.id);
    saved.push(trimAlt(result, !allowLive && isLiveTitle(result.title)));
  }
  const chosen = saved.find((alt) => !alt.live) ?? null;
  if (chosen === null) return { state: 'da-abbinare', chosen: null, alternatives: saved };
  return { state: 'da-confermare', chosen, alternatives: saved };
}
