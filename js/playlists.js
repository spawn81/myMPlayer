import {
  MAX_IGNORED_COUNT,
  MAX_IMPORTED_PLAYLIST_ITEMS,
  MAX_PLAYLISTS,
  MAX_PLAYLIST_ITEMS,
  MAX_PLAYLIST_NAME_LENGTH,
  MAX_QUERY_LENGTH,
  MAX_SPOTIFY_TEXT,
  MAX_TITLE_LENGTH,
  MATCH_ALT_TEXT,
  MATCH_RESULTS,
  MATCH_STATES,
  PLAYLIST_ID_LOCAL_PATTERN,
  PLAYLIST_STORAGE_MIN_VERSION,
  PLAYLIST_STORAGE_VERSION,
  SPOTIFY_SOURCE,
  SPOTIFY_UID_PATTERN,
} from './config.js';
import { normalizeKind, withKind } from './kind.js';
import * as queueOps from './queue.js';
import { isValidVideoId } from './url.js';
/**
 * Playlist, funzioni pure (ogni operazione restituisce un nuovo stato).
 * Lo stato è { playlists: [{ id, name, items: [{ id, title, channel }] }] }.
 * Una playlist è solo un elenco salvato: per ascoltarla si mettono i suoi
 * brani nella coda gestita dal player.
 * Nomi: senza spazi in testa/coda e doppi, da 1 a MAX_PLAYLIST_NAME_LENGTH
 * caratteri; due playlist non possono avere lo stesso nome (confronto senza maiuscole).
 *
 * Playlist importate da Spotify: `source: 'spotify'` (fino a 500 brani) e `ignored: { local, episodes }`.
 * I loro brani possono non avere ancora un video: `id` è null e il campo `spotify` porta
 * { uid, album, state, searched, query, videoTitle, videoChannel, alternatives }. In quel caso `title` è il titolo di
 * Spotify e `channel` l'artista. Un brano con video (anche da confermare) ha un `id` valido e funziona come ogni altro.
 */
export function createPlaylists() {
  return { playlists: [] };
}
/* ---------- testo e oggetti non fidati ---------- */
// Caratteri di controllo e di direzione del testo: non servono a un titolo e possono confondere l'interfaccia.
const UNSAFE_CHARS = /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
// Caratteri invisibili (larghezza zero, riempitivi, tag Unicode): si tolgono del tutto, così "A\u200BB" e "AB" sono lo stesso nome.
const INVISIBLE_CHARS = /[\u00ad\u061c\u180e\u200b-\u200d\u2060-\u2065\u206a-\u206f\u115f\u1160\u2800\u3164\uffa0\ufeff\ufff9-\ufffb\u{e0000}-\u{e007f}]/gu;
export function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
/** Legge solo proprietà proprie: niente prototipo, niente `__proto__` ereditato. */
export function own(record, key) {
  return Object.hasOwn(record, key) ? record[key] : undefined;
}
/** Normalizza e tronca un testo; un carattere doppio (coppia surrogata) non viene mai spezzato. */
export function cleanText(value, max) {
  if (typeof value !== 'string') return '';
  let text = value.normalize('NFC').replace(INVISIBLE_CHARS, '').replace(UNSAFE_CHARS, ' ').replace(/\s+/g, ' ').trim();
  if (text.length > max) {
    text = text.slice(0, max);
    const last = text.charCodeAt(text.length - 1);
    if (last >= 0xd800 && last <= 0xdbff) text = text.slice(0, -1);
    text = text.trimEnd();
  }
  return text;
}
export function normalizeName(name) {
  return cleanText(name, Number.POSITIVE_INFINITY);
}
export function nameKey(name) {
  return normalizeName(name).toLowerCase();
}
/* ---------- brani ---------- */
/** Brano di una playlist da un elemento della coda o di un risultato (permissivo: titolo e canale mancanti si completano). */
export function toPlaylistItem(item) {
  if (!isRecord(item) || !isValidVideoId(item.id)) return null;
  const title = cleanText(item.title, MAX_TITLE_LENGTH);
  return withKind({ id: item.id, title: title === '' ? item.id : title, channel: cleanText(item.channel, MAX_TITLE_LENGTH) }, item.kind);
}
/** Limite di brani di una playlist: 500 per quelle importate da Spotify, 200 per le altre (la coda resta a 200). */
export function maxItemsOf(playlist) {
  return isRecord(playlist) && playlist.source === SPOTIFY_SOURCE ? MAX_IMPORTED_PLAYLIST_ITEMS : MAX_PLAYLIST_ITEMS;
}
const hasSpotify = (item) => isRecord(item) && Object.hasOwn(item, 'spotify');
function parseAlternative(raw) {
  if (!isRecord(raw)) return null;
  const id = own(raw, 'id');
  if (!isValidVideoId(id)) return null;
  const title = cleanText(own(raw, 'title'), MATCH_ALT_TEXT);
  return { id, title: title === '' ? id : title, channel: cleanText(own(raw, 'channel'), MATCH_ALT_TEXT), live: own(raw, 'live') === true };
}
/**
 * Campo `spotify` di un brano da dati non fidati. `rawId` è l'id del brano: senza id valido lo stato è sempre 'da-abbinare'
 * (e con un id valido non può esserlo). Restituisce l'oggetto pulito (uid '' se mancante o non valido) o null se non è un oggetto.
 */
