import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_IMPORT_BYTES, MAX_IMPORTED_PLAYLIST_ITEMS, MAX_PLAYLISTS, MAX_SPOTIFY_ITEMS_PER_PLAYLIST, MAX_SPOTIFY_PLAYLISTS_PER_FILE, MAX_SPOTIFY_TEXT } from '../js/config.js';
import { parseImport, serializeExport } from '../js/playlist-io.js';
import { appendPlaylists, createPlaylists, restorePlaylists, serializePlaylists } from '../js/playlists.js';
import { combineSpotifyFiles, looksLikeSpotifyData, parseSpotifyFile, planSpotifyImport } from '../js/spotify-import.js';

const track = (name, artist = 'Artista', album = 'Album', uri = 'spotify:track:abc') => ({ track: { trackName: name, artistName: artist, albumName: album, trackUri: uri }, episode: null, localTrack: null, addedDate: '2023-01-01' });
const playlist = (name, items) => ({ name, lastModifiedDate: '2024-01-01', items });
const file = (playlists) => JSON.stringify({ playlists });
const ok = (text, options) => {
  const result = parseSpotifyFile(text, options);
  assert.equal(result.ok, true, JSON.stringify(result));
  return result;
};

/* ---------- formato base ---------- */
test('formato documentato: playlist, brani, titolo/artista/album', () => {
  const result = ok(file([playlist('Rock', [track('Song A', 'Band', 'LP'), track('Song B', 'Altra band', 'EP')])]));
  assert.deepEqual(result.playlists, [
    {
      name: 'Rock',
      tracks: [
        { title: 'Song A', artist: 'Band', album: 'LP' },
        { title: 'Song B', artist: 'Altra band', album: 'EP' },
      ],
      tracksOverLimit: 0,
      ignoredLocal: 0,
      ignoredEpisodes: 0,
      discardedItems: 0,
    },
  ]);
  assert.deepEqual(result.stats, { playlists: 1, empty: 0, tracks: 2, ignoredLocal: 0, ignoredEpisodes: 0, discardedItems: 0, discardedPlaylists: 0 });
});
test('più playlist nello stesso file, ordine conservato', () => {
  const result = ok(file([playlist('Uno', [track('a')]), playlist('Due', [track('b'), track('c')])]));
  assert.deepEqual(result.playlists.map((p) => [p.name, p.tracks.length]), [['Uno', 1], ['Due', 2]]);
});
test('BOM iniziale accettato', () => {
  assert.equal(ok(`\uFEFF${file([playlist('P', [track('a')])])}`).stats.tracks, 1);
});
test('trackUri non viene conservato né usato', () => {
  const result = ok(file([playlist('P', [track('a', 'b', 'c', 'javascript:alert(1)')])]));
  assert.deepEqual(Object.keys(result.playlists[0].tracks[0]), ['title', 'artist', 'album']);
});

/* ---------- varianti ---------- */
test('variante: elenco di playlist senza contenitore', () => {
  const result = ok(JSON.stringify([playlist('A', [track('x')]), playlist('B', [track('y')])]));
  assert.equal(result.stats.playlists, 2);
});
test('variante: una sola playlist (name e items al primo livello)', () => {
  const result = ok(JSON.stringify(playlist('Sola', [track('x')])));
  assert.deepEqual(result.playlists.map((p) => p.name), ['Sola']);
});
test('variante: brani con trackName/artistName al primo livello dell’elemento', () => {
  const result = ok(file([playlist('P', [{ trackName: 'Flat', artistName: 'Art', albumName: 'Alb', addedDate: 'x' }, { track: null, trackName: 'Flat2', artistName: 'A2' }])]));
  assert.deepEqual(result.playlists[0].tracks, [
    { title: 'Flat', artist: 'Art', album: 'Alb' },
    { title: 'Flat2', artist: 'A2', album: '' },
  ]);
});
test('non si indovina oltre: altri nomi di campo non vengono letti', () => {
  const result = ok(file([playlist('P', [{ track: { name: 'X', artist: 'Y' } }, { title: 'T', artist: 'A' }, { track: { master_metadata_track_name: 'Z' } }])]));
  assert.equal(result.stats.tracks, 0);
  assert.equal(result.stats.discardedItems, 3);
});
test('playlist senza nome: Playlist N (posizione nel file)', () => {
  const result = ok(file([playlist('Prima', [track('a')]), { items: [track('b')] }, { name: '   ', items: [track('c')] }, { name: 42, items: [track('d')] }]));
  assert.deepEqual(result.playlists.map((p) => p.name), ['Prima', 'Playlist 2', 'Playlist 3', 'Playlist 4']);
});

