import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiError } from '../js/api.js';
import { runMatchBatch } from '../js/match-batch.js';
import { applySearchOutcome, confirmItem, countStates, effectiveBatchSize, hasVideo, isMatchPlaylist, isNeverSearched, pickBatch, playableItems, stateOf, unmatchedReason, useAlternative, useVideoLink } from '../js/playlist-match.js';
import { createPlaylistStore } from '../js/playlist-store.js';
import { addTracks, appendPlaylists, createPlaylist, createPlaylists, getPlaylist, moveTrack, removeTrack, renamePlaylist, restorePlaylists, serializePlaylists } from '../js/playlists.js';
import { chooseMatch } from '../js/spotify-match.js';
import { combineSpotifyFiles, parseSpotifyFile, planSpotifyImport } from '../js/spotify-import.js';
import * as queueOps from '../js/queue.js';

const V = (n) => `vid${String(n).padStart(8, '0')}`;
const sp = (names) => ({ playlists: [{ name: 'P', lastModifiedDate: 'x', items: names.map((name) => ({ track: { trackName: name, artistName: `Art ${name}`, albumName: 'Alb' } })) }] });
function fresh(names = ['A', 'B', 'C', 'D']) {
  const combined = combineSpotifyFiles([{ name: 'f', result: parseSpotifyFile(JSON.stringify(sp(names))) }]);
  const plan = planSpotifyImport(createPlaylists(), combined, { makeId: () => 'pl1' });
  return appendPlaylists(createPlaylists(), plan.playlists).state;
}
const items = (state) => getPlaylist(state, 'pl1').items;
const results = (...titles) => titles.map((t, i) => ({ id: V(i + 1), title: t, channel: 'Ch' }));
const search = (state, uid, track, found) => {
  const outcome = chooseMatch(track, found);
  return applySearchOutcome(state, 'pl1', uid, `${track.artist} ${track.title}`, outcome);
};

/* ---------- stati e conteggi ---------- */
test('brani appena importati: da abbinare, mai cercati, senza video', () => {
  const state = fresh();
  assert.ok(isMatchPlaylist(getPlaylist(state, 'pl1')));
  assert.deepEqual(countStates(items(state)), { total: 4, matched: 0, confirm: 0, unmatched: 4, neverSearched: 4, withVideo: 0 });
  assert.ok(items(state).every((i) => stateOf(i) === 'da-abbinare' && isNeverSearched(i) && !hasVideo(i)));
  assert.deepEqual(unmatchedReason(items(state)[0]), { kind: 'never', live: 0 });
});
test('un brano normale (senza campo spotify) con id valido conta come abbinato', () => {
  const state = addTracks(createPlaylist(createPlaylists(), 'N', [], () => 'pl1').state, 'pl1', [{ id: V(1), title: 't', channel: 'c' }]).state;
  assert.equal(stateOf(items(state)[0]), 'abbinato');
  assert.equal(isMatchPlaylist(getPlaylist(state, 'pl1')), false);
});