export function parseSpotifyMeta(raw, rawId) {
  if (!isRecord(raw)) return null;
  const hasVideo = isValidVideoId(rawId);
  const uid = own(raw, 'uid');
  let state = own(raw, 'state');
  if (!MATCH_STATES.includes(state)) state = hasVideo ? 'abbinato' : 'da-abbinare';
  if (!hasVideo) state = 'da-abbinare';
  else if (state === 'da-abbinare') state = 'abbinato';
  const rawAlternatives = own(raw, 'alternatives');
  const alternatives = [];
  if (Array.isArray(rawAlternatives)) {
    for (const entry of rawAlternatives) {
      if (alternatives.length >= MATCH_RESULTS) break;
      const alt = parseAlternative(entry);
      if (alt !== null && !alternatives.some((known) => known.id === alt.id)) alternatives.push(alt);
    }
  }
  return {
    uid: typeof uid === 'string' && SPOTIFY_UID_PATTERN.test(uid) ? uid : '',
    album: cleanText(own(raw, 'album'), MAX_SPOTIFY_TEXT.album),
    state,
    searched: own(raw, 'searched') === true,
    query: cleanText(own(raw, 'query'), MAX_QUERY_LENGTH),
    videoTitle: hasVideo ? cleanText(own(raw, 'videoTitle'), MAX_TITLE_LENGTH) : '',
    videoChannel: hasVideo ? cleanText(own(raw, 'videoChannel'), MAX_TITLE_LENGTH) : '',
    alternatives,
  };
}
/** Brano importato da Spotify da dati non fidati: titolo obbligatorio, id valido o null. */
function parseSpotifyItem(raw) {
  const title = own(raw, 'title');
  const channel = own(raw, 'channel');
  if (typeof title !== 'string' || (channel !== undefined && typeof channel !== 'string')) return null;
  const cleanTitle = cleanText(title, MAX_SPOTIFY_TEXT.title);
  if (cleanTitle === '') return null;
  const meta = parseSpotifyMeta(own(raw, 'spotify'), own(raw, 'id'));
  if (meta === null) return null;
  return { id: meta.state === 'da-abbinare' ? null : own(raw, 'id'), title: cleanTitle, channel: cleanText(channel, MAX_SPOTIFY_TEXT.artist), spotify: meta };
}
/**
 * Brano da dati non fidati (file importato, localStorage): rigoroso.
 * Un brano normale: l'id deve essere un id video, il titolo una stringa, il canale una stringa se presente.
 * Un brano con campo `spotify`: titolo non vuoto e campo ricostruito (vedi parseSpotifyMeta). Altrimenti null.
 */
