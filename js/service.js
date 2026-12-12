import * as api from './api.js';
import * as cache from './cache.js';
import { CACHE_LIMITS, SERIES_CACHE_LIMITS, SERIES_MAX_EPISODES, SERIES_MAX_PAGES, SERIES_CACHE_TTL_MS, STORAGE_KEYS } from './config.js';
import { describeQuota, markExceeded, normalizeQuota, quotaDay, recordRequest } from './quota.js';
import * as seriesOps from './series.js';
import * as storage from './storage.js';
import { isValidPlaylistId } from './followed.js';

const ATTEMPTS_AFTER_FULL = 3;

function requireKey() {
  const key = storage.getApiKey();
  if (key === null) throw new api.ApiError('no-key');
  return key;
}

/* ---------- quota (stima locale) ---------- */

function loadQuota() {
  const day = quotaDay();
  return normalizeQuota(storage.readJson(STORAGE_KEYS.quota, (value) => value !== null && typeof value === 'object', null), day);
}

function saveQuota(quota) {
  storage.writeJson(STORAGE_KEYS.quota, quota);
}

export function getQuotaSummary() {
  return describeQuota(loadQuota());
}

export function isQuotaExceeded() {
  return loadQuota().exceeded;
}

function countRequest(kind) {
  saveQuota(recordRequest(loadQuota(), kind));
}

/** Registra la richiesta anche quando Google risponde con un errore (costa comunque almeno 1). */
async function counted(kind, run) {
  try {
    const result = await run();
    countRequest(kind);
    return result;
  } catch (error) {
    if (error instanceof api.ApiError && error.kind !== 'network') {
      countRequest(kind);
      if (error.kind === 'quota') saveQuota(markExceeded(loadQuota()));
    }
    throw error;
  }
}

/* ---------- cache dei risultati ---------- */

function loadCache() {
  const raw = storage.readJson(STORAGE_KEYS.cache, (value) => value !== null && typeof value === 'object', {});
  return cache.sanitizeEntries(raw, api.isValidPage);
}

function persistEntries(storageKey, entries, baseLimits) {
  let limits = baseLimits;
  let pruned = cache.prune(entries, { now: Date.now(), ...limits });
  for (let attempt = 0; attempt < ATTEMPTS_AFTER_FULL; attempt += 1) {
    if (storage.writeJson(storageKey, pruned) !== 'full') return;
    limits = { ...limits, maxEntries: Math.floor(limits.maxEntries / 2), maxBytes: Math.floor(limits.maxBytes / 2) };
    pruned = cache.prune(pruned, { now: Date.now(), ...limits });
  }
  storage.remove(storageKey);
}
function persistCache(entries) {
  persistEntries(STORAGE_KEYS.cache, entries, CACHE_LIMITS);
}
export function getCacheInfo() {
  const entries = loadCache();
  const series = loadSeriesCache();
  return {
    count: Object.keys(entries).length,
    series: Object.keys(series).length,
    bytes: cache.estimateBytes(entries) + cache.estimateBytes(series),
  };
}

/** Svuota i risultati di ricerca e gli elenchi di episodi. Non tocca i podcast seguiti, la coda, le playlist o la chiave. */
export function clearCache() {
  storage.remove(STORAGE_KEYS.cache);
  storage.remove(STORAGE_KEYS.series);
}

function readCached(key) {
  const now = Date.now();
  const entries = loadCache();
  const hit = cache.lookup(entries, key, now, CACHE_LIMITS.ttlMs);
  if (hit === null) return null;
  persistCache(cache.touch(entries, key, now));
  return hit.data;
}

async function cachedFetch(key, fetchPage, kind) {
  const hit = readCached(key);
  if (hit !== null) return { page: hit, fromCache: true };
  const apiKey = requireKey();
  if (loadQuota().exceeded) throw new api.ApiError('quota');
  const page = await counted(kind, () => fetchPage(apiKey));
  persistCache(cache.store(loadCache(), key, page, Date.now()));
  return { page, fromCache: false };
}

/** Risultato in cache (gratuito) oppure null. Non fa richieste. */
export function peekSearch(kind, query) {
  return readCached(cache.makeKey(kind, query));
}

export function search(kind, query) {
  return cachedFetch(cache.makeKey(kind, query), (apiKey) => api.searchItems(apiKey, kind, query), 'search');
}

/**
 * Una ricerca per abbinare un brano importato: 5 risultati musicali incorporabili, 1 ricerca (100 unità) nel contatore
 * delle ricerche. Non usa la cache dei risultati di Cerca: l'esito si salva già nella playlist, e un lotto da 50
 * brani sposterebbe le ricerche dell'utente fuori dalle 40 voci della cache. Lancia ApiError (anche 'no-key' e 'quota',
 * senza fare richieste, se la chiave manca o la quota stimata è esaurita). Restituisce [{ id, title, channel }].
 */
export async function searchForMatch(query) {
  const apiKey = requireKey();
  if (loadQuota().exceeded) throw new api.ApiError('quota');
  const page = await counted('search', () => api.searchItems(apiKey, 'match', query));
  return page.items;
}
export function playlistPage(playlistId, pageToken) {
  const key = `playlist|${playlistId}|${pageToken ?? ''}`;
  return cachedFetch(key, (apiKey) => api.listPlaylistItems(apiKey, playlistId, pageToken), 'other');
}

