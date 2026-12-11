import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifyFailure, parsePublishedAt, parseSeriesPage } from '../js/api.js';
import { lookup, prune, sanitizeEntries, store } from '../js/cache.js';
import { SERIES_CACHE_LIMITS, SERIES_CACHE_TTL_MS, SERIES_MAX_EPISODES } from '../js/config.js';
import { createProgress, markListened, recordPosition } from '../js/progress.js';
import {
  countToListen,
  describeCount,
  formatAge,
  formatPublished,
  groupEpisodes,
  isoDate,
  isValidSeriesData,
  mergeEpisodes,
  nextStep,
  requestsFor,
  seriesCacheKey,
  sortEpisodes,
  summarizeFollowed,
  toSeriesData,
} from '../js/series.js';
const id = (n) => `ep${String(n).padStart(9, '0')}`;
const day = (d) => Date.UTC(2026, 2, d, 12, 0, 0);
const ep = (n, publishedAt = day(n), title = `Episodio ${n}`) => ({ id: id(n), title, channel: 'Show', publishedAt });
const raw = (n, extra = {}) => ({
  snippet: { title: `Episodio ${n}`, videoOwnerChannelTitle: 'Show', publishedAt: '2026-03-01T10:00:00Z', resourceId: { videoId: id(n) } },
  contentDetails: { videoId: id(n), videoPublishedAt: '2026-03-10T08:30:00Z' },
  ...extra,
});
/* ---------- parsing ---------- */
test('parseSeriesPage: usa videoPublishedAt, con ripiego su snippet.publishedAt', () => {
  const noDetails = { snippet: raw(2).snippet };
  const page = parseSeriesPage({ items: [raw(1), noDetails], nextPageToken: 'T' });
  assert.equal(page.episodes[0].publishedAt, Date.parse('2026-03-10T08:30:00Z'));
  assert.equal(page.episodes[1].publishedAt, Date.parse('2026-03-01T10:00:00Z'));
  assert.equal(page.nextPageToken, 'T');
  assert.equal(page.rawCount, 2);
});
test('parseSeriesPage: date mancanti o assurde diventano 0', () => {
  const bad = (value) => ({ snippet: { title: 'E', resourceId: { videoId: id(1) }, publishedAt: value }, contentDetails: { videoPublishedAt: value } });
  for (const value of [undefined, null, 'ieri', '', 12, '1970-01-01T00:00:00Z', '3000-01-01T00:00:00Z', 'x'.repeat(100)]) {
    assert.equal(parseSeriesPage({ items: [bad(value)] }).episodes[0].publishedAt, 0, String(value));
  }
  assert.equal(parsePublishedAt('2026-03-12T00:00:00Z'), Date.UTC(2026, 2, 12));
});
test('parseSeriesPage: scarta privati, eliminati, senza id valido o senza titolo, ma li conta in rawCount', () => {
  const page = parseSeriesPage({
    items: [
      raw(1),
      { snippet: { title: 'Private video', resourceId: { videoId: id(2) } } },
      { snippet: { title: 'Deleted video', resourceId: { videoId: id(3) } } },
      { snippet: { title: 'Senza id valido', resourceId: { videoId: '<b>x</b>' } } },
      { snippet: { title: 'Senza resourceId' } },
      { snippet: { title: '   ', resourceId: { videoId: id(4) } } },
      null,
      'x',
    ],
  });
  assert.deepEqual(page.episodes.map((e) => e.id), [id(1)]);
  assert.equal(page.rawCount, 8);
});
test('parseSeriesPage: entità HTML decodificate come testo, mai come HTML; titoli troncati', () => {
  const page = parseSeriesPage({
    items: [
      { snippet: { title: '&lt;img src=x onerror=alert(1)&gt; &amp; &#39;ok&#39;', videoOwnerChannelTitle: 'A &amp; B', resourceId: { videoId: id(1) } } },
      { snippet: { title: 'y'.repeat(500), resourceId: { videoId: id(2) } } },
    ],
  });
  assert.equal(page.episodes[0].title, "<img src=x onerror=alert(1)> & 'ok'");
  assert.equal(page.episodes[0].channel, 'A & B');
  assert.equal(page.episodes[1].title.length, 200);
});
test('parseSeriesPage regge input anomali e token troppo lungo', () => {
  assert.deepEqual(parseSeriesPage(null), { episodes: [], rawCount: 0, nextPageToken: null });
  assert.deepEqual(parseSeriesPage({ items: 'x' }), { episodes: [], rawCount: 0, nextPageToken: null });
  assert.equal(parseSeriesPage({ items: [], nextPageToken: 'x'.repeat(300) }).nextPageToken, null);
  assert.equal(parseSeriesPage({ items: [], nextPageToken: 5 }).nextPageToken, null);
});
test('classifyFailure: 404 e playlistNotFound sono "serie rimossa"; il resto non cambia', () => {
  assert.equal(classifyFailure(404, null).kind, 'not-found');
  assert.equal(classifyFailure(404, { error: { errors: [{ reason: 'playlistNotFound' }] } }).kind, 'not-found');
  assert.equal(classifyFailure(403, { error: { errors: [{ reason: 'playlistItemsNotAccessible' }] } }).kind, 'not-found');
  assert.equal(classifyFailure(403, { error: { errors: [{ reason: 'quotaExceeded' }] } }).kind, 'quota');
  assert.equal(classifyFailure(500, null).kind, 'http');
});
/* ---------- ordinamento e unione ---------- */
test('sortEpisodes: dal più recente, senza data in fondo, a parità l\'ordine di arrivo', () => {
  const list = [ep(1, day(5)), ep(2, 0), ep(3, day(20)), ep(4, day(5)), ep(5, 0), ep(6, day(12))];
  const sorted = sortEpisodes(list);
  assert.deepEqual(sorted.map((e) => e.id), [id(3), id(6), id(1), id(4), id(2), id(5)]);
  assert.deepEqual(list.map((e) => e.id), [id(1), id(2), id(3), id(4), id(5), id(6)], 'non modifica l\'originale');
});
test('mergeEpisodes: unisce le pagine senza duplicati e ordina', () => {
  const merged = mergeEpisodes([[ep(1, day(1)), ep(2, day(2))], [ep(2, day(30)), ep(3, day(3))]]);
  assert.deepEqual(merged.map((e) => e.id), [id(3), id(2), id(1)]);
  assert.equal(merged[1].publishedAt, day(2), 'vale la prima comparsa');
  assert.deepEqual(mergeEpisodes([]), []);
});
test('limite di 500: nextStep e requestsFor', () => {
  assert.equal(SERIES_MAX_EPISODES, 500);
  assert.equal(nextStep(50, null), 'done');
  assert.equal(nextStep(450, 'T'), 'more');
  assert.equal(nextStep(499, 'T'), 'more');
  assert.equal(nextStep(500, 'T'), 'truncated');
  assert.equal(nextStep(500, null), 'done');
  assert.equal(requestsFor(0), 1);
  assert.equal(requestsFor(1), 1);
  assert.equal(requestsFor(50), 1);
  assert.equal(requestsFor(51), 2);
  assert.equal(requestsFor(120), 3);
  assert.equal(requestsFor(500), 10);
  assert.equal(requestsFor(9999), 10);
  assert.equal(requestsFor(Number.NaN), 10);
});
test('simulazione dello scaricamento: si ferma a 500 e segnala il troncamento', () => {
  let received = 0;
  let pages = 0;
  let step;
  do {
    pages += 1;
    received += 50;
    step = nextStep(received, `T${pages}`);
  } while (step === 'more');
  assert.equal(step, 'truncated');
  assert.equal(pages, 10);
});
/* ---------- gruppi e conteggi (cache + progressi) ---------- */
test('groupEpisodes e countToListen: da cache e progressi, senza rete', () => {
  const episodes = [ep(1), ep(2), ep(3), ep(4)];
  let progress = createProgress();
  progress = recordPosition(progress, { id: id(2), title: 'x', channel: 'c' }, 600, 3000, 1).state;
  progress = markListened(progress, { id: id(3), title: 'x', channel: 'c' }, 100, 2);
  const groups = groupEpisodes(episodes, progress);
  assert.deepEqual(groups.inProgress.map((e) => e.id), [id(2)]);
  assert.deepEqual(groups.listened.map((e) => e.id), [id(3)]);
  assert.deepEqual(groups.toListen.map((e) => e.id), [id(1), id(4)]);
  assert.equal(countToListen(episodes, progress), 3);
  assert.equal(countToListen(episodes, markListened(progress, { id: id(1), title: 'x', channel: 'c' })), 2);
  assert.equal(countToListen([], progress), 0);
});
test('describeCount e summarizeFollowed', () => {
  assert.equal(describeCount(0, 0), 'Nessun episodio');
  assert.equal(describeCount(4, 0), 'Tutto ascoltato');
  assert.equal(describeCount(4, 1), '1 da ascoltare');
  const progress = markListened(createProgress(), { id: id(1), title: 'x', channel: 'c' });
  const item = { id: 'PLaaaaaaaaaaaa', gone: false };
  const now = 10 * 3600 * 1000;
  const cached = { episodes: [ep(1), ep(2)], fetchedAt: now - 2 * 3600 * 1000 };
  assert.deepEqual(summarizeFollowed(item, null, progress, now), { state: 'unopened', text: 'Tocca per vedere gli episodi', ageText: '' });
  assert.deepEqual(summarizeFollowed(item, cached, progress, now), { state: 'pending', text: '1 da ascoltare', ageText: 'Aggiornato 2 ore fa' });
  const all = markListened(progress, { id: id(2), title: 'x', channel: 'c' });
  assert.equal(summarizeFollowed(item, cached, all, now).state, 'ok');
  assert.equal(summarizeFollowed(item, cached, all, now).text, 'Tutto ascoltato');
  assert.equal(summarizeFollowed(item, { episodes: [], fetchedAt: now }, all, now).state, 'empty');
  assert.deepEqual(summarizeFollowed({ ...item, gone: true }, cached, all, now), { state: 'gone', text: 'Non più disponibile', ageText: 'Aggiornato 2 ore fa' });
});
test('formatAge', () => {
  const m = 60 * 1000;
  assert.equal(formatAge(0), 'ora');
  assert.equal(formatAge(59 * 1000), 'ora');
  assert.equal(formatAge(-5), 'ora');
  assert.equal(formatAge(5 * m), '5 min fa');
  assert.equal(formatAge(60 * m), '1 ora fa');
  assert.equal(formatAge(9 * 60 * m), '9 ore fa');
  assert.equal(formatAge(24 * 60 * m), 'ieri');
  assert.equal(formatAge(47 * 60 * m), 'ieri');
  assert.equal(formatAge(72 * 60 * m), '3 giorni fa');
  assert.equal(formatAge(Number.NaN), 'ora');
});
test('formatPublished: "12 mar 2026" (it-IT)', () => {
  assert.equal(formatPublished(Date.UTC(2026, 2, 12, 12)), '12 mar 2026');
  assert.equal(formatPublished(Date.UTC(2026, 8, 3, 12)), '3 set 2026');
  assert.equal(formatPublished(0), '');
  assert.equal(formatPublished(Number.NaN), '');
  assert.equal(isoDate(Date.UTC(2026, 2, 12, 12)), '2026-03-12');
  assert.equal(isoDate(0), '');
});
/* ---------- cache degli episodi ---------- */
test('isValidSeriesData rifiuta dati manomessi', () => {
  const good = toSeriesData([ep(1), ep(2, 0)], false);
  assert.equal(isValidSeriesData(good), true);
  assert.equal(isValidSeriesData({ ...good, truncated: 'sì' }), false);
  assert.equal(isValidSeriesData({ items: good.items }), false);
  assert.equal(isValidSeriesData({ truncated: false, items: [{ ...ep(1), id: '<img>' }] }), false);
  assert.equal(isValidSeriesData({ truncated: false, items: [{ ...ep(1), title: 5 }] }), false);
  assert.equal(isValidSeriesData({ truncated: false, items: [{ ...ep(1), publishedAt: 1.5 }] }), false);
  assert.equal(isValidSeriesData({ truncated: false, items: [{ ...ep(1), publishedAt: -3 }] }), false);
  assert.equal(isValidSeriesData({ truncated: false, items: [{ ...ep(1), title: 'x'.repeat(201) }] }), false);
  assert.equal(isValidSeriesData({ truncated: false, items: Array.from({ length: 501 }, (_, i) => ep(i)) }), false);
  assert.equal(isValidSeriesData(null), false);
  assert.equal(toSeriesData(Array.from({ length: 600 }, (_, i) => ep(i)), true).items.length, 500);
});
test('cache degli elenchi: fresca per 6 ore, poi scaduta ma consultabile; la potatura la toglie dopo la conservazione', () => {
  const key = seriesCacheKey('PLaaaaaaaaaaaa');
  assert.equal(key, 'series|PLaaaaaaaaaaaa');
  const t0 = 1_000_000;
  const entries = store({}, key, toSeriesData([ep(1)], false), t0);
  assert.ok(lookup(entries, key, t0 + SERIES_CACHE_TTL_MS, SERIES_CACHE_TTL_MS));
  assert.equal(lookup(entries, key, t0 + SERIES_CACHE_TTL_MS + 1, SERIES_CACHE_TTL_MS), null);
  assert.ok(lookup(entries, key, t0 + SERIES_CACHE_TTL_MS + 1, SERIES_CACHE_LIMITS.ttlMs), 'scaduta ma ancora in cache');
  const pruned = (now) => prune(entries, { now, ...SERIES_CACHE_LIMITS });
  assert.ok(pruned(t0 + SERIES_CACHE_TTL_MS + 1)[key]);
  assert.equal(pruned(t0 + SERIES_CACHE_LIMITS.ttlMs + 1)[key], undefined);
});
test('cache degli elenchi: tetto di voci e di dimensione, chiavi anomale ignorate', () => {
  let entries = {};
  for (let n = 0; n < 30; n += 1) entries = store(entries, seriesCacheKey(`PL${String(n).padStart(12, '0')}`), toSeriesData([ep(n)], false), n);
  const kept = prune(entries, { now: 100, ...SERIES_CACHE_LIMITS });
  assert.equal(Object.keys(kept).length, SERIES_CACHE_LIMITS.maxEntries);
  assert.ok(kept['series|PL000000000029'], 'restano le più recenti');
  const big = {};
  for (let n = 0; n < 5; n += 1) big[seriesCacheKey(`PL${String(n).padStart(12, '0')}`)] = { savedAt: n, lastUsed: n, data: toSeriesData(Array.from({ length: 500 }, (_, i) => ep(i)), false) };
  const small = prune(big, { now: 10, ttlMs: 1e9, maxEntries: 20, maxBytes: 150 * 1024 });
  assert.ok(JSON.stringify(small).length <= 150 * 1024);
  assert.ok(Object.keys(small).length < 5);
  const dirty = JSON.parse('{"__proto__":{"savedAt":1,"lastUsed":1,"data":{"truncated":false,"items":[]}},"series|PLbbbbbbbbbbbb":{"savedAt":1,"lastUsed":1,"data":{"truncated":false,"items":[{"id":"<x>"}]}},"series|PLcccccccccccc":{"savedAt":1,"lastUsed":1,"data":{"truncated":false,"items":[]}}}');
  assert.deepEqual(Object.keys(sanitizeEntries(dirty, isValidSeriesData)), ['series|PLcccccccccccc']);
});
