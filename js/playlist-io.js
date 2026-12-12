import {
  EXPORT_APP_NAME,
  EXPORT_FILE_PREFIX,
  EXPORT_FORMAT_VERSION,
  MAX_DOWNLOAD_NAME_LENGTH,
  MAX_IMPORT_BYTES,
  MAX_PLAYLISTS,
  MAX_PLAYLIST_NAME_LENGTH,
  PLAYLIST_ID_LOCAL_PATTERN,
} from './config.js';
import { normalizeKind } from './kind.js';
import { cleanText, generateId, isRecord, nameKey, own, sanitizePlaylist, spotifyExtrasToPlain, spotifyMetaToPlain, uniqueName } from './playlists.js';
import { looksLikeSpotifyData } from './spotify-import.js';
/**
 * Esportazione e importazione delle playlist in JSON, funzioni pure.
 * Il file esportato contiene solo { app, version, exportedAt, playlists }: mai la chiave API,
 * la cache o le impostazioni. Versione 2: i brani importati da Spotify non ancora abbinati si esportano con
 * titolo, artista (`channel`), album e stato (campo `spotify`, senza id video); le alternative salvate solo per i brani
 * non ancora confermati. La versione 1 si importa ancora. Il file importato non è fidato: si legge solo ciò che è nella
 * lista dei campi noti, e si ricostruiscono oggetti nuovi (nulla del file viene copiato così com'è).
 */
const BOM = '\uFEFF';
/* ---------- esportazione ---------- */
const pad = (n) => String(n).padStart(2, '0');
/** Data locale AAAA-MM-GG. */
export function dateStamp(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
/** Parte del nome file ricavata dal nome della playlist: solo lettere e cifre ASCII, minuscole, separate da "-". */
function slug(name) {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30)
    .replace(/-+$/g, '');
}
/** Nome del file: myMPlayer-playlist-AAAA-MM-GG.json, oppure myMPlayer-playlist-<nome>-AAAA-MM-GG.json per una sola playlist. */
export function exportFileName(date, playlistName = '') {
  const part = slug(playlistName);
  return `${EXPORT_FILE_PREFIX}${part === '' ? '' : `-${part}`}-${dateStamp(date)}.json`;
}
/** Brano nel file di export: i brani con campo `spotify` portano anche stato e (se non confermati) alternative. */
function exportItem(item) {
  if (item.spotify === undefined) return { id: item.id, title: item.title, channel: item.channel, kind: normalizeKind(item.kind) };
  return { id: item.id, title: item.title, channel: item.channel, spotify: spotifyMetaToPlain(item.spotify, { alternatives: item.spotify.state !== 'abbinato' }) };
}
/** Oggetto da esportare per le playlist date. */
export function buildExport(playlists, date = new Date()) {
  return {
    app: EXPORT_APP_NAME,
    version: EXPORT_FORMAT_VERSION,
    exportedAt: date.toISOString(),
    playlists: playlists.map((playlist) => ({
      id: playlist.id,
      name: playlist.name,
      ...spotifyExtrasToPlain(playlist),
      items: playlist.items.map(exportItem),
    })),
  };
}
export function serializeExport(playlists, date = new Date()) {
  return JSON.stringify(buildExport(playlists, date), null, 2);
}
/* ---------- importazione ---------- */
const byteLength = (text) => new TextEncoder().encode(text).length;
function fail(reason) {
  return { ok: false, reason };
}
/**
 * Legge e valida il testo di un file di export. Nessun dato viene eseguito o fidato.
 * Esito:
 *   { ok: true, playlists: [{ name, items }], stats: { playlists, items, discardedPlaylists, discardedItems } }
 *   { ok: false, reason: 'too-large' | 'not-json' | 'not-export' | 'spotify-file' | 'newer-version' | 'nothing-valid' }
 * I nomi lunghi si troncano; playlist senza nome valido o senza elenco di brani, e brani non validi
 * o ripetuti, si scartano e si contano. Il numero di playlist e di brani per playlist è limitato.
 */