/* ---------- campi mancanti e tipi errati ---------- */
test('artista e album mancanti o di tipo errato: stringa vuota; titolo obbligatorio', () => {
  const result = ok(file([playlist('P', [{ track: { trackName: 'Solo titolo' } }, { track: { trackName: 'T', artistName: 5, albumName: { a: 1 } } }, { track: { trackName: '' } }, { track: { trackName: 7 } }, { track: { artistName: 'Nessun titolo' } }])]));
  assert.deepEqual(result.playlists[0].tracks, [
    { title: 'Solo titolo', artist: '', album: '' },
    { title: 'T', artist: '', album: '' },
  ]);
  assert.equal(result.stats.discardedItems, 3);
});
test('elementi non oggetto o vuoti si scartano e si contano', () => {
  const result = ok(file([playlist('P', [null, 5, 'x', [], {}, { track: 'no' }, { track: [] }, track('ok')])]));
  assert.equal(result.stats.tracks, 1);
  assert.equal(result.stats.discardedItems, 7);
});
test('items non è un array: la voce non è una playlist', () => {
  const result = ok(file([playlist('Buona', [track('a')]), { name: 'Rotta', items: 'x' }, { name: 'Rotta2', items: { 0: track('b') } }, null, 5, 'x']));
  assert.deepEqual(result.playlists.map((p) => p.name), ['Buona']);
  assert.equal(result.stats.discardedPlaylists, 5);
});
test('playlists non è un array o JSON di altra forma: non è un file di Spotify', () => {
  for (const bad of ['{}', '[]', '5', '"x"', 'null', 'true', '{"playlists":{}}', '{"playlists":5}', '{"playlists":[1,2,3]}', '{"playlists":[{"name":"x"}]}', '[1,2]', '[{"name":"x"}]', '{"items":"no"}']) {
    assert.deepEqual(parseSpotifyFile(bad), { ok: false, reason: 'not-spotify' }, bad);
  }
});
test('playlists vuoto: forma riconosciuta, nessuna playlist', () => {
  const result = ok('{"playlists":[]}');
  assert.deepEqual(result.stats, { playlists: 0, empty: 0, tracks: 0, ignoredLocal: 0, ignoredEpisodes: 0, discardedItems: 0, discardedPlaylists: 0 });
});

/* ---------- episodi e brani locali ---------- */
test('episodi e brani locali si ignorano e si contano', () => {
  const items = [
    track('Vero'),
    { track: null, episode: { episodeName: 'Puntata', showName: 'Show' }, localTrack: null },
    { track: null, episode: null, localTrack: { uri: 'spotify:local:::x:1', trackName: 'File mio', artistName: 'Io' } },
    { track: { trackName: 'Locale', artistName: 'Io', trackUri: 'spotify:local:a:b:c:1' } },
    { episode: { name: 'e2' } },
  ];
  const result = ok(file([playlist('Misto', items)]));
  assert.deepEqual(result.playlists[0].tracks, [{ title: 'Vero', artist: 'Artista', album: 'Album' }]);
  assert.equal(result.playlists[0].ignoredLocal, 2);
  assert.equal(result.playlists[0].ignoredEpisodes, 2);
  assert.equal(result.stats.discardedItems, 0);
});
test('un brano valido vince su un episodio nello stesso elemento', () => {
  const result = ok(file([playlist('P', [{ track: { trackName: 'T' }, episode: { name: 'E' } }])]));
  assert.equal(result.stats.tracks, 1);
  assert.equal(result.stats.ignoredEpisodes, 0);
});
test('episodio con track non valido: conta come episodio', () => {
  const result = ok(file([playlist('P', [{ track: { trackName: '' }, episode: { name: 'E' } }])]));
  assert.equal(result.stats.ignoredEpisodes, 1);
});

