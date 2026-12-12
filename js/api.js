import {
  API_BASE,
  API_TIMEOUT_MS,
  MAX_PAGE_TOKEN_LENGTH,
  MAX_PUBLISHED_MS,
  MAX_TITLE_LENGTH,
  MIN_PUBLISHED_MS,
  OEMBED_URL,
  PLAYLIST_ID_PATTERN,
  PLAYLIST_ITEMS_PAGE_SIZE,
  SEARCH_KINDS,
  SEARCH_MAX_RESULTS,
  VERIFY_VIDEO_ID,
  WATCH_URL,
} from './config.js';
import { decodeEntities, truncate } from './text.js';
import { isValidVideoId, safeThumbnailUrl } from './url.js';

const QUOTA_REASONS = ['quotaExceeded', 'dailyLimitExceeded', 'rateLimitExceeded'];
const KEY_INVALID_REASONS = ['keyInvalid', 'API_KEY_INVALID'];
const GONE_REASONS = ['playlistNotFound', 'playlistItemsNotAccessible'];
const UNAVAILABLE_TITLES = ['Private video', 'Deleted video'];

export class ApiError extends Error {
  /** kind: 'no-key' | 'network' | 'invalid-key' | 'quota' | 'forbidden' | 'not-found' | 'http' */
  constructor(kind, status = 0) {
    super(kind);
    this.name = 'ApiError';
    this.kind = kind;
    this.status = status;
  }
}

function reasonsOf(body) {
  const error = body?.error;
  const fromErrors = Array.isArray(error?.errors) ? error.errors.map((item) => item?.reason) : [];
  const fromDetails = Array.isArray(error?.details) ? error.details.map((item) => item?.reason) : [];
  return [...fromErrors, ...fromDetails].filter((reason) => typeof reason === 'string');
}

/** Classifica una risposta HTTP non riuscita senza mai includere l'URL (contiene la chiave). */
export function classifyFailure(status, body) {
  const reasons = reasonsOf(body);
  if (reasons.some((reason) => QUOTA_REASONS.includes(reason))) return new ApiError('quota', status);
  if (reasons.some((reason) => KEY_INVALID_REASONS.includes(reason))) return new ApiError('invalid-key', status);
  if (status === 404 || reasons.some((reason) => GONE_REASONS.includes(reason))) return new ApiError('not-found', status);
  if (status === 403) return new ApiError('forbidden', status);
  return new ApiError('http', status);
}

async function getJson(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), API_TIMEOUT_MS);
  let response;
  try {
    response = await fetch(url, { signal: controller.signal, credentials: 'omit', referrerPolicy: 'strict-origin-when-cross-origin' });
  } catch {
    throw new ApiError('network');
  } finally {
    clearTimeout(timer);
  }
  let body = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  if (!response.ok) throw classifyFailure(response.status, body);
  if (body === null || typeof body !== 'object') throw new ApiError('http', response.status);
  return body;
}

function apiUrl(method, key, params) {
  const url = new URL(method, API_BASE);
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
  url.searchParams.set('key', key);
  return url;
}

function cleanText(value) {
  return truncate(decodeEntities(typeof value === 'string' ? value : '').trim(), MAX_TITLE_LENGTH);
}

export function isValidItem(item) {
  if (item === null || typeof item !== 'object') return false;
  if (typeof item.title !== 'string' || typeof item.channel !== 'string') return false;
  if (item.title.length > MAX_TITLE_LENGTH || item.channel.length > MAX_TITLE_LENGTH) return false;
  if (item.kind === 'playlist') {
    return typeof item.id === 'string' && PLAYLIST_ID_PATTERN.test(item.id) && (item.thumb === null || safeThumbnailUrl(item.thumb) !== null);
  }
  return item.kind === 'video' && isValidVideoId(item.id);
}

export function isValidPage(data) {
  return (
    data !== null &&
    typeof data === 'object' &&
    Array.isArray(data.items) &&
    data.items.every(isValidItem) &&
    (data.nextPageToken === null || (typeof data.nextPageToken === 'string' && data.nextPageToken.length <= MAX_PAGE_TOKEN_LENGTH))
  );
}

function pageOf(json, items) {
  const token = typeof json?.nextPageToken === 'string' && json.nextPageToken.length <= MAX_PAGE_TOKEN_LENGTH ? json.nextPageToken : null;
  return { items, nextPageToken: token };
}

