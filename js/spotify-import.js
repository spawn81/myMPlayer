// Formato da verificare su un file reale.
// Il lettore segue il formato documentato di "Scarica i tuoi dati" di Spotify (file Playlist1.json, Playlist2.json…),
// descritto a memoria e mai provato su un file vero:
//   { playlists: [ { name, lastModifiedDate, items: [ { track: { trackName, artistName, albumName, trackUri } | null,
//                                                         episode: {...} | null, localTrack: {...} | null, addedDate } ] } ] }
// Varianti accettate senza indovinare oltre: un elenco di playlist senza il contenitore `playlists`, una sola playlist
// con `name` e `items`, e brani con trackName/artistName/albumName al primo livello dell'elemento (senza `track`).
// Tutto il file è dato non fidato: si leggono solo proprietà proprie note, si costruiscono oggetti nuovi, i testi si
// normalizzano e si troncano, non si esegue nulla. Nessun uso di rete.
import {
  EXPORT_APP_NAME,
  MAX_IMPORT_BYTES,
  MAX_IMPORTED_PLAYLIST_ITEMS,
  MAX_PLAYLIST_NAME_LENGTH,
  MAX_PLAYLISTS,
  MAX_SPOTIFY_ITEMS_PER_PLAYLIST,
  MAX_SPOTIFY_PLAYLISTS_PER_FILE,
  MAX_SPOTIFY_TEXT,
  PLAYLIST_ID_LOCAL_PATTERN,
  SPOTIFY_SOURCE,
} from './config.js';
import { cleanText, generateId, isRecord, nameKey, own, uniqueName } from './playlists.js';

const BOM = '\uFEFF';
const LOCAL_URI_PREFIX = 'spotify:local:';
const byteLength = (text) => new TextEncoder().encode(text).length;
const fail = (reason) => ({ ok: false, reason });

/* ---------- riconoscimento della forma ---------- */

/** Elenco di playlist grezze se la forma è quella di Spotify (o una variante nota), altrimenti null. */
function playlistsOf(data) {
  if (Array.isArray(data)) return data.some((entry) => isRecord(entry) && Array.isArray(own(entry, 'items'))) ? data : null;
  if (!isRecord(data)) return null;
  const list = own(data, 'playlists');
  if (Array.isArray(list)) {
    if (list.length === 0) return list;
    return list.some((entry) => isRecord(entry) && Array.isArray(own(entry, 'items'))) ? list : null;
  }
  return Array.isArray(own(data, 'items')) ? [data] : null;
}

const ITEM_KEYS = ['track', 'episode', 'localTrack', 'trackName'];
const hasItemKey = (item) => isRecord(item) && ITEM_KEYS.some((key) => Object.hasOwn(item, key));

/**
 * true se i dati hanno la forma di un file di Spotify con almeno un elemento riconoscibile.
 * Serve al campo "Importa un backup di myMPlayer" per indicare l'altro campo.
 */
export function looksLikeSpotifyData(data) {
  if (isRecord(data) && own(data, 'app') === EXPORT_APP_NAME) return false;
  const list = playlistsOf(data);
  if (list === null) return false;
  return list.some((entry) => isRecord(entry) && Array.isArray(own(entry, 'items')) && own(entry, 'items').some(hasItemKey));
}

/* ---------- elementi ---------- */

function textField(record, key, max) {
  const value = own(record, key);
  return typeof value === 'string' ? cleanText(value, max) : '';
}

/** Brano dai campi di `source` (il `track` oppure l'elemento stesso), o null se manca il titolo. */
function readTrack(source) {
  const title = textField(source, 'trackName', MAX_SPOTIFY_TEXT.title);
  if (title === '') return null;
  return { title, artist: textField(source, 'artistName', MAX_SPOTIFY_TEXT.artist), album: textField(source, 'albumName', MAX_SPOTIFY_TEXT.album) };
}

const isLocalUri = (record) => {
  const uri = own(record, 'trackUri') ?? own(record, 'uri');
  return typeof uri === 'string' && uri.startsWith(LOCAL_URI_PREFIX);
};