/* ---------- playlist vuote e duplicati ---------- */
test('playlist vuote o con soli episodi/locali: restano nel file letto, contate come vuote', () => {
  const result = ok(file([playlist('Vuota', []), playlist('Solo episodi', [{ episode: { name: 'e' } }]), playlist('Piena', [track('a')])]));
  assert.equal(result.stats.empty, 2);
  const combined = combineSpotifyFiles([{ name: 'f.json', result }]);
  assert.deepEqual(combined.playlists.map((p) => p.name), ['Piena']);
  assert.equal(combined.stats.empty, 2);
});
test('brani ripetuti: importati entrambi', () => {
  const result = ok(file([playlist('P', [track('Uguale'), track('Uguale')])]));
  assert.equal(result.playlists[0].tracks.length, 2);
  const plan = planSpotifyImport(createPlaylists(), combineSpotifyFiles([{ name: 'f', result }]), { makeId: () => 'p1' });
  assert.equal(plan.playlists[0].items.length, 2);
  assert.notEqual(plan.playlists[0].items[0].spotify.uid, plan.playlists[0].items[1].spotify.uid);
});

/* ---------- testi: normalizzazione e troncamento ---------- */
test('testi normalizzati: invisibili e controlli tolti, spazi compressi, NFC', () => {
  const result = ok(file([playlist('  Nome\u200B\n  strano\u202E ', [track('  Ti\u200Btolo\t\u0007  lungo ', 'Cafe\u0301', 'A\u00AD B')])]));
  assert.equal(result.playlists[0].name, 'Nome strano');
  assert.deepEqual(result.playlists[0].tracks[0], { title: 'Titolo lungo', artist: 'Café', album: 'A B' });
});
test('testi troncati ai limiti, senza spezzare coppie surrogate', () => {
  const long = (n) => 'x'.repeat(n);
  const result = ok(file([playlist(long(500), [track(long(900), long(900), long(900))])]));
  assert.equal(result.playlists[0].name.length, MAX_SPOTIFY_TEXT.name);
  assert.equal(result.playlists[0].tracks[0].title.length, MAX_SPOTIFY_TEXT.title);
  assert.equal(result.playlists[0].tracks[0].artist.length, MAX_SPOTIFY_TEXT.artist);
  assert.equal(result.playlists[0].tracks[0].album.length, MAX_SPOTIFY_TEXT.album);
  const emoji = '😀'.repeat(300);
  const cut = ok(file([playlist('P', [track(emoji)])])).playlists[0].tracks[0].title;
  assert.ok(cut.length <= MAX_SPOTIFY_TEXT.title);
  assert.ok(!/[\ud800-\udbff]$/.test(cut));
});
test('HTML e script restano testo semplice (nessuna interpretazione)', () => {
  const result = ok(file([playlist('<img src=x onerror=alert(1)>', [track('<script>alert(1)</script>', '&amp;', '"><b>')])]));
  assert.equal(result.playlists[0].name, '<img src=x onerror=alert(1)>');
  assert.equal(result.playlists[0].tracks[0].title, '<script>alert(1)</script>');
  assert.equal(result.playlists[0].tracks[0].artist, '&amp;');
});

/* ---------- sicurezza ---------- */
test('prototype pollution: __proto__, constructor, prototype non hanno effetto', () => {
  const text = '{"__proto__":{"polluted":true},"playlists":[{"__proto__":{"polluted":true},"name":"P","items":[{"__proto__":{"polluted":true},"track":{"__proto__":{"trackName":"Ereditato"},"trackName":"Vero","constructor":{"prototype":{"polluted":true}}}}]}]}';
  const result = ok(text);
  assert.equal({}.polluted, undefined);
  assert.equal(Object.prototype.polluted, undefined);
  assert.deepEqual(result.playlists[0].tracks, [{ title: 'Vero', artist: '', album: '' }]);
  assert.equal(Object.getPrototypeOf(result.playlists[0].tracks[0]), Object.prototype);
});
test('proprietà ereditate non si leggono: un brano senza trackName proprio non è valido', () => {
  const text = '{"playlists":[{"name":"P","items":[{"track":{"__proto__":{"trackName":"Ereditato"}}}]}]}';
  const result = ok(text);
  assert.equal(result.stats.tracks, 0);
  assert.equal(result.stats.discardedItems, 1);
});
test('nome playlist "__proto__" o "constructor" è solo un nome', () => {
  const result = ok(file([playlist('__proto__', [track('a')]), playlist('constructor', [track('b')])]));
  assert.deepEqual(result.playlists.map((p) => p.name), ['__proto__', 'constructor']);
  const plan = planSpotifyImport(createPlaylists(), combineSpotifyFiles([{ name: 'f', result }]));
  assert.deepEqual(plan.playlists.map((p) => p.name), ['__proto__', 'constructor']);
});
test('l’oggetto restituito contiene solo i campi previsti (niente campi sconosciuti del file)', () => {
  const text = JSON.stringify({ playlists: [{ name: 'P', secret: 'x', items: [{ track: { trackName: 'T', artistName: 'A', albumName: 'B', extra: 'no' }, extra: 'no' }] }], apiKey: 'AIza-secret' });
  const result = ok(text);
  assert.ok(!JSON.stringify(result).includes('secret'));
  assert.ok(!JSON.stringify(result).includes('extra'));
});