export function parseStoredItem(raw) {
  if (!isRecord(raw)) return null;
  if (Object.hasOwn(raw, 'spotify')) return parseSpotifyItem(raw);
  const id = own(raw, 'id');
  const title = own(raw, 'title');
  const channel = own(raw, 'channel');
  const kind = own(raw, 'kind');
  if (!isValidVideoId(id) || typeof title !== 'string') return null;
  if (channel !== undefined && typeof channel !== 'string') return null;
  const cleanTitle = cleanText(title, MAX_TITLE_LENGTH);
  return withKind({ id, title: cleanTitle === '' ? id : cleanTitle, channel: cleanText(channel, MAX_TITLE_LENGTH) }, kind);
}
/** Dà un `uid` unico a ogni brano di Spotify: i mancanti, non validi o ripetuti ne ricevono uno nuovo. */
function ensureUids(items) {
  const used = new Set();
  const keep = new Set();
  items.forEach((item, index) => {
    if (!hasSpotify(item)) return;
    const { uid } = item.spotify;
    if (uid !== '' && !used.has(uid)) {
      used.add(uid);
      keep.add(index);
    }
  });
  let counter = 0;
  const fresh = () => {
    let uid;
    do {
      counter += 1;
      uid = `s${counter.toString(36)}`;
    } while (used.has(uid));
    used.add(uid);
    return uid;
  };
  return items.map((item, index) => (hasSpotify(item) && !keep.has(index) ? { ...item, spotify: { ...item.spotify, uid: fresh() } } : item));
}
function parseItems(rawItems, max) {
  const seen = new Set();
  const items = [];
  let discarded = 0;
  for (let i = 0; i < rawItems.length; i += 1) {
    if (items.length >= max) {
      discarded += rawItems.length - i;
      break;
    }
    const item = parseStoredItem(rawItems[i]);
    if (item === null || (!hasSpotify(item) && seen.has(item.id))) {
      discarded += 1;
    } else {
      if (!hasSpotify(item)) seen.add(item.id);
      items.push(item);
    }
  }
  return { items: ensureUids(items), discarded };
}
function parseIgnored(raw) {
  const count = (value) => (Number.isSafeInteger(value) && value >= 0 && value <= MAX_IGNORED_COUNT ? value : 0);
  return isRecord(raw) ? { local: count(own(raw, 'local')), episodes: count(own(raw, 'episodes')) } : { local: 0, episodes: 0 };
}
/** Campi `source` e `ignored` di una playlist importata da Spotify (oggetto vuoto per le altre). */
export function spotifyExtras(raw, items = []) {
  const flagged = isRecord(raw) && own(raw, 'source') === SPOTIFY_SOURCE;
  if (!flagged && !items.some(hasSpotify)) return {};
  return { source: SPOTIFY_SOURCE, ignored: parseIgnored(isRecord(raw) ? own(raw, 'ignored') : undefined) };
}
/**
 * Ricostruisce una playlist da dati non fidati copiando solo i campi noti.
 * Risultato: { id (stringa valida o null), name, items, discardedItems, source?, ignored? } oppure null se
 * il nome manca o non è una stringa, o `items` non è un array. Il nome lungo si tronca.
 */