/** Risposta di search.list -> { items, nextPageToken }. I titoli sono testo decodificato. */
export function parseSearchResponse(json, kind) {
  const rawItems = Array.isArray(json?.items) ? json.items : [];
  const items = [];
  for (const raw of rawItems) {
    const snippet = raw?.snippet;
    if (!snippet) continue;
    const title = cleanText(snippet.title);
    const channel = cleanText(snippet.channelTitle);
    if (kind === 'series') {
      const id = raw?.id?.playlistId;
      const thumb = safeThumbnailUrl(snippet.thumbnails?.medium?.url ?? snippet.thumbnails?.default?.url);
      const item = { kind: 'playlist', id, title, channel, thumb };
      if (isValidItem(item) && title !== '') items.push(item);
    } else {
      const item = { kind: 'video', id: raw?.id?.videoId, title, channel };
      if (isValidItem(item) && title !== '') items.push(item);
    }
  }
  return pageOf(json, items);
}

/** Risposta di playlistItems.list -> { items, nextPageToken }; salta video privati o rimossi. */
export function parsePlaylistItemsResponse(json) {
  const rawItems = Array.isArray(json?.items) ? json.items : [];
  const items = [];
  for (const raw of rawItems) {
    const snippet = raw?.snippet;
    const title = cleanText(snippet?.title);
    const item = { kind: 'video', id: snippet?.resourceId?.videoId, title, channel: cleanText(snippet?.videoOwnerChannelTitle) };
    if (isValidItem(item) && title !== '' && !UNAVAILABLE_TITLES.includes(title)) items.push(item);
  }
  return pageOf(json, items);
}

/** Data ISO 8601 -> millisecondi (intero) se plausibile, altrimenti 0 ("senza data"). */
export function parsePublishedAt(value) {
  if (typeof value !== 'string' || value.length > 40) return 0;
  const time = Date.parse(value);
  return Number.isFinite(time) && time >= MIN_PUBLISHED_MS && time < MAX_PUBLISHED_MS ? Math.floor(time) : 0;
}
/**
 * Risposta di playlistItems.list (part=snippet,contentDetails) per gli episodi di una serie ->
 * { episodes: [{ id, title, channel, publishedAt }], rawCount, nextPageToken }.
 * Scarta video privati o eliminati e voci senza id valido. La data è contentDetails.videoPublishedAt,
 * con ripiego su snippet.publishedAt (quando è stato aggiunto alla playlist); 0 se manca o non è plausibile.
 * `rawCount` è il numero di voci ricevute, anche scartate: serve a fermarsi al tetto di episodi.
 */
export function parseSeriesPage(json) {
  const rawItems = Array.isArray(json?.items) ? json.items : [];
  const episodes = [];
  for (const raw of rawItems) {
    const snippet = raw?.snippet;
    const title = cleanText(snippet?.title);
    const id = snippet?.resourceId?.videoId;
    if (!isValidVideoId(id) || title === '' || UNAVAILABLE_TITLES.includes(title)) continue;
    const published = parsePublishedAt(raw?.contentDetails?.videoPublishedAt) || parsePublishedAt(snippet?.publishedAt);
    episodes.push({ id, title, channel: cleanText(snippet?.videoOwnerChannelTitle), publishedAt: published });
  }
  const token = typeof json?.nextPageToken === 'string' && json.nextPageToken.length <= MAX_PAGE_TOKEN_LENGTH ? json.nextPageToken : null;
  return { episodes, rawCount: rawItems.length, nextPageToken: token };
}
export async function searchItems(key, kind, query) {
  const definition = SEARCH_KINDS[kind];
  const params = { part: 'snippet', q: query, maxResults: String(definition.maxResults ?? SEARCH_MAX_RESULTS), ...definition.params };
  return parseSearchResponse(await getJson(apiUrl('search', key, params)), kind);
}

export async function listPlaylistItems(key, playlistId, pageToken) {
  const params = { part: 'snippet', playlistId, maxResults: String(PLAYLIST_ITEMS_PAGE_SIZE) };
  if (pageToken) params.pageToken = pageToken;
  return parsePlaylistItemsResponse(await getJson(apiUrl('playlistItems', key, params)));
}

export async function listSeriesPage(key, playlistId, pageToken) {
  const params = { part: 'snippet,contentDetails', playlistId, maxResults: String(PLAYLIST_ITEMS_PAGE_SIZE) };
  if (pageToken) params.pageToken = pageToken;
  return parseSeriesPage(await getJson(apiUrl('playlistItems', key, params)));
}
/** Richiesta minima (1 unità) per controllare che la chiave funzioni. */
export async function verifyKey(key) {
  await getJson(apiUrl('videos', key, { part: 'id', id: VERIFY_VIDEO_ID }));
}

/** Titolo del video via oEmbed (senza chiave). Restituisce null se non disponibile (CORS, rete, risposta strana). */
export async function fetchOembedTitle(videoId) {
  if (!isValidVideoId(videoId)) return null;
  try {
    const url = new URL(OEMBED_URL);
    url.searchParams.set('url', `${WATCH_URL}?v=${videoId}`);
    url.searchParams.set('format', 'json');
    const body = await getJson(url);
    const title = cleanText(body.title);
    return title === '' ? null : title;
  } catch {
    return null;
  }
}
