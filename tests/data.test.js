import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiError, classifyFailure, isValidPage, parsePlaylistItemsResponse, parseSearchResponse } from '../js/api.js';
import { lookup, makeKey, normalizeQuery, prune, sanitizeEntries, store, touch } from '../js/cache.js';
import { describeQuota, emptyQuota, markExceeded, normalizeQuota, quotaDay, recordRequest } from '../js/quota.js';
import { decodeEntities } from '../js/text.js';

test('decodeEntities decodifica entità comuni e lascia il resto', () => {
  assert.equal(decodeEntities('Rock &amp; Roll &#39;n&#39; &quot;Blues&quot;'), 'Rock & Roll \'n\' "Blues"');
  assert.equal(decodeEntities('&lt;b&gt;x&lt;/b&gt;'), '<b>x</b>');
  assert.equal(decodeEntities('&#x1F3B5; &#9835;'), '🎵 ♫');
  assert.equal(decodeEntities('&unknown; &#0; &#xD800;'), '&unknown; \ufffd \ufffd');
  assert.equal(decodeEntities('&amp;amp;'), '&amp;');
  assert.equal(decodeEntities(undefined), '');
});

test('normalizzazione e chiave di cache', () => {
  assert.equal(normalizeQuery('  Jazz   Café '), 'jazz café');
  assert.equal(makeKey('music', ' JAZZ '), makeKey('music', 'jazz'));
  assert.notEqual(makeKey('music', 'jazz'), makeKey('episodes', 'jazz'));
});

test('cache: scadenza, limite di voci e LRU', () => {
  const data = { items: [], nextPageToken: null };
  let entries = {};
  entries = store(entries, 'a', data, 1000);
  entries = store(entries, 'b', data, 2000);
  entries = store(entries, 'c', data, 3000);
  entries = touch(entries, 'a', 4000);
  const limits = { now: 5000, ttlMs: 10000, maxEntries: 2, maxBytes: 1e6 };
  assert.deepEqual(Object.keys(prune(entries, limits)).sort(), ['a', 'c']);
  assert.deepEqual(Object.keys(prune(entries, { ...limits, now: 12500 })).sort(), ['b', 'c'].filter((k) => k !== 'b'));
  assert.equal(lookup(entries, 'a', 5000, 10000).data, data);
  assert.equal(lookup(entries, 'b', 12500, 10000), null);
  assert.equal(lookup(entries, 'zz', 5000, 10000), null);
  const tiny = prune(entries, { ...limits, maxEntries: 10, maxBytes: 130 });
  assert.equal(Object.keys(tiny).length, 1);
  assert.ok(tiny.a);
});

test('cache: sanitizeEntries scarta voci corrotte', () => {
  const good = { savedAt: 1, lastUsed: 1, data: { items: [], nextPageToken: null } };
  const raw = { 'ok|x': good, a: null, b: 5, c: { savedAt: 'x', lastUsed: 1, data: { items: [] } }, d: { savedAt: 1, lastUsed: 1, data: { items: 'no' } } };
  assert.deepEqual(Object.keys(sanitizeEntries(raw, isValidPage)), ['ok|x']);
  for (const bad of [null, [good], 'x']) assert.deepEqual(Object.keys(sanitizeEntries(bad, isValidPage)), []);
});

test('cache: __proto__ e chiavi senza "|" vengono ignorate, oggetto senza prototipo', () => {
  const good = { savedAt: 1, lastUsed: 1, data: { items: [], nextPageToken: null } };
  const raw = JSON.parse(JSON.stringify({ 'music|jazz': good }).replace('{', `{"__proto__":${JSON.stringify(good)},"constructor":${JSON.stringify(good)},`));
  const result = sanitizeEntries(raw, isValidPage);
  assert.equal(Object.getPrototypeOf(result), null);
  assert.deepEqual(Object.keys(result), ['music|jazz']);
});
test('isValidPage: titoli, canali e token troppo lunghi non sono validi', () => {
  const item = { kind: 'video', id: 'aaaaaaaaaaa', title: 't', channel: 'c' };
  const page = (patch, pageToken = null) => ({ items: [{ ...item, ...patch }], nextPageToken: pageToken });
  assert.equal(isValidPage(page({})), true);
  assert.equal(isValidPage(page({ title: 'x'.repeat(201) })), false);
  assert.equal(isValidPage(page({ channel: 'x'.repeat(201) })), false);
  assert.equal(isValidPage(page({}, 'x'.repeat(256))), true);
  assert.equal(isValidPage(page({}, 'x'.repeat(257))), false);
});
test('quota: giorno del Pacifico, reset e validazione', () => {
  assert.equal(quotaDay(new Date('2025-03-10T06:00:00Z')), '2025-03-09');
  assert.equal(quotaDay(new Date('2025-03-10T09:00:00Z')), '2025-03-10');
  const day = '2025-03-10';
  let q = emptyQuota(day);
  q = recordRequest(recordRequest(q, 'search'), 'other');
  assert.deepEqual([q.searches, q.other], [1, 1]);
  assert.deepEqual(normalizeQuota(q, day), q);
  assert.deepEqual(normalizeQuota(q, '2025-03-11'), emptyQuota('2025-03-11'));
  for (const bad of [null, 'x', {}, { ...q, searches: -1 }, { ...q, other: 1.5 }, { ...q, exceeded: 'si' }, { ...q, day: 'ieri' }]) {
    assert.deepEqual(normalizeQuota(bad, day), emptyQuota(day));
  }
  const summary = describeQuota(markExceeded({ ...q, searches: 95, other: 10000 }));
  assert.equal(summary.searches.state, 'near');
  assert.equal(summary.other.state, 'exhausted');
  assert.equal(summary.exceeded, true);
});