export function sanitizePlaylist(raw, max = null) {
  if (!isRecord(raw)) return null;
  const rawName = own(raw, 'name');
  const rawItems = own(raw, 'items');
  if (typeof rawName !== 'string' || !Array.isArray(rawItems)) return null;
  const name = cleanText(rawName, MAX_PLAYLIST_NAME_LENGTH);
  if (name === '') return null;
  const rawId = own(raw, 'id');
  const id = typeof rawId === 'string' && PLAYLIST_ID_LOCAL_PATTERN.test(rawId) ? rawId : null;
  const limit = max ?? maxItemsOf({ source: own(raw, 'source') });
  const { items, discarded } = parseItems(rawItems, limit);
  return { id, name, items, discardedItems: discarded, ...spotifyExtras(raw, items) };
}
/* ---------- identificatori e nomi ---------- */
export function generateId(random = Math.random, now = Date.now) {
  return `p${now().toString(36)}${random().toString(36).slice(2, 8)}`;
}
function freshId(state, makeId) {
  const used = new Set(state.playlists.map((playlist) => playlist.id));
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const id = makeId();
    if (PLAYLIST_ID_LOCAL_PATTERN.test(id) && !used.has(id)) return id;
  }
  let n = used.size + 1;
  while (used.has(`p${n}`)) n += 1;
  return `p${n}`;
}
export function getPlaylist(state, id) {
  return state.playlists.find((playlist) => playlist.id === id) ?? null;
}
function findByName(state, name, exceptId = null) {
  const key = nameKey(name);
  return state.playlists.find((playlist) => playlist.id !== exceptId && nameKey(playlist.name) === key) ?? null;
}
/** Nome libero tra quelli in `takenKeys` (chiavi senza maiuscole): "Nome", "Nome (2)", "Nome (3)"… sempre entro il limite di lunghezza. */
export function uniqueName(name, takenKeys) {
  if (!takenKeys.has(nameKey(name))) return name;
  for (let n = 2; ; n += 1) {
    const suffix = ` (${n})`;
    const candidate = `${name.slice(0, MAX_PLAYLIST_NAME_LENGTH - suffix.length).trimEnd()}${suffix}`;
    if (!takenKeys.has(nameKey(candidate))) return candidate;
  }
}
/** Esito: { ok: true, name } oppure { ok: false, reason: 'empty' | 'too-long' | 'duplicate' }. */
export function validateName(state, name, exceptId = null) {
  const clean = normalizeName(name);
  if (clean === '') return { ok: false, reason: 'empty' };
  if (clean.length > MAX_PLAYLIST_NAME_LENGTH) return { ok: false, reason: 'too-long' };
  if (findByName(state, clean, exceptId) !== null) return { ok: false, reason: 'duplicate' };
  return { ok: true, name: clean };
}
/* ---------- creare, rinominare, eliminare ---------- */
const withPlaylists = (playlists) => ({ playlists });
const replaceAt = (state, id, playlist) => withPlaylists(state.playlists.map((entry) => (entry.id === id ? playlist : entry)));
/** Brano già pulito (anche con campo `spotify`) o elemento di una coda/di un risultato -> brano di playlist, oppure null. */
function toListItem(candidate) {
  return hasSpotify(candidate) ? parseStoredItem(candidate) : toPlaylistItem(candidate);
}
function cleanItems(items, max = MAX_PLAYLIST_ITEMS) {
  const seen = new Set();
  const result = [];
  for (const candidate of items) {
    const item = toListItem(candidate);
    if (item === null || (!hasSpotify(item) && seen.has(item.id))) continue;
    if (result.length >= max) break;
    if (!hasSpotify(item)) seen.add(item.id);
    result.push(item);
  }
  return ensureUids(result);
}
/**
 * Crea una playlist (opzionalmente con dei brani: senza duplicati, fino al limite).
 * Esito: { ok: true, state, playlist } oppure { ok: false, reason: 'empty' | 'too-long' | 'duplicate' | 'full' }.
 */
export function createPlaylist(state, name, items = [], makeId = generateId) {
  if (state.playlists.length >= MAX_PLAYLISTS) return { ok: false, reason: 'full' };
  const checked = validateName(state, name);
  if (!checked.ok) return checked;
  const playlist = { id: freshId(state, makeId), name: checked.name, items: cleanItems(items) };
  return { ok: true, state: withPlaylists(state.playlists.concat(playlist)), playlist };
}
/** Esito: { ok: true, state, playlist } oppure { ok: false, reason: 'not-found' | 'empty' | 'too-long' | 'duplicate' }. */
export function renamePlaylist(state, id, name) {
  const current = getPlaylist(state, id);
  if (current === null) return { ok: false, reason: 'not-found' };
  const checked = validateName(state, name, id);
  if (!checked.ok) return checked;
  if (checked.name === current.name) return { ok: true, state, playlist: current };
  const playlist = { ...current, name: checked.name };
  return { ok: true, state: replaceAt(state, id, playlist), playlist };
}
/** Esito: { ok: true, state, removed, index } (index è la posizione che aveva) oppure { ok: false, reason: 'not-found' }. */
export function deletePlaylist(state, id) {
  const index = state.playlists.findIndex((playlist) => playlist.id === id);
  if (index < 0) return { ok: false, reason: 'not-found' };
  const playlists = state.playlists.slice();
  const [removed] = playlists.splice(index, 1);
  return { ok: true, state: withPlaylists(playlists), removed, index };
}
/**
 * Ricostruisce playlist già pulite (da un import) ricontrollando id, nome e brani: oggetti nuovi,
 * nome valido e unico (con suffisso se serve), id conforme e unico (altrimenti ne nasce uno nuovo).
 * `base` sono le playlist già presenti. Esito: { accepted, overflow, invalid }.
 */