/* ---------- ricerca ---------- */
test('ricerca con risultato adatto: da confermare, con video e alternative', () => {
  const state = fresh();
  const out = search(state, 's1', { title: 'A', artist: 'Art A' }, results('A official', 'A lyrics'));
  assert.equal(out.ok, true);
  const item = items(out.state)[0];
  assert.equal(item.id, V(1));
  assert.equal(item.title, 'A');
  assert.equal(item.channel, 'Art A');
  assert.equal(item.spotify.state, 'da-confermare');
  assert.equal(item.spotify.searched, true);
  assert.equal(item.spotify.videoTitle, 'A official');
  assert.equal(item.spotify.alternatives.length, 2);
  assert.equal(hasVideo(item), true);
  // lo stato precedente non cambia (funzioni pure)
  assert.equal(items(state)[0].id, null);
});
test('ricerca senza risultato: da abbinare, cercato, motivo "none"; senza ripetere nei lotti', () => {
  const out = search(fresh(), 's1', { title: 'A', artist: '' }, []);
  const item = items(out.state)[0];
  assert.equal(stateOf(item), 'da-abbinare');
  assert.equal(item.id, null);
  assert.equal(isNeverSearched(item), false);
  assert.deepEqual(unmatchedReason(item), { kind: 'none', live: 0 });
  assert.deepEqual(pickBatch(getPlaylist(out.state, 'pl1'), 10).map((e) => e.uid), ['s2', 's3', 's4']);
});
test('ricerca con soli risultati live: da abbinare, scartati salvati come live, motivo con il conteggio', () => {
  const out = search(fresh(), 's1', { title: 'A', artist: '' }, results('A (Live)', 'A Live at X', 'Live A'));
  const item = items(out.state)[0];
  assert.equal(stateOf(item), 'da-abbinare');
  assert.equal(item.id, null);
  assert.deepEqual(unmatchedReason(item), { kind: 'live', live: 3 });
  assert.ok(item.spotify.alternatives.every((a) => a.live));
});
test('"Usa questo" su un risultato scartato come live: abbinato', () => {
  let state = search(fresh(), 's1', { title: 'A', artist: '' }, results('A (Live)')).state;
  const out = useAlternative(state, 'pl1', 's1', V(1));
  assert.equal(out.ok, true);
  const item = items(out.state)[0];
  assert.equal(item.id, V(1));
  assert.equal(item.spotify.state, 'abbinato');
  assert.equal(item.spotify.videoTitle, 'A (Live)');
});
test('"Usa questo": alternativa sconosciuta -> no-alternative, nessun cambio', () => {
  const state = search(fresh(), 's1', { title: 'A', artist: '' }, results('A')).state;
  assert.deepEqual(useAlternative(state, 'pl1', 's1', 'zzzzzzzzzzz'), { ok: false, reason: 'no-alternative' });
});
test('conferma: da confermare -> abbinato; su un altro stato non cambia nulla', () => {
  let state = search(fresh(), 's1', { title: 'A', artist: '' }, results('A')).state;
  state = confirmItem(state, 'pl1', 's1').state;
  assert.equal(stateOf(items(state)[0]), 'abbinato');
  assert.equal(stateOf(confirmItem(state, 'pl1', 's2').item), 'da-abbinare');
  assert.equal(items(confirmItem(state, 'pl1', 's2').state)[1].id, null);
});
test('link incollato: abbinato con il video, titolo del video ancora ignoto', () => {
  const out = useVideoLink(fresh(), 'pl1', 's2', 'dQw4w9WgXcQ');
  const item = items(out.state)[1];
  assert.equal(item.id, 'dQw4w9WgXcQ');
  assert.equal(item.spotify.state, 'abbinato');
  assert.equal(item.spotify.videoTitle, '');
  assert.equal(useVideoLink(fresh(), 'pl1', 's2', 'corto').ok, false);
  assert.equal(useVideoLink(fresh(), 'pl1', 's2', null).ok, false);
});
test('uid o playlist inesistenti: not-found', () => {
  const state = fresh();
  assert.deepEqual(confirmItem(state, 'pl1', 'nope'), { ok: false, reason: 'not-found' });
  assert.deepEqual(confirmItem(state, 'altra', 's1'), { ok: false, reason: 'not-found' });
  assert.deepEqual(applySearchOutcome(state, 'pl1', 'nope', 'q', chooseMatch({ title: 'x' }, [])), { ok: false, reason: 'not-found' });
});
test('nuova ricerca su un brano con video che non trova nulla di adatto: il video resta', () => {
  let state = search(fresh(), 's1', { title: 'A', artist: '' }, results('A')).state;
  state = confirmItem(state, 'pl1', 's1').state;
  state = search(state, 's1', { title: 'A', artist: '' }, results('A (Live)')).state;
  const item = items(state)[0];
  assert.equal(item.id, V(1));
  assert.equal(item.spotify.state, 'abbinato');
  assert.equal(item.spotify.alternatives[0].live, true);
});
test('nuova ricerca che trova un risultato su un brano abbinato: torna da confermare', () => {
  let state = search(fresh(), 's1', { title: 'A', artist: '' }, results('A')).state;
  state = confirmItem(state, 'pl1', 's1').state;
  state = applySearchOutcome(state, 'pl1', 's1', 'altra query', chooseMatch({ title: 'A' }, [{ id: 'bbbbbbbbbbb', title: 'Nuova', channel: 'C' }])).state;
  assert.equal(items(state)[0].spotify.state, 'da-confermare');
  assert.equal(items(state)[0].spotify.query, 'altra query');
});

