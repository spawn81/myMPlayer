import * as api from './api.js';
import * as cache from './cache.js';
import { CACHE_LIMITS, STORAGE_KEYS } from './config.js';
import { describeQuota, markExceeded, normalizeQuota, quotaDay, recordRequest } from './quota.js';
import * as storage from './storage.js';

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

function persistCache(entries) {
  let limits = CACHE_LIMITS;
  let pruned = cache.prune(entries, { now: Date.now(), ...limits });
  for (let attempt = 0; attempt < ATTEMPTS_AFTER_FULL; attempt += 1) {
    if (storage.writeJson(STORAGE_KEYS.cache, pruned) !== 'full') return;
    limits = { ...limits, maxEntries: Math.floor(limits.maxEntries / 2), maxBytes: Math.floor(limits.maxBytes / 2) };
    pruned = cache.prune(pruned, { now: Date.now(), ...limits });
  }
  storage.remove(STORAGE_KEYS.cache);
}

export function getCacheInfo() {
  const entries = loadCache();
  return { count: Object.keys(entries).length, bytes: cache.estimateBytes(entries) };
}

export function clearCache() {
  storage.remove(STORAGE_KEYS.cache);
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

export function playlistPage(playlistId, pageToken) {
  const key = `playlist|${playlistId}|${pageToken ?? ''}`;
  return cachedFetch(key, (apiKey) => api.listPlaylistItems(apiKey, playlistId, pageToken), 'other');
}

export async function verifyKey() {
  const key = requireKey();
  await counted('other', () => api.verifyKey(key));
}