function revalidate(base, candidates) {
  const taken = new Set(base.map((playlist) => nameKey(playlist.name)));
  const used = new Set(base.map((playlist) => playlist.id));
  const accepted = [];
  let overflow = 0;
  let invalid = 0;
  for (const candidate of candidates) {
    const rawName = isRecord(candidate) ? own(candidate, 'name') : undefined;
    const name = typeof rawName === 'string' ? cleanText(rawName, MAX_PLAYLIST_NAME_LENGTH) : '';
    if (name === '') {
      invalid += 1;
      continue;
    }
    if (base.length + accepted.length >= MAX_PLAYLISTS) {
      overflow += 1;
      continue;
    }
    const finalName = uniqueName(name, taken);
    taken.add(nameKey(finalName));
    const rawId = own(candidate, 'id');
    let id = typeof rawId === 'string' && PLAYLIST_ID_LOCAL_PATTERN.test(rawId) && !used.has(rawId) ? rawId : null;
    if (id === null) id = freshId({ playlists: base.concat(accepted) }, generateId);
    used.add(id);
    const rawItems = own(candidate, 'items');
    const items = cleanItems(Array.isArray(rawItems) ? rawItems : [], maxItemsOf(spotifyExtras(candidate)));
    accepted.push({ id, name: finalName, items, ...spotifyExtras(candidate, items) });
  }
  return { accepted, overflow, invalid };
}
/**
 * Aggiunge in fondo playlist già pulite (da un import), fino al limite, ricontrollandole.
 * Esito: { state, added: n, overflow: n }.
 */
export function appendPlaylists(state, playlists) {
  const { accepted, overflow } = revalidate(state.playlists, playlists);
  if (accepted.length === 0) return { state, added: 0, overflow };
  return { state: withPlaylists(state.playlists.concat(accepted)), added: accepted.length, overflow };
}
/**
 * Sostituisce tutte le playlist con quelle date (già pulite, ricontrollate).
 * Esito: { state, added: n, overflow: n, replaced: n } dove `replaced` sono quelle che c'erano.
 */
export function replacePlaylists(state, playlists) {
  const { accepted, overflow } = revalidate([], playlists);
  return { state: withPlaylists(accepted), added: accepted.length, overflow, replaced: state.playlists.length };
}
/* ---------- brani di una playlist (riusa le funzioni di queue.js) ---------- */
const asList = (items) => ({ items, index: -1 });
const withItems = (state, playlist, items) => replaceAt(state, playlist.id, { ...playlist, items });
/**
 * Aggiunge brani in fondo: salta id non validi e già presenti (`duplicates`), si ferma al limite (`rejected`).
 * Esito: { ok: true, state, added: [item], duplicates, rejected } oppure { ok: false, reason: 'not-found' }.
 */
export function addTracks(state, id, tracks) {
  const playlist = getPlaylist(state, id);
  if (playlist === null) return { ok: false, reason: 'not-found' };
  const result = queueOps.addItems(asList(playlist.items), tracks, maxItemsOf(playlist));
  const added = result.added.map(toPlaylistItem);
  if (added.length === 0) return { ok: true, state, added, duplicates: result.duplicates, rejected: result.rejected };
  return { ok: true, state: withItems(state, playlist, playlist.items.concat(added)), added, duplicates: result.duplicates, rejected: result.rejected };
}
/**
 * Aggiunge in blocco, in una sola modifica, gli elementi di un elenco (nell'ordine dato), con le stesse regole di `addTracks`:
 * salta i duplicati (anche ripetuti nell'elenco) e si ferma al limite. In più conta gli elementi non validi (`invalid`).
 * Esito: { ok: true, state, added: [item], duplicates, rejected, invalid } oppure { ok: false, reason: 'not-found' }.
 */
