import {
  MAX_PLAYLISTS,
  MAX_PLAYLIST_ITEMS,
  MAX_PLAYLIST_NAME_LENGTH,
  MAX_TITLE_LENGTH,
  PLAYLIST_ID_LOCAL_PATTERN,
  PLAYLIST_STORAGE_VERSION,
} from './config.js';
import * as queueOps from './queue.js';
import { isValidVideoId } from './url.js';
/**
 * Playlist, funzioni pure (ogni operazione restituisce un nuovo stato).
 * Lo stato è { playlists: [{ id, name, items: [{ id, title, channel }] }] }.
 * Una playlist è solo un elenco salvato: per ascoltarla si mettono i suoi
 * brani nella coda gestita dal player.
 * Nomi: senza spazi in testa/coda e doppi, da 1 a MAX_PLAYLIST_NAME_LENGTH
 * caratteri; due playlist non possono avere lo stesso nome (confronto senza maiuscole).
 */
export function createPlaylists() {
  return { playlists: [] };
}
/* ---------- testo e oggetti non fidati ---------- */
// Caratteri di controllo e di direzione del testo: non servono a un titolo e possono confondere l'interfaccia.
const UNSAFE_CHARS = /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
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
  let text = value.normalize('NFC').replace(UNSAFE_CHARS, ' ').replace(/\s+/g, ' ').trim();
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
  return { id: item.id, title: title === '' ? item.id : title, channel: cleanText(item.channel, MAX_TITLE_LENGTH) };
}
/**
 * Brano da dati non fidati (file importato, localStorage): rigoroso.
 * L'id deve essere un id video, il titolo una stringa, il canale una stringa se presente. Altrimenti null.
 */
export function parseStoredItem(raw) {
  if (!isRecord(raw)) return null;
  const id = own(raw, 'id');
  const title = own(raw, 'title');
  const channel = own(raw, 'channel');
  if (!isValidVideoId(id) || typeof title !== 'string') return null;
  if (channel !== undefined && typeof channel !== 'string') return null;
  const cleanTitle = cleanText(title, MAX_TITLE_LENGTH);
  return { id, title: cleanTitle === '' ? id : cleanTitle, channel: cleanText(channel, MAX_TITLE_LENGTH) };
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
    if (item === null || seen.has(item.id)) {
      discarded += 1;
    } else {
      seen.add(item.id);
      items.push(item);
    }
  }
  return { items, discarded };
}
/**
 * Ricostruisce una playlist da dati non fidati copiando solo i campi noti.
 * Risultato: { id (stringa valida o null), name, items, discardedItems } oppure null se
 * il nome manca o non è una stringa, o `items` non è un array. Il nome lungo si tronca.
 */
export function sanitizePlaylist(raw, max = MAX_PLAYLIST_ITEMS) {
  if (!isRecord(raw)) return null;
  const rawName = own(raw, 'name');
  const rawItems = own(raw, 'items');
  if (typeof rawName !== 'string' || !Array.isArray(rawItems)) return null;
  const name = cleanText(rawName, MAX_PLAYLIST_NAME_LENGTH);
  if (name === '') return null;
  const rawId = own(raw, 'id');
  const id = typeof rawId === 'string' && PLAYLIST_ID_LOCAL_PATTERN.test(rawId) ? rawId : null;
  const { items, discarded } = parseItems(rawItems, max);
  return { id, name, items, discardedItems: discarded };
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
function cleanItems(items, max = MAX_PLAYLIST_ITEMS) {
  const seen = new Set();
  const result = [];
  for (const candidate of items) {
    const item = toPlaylistItem(candidate);
    if (item === null || seen.has(item.id)) continue;
    if (result.length >= max) break;
    seen.add(item.id);
    result.push(item);
  }
  return result;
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
 * Aggiunge playlist già pulite (da un import) in fondo, fino al limite.
 * Esito: { state, added: n, overflow: n }.
 */
export function appendPlaylists(state, playlists) {
  const room = Math.max(0, MAX_PLAYLISTS - state.playlists.length);
  const accepted = playlists.slice(0, room);
  if (accepted.length === 0) return { state, added: 0, overflow: playlists.length };
  return { state: withPlaylists(state.playlists.concat(accepted)), added: accepted.length, overflow: playlists.length - accepted.length };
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
  const result = queueOps.addItems(asList(playlist.items), tracks, MAX_PLAYLIST_ITEMS);
  const added = result.added.map(toPlaylistItem);
  if (added.length === 0) return { ok: true, state, added, duplicates: result.duplicates, rejected: result.rejected };
  return { ok: true, state: withItems(state, playlist, playlist.items.concat(added)), added, duplicates: result.duplicates, rejected: result.rejected };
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
/* ---------- salvataggio ---------- */
export function serializePlaylists(state) {
  return {
    v: PLAYLIST_STORAGE_VERSION,
    playlists: state.playlists.map((playlist) => ({
      id: playlist.id,
      name: playlist.name,
      items: playlist.items.map((item) => ({ id: item.id, title: item.title, channel: item.channel })),
    })),
  };
}
/** Ricostruisce lo stato da dati letti da localStorage; qualsiasi anomalia nel contenitore dà uno stato vuoto, una playlist corrotta si scarta da sola. */
export function restorePlaylists(raw) {
  if (!isRecord(raw) || own(raw, 'v') !== PLAYLIST_STORAGE_VERSION) return createPlaylists();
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
    playlists.push({ id, name, items: clean.items });
  }
  return withPlaylists(playlists);
}