export function parseImport(text, { maxBytes = MAX_IMPORT_BYTES } = {}) {
  if (typeof text !== 'string') return fail('not-json');
  if (byteLength(text) > maxBytes) return fail('too-large');
  let data;
  try {
    data = JSON.parse(text.startsWith(BOM) ? text.slice(1) : text);
  } catch {
    return fail('not-json');
  }
  if (looksLikeSpotifyData(data)) return fail('spotify-file');
  if (!isRecord(data) || own(data, 'app') !== EXPORT_APP_NAME) return fail('not-export');
  const version = own(data, 'version');
  const list = own(data, 'playlists');
  if (!Number.isInteger(version) || version < 1 || !Array.isArray(list)) return fail('not-export');
  if (version > EXPORT_FORMAT_VERSION) return fail('newer-version');
  const playlists = [];
  let discardedPlaylists = 0;
  let discardedItems = 0;
  for (let i = 0; i < list.length; i += 1) {
    if (playlists.length >= MAX_PLAYLISTS) {
      for (const rest of list.slice(i)) discardedItems += countItems(rest);
      discardedPlaylists += list.length - i;
      break;
    }
    const clean = sanitizePlaylist(list[i]);
    if (clean === null) {
      discardedPlaylists += 1;
      discardedItems += countItems(list[i]);
    } else {
      discardedItems += clean.discardedItems;
      playlists.push({ name: clean.name, items: clean.items, ...(clean.source === undefined ? {} : { source: clean.source, ignored: clean.ignored }) });
    }
  }
  if (playlists.length === 0) return fail('nothing-valid');
  const items = playlists.reduce((sum, playlist) => sum + playlist.items.length, 0);
  return { ok: true, playlists, stats: { playlists: playlists.length, items, discardedPlaylists, discardedItems } };
}
function countItems(raw) {
  const items = isRecord(raw) ? own(raw, 'items') : undefined;
  return Array.isArray(items) ? items.length : 0;
}
/**
 * Prepara le playlist importate per unirle a quelle esistenti. Gli id del file non si usano: ne nascono di nuovi
 * (sempre conformi a PLAYLIST_ID_LOCAL_PATTERN e unici). I nomi si ripuliscono di nuovo, senza caratteri invisibili.
 * mode 'merge': un nome già presente (o ripetuto nel file) diventa "Nome (2)", "Nome (3)"…;
 * mode 'skip': le playlist con un nome già presente si saltano;
 * mode 'replace': le playlist esistenti non contano (verranno sostituite): solo i nomi ripetuti nel file si rinominano.
 * Oltre MAX_PLAYLISTS le playlist non entrano (`overflow`).
 * Esito: { playlists, added, renamed, skipped, overflow, items, replaced } (`replaced` = playlist che si sostituiscono, solo con 'replace').
 */
export function planImport(existing, imported, { mode = 'merge', makeId = generateId } = {}) {
  const base = mode === 'replace' ? [] : existing.playlists;
  const taken = new Set(base.map((playlist) => nameKey(playlist.name)));
  const used = new Set(base.map((playlist) => playlist.id));
  const playlists = [];
  let renamed = 0;
  let skipped = 0;
  let overflow = 0;
  for (const entry of imported) {
    let name = cleanText(entry?.name, MAX_PLAYLIST_NAME_LENGTH);
    if (name === '' || !Array.isArray(entry.items)) continue;
    if (base.length + playlists.length >= MAX_PLAYLISTS) {
      overflow += 1;
      continue;
    }
    if (taken.has(nameKey(name))) {
      if (mode === 'skip') {
        skipped += 1;
        continue;
      }
      name = uniqueName(name, taken);
      renamed += 1;
    }
    taken.add(nameKey(name));
    const id = newId(used, makeId);
    used.add(id);
    playlists.push({ id, name, ...spotifyExtrasToPlain(entry), items: entry.items.map(planItem) });
  }
  const items = playlists.reduce((sum, playlist) => sum + playlist.items.length, 0);
  return { playlists, added: playlists.length, renamed, skipped, overflow, items, replaced: mode === 'replace' ? existing.playlists.length : 0 };
}
/** Brano pronto per essere unito: i brani con campo `spotify` si ricopiano campo per campo (alternative comprese). */
function planItem(item) {
  if (item.spotify === undefined) return { id: item.id, title: item.title, channel: item.channel, kind: normalizeKind(item.kind) };
  return { id: item.id, title: item.title, channel: item.channel, spotify: spotifyMetaToPlain(item.spotify) };
}
function newId(used, makeId) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const id = makeId();
    if (typeof id === 'string' && PLAYLIST_ID_LOCAL_PATTERN.test(id) && !used.has(id)) return id;
  }
  let n = used.size + 1;
  while (used.has(`i${n}`)) n += 1;
  return `i${n}`;
}
/**
 * Nome file sicuro per un download: solo lettere e cifre ASCII, punto, trattino e sottolineatura;
 * niente percorsi, niente punto iniziale, lunghezza limitata. Se non resta nulla si usa `fallback`.
 */
export function sanitizeFileName(name, fallback) {
  const text = typeof name === 'string' ? name : '';
  const clean = text
    .normalize('NFKD')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/\.{2,}/g, '.')
    .replace(/-{2,}/g, '-')
    .replace(/^[-.]+/, '')
    .slice(0, MAX_DOWNLOAD_NAME_LENGTH)
    .replace(/[-.]+$/, '');
  return clean === '' ? fallback : clean;
}