export async function verifyKey() {
  const key = requireKey();
  await counted('other', () => api.verifyKey(key));
}

/* ---------- episodi delle serie seguite ---------- */
function loadSeriesCache() {
  const raw = storage.readJson(STORAGE_KEYS.series, (value) => value !== null && typeof value === 'object', {});
  return cache.sanitizeEntries(raw, seriesOps.isValidSeriesData);
}
function describeSeries(entry) {
  return { episodes: entry.data.items, truncated: entry.data.truncated, fetchedAt: entry.savedAt, fresh: Date.now() - entry.savedAt <= SERIES_CACHE_TTL_MS };
}
/** Elenco in cache di una serie (anche scaduto: `fresh` dice se ha meno di 6 ore) oppure null. Non fa richieste. */
export function peekSeries(playlistId) {
  if (!isValidPlaylistId(playlistId)) return null;
  const entry = loadSeriesCache()[seriesOps.seriesCacheKey(playlistId)];
  return entry === undefined ? null : describeSeries(entry);
}
/** Tutti gli elenchi in cache, con una sola lettura: Map(id playlist -> elenco). Per i conteggi di "Seguiti". */
export function peekAllSeries() {
  const result = new Map();
  for (const [key, entry] of Object.entries(loadSeriesCache())) result.set(key.slice('series|'.length), describeSeries(entry));
  return result;
}
const inflight = new Map();
/**
 * Scarica gli episodi di una serie. Non lancia mai eccezioni. Esito:
 *  { ok: true, series, fromCache }                                 elenco completo (dalla cache se ha meno di 6 ore e non è `force`);
 *  { ok: false, error: ApiError, series, partial }                 `series` è l'elenco in cache (anche scaduto), altrimenti quello parziale scaricato
 *                                                                   finora (`partial: true`), altrimenti null.
 * Ogni pagina da 50 costa 1 unità. Un elenco completo si salva in cache; uno interrotto no. Se la quota è esaurita o manca
 * la chiave non parte nessuna richiesta. `onProgress(n)` riceve il numero di episodi ricevuti finora.
 * Due richieste sulla stessa serie condividono lo stesso scaricamento.
 */
export function loadSeries(playlistId, { force = false, onProgress = () => {} } = {}) {
  if (!isValidPlaylistId(playlistId)) return Promise.resolve({ ok: false, error: new api.ApiError('http'), series: null, partial: false });
  const running = inflight.get(playlistId);
  if (running !== undefined) {
    running.listeners.add(onProgress);
    return running.promise;
  }
  const entry = { listeners: new Set([onProgress]), promise: null };
  const report = (count) => {
    for (const listener of entry.listeners) listener(count);
  };
  entry.promise = downloadSeries(playlistId, force, report).finally(() => inflight.delete(playlistId));
  inflight.set(playlistId, entry);
  return entry.promise;
}
async function downloadSeries(playlistId, force, report) {
  const cacheKey = seriesOps.seriesCacheKey(playlistId);
  const cached = peekSeries(playlistId);
  if (cached !== null && cached.fresh && !force) return { ok: true, series: cached, fromCache: true };
  const fail = (error, partial) => ({ ok: false, error, series: cached ?? partial, partial: cached === null && partial !== null });
  const apiKey = storage.getApiKey();
  if (apiKey === null) return fail(new api.ApiError('no-key'), null);
  if (loadQuota().exceeded) return fail(new api.ApiError('quota'), null);
  const pages = [];
  let received = 0;
  let token = null;
  let truncated = false;
  try {
    for (;;) {
      const page = await counted('other', () => api.listSeriesPage(apiKey, playlistId, token));
      pages.push(page.episodes);
      received += page.rawCount;
      report(received);
      const step = seriesOps.nextStep(received, page.nextPageToken);
      if (step === 'done') break;
      // Difesa della quota: un token ripetuto o troppe pagine (anche vuote) fermano lo scaricamento.
      if (step === 'truncated' || page.nextPageToken === token || pages.length >= SERIES_MAX_PAGES) {
        truncated = true;
        break;
      }
      token = page.nextPageToken;
    }
  } catch (error) {
    const failure = error instanceof api.ApiError ? error : new api.ApiError('http');
    const partialEpisodes = seriesOps.mergeEpisodes(pages);
    const partial = partialEpisodes.length > 0 ? { episodes: partialEpisodes, truncated: false, fetchedAt: Date.now(), fresh: false } : null;
    return fail(failure, partial);
  }
  const episodes = seriesOps.mergeEpisodes(pages).slice(0, SERIES_MAX_EPISODES);
  const now = Date.now();
  const entries = cache.store(loadSeriesCache(), cacheKey, seriesOps.toSeriesData(episodes, truncated), now);
  persistEntries(STORAGE_KEYS.series, entries, SERIES_CACHE_LIMITS);
  return { ok: true, series: { episodes, truncated, fetchedAt: now, fresh: true }, fromCache: false };
}