/* ---------- lotti: selezione ---------- */
test('lotto: N effettivo = minimo tra scelta, mai cercati e ricerche rimaste', () => {
  assert.equal(effectiveBatchSize(25, 58, 63), 25);
  assert.equal(effectiveBatchSize(25, 8, 63), 8);
  assert.equal(effectiveBatchSize(25, 58, 8), 8);
  assert.equal(effectiveBatchSize(10, 0, 50), 0);
  assert.equal(effectiveBatchSize(10, 5, -3), 0);
});
test('lotto: prende i mai cercati nell’ordine; i cercati senza esito e quelli con video non rientrano', () => {
  let state = fresh(['A', 'B', 'C', 'D', 'E']);
  state = search(state, 's1', { title: 'A', artist: '' }, results('A')).state; // da confermare
  state = search(state, 's2', { title: 'B', artist: '' }, []).state; // cercato, nessun esito
  assert.deepEqual(pickBatch(getPlaylist(state, 'pl1'), 2), [
    { uid: 's3', track: { title: 'C', artist: 'Art C' } },
    { uid: 's4', track: { title: 'D', artist: 'Art D' } },
  ]);
  assert.deepEqual(pickBatch(getPlaylist(state, 'pl1'), 0), []);
});

/* ---------- lotti: esecuzione ---------- */
function runner(state0, { found = () => results('ok'), stopAfter = Infinity, count = 4, failAt = null } = {}) {
  const store = createPlaylistStore({ read: () => null, write: () => 'ok' }, () => 'pl1');
  store.append(planSpotifyImport(createPlaylists(), combineSpotifyFiles([{ name: 'f', result: parseSpotifyFile(JSON.stringify(sp(['A', 'B', 'C', 'D']))) }]), { makeId: () => 'pl1' }).playlists);
  let calls = 0;
  const log = [];
  return {
    store,
    log,
    run: () =>
      runMatchBatch({
        batch: pickBatch(store.find('pl1'), count),
        search: async (query) => {
          calls += 1;
          log.push(query);
          if (failAt !== null && calls === failAt.call) throw failAt.error;
          return found(calls);
        },
        save: (uid, query, outcome) => store.update((state) => applySearchOutcome(state, 'pl1', uid, query, outcome)),
        shouldStop: () => calls >= stopAfter,
      }),
  };
}
test('lotto: sequenziale, salva dopo ogni brano, query "artista titolo"', async () => {
  const t = runner(null);
  const out = await t.run();
  assert.deepEqual(out, { status: 'completed', done: 4, total: 4, results: { matched: 4, unmatched: 0 } });
  assert.deepEqual(t.log, ['Art A A', 'Art B B', 'Art C C', 'Art D D']);
  assert.ok(t.store.find('pl1').items.every((i) => i.spotify.state === 'da-confermare'));
});
test('lotto: "Ferma" termina dopo la richiesta in corso, che si salva', async () => {
  const t = runner(null, { stopAfter: 2 });
  const out = await t.run();
  assert.equal(out.status, 'stopped');
  assert.equal(out.done, 2);
  assert.equal(t.store.find('pl1').items.filter((i) => i.spotify.searched).length, 2);
  assert.equal(t.log.length, 2);
});
test('lotto: quota esaurita (403 quotaExceeded) -> si ferma, il brano in corso resta mai cercato', async () => {
  const t = runner(null, { failAt: { call: 3, error: new ApiError('quota', 403) } });
  const out = await t.run();
  assert.equal(out.status, 'quota');
  assert.equal(out.done, 2);
  const list = t.store.find('pl1').items;
  assert.deepEqual(list.map((i) => i.spotify.searched), [true, true, false, false]);
  assert.equal(countStates(list).neverSearched, 2);
});
test('lotto: errori di rete, chiave non valida, chiave mancante, altri errori', async () => {
  const cases = [
    [new ApiError('network'), 'network'],
    [new ApiError('invalid-key', 400), 'invalid-key'],
    [new ApiError('forbidden', 403), 'invalid-key'],
    [new ApiError('no-key'), 'no-key'],
    [new ApiError('http', 500), 'error'],
    [new Error('boh'), 'error'],
  ];
  for (const [error, status] of cases) {
    const t = runner(null, { failAt: { call: 1, error } });
    const out = await t.run();
    assert.equal(out.status, status, String(error.kind ?? error.message));
    assert.equal(out.done, 0);
    assert.equal(countStates(t.store.find('pl1').items).neverSearched, 4);
  }
});
test('lotto: spazio esaurito nel salvataggio -> si ferma senza perdere i brani già salvati', async () => {
  let writes = 0;
  const store = createPlaylistStore({ read: () => null, write: () => ((writes += 1) > 3 ? 'full' : 'ok') }, () => 'pl1');
  store.append(planSpotifyImport(createPlaylists(), combineSpotifyFiles([{ name: 'f', result: parseSpotifyFile(JSON.stringify(sp(['A', 'B', 'C', 'D']))) }]), { makeId: () => 'pl1' }).playlists); // write 1
  const out = await runMatchBatch({
    batch: pickBatch(store.find('pl1'), 4),
    search: async () => results('x'),
    save: (uid, query, outcome) => store.update((state) => applySearchOutcome(state, 'pl1', uid, query, outcome)),
    shouldStop: () => false,
  });
  assert.equal(out.status, 'storage-full');
  assert.equal(out.done, 2);
  assert.equal(store.find('pl1').items.filter((i) => i.spotify.searched).length, 2);
});
test('lotto: un brano tolto durante il lotto si salta', async () => {
  const t = runner(null);
  const batch = pickBatch(t.store.find('pl1'), 4);
  t.store.removeTrack('pl1', 1);
  let n = 0;
  const out = await runMatchBatch({
    batch,
    search: async () => (n += 1) && results('x'),
    save: (uid, query, outcome) => t.store.update((state) => applySearchOutcome(state, 'pl1', uid, query, outcome)),
    shouldStop: () => false,
  });
  assert.equal(out.status, 'completed');
  assert.equal(out.done, 3);
  assert.equal(n, 4);
});
test('lotto: nessun brano -> completato subito senza richieste', async () => {
  const out = await runMatchBatch({ batch: [], search: async () => assert.fail('no'), save: () => ({ ok: true }), shouldStop: () => false });
  assert.deepEqual(out, { status: 'completed', done: 0, total: 0, results: { matched: 0, unmatched: 0 } });
});
test('lotto: onProgress dopo ogni brano salvato', async () => {
  const t = runner(null);
  const seen = [];
  await runMatchBatch({
    batch: pickBatch(t.store.find('pl1'), 3),
    search: async () => [],
    save: (uid, query, outcome) => t.store.update((state) => applySearchOutcome(state, 'pl1', uid, query, outcome)),
    shouldStop: () => false,
    onProgress: (done, total) => seen.push([done, total]),
  });
  assert.deepEqual(seen, [[1, 3], [2, 3], [3, 3]]);
});

