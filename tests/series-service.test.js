import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { SERIES_CACHE_TTL_MS, SERIES_MAX_PAGES, STORAGE_KEYS } from '../js/config.js';
import * as service from '../js/service.js';
const PL = 'PLaaaaaaaaaaaa';
const KEY = 'k'.repeat(30);
const vid = (n) => `ep${String(n).padStart(9, '0')}`;
function installStorage() {
  const map = new Map();
  globalThis.localStorage = {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
  };
  return map;
}
/** `pages` = elenco di risposte: oggetto { status, body } oppure funzione; ogni chiamata consuma la successiva. */
function installFetch(pages) {
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(new URL(url));
    const page = pages[calls.length - 1];
    if (page === 'network') throw new TypeError('offline');
    return { ok: page.status === 200, status: page.status, json: async () => page.body };
  };
  return calls;
}
const pageOf = (from, count, next) => ({
  status: 200,
  body: {
    nextPageToken: next,
    items: Array.from({ length: count }, (_, i) => ({
      snippet: { title: `Ep ${from + i}`, videoOwnerChannelTitle: 'Show', resourceId: { videoId: vid(from + i) } },
      contentDetails: { videoPublishedAt: new Date(Date.UTC(2026, 0, 1) + (from + i) * 86400000).toISOString() },
    })),
  },
});
const quotaOf = (map) => JSON.parse(map.get(STORAGE_KEYS.quota) ?? '{"other":0}');
let map;
beforeEach(() => {
  map = installStorage();
  map.set(STORAGE_KEYS.apiKey, KEY);
});
test('scarica tutte le pagine, ordina dal più recente, salva in cache e conta 1 unità a pagina', async () => {
  const calls = installFetch([pageOf(0, 50, 'P2'), pageOf(50, 20, null)]);
  const progress = [];
  const result = await service.loadSeries(PL, { onProgress: (n) => progress.push(n) });
  assert.equal(result.ok, true);
  assert.equal(result.fromCache, false);
  assert.equal(result.series.episodes.length, 70);
  assert.equal(result.series.episodes[0].id, vid(69), 'il più recente per primo');
  assert.equal(result.series.truncated, false);
  assert.deepEqual(progress, [50, 70]);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].searchParams.get('part'), 'snippet,contentDetails');
  assert.equal(calls[0].searchParams.get('maxResults'), '50');
  assert.equal(calls[0].searchParams.get('playlistId'), PL);
  assert.equal(calls[1].searchParams.get('pageToken'), 'P2');
  assert.equal(quotaOf(map).other, 2);
  const cached = service.peekSeries(PL);
  assert.equal(cached.episodes.length, 70);
  assert.equal(cached.fresh, true);
});
test('cache fresca (meno di 6 ore): nessuna richiesta; con force o scaduta si riscarica', async () => {
  installFetch([pageOf(0, 3, null)]);
  await service.loadSeries(PL);
  const calls = installFetch([pageOf(0, 4, null)]);
  const again = await service.loadSeries(PL);
  assert.equal(again.fromCache, true);
  assert.equal(calls.length, 0);
  const forced = await service.loadSeries(PL, { force: true });
  assert.equal(forced.fromCache, false);
  assert.equal(forced.series.episodes.length, 4);
  assert.equal(calls.length, 1);
  const stored = JSON.parse(map.get(STORAGE_KEYS.series));
  stored[`series|${PL}`].savedAt -= SERIES_CACHE_TTL_MS + 1000;
  map.set(STORAGE_KEYS.series, JSON.stringify(stored));
  assert.equal(service.peekSeries(PL).fresh, false);
  installFetch([pageOf(0, 5, null)]);
  assert.equal((await service.loadSeries(PL)).series.episodes.length, 5);
});
test('si ferma a 500 episodi (10 pagine) e segnala il troncamento', async () => {
  const pages = Array.from({ length: 12 }, (_, i) => pageOf(i * 50, 50, `P${i + 2}`));
  const calls = installFetch(pages);
  const result = await service.loadSeries(PL);
  assert.equal(calls.length, 10);
  assert.equal(result.series.episodes.length, 500);
  assert.equal(result.series.truncated, true);
  assert.equal(quotaOf(map).other, 10);
});
test('senza chiave: nessuna richiesta, errore no-key con l\'elenco in cache', async () => {
  installFetch([pageOf(0, 3, null)]);
  await service.loadSeries(PL);
  map.delete(STORAGE_KEYS.apiKey);
  const calls = installFetch([]);
  const result = await service.loadSeries(PL, { force: true });
  assert.equal(result.ok, false);
  assert.equal(result.error.kind, 'no-key');
  assert.equal(result.series.episodes.length, 3);
  assert.equal(result.partial, false);
  assert.equal(calls.length, 0);
});
test('403 quotaExceeded: si ferma, segna la quota esaurita e tiene la cache', async () => {
  installFetch([pageOf(0, 3, null)]);
  await service.loadSeries(PL);
  const calls = installFetch([{ status: 403, body: { error: { errors: [{ reason: 'quotaExceeded' }] } } }]);
  const result = await service.loadSeries(PL, { force: true });
  assert.equal(result.ok, false);
  assert.equal(result.error.kind, 'quota');
  assert.equal(result.series.episodes.length, 3);
  assert.equal(calls.length, 1);
  assert.equal(service.isQuotaExceeded(), true);
  const after = installFetch([]);
  assert.equal((await service.loadSeries(PL, { force: true })).error.kind, 'quota');
  assert.equal(after.length, 0, 'a quota esaurita non parte nessuna richiesta');
});
test('errore a metà: senza cache restano gli episodi già scaricati (non salvati); con cache resta la cache', async () => {
  installFetch([pageOf(0, 50, 'P2'), { status: 500, body: null }]);
  const partial = await service.loadSeries(PL);
  assert.equal(partial.ok, false);
  assert.equal(partial.partial, true);
  assert.equal(partial.series.episodes.length, 50);
  assert.equal(service.peekSeries(PL), null, 'un elenco incompleto non entra in cache');
  installFetch([pageOf(0, 3, null)]);
  await service.loadSeries(PL);
  installFetch([pageOf(0, 50, 'P2'), 'network']);
  const kept = await service.loadSeries(PL, { force: true });
  assert.equal(kept.ok, false);
  assert.equal(kept.error.kind, 'network');
  assert.equal(kept.partial, false);
  assert.equal(kept.series.episodes.length, 3);
  assert.equal(service.peekSeries(PL).episodes.length, 3);
});
test('404 playlistNotFound: serie rimossa, la cache resta', async () => {
  installFetch([pageOf(0, 3, null)]);
  await service.loadSeries(PL);
  installFetch([{ status: 404, body: { error: { errors: [{ reason: 'playlistNotFound' }] } } }]);
  const result = await service.loadSeries(PL, { force: true });
  assert.equal(result.error.kind, 'not-found');
  assert.equal(result.series.episodes.length, 3);
});
test('id non valido: nessuna richiesta; due richieste insieme condividono lo scaricamento', async () => {
  const calls = installFetch([]);
  assert.equal((await service.loadSeries('<script>')).ok, false);
  assert.equal(calls.length, 0);
  const shared = installFetch([pageOf(0, 2, null)]);
  const [a, b] = await Promise.all([service.loadSeries(PL), service.loadSeries(PL)]);
  assert.equal(shared.length, 1);
  assert.equal(a, b);
});
test('Svuota cache toglie gli elenchi ma non i podcast seguiti, e peekAllSeries li legge in una volta', async () => {
  installFetch([pageOf(0, 3, null)]);
  await service.loadSeries(PL);
  map.set(STORAGE_KEYS.followed, '{"v":1,"items":[]}');
  assert.equal(service.peekAllSeries().get(PL).episodes.length, 3);
  assert.equal(service.getCacheInfo().series, 1);
  service.clearCache();
  assert.equal(service.peekSeries(PL), null);
  assert.equal(service.peekAllSeries().size, 0);
  assert.equal(map.get(STORAGE_KEYS.followed), '{"v":1,"items":[]}');
});
test('cache con dati manomessi: ignorata senza errori', () => {
  map.set(STORAGE_KEYS.series, JSON.stringify({ [`series|${PL}`]: { savedAt: 1, lastUsed: 1, data: { truncated: false, items: [{ id: '<img>' }] } } }));
  assert.equal(service.peekSeries(PL), null);
  map.set(STORAGE_KEYS.series, 'non json');
  assert.equal(service.peekSeries(PL), null);
});
test('pagine vuote con token sempre nuovo: si ferma al tetto di pagine (difesa della quota)', async () => {
  const empty = (i) => ({ status: 200, body: { nextPageToken: `T${i}`, items: [] } });
  const calls = installFetch(Array.from({ length: 50 }, (_, i) => empty(i)));
  const result = await service.loadSeries(PL);
  assert.equal(result.ok, true);
  assert.equal(calls.length, SERIES_MAX_PAGES);
  assert.equal(result.series.truncated, true);
});
test('token ripetuto: si ferma subito senza ciclare', async () => {
  const calls = installFetch([pageOf(0, 2, 'SAME'), pageOf(2, 2, 'SAME'), pageOf(4, 2, 'SAME')]);
  const result = await service.loadSeries(PL);
  assert.equal(calls.length, 2);
  assert.equal(result.series.truncated, true);
});