/** Un elemento -> { type: 'track', track } | { type: 'episode' } | { type: 'local' } | { type: 'invalid' }. */
function classifyItem(item) {
  if (!isRecord(item)) return { type: 'invalid' };
  const nested = own(item, 'track');
  if (isRecord(nested)) {
    if (isLocalUri(nested)) return { type: 'local' };
    const track = readTrack(nested);
    if (track !== null) return { type: 'track', track };
  }
  if (isRecord(own(item, 'episode'))) return { type: 'episode' };
  if (isRecord(own(item, 'localTrack'))) return { type: 'local' };
  if (!isRecord(nested) && Object.hasOwn(item, 'trackName')) {
    if (isLocalUri(item)) return { type: 'local' };
    const track = readTrack(item);
    if (track !== null) return { type: 'track', track };
  }
  return { type: 'invalid' };
}

function readPlaylist(raw, index) {
  const rawItems = own(raw, 'items');
  const name = cleanText(own(raw, 'name'), MAX_SPOTIFY_TEXT.name) || `Playlist ${index + 1}`;
  const tracks = [];
  let ignoredLocal = 0;
  let ignoredEpisodes = 0;
  let discardedItems = 0;
  let tracksOverLimit = 0;
  const scanned = Math.min(rawItems.length, MAX_SPOTIFY_ITEMS_PER_PLAYLIST);
  discardedItems += rawItems.length - scanned;
  for (let i = 0; i < scanned; i += 1) {
    const result = classifyItem(rawItems[i]);
    // Oltre il limite di una playlist importata i brani si contano soltanto, senza tenerli in memoria (dati non fidati).
    if (result.type === 'track' && tracks.length >= MAX_IMPORTED_PLAYLIST_ITEMS) tracksOverLimit += 1;
    else if (result.type === 'track') tracks.push(result.track);
    else if (result.type === 'episode') ignoredEpisodes += 1;
    else if (result.type === 'local') ignoredLocal += 1;
    else discardedItems += 1;
  }
  return { name, tracks, tracksOverLimit, ignoredLocal, ignoredEpisodes, discardedItems };
}

/* ---------- un file ---------- */

/**
 * Legge il testo di un file di Spotify.
 * Esito:
 *   { ok: true, playlists: [{ name, tracks: [{ title, artist, album }], ignoredLocal, ignoredEpisodes, discardedItems }],
 *     stats: { playlists, empty, tracks, ignoredLocal, ignoredEpisodes, discardedItems, discardedPlaylists } }
 *   { ok: false, reason: 'too-large' | 'not-json' | 'app-backup' | 'not-spotify' }
 * `empty` sono le playlist senza brani importabili (vuote o con soli episodi e brani locali): restano nell'elenco.
 * Elementi non leggibili o oltre il tetto per playlist finiscono in `discardedItems`; voci che non sono playlist in `discardedPlaylists`.
 */
export function parseSpotifyFile(text, { maxBytes = MAX_IMPORT_BYTES } = {}) {
  if (typeof text !== 'string') return fail('not-json');
  if (byteLength(text) > maxBytes) return fail('too-large');
  let data;
  try {
    data = JSON.parse(text.startsWith(BOM) ? text.slice(1) : text);
  } catch {
    return fail('not-json');
  }
  if (isRecord(data) && own(data, 'app') === EXPORT_APP_NAME) return fail('app-backup');
  const list = playlistsOf(data);
  if (list === null) return fail('not-spotify');
  const playlists = [];
  let discardedPlaylists = 0;
  list.forEach((raw, index) => {
    if (playlists.length >= MAX_SPOTIFY_PLAYLISTS_PER_FILE || !isRecord(raw) || !Array.isArray(own(raw, 'items'))) {
      discardedPlaylists += 1;
      return;
    }
    playlists.push(readPlaylist(raw, index));
  });
  const sum = (key) => playlists.reduce((total, playlist) => total + playlist[key], 0);
  const stats = {
    playlists: playlists.length,
    empty: playlists.filter((playlist) => playlist.tracks.length === 0).length,
    tracks: playlists.reduce((total, playlist) => total + playlist.tracks.length, 0),
    ignoredLocal: sum('ignoredLocal'),
    ignoredEpisodes: sum('ignoredEpisodes'),
    discardedItems: sum('discardedItems'),
    discardedPlaylists,
  };
  return { ok: true, playlists, stats };
}

/* ---------- più file ---------- */

/**
 * Unisce gli esiti di `parseSpotifyFile` di più file. `entries`: [{ name, result }].
 * Esito: { playlists (solo con brani), rejected: [{ name, reason }], stats: { files, playlists, empty, tracks, ignoredLocal, ignoredEpisodes, discardedItems } }.
 */