/* ---------- integrazione con le funzioni esistenti ---------- */
test('rimuovere, spostare e rinominare funzionano con brani senza video', () => {
  let state = search(fresh(), 's2', { title: 'B', artist: '' }, results('B')).state;
  const moved = moveTrack(state, 'pl1', 0, 2);
  assert.equal(moved.ok, true);
  assert.deepEqual(items(moved.state).map((i) => i.spotify.uid), ['s2', 's3', 's1', 's4']);
  const removed = removeTrack(state, 'pl1', 0);
  assert.equal(removed.removed.spotify.uid, 's1');
  assert.equal(items(removed.state).length, 3);
  const renamed = renamePlaylist(state, 'pl1', 'Nuovo nome');
  assert.equal(renamed.ok, true);
  assert.equal(getPlaylist(renamed.state, 'pl1').source, 'spotify');
  assert.equal(items(renamed.state)[0].spotify.uid, 's1');
});
test('aggiungere un brano da Cerca a una playlist importata funziona; i duplicati per id si riconoscono; il limite è 500', () => {
  let state = fresh();
  state = search(state, 's1', { title: 'A', artist: '' }, results('A')).state;
  const again = addTracks(state, 'pl1', [{ id: V(1), title: 'altro', channel: '' }]);
  assert.equal(again.duplicates, 1);
  const added = addTracks(state, 'pl1', [{ id: 'nuovovideo1', title: 'Nuovo', channel: 'C' }]);
  assert.equal(added.added.length, 1);
  assert.equal(items(added.state).at(-1).spotify, undefined);
  assert.equal(stateOf(items(added.state).at(-1)), 'abbinato');
  const names = Array.from({ length: 499 }, (_, i) => `T${i}`);
  const big = fresh(names);
  const fill = addTracks(big, 'pl1', [{ id: 'aaaaaaaaaa1', title: 'x', channel: '' }, { id: 'aaaaaaaaaa2', title: 'y', channel: '' }]);
  assert.equal(fill.added.length, 1);
  assert.equal(fill.rejected, 1);
  assert.equal(items(fill.state).length, 500);
});
test('una playlist normale resta a 200 brani', () => {
  const ids = Array.from({ length: 205 }, (_, i) => ({ id: `n${String(i).padStart(10, '0')}`, title: 't', channel: '' }));
  const { playlist } = createPlaylist(createPlaylists(), 'N', ids, () => 'pl1');
  assert.equal(playlist.items.length, 200);
});
test('coda e Riproduci tutti: i brani senza video non entrano e non rompono nulla', () => {
  let state = search(fresh(), 's2', { title: 'B', artist: '' }, results('B')).state;
  const list = items(state);
  assert.equal(playableItems(list).length, 1);
  const added = queueOps.addItems(queueOps.createQueue(), list);
  assert.equal(added.added.length, 1);
  assert.equal(added.queue.items[0].id, V(1));
  const all = queueOps.insertManyAfterCurrent(queueOps.createQueue(), list);
  assert.equal(all.added.length, 1);
  assert.equal(queueOps.playItem(queueOps.createQueue(), list[0]).status, 'invalid');
  assert.deepEqual(Object.keys(added.queue.items[0]).sort(), ['channel', 'id', 'title']);
});
test('"Riproduci tutti" con 500 brani abbinati rispetta il limite della coda (200)', () => {
  let state = fresh(Array.from({ length: 500 }, (_, i) => `T${i}`));
  const first = items(state);
  const withVideo = first.map((item, i) => ({ ...item, id: V(i + 1) }));
  const result = queueOps.insertManyAfterCurrent(queueOps.createQueue(), withVideo);
  assert.equal(result.queue.items.length, 200);
  assert.equal(result.rejected, 300);
  state = null;
});