test('classifyFailure distingue quota, chiave non valida e altri errori', () => {
  const quota = { error: { errors: [{ reason: 'quotaExceeded' }] } };
  const key = { error: { details: [{ reason: 'API_KEY_INVALID' }] } };
  const keyOld = { error: { errors: [{ reason: 'keyInvalid' }] } };
  assert.equal(classifyFailure(403, quota).kind, 'quota');
  assert.equal(classifyFailure(400, key).kind, 'invalid-key');
  assert.equal(classifyFailure(400, keyOld).kind, 'invalid-key');
  assert.equal(classifyFailure(403, { error: { errors: [{ reason: 'accessNotConfigured' }] } }).kind, 'forbidden');
  assert.equal(classifyFailure(403, null).kind, 'forbidden');
  assert.equal(classifyFailure(500, null).kind, 'http');
  assert.equal(classifyFailure(500, null).status, 500);
  assert.ok(classifyFailure(500, null) instanceof ApiError);
});

test('parseSearchResponse: video con titoli decodificati e scarti', () => {
  const json = {
    nextPageToken: 'TOKEN',
    items: [
      { id: { videoId: 'aqz-KE-bpKQ' }, snippet: { title: 'Rock &amp; Roll', channelTitle: 'A &#39;B&#39;' } },
      { id: { videoId: 'corto' }, snippet: { title: 'x', channelTitle: 'y' } },
      { id: {}, snippet: { title: 'senza id' } },
      { id: { videoId: 'eRsGyueVLvQ' } },
      { id: { videoId: 'R6MlUcmOul8' }, snippet: { title: '', channelTitle: '' } },
    ],
  };
  const page = parseSearchResponse(json, 'music');
  assert.deepEqual(page, { items: [{ kind: 'video', id: 'aqz-KE-bpKQ', title: 'Rock & Roll', channel: "A 'B'" }], nextPageToken: 'TOKEN' });
  assert.equal(isValidPage(page), true);
});

test('parseSearchResponse: serie con copertina solo da i.ytimg.com', () => {
  const json = {
    items: [
      { id: { playlistId: 'PLabcdefghijkl' }, snippet: { title: 'Serie', channelTitle: 'C', thumbnails: { medium: { url: 'https://i.ytimg.com/vi/x/mqdefault.jpg' } } } },
      { id: { playlistId: 'PLmnopqrstuvwx' }, snippet: { title: 'Altra', channelTitle: 'C', thumbnails: { medium: { url: 'https://evil.com/x.jpg' } } } },
    ],
  };
  const page = parseSearchResponse(json, 'series');
  assert.equal(page.items[0].thumb, 'https://i.ytimg.com/vi/x/mqdefault.jpg');
  assert.equal(page.items[1].thumb, null);
  assert.equal(page.nextPageToken, null);
});

test('parseSearchResponse e parsePlaylistItemsResponse reggono input anomali', () => {
  assert.deepEqual(parseSearchResponse(null, 'music'), { items: [], nextPageToken: null });
  assert.deepEqual(parseSearchResponse({ items: 'x' }, 'music'), { items: [], nextPageToken: null });
  const page = parsePlaylistItemsResponse({
    items: [
      { snippet: { title: 'Ep 1', videoOwnerChannelTitle: 'Show', resourceId: { videoId: 'aqz-KE-bpKQ' } } },
      { snippet: { title: 'Private video', resourceId: { videoId: 'eRsGyueVLvQ' } } },
      { snippet: { title: 'Deleted video', resourceId: { videoId: 'R6MlUcmOul8' } } },
      { snippet: { title: 'x', resourceId: { videoId: 'no' } } },
    ],
  });
  assert.deepEqual(page.items.map((item) => item.id), ['aqz-KE-bpKQ']);
});

test('isValidPage rifiuta voci con forma sbagliata (dati di localStorage manomessi)', () => {
  const video = { kind: 'video', id: 'aqz-KE-bpKQ', title: 't', channel: 'c' };
  assert.equal(isValidPage({ items: [video], nextPageToken: null }), true);
  assert.equal(isValidPage({ items: [{ ...video, id: '<img>' }], nextPageToken: null }), false);
  assert.equal(isValidPage({ items: [{ ...video, title: 5 }], nextPageToken: null }), false);
  assert.equal(isValidPage({ items: [{ kind: 'playlist', id: 'PLabcdefghijkl', title: 't', channel: 'c', thumb: 'https://evil.com/a' }], nextPageToken: null }), false);
  assert.equal(isValidPage({ items: [video] }), false);
  assert.equal(isValidPage(null), false);
});