export function combineSpotifyFiles(entries) {
  const playlists = [];
  const rejected = [];
  const stats = { files: 0, playlists: 0, empty: 0, tracks: 0, ignoredLocal: 0, ignoredEpisodes: 0, discardedItems: 0 };
  let extraPlaylists = 0;
  for (const { name, result } of entries) {
    if (!result.ok) {
      rejected.push({ name, reason: result.reason });
      continue;
    }
    stats.files += 1;
    stats.empty += result.stats.empty;
    stats.ignoredLocal += result.stats.ignoredLocal;
    stats.ignoredEpisodes += result.stats.ignoredEpisodes;
    stats.discardedItems += result.stats.discardedItems + result.stats.discardedPlaylists;
    for (const playlist of result.playlists) {
      if (playlist.tracks.length > 0) {
        // Oltre il numero massimo di playlist dell'app si contano soltanto (planSpotifyImport le riporta come `overflow`).
        if (playlists.length >= MAX_PLAYLISTS) {
          extraPlaylists += 1;
          continue;
        }
        playlists.push(playlist);
        stats.playlists += 1;
        stats.tracks += playlist.tracks.length;
      }
    }
  }
  return { playlists, rejected, stats, extraPlaylists };
}

/* ---------- piano di importazione ---------- */

function newId(used, makeId) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const id = makeId();
    if (typeof id === 'string' && PLAYLIST_ID_LOCAL_PATTERN.test(id) && !used.has(id)) return id;
  }
  let n = used.size + 1;
  while (used.has(`i${n}`)) n += 1;
  return `i${n}`;
}

/** Brano di playlist non ancora abbinato: titolo di Spotify, artista nel campo `channel`, nessun video. */
export function unmatchedItem(track, uid) {
  return {
    id: null,
    title: track.title,
    channel: track.artist,
    spotify: { uid, album: track.album, state: 'da-abbinare', searched: false, query: '', videoTitle: '', videoChannel: '', alternatives: [] },
  };
}

/**
 * Trasforma le playlist lette in playlist dell'app, da unire a quelle esistenti. Una playlist dell'app per ogni playlist
 * di Spotify; nomi uguali a playlist già presenti (o ripetuti nei file) diventano "Nome (2)"; ogni playlist porta al massimo
 * `maxItems` brani (gli altri si contano in `overLimit`) e al massimo MAX_PLAYLISTS playlist in tutto (`overflow`).
 * I brani ripetuti si importano entrambi. Esito: { playlists, added, items, renamed, overflow, overLimit: [{ name, dropped }] }.
 */
export function planSpotifyImport(existing, combined, { makeId = generateId, maxItems = MAX_IMPORTED_PLAYLIST_ITEMS } = {}) {
  const taken = new Set(existing.playlists.map((playlist) => nameKey(playlist.name)));
  const used = new Set(existing.playlists.map((playlist) => playlist.id));
  const playlists = [];
  const overLimit = [];
  let renamed = 0;
  let overflow = Number.isInteger(combined.extraPlaylists) ? combined.extraPlaylists : 0;
  for (const source of combined.playlists) {
    if (existing.playlists.length + playlists.length >= MAX_PLAYLISTS) {
      overflow += 1;
      continue;
    }
    const base = cleanText(source.name, MAX_PLAYLIST_NAME_LENGTH) || 'Playlist Spotify';
    const name = uniqueName(base, taken);
    if (name !== base) renamed += 1;
    taken.add(nameKey(name));
    const id = newId(used, makeId);
    used.add(id);
    const kept = source.tracks.slice(0, maxItems);
    const dropped = source.tracks.length - kept.length + (Number.isInteger(source.tracksOverLimit) ? source.tracksOverLimit : 0);
    if (dropped > 0) overLimit.push({ name, dropped });
    playlists.push({
      id,
      name,
      source: SPOTIFY_SOURCE,
      ignored: { local: source.ignoredLocal, episodes: source.ignoredEpisodes },
      items: kept.map((track, index) => unmatchedItem(track, `s${(index + 1).toString(36)}`)),
    });
  }
  const items = playlists.reduce((sum, playlist) => sum + playlist.items.length, 0);
  return { playlists, added: playlists.length, items, renamed, overflow, overLimit };
}