/* ---------- limiti ---------- */
test('file troppo grande: rifiutato prima di leggerlo (byte, non caratteri)', () => {
  assert.deepEqual(parseSpotifyFile(' '.repeat(MAX_IMPORT_BYTES + 1)), { ok: false, reason: 'too-large' });
  assert.deepEqual(parseSpotifyFile('è'.repeat(MAX_IMPORT_BYTES / 2 + 1)), { ok: false, reason: 'too-large' });
  assert.deepEqual(parseSpotifyFile('{}', { maxBytes: 1 }), { ok: false, reason: 'too-large' });
  assert.equal(parseSpotifyFile(file([playlist('P', [track('a')])]), { maxBytes: 10000 }).ok, true);
});
test('limite alzato rispetto al backup precedente (almeno 5 MB)', () => {
  assert.ok(MAX_IMPORT_BYTES >= 5 * 1024 * 1024);
});
test('tetto di playlist per file e di brani per playlist', () => {
  const many = Array.from({ length: MAX_SPOTIFY_PLAYLISTS_PER_FILE + 5 }, (_, i) => playlist(`P${i}`, [track('a')]));
  const result = ok(file(many));
  assert.equal(result.playlists.length, MAX_SPOTIFY_PLAYLISTS_PER_FILE);
  assert.equal(result.stats.discardedPlaylists, 5);
  const items = Array.from({ length: MAX_SPOTIFY_ITEMS_PER_PLAYLIST + 7 }, (_, i) => track(`t${i}`));
  const big = ok(file([playlist('Grande', items)]), { maxBytes: 50 * MAX_IMPORT_BYTES });
  // S-SP-01: in memoria restano solo i brani importabili; gli altri letti si contano, quelli oltre il tetto di lettura si scartano.
  assert.equal(big.playlists[0].tracks.length, MAX_IMPORTED_PLAYLIST_ITEMS);
  assert.equal(big.playlists[0].tracksOverLimit, MAX_SPOTIFY_ITEMS_PER_PLAYLIST - MAX_IMPORTED_PLAYLIST_ITEMS);
  assert.equal(big.stats.discardedItems, 7);
});
test('S-SP-01: i brani contati oltre il limite finiscono nel riepilogo overLimit del piano', () => {
  const items = Array.from({ length: MAX_IMPORTED_PLAYLIST_ITEMS + 30 }, (_, i) => track(`t${i}`));
  const combined = combineSpotifyFiles([{ name: 'a.json', result: ok(file([playlist('Lunga', items)])) }]);
  const plan = planSpotifyImport({ playlists: [] }, combined, { makeId: (() => { let n = 0; return () => `x${(n += 1)}`; })() });
  assert.equal(plan.playlists[0].items.length, MAX_IMPORTED_PLAYLIST_ITEMS);
  assert.deepEqual(plan.overLimit, [{ name: 'Lunga', dropped: 30 }]);
});
test('S-SP-01: più file non accumulano oltre MAX_PLAYLISTS playlist; le altre contano come overflow', () => {
  const entries = Array.from({ length: 3 }, (_, f) => ({
    name: `f${f}.json`,
    result: ok(file(Array.from({ length: 30 }, (_, i) => playlist(`F${f}P${i}`, [track('a')])))),
  }));
  const combined = combineSpotifyFiles(entries);
  assert.equal(combined.playlists.length, MAX_PLAYLISTS);
  assert.equal(combined.extraPlaylists, 90 - MAX_PLAYLISTS);
  const plan = planSpotifyImport({ playlists: [] }, combined, { makeId: (() => { let n = 0; return () => `y${(n += 1)}`; })() });
  assert.equal(plan.added, MAX_PLAYLISTS);
  assert.equal(plan.overflow, 90 - MAX_PLAYLISTS);
});