export function addItemsToPlaylist(state, id, items) {
  const result = addTracks(state, id, items);
  if (!result.ok) return result;
  const invalid = items.filter((item) => !isRecord(item) || !isValidVideoId(item.id)).length;
  return { ...result, invalid };
}
/** Esito: { ok: true, state, removed } oppure { ok: false, reason: 'not-found' | 'position' }. */
export function removeTrack(state, id, position) {
  const playlist = getPlaylist(state, id);
  if (playlist === null) return { ok: false, reason: 'not-found' };
  const result = queueOps.removeAt(asList(playlist.items), position);
  if (result.removed === null) return { ok: false, reason: 'position' };
  return { ok: true, state: withItems(state, playlist, result.queue.items), removed: result.removed };
}
/** Sposta un brano da `from` a `to`. Esito: { ok: true, state } oppure { ok: false, reason: 'not-found' | 'position' }. */
export function moveTrack(state, id, from, to) {
  const playlist = getPlaylist(state, id);
  if (playlist === null) return { ok: false, reason: 'not-found' };
  const list = asList(playlist.items);
  const moved = queueOps.moveItem(list, from, to);
  if (moved === list) return { ok: false, reason: 'position' };
  return { ok: true, state: withItems(state, playlist, moved.items) };
}
/** Cambia il tipo ('video' | 'episode') di un brano. Esito: { ok: true, state } oppure { ok: false, reason: 'not-found' | 'position' }. */
export function setTrackKind(state, id, itemId, kind) {
  const playlist = getPlaylist(state, id);
  if (playlist === null) return { ok: false, reason: 'not-found' };
  const position = playlist.items.findIndex((item) => item.id === itemId);
  if (position < 0) return { ok: false, reason: 'position' };
  if (normalizeKind(playlist.items[position].kind) === normalizeKind(kind)) return { ok: true, state };
  const items = playlist.items.slice();
  const rest = { ...items[position] };
  delete rest.kind;
  items[position] = withKind(rest, kind);
  return { ok: true, state: withItems(state, playlist, items) };
}
/* ---------- salvataggio ---------- */
/** Copia a mano i soli campi noti del campo `spotify`; `alternatives: false` omette le alternative salvate. */
export function spotifyMetaToPlain(meta, { alternatives = true } = {}) {
  return {
    uid: meta.uid,
    album: meta.album,
    state: meta.state,
    searched: meta.searched,
    query: meta.query,
    videoTitle: meta.videoTitle,
    videoChannel: meta.videoChannel,
    alternatives: alternatives ? meta.alternatives.map((alt) => ({ id: alt.id, title: alt.title, channel: alt.channel, live: alt.live })) : [],
  };
}
/** Oggetto semplice di un brano, solo con i campi noti (per localStorage). */
function itemToPlain(item) {
  if (hasSpotify(item)) return { id: item.id, title: item.title, channel: item.channel, spotify: spotifyMetaToPlain(item.spotify) };
  return withKind({ id: item.id, title: item.title, channel: item.channel }, item.kind);
}
/** Campi `source` e `ignored` di una playlist importata da Spotify, per salvarli (oggetto vuoto per le altre). */
export function spotifyExtrasToPlain(playlist) {
  if (playlist.source !== SPOTIFY_SOURCE) return {};
  return { source: SPOTIFY_SOURCE, ignored: { local: playlist.ignored?.local ?? 0, episodes: playlist.ignored?.episodes ?? 0 } };
}
export function serializePlaylists(state) {
  return {
    v: PLAYLIST_STORAGE_VERSION,
    playlists: state.playlists.map((playlist) => ({
      id: playlist.id,
      name: playlist.name,
      ...spotifyExtrasToPlain(playlist),
      items: playlist.items.map(itemToPlain),
    })),
  };
}
/** Ricostruisce lo stato da dati letti da localStorage (versione 1 o 2); qualsiasi anomalia nel contenitore dà uno stato vuoto, una playlist corrotta si scarta da sola. */
export function restorePlaylists(raw) {
  if (!isRecord(raw)) return createPlaylists();
  const version = own(raw, 'v');
  if (!Number.isInteger(version) || version < PLAYLIST_STORAGE_MIN_VERSION || version > PLAYLIST_STORAGE_VERSION) return createPlaylists();
  const list = own(raw, 'playlists');
  if (!Array.isArray(list)) return createPlaylists();
  const taken = new Set();
  const usedIds = new Set();
  const playlists = [];
  for (const entry of list) {
    if (playlists.length >= MAX_PLAYLISTS) break;
    const clean = sanitizePlaylist(entry);
    if (clean === null) continue;
    const name = uniqueName(clean.name, taken);
    taken.add(nameKey(name));
    let id = clean.id;
    if (id === null || usedIds.has(id)) id = freshId({ playlists }, generateId);
    usedIds.add(id);
    playlists.push({ id, name, ...(clean.source === undefined ? {} : { source: clean.source, ignored: clean.ignored }), items: clean.items });
  }
  return withPlaylists(playlists);
}