/* ---------- salvataggio ---------- */
test('salvataggio e ripristino: stati, alternative e conteggi dei brani importati', () => {
  let state = fresh();
  state = search(state, 's1', { title: 'A', artist: '' }, results('A', 'A2')).state;
  state = search(state, 's2', { title: 'B', artist: '' }, results('B (Live)')).state;
  state = confirmItem(state, 'pl1', 's1').state;
  const restored = restorePlaylists(JSON.parse(JSON.stringify(serializePlaylists(state))));
  assert.deepEqual(restored, state);
});
test('ripristino: la versione 1 si legge ancora, la 3 no; dati incoerenti vengono corretti', () => {
  const v1 = { v: 1, playlists: [{ id: 'p', name: 'Vecchia', items: [{ id: V(1), title: 't', channel: 'c' }] }] };
  assert.equal(restorePlaylists(v1).playlists[0].items.length, 1);
  assert.equal(restorePlaylists({ ...v1, v: 3 }).playlists.length, 0);
  assert.equal(restorePlaylists({ ...v1, v: 0 }).playlists.length, 0);
  const odd = { v: 2, playlists: [{ id: 'p', name: 'X', source: 'spotify', ignored: { local: -5, episodes: 'x' }, items: [
    { id: V(1), title: 'Senza meta di stato', channel: '', spotify: { uid: 'a', state: 'da-abbinare' } },
    { id: null, title: 'Matched senza id', channel: '', spotify: { uid: 'b', state: 'abbinato' } },
    { id: V(2), title: 'Stato falso', channel: '', spotify: { uid: 'a', state: 'boh', alternatives: 'no' } },
    { id: null, title: '', channel: '', spotify: { uid: 'c' } },
    { id: null, title: 'Meta non oggetto', spotify: 'x' },
  ] }] };
  const [one] = restorePlaylists(odd).playlists;
  assert.deepEqual(one.ignored, { local: 0, episodes: 0 });
  assert.deepEqual(one.items.map((i) => [i.id, i.spotify.state]), [[V(1), 'abbinato'], [null, 'da-abbinare'], [V(2), 'abbinato']]);
  assert.equal(new Set(one.items.map((i) => i.spotify.uid)).size, 3);
});
test('ripristino: campi sconosciuti, __proto__ e testi lunghi non entrano', () => {
  const evil = JSON.parse('{"v":2,"playlists":[{"id":"p","name":"E","__proto__":{"x":1},"items":[{"id":null,"title":"T","channel":"A","extra":1,"spotify":{"uid":"a","album":"B","state":"da-abbinare","searched":true,"query":"q","hack":1,"__proto__":{"polluted":1},"alternatives":[{"id":"aaaaaaaaaaa","title":"t","channel":"c","live":true,"z":1},{"id":"<script>","title":"x"}]}}]}]}');
  const [p] = restorePlaylists(evil).playlists;
  assert.equal({}.polluted, undefined);
  assert.deepEqual(Object.keys(p.items[0]).sort(), ['channel', 'id', 'spotify', 'title']);
  assert.deepEqual(Object.keys(p.items[0].spotify).sort(), ['album', 'alternatives', 'query', 'searched', 'state', 'uid', 'videoChannel', 'videoTitle']);
  assert.equal(p.items[0].spotify.alternatives.length, 1);
  assert.deepEqual(Object.keys(p.items[0].spotify.alternatives[0]).sort(), ['channel', 'id', 'live', 'title']);
  const long = restorePlaylists({ v: 2, playlists: [{ id: 'p', name: 'L', items: [{ id: null, title: 'x'.repeat(999), channel: 'y'.repeat(999), spotify: { uid: 'a', album: 'z'.repeat(999), query: 'q'.repeat(999) } }] }] }).playlists[0].items[0];
  assert.deepEqual([long.title.length, long.channel.length, long.spotify.album.length, long.spotify.query.length], [200, 100, 100, 100]);
});
test('store: update salva, annulla se lo spazio è esaurito e non perde nulla; append ha Annulla', () => {
  let full = false;
  const store = createPlaylistStore({ read: () => null, write: () => (full ? 'full' : 'ok') }, () => 'pl1');
  const plan = planSpotifyImport(createPlaylists(), combineSpotifyFiles([{ name: 'f', result: parseSpotifyFile(JSON.stringify(sp(['A', 'B'])) ) }]), { makeId: () => 'pl1' });
  const added = store.append(plan.playlists);
  assert.equal(added.ok, true);
  const ok = store.update((state) => confirmItem(state, 'pl1', 's1'));
  assert.equal(ok.ok, true);
  full = true;
  const before = store.get();
  assert.deepEqual(store.update((state) => useVideoLink(state, 'pl1', 's1', 'dQw4w9WgXcQ')), { ok: false, reason: 'storage-full' });
  assert.equal(store.get(), before);
  assert.equal(store.append(plan.playlists.map((p) => ({ ...p, id: 'x2', name: 'Altra' }))).reason, 'storage-full');
  assert.equal(store.get(), before);
  full = false;
  const second = store.append(plan.playlists.map((p) => ({ ...p, id: 'x3', name: 'Altra' })));
  assert.equal(store.get().playlists.length, 2);
  assert.equal(second.undo(), true);
  assert.equal(store.get().playlists.length, 1);
});
test('store: update con un esito non valido restituisce il motivo', () => {
  const store = createPlaylistStore({ read: () => null, write: () => 'ok' }, () => 'pl1');
  assert.deepEqual(store.update((state) => confirmItem(state, 'no', 'x')), { ok: false, reason: 'not-found' });
});