/* ---------- JSON malformato ---------- */
test('JSON malformato o non testo', () => {
  for (const bad of ['', '{', 'nope', '{"playlists":', '[1,', '\u0000', null, undefined, 5, {}, []]) {
    assert.deepEqual(parseSpotifyFile(bad), { ok: false, reason: 'not-json' }, String(bad));
  }
});

/* ---------- backup di myMPlayer nel campo sbagliato, e viceversa ---------- */
const backup = JSON.stringify({ app: 'myMPlayer', version: 2, exportedAt: '2025-01-01T00:00:00.000Z', playlists: [{ id: 'p1', name: 'X', items: [{ id: 'aaaaaaaaaaa', title: 't', channel: 'c', kind: 'video' }] }] });
test('backup di myMPlayer nel campo Spotify: riconosciuto e rifiutato', () => {
  assert.deepEqual(parseSpotifyFile(backup), { ok: false, reason: 'app-backup' });
  assert.deepEqual(parseSpotifyFile(JSON.stringify({ app: 'myMPlayer' })), { ok: false, reason: 'app-backup' });
});
test('file di Spotify nel campo del backup: riconosciuto e rifiutato con un motivo dedicato', () => {
  assert.deepEqual(parseImport(file([playlist('P', [track('a')])])), { ok: false, reason: 'spotify-file' });
  assert.deepEqual(parseImport(JSON.stringify([playlist('P', [track('a')])])), { ok: false, reason: 'spotify-file' });
  assert.deepEqual(parseImport(JSON.stringify(playlist('P', [{ trackName: 'x' }]))), { ok: false, reason: 'spotify-file' });
});
test('un backup dell’app non è mai scambiato per un file di Spotify', () => {
  assert.equal(looksLikeSpotifyData(JSON.parse(backup)), false);
  assert.equal(parseImport(backup).ok, true);
  assert.equal(looksLikeSpotifyData({ playlists: [] }), false);
  assert.equal(looksLikeSpotifyData(null), false);
});

/* ---------- più file ---------- */
test('più file: somma, ignorati contati, file scartati con il motivo', () => {
  const a = parseSpotifyFile(file([playlist('Uno', [track('a'), { episode: { name: 'e' } }])]));
  const b = parseSpotifyFile(file([playlist('Due', [track('b'), { localTrack: { uri: 'x' } }, { localTrack: { uri: 'y' } }]), playlist('Vuota', [])]));
  const c = parseSpotifyFile('rotto');
  const d = parseSpotifyFile(backup);
  const combined = combineSpotifyFiles([{ name: 'Playlist1.json', result: a }, { name: 'Playlist2.json', result: b }, { name: 'Playlist3.json', result: c }, { name: 'backup.json', result: d }]);
  assert.deepEqual(combined.stats, { files: 2, playlists: 2, empty: 1, tracks: 2, ignoredLocal: 2, ignoredEpisodes: 1, discardedItems: 0 });
  assert.deepEqual(combined.rejected, [{ name: 'Playlist3.json', reason: 'not-json' }, { name: 'backup.json', reason: 'app-backup' }]);
});

/* ---------- piano di importazione ---------- */
const combinedOf = (...lists) => combineSpotifyFiles(lists.map((list, i) => ({ name: `f${i}`, result: ok(file(list)) })));
let n = 0;
const makeId = () => `n${(n += 1)}`;
test('piano: una playlist per ogni playlist di Spotify, brani da abbinare', () => {
  const plan = planSpotifyImport(createPlaylists(), combinedOf([playlist('Rock', [track('A', 'Art', 'Alb'), track('B')])]), { makeId });
  assert.equal(plan.added, 1);
  assert.equal(plan.items, 2);
  const [created] = plan.playlists;
  assert.equal(created.source, 'spotify');
  assert.deepEqual(created.ignored, { local: 0, episodes: 0 });
  assert.deepEqual(created.items[0], {
    id: null,
    title: 'A',
    channel: 'Art',
    spotify: { uid: 's1', album: 'Alb', state: 'da-abbinare', searched: false, query: '', videoTitle: '', videoChannel: '', alternatives: [] },
  });
  assert.equal(created.items[1].spotify.uid, 's2');
});
test('piano: nomi uguali a playlist presenti o ripetuti diventano "Nome (2)"', () => {
  const existing = appendPlaylists(createPlaylists(), [{ id: 'e1', name: 'Rock', items: [] }]).state;
  const plan = planSpotifyImport(existing, combinedOf([playlist('rock', [track('a')]), playlist('Rock', [track('b')]), playlist('Jazz', [track('c')])]), { makeId });
  assert.deepEqual(plan.playlists.map((p) => p.name), ['rock (2)', 'Rock (3)', 'Jazz']);
  assert.equal(plan.renamed, 2);
});
test('piano: nomi lunghi troncati a 60 e il suffisso resta nel limite', () => {
  const plan = planSpotifyImport(createPlaylists(), combinedOf([playlist('n'.repeat(100), [track('a')]), playlist('n'.repeat(100), [track('b')])]), { makeId });
  assert.ok(plan.playlists.every((p) => p.name.length <= 60));
  assert.notEqual(plan.playlists[0].name, plan.playlists[1].name);
});
test('piano: oltre 500 brani per playlist, il resto si conta in overLimit', () => {
  const items = Array.from({ length: MAX_IMPORTED_PLAYLIST_ITEMS + 31 }, (_, i) => track(`t${i}`));
  const plan = planSpotifyImport(createPlaylists(), combinedOf([playlist('Grande', items)]), { makeId });
  assert.equal(plan.playlists[0].items.length, MAX_IMPORTED_PLAYLIST_ITEMS);
  assert.deepEqual(plan.overLimit, [{ name: 'Grande', dropped: 31 }]);
  assert.equal(MAX_IMPORTED_PLAYLIST_ITEMS, 500);
});
test('piano: oltre 50 playlist in tutto, le altre non entrano', () => {
  const lists = Array.from({ length: MAX_PLAYLISTS + 3 }, (_, i) => playlist(`P${i}`, [track('a')]));
  const plan = planSpotifyImport(createPlaylists(), combinedOf(lists), { makeId });
  assert.equal(plan.added, MAX_PLAYLISTS);
  assert.equal(plan.overflow, 3);
});
test('piano: gli id sono nuovi, conformi e unici', () => {
  const plan = planSpotifyImport(createPlaylists(), combinedOf([playlist('a', [track('x')]), playlist('b', [track('y')])]));
  assert.equal(new Set(plan.playlists.map((p) => p.id)).size, 2);
  assert.ok(plan.playlists.every((p) => /^[\w-]{1,40}$/.test(p.id)));
});
test('piano: ignorati per playlist conservati', () => {
  const plan = planSpotifyImport(createPlaylists(), combinedOf([playlist('P', [track('a'), { episode: { name: 'e' } }, { localTrack: { uri: 'u' } }, { localTrack: { uri: 'v' } }])]), { makeId });
  assert.deepEqual(plan.playlists[0].ignored, { local: 2, episodes: 1 });
});

/* ---------- unione nello stato, salvataggio e backup ---------- */
test('append: la playlist importata arriva fino a 500 brani senza video e sopravvive a salvataggio e ripristino', () => {
  const items = Array.from({ length: 500 }, (_, i) => track(`t${i}`));
  const plan = planSpotifyImport(createPlaylists(), combinedOf([playlist('Grande', items)]), { makeId });
  const { state, added } = appendPlaylists(createPlaylists(), plan.playlists);
  assert.equal(added, 1);
  assert.equal(state.playlists[0].items.length, 500);
  assert.equal(state.playlists[0].source, 'spotify');
  const restored = restorePlaylists(JSON.parse(JSON.stringify(serializePlaylists(state))));
  assert.deepEqual(restored.playlists[0].items.map((i) => [i.id, i.title, i.spotify.uid]), state.playlists[0].items.map((i) => [i.id, i.title, i.spotify.uid]));
  assert.equal(restored.playlists[0].items.length, 500);
});
test('backup dell’app: i brani non abbinati si esportano e si reimportano', () => {
  const plan = planSpotifyImport(createPlaylists(), combinedOf([playlist('P', [track('Uno', 'Art', 'Alb'), track('Due')])]), { makeId });
  const { state } = appendPlaylists(createPlaylists(), plan.playlists);
  const text = serializeExport(state.playlists, new Date(2025, 0, 1));
  assert.equal(JSON.parse(text).version, 2);
  const parsed = parseImport(text);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.stats.items, 2);
  assert.equal(parsed.playlists[0].source, 'spotify');
  assert.deepEqual(parsed.playlists[0].items[0].spotify, state.playlists[0].items[0].spotify);
  assert.equal(parsed.playlists[0].items[0].id, null);
});
