import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_IMPORT_BYTES, MAX_PLAYLISTS, MAX_PLAYLIST_ITEMS, MAX_PLAYLIST_NAME_LENGTH, MAX_TITLE_LENGTH } from '../js/config.js';
import { buildExport, dateStamp, exportFileName, parseImport, planImport, serializeExport } from '../js/playlist-io.js';
import { createPlaylist, createPlaylists } from '../js/playlists.js';
import { importErrorMessage, importPreviewMessage, importResultMessage } from '../js/ui/messages.js';
const A = 'aaaaaaaaaaa';
const B = 'bbbbbbbbbbb';
const C = 'ccccccccccc';
const manyIds = (n) => Array.from({ length: n }, (_, i) => `v${String(i).padStart(10, '0')}`);
const file = (playlists, patch = {}) => JSON.stringify({ app: 'myMPlayer', version: 1, exportedAt: '2025-03-10T10:00:00.000Z', playlists, ...patch });
const pl = (name, ids = [A], extra = {}) => ({ id: 'p1', name, items: ids.map((id) => ({ id, title: `t-${id}`, channel: 'ch', kind: 'video' })), ...extra });
let counter = 0;
const makeId = () => `n${(counter += 1)}`;
const NOW = new Date(2025, 2, 9, 23, 30, 0);
/* ---------- esportazione ---------- */
test('nome file: data locale e nome della playlist', () => {
  assert.equal(dateStamp(new Date(2025, 0, 5)), '2025-01-05');
  assert.equal(exportFileName(NOW), 'myMPlayer-playlist-2025-03-09.json');
  assert.equal(exportFileName(NOW, 'È già “Rock” & Roll / Blues!'), 'myMPlayer-playlist-e-gia-rock-roll-blues-2025-03-09.json');
  assert.equal(exportFileName(NOW, '日本語'), 'myMPlayer-playlist-2025-03-09.json');
  assert.equal(exportFileName(NOW, '../../x'), 'myMPlayer-playlist-x-2025-03-09.json');
  assert.ok(!exportFileName(NOW, 'a'.repeat(200)).includes('a'.repeat(31)));
});
test('export: solo i campi previsti, nessuna chiave API né dati dell\'app', () => {
  const { state } = createPlaylist(createPlaylists(), 'Jazz', [{ id: A, title: 'T', channel: 'C', unplayable: true, secret: 'x' }], () => 'p1');
  const data = buildExport(state.playlists, NOW);
  assert.deepEqual(Object.keys(data), ['app', 'version', 'exportedAt', 'playlists']);
  assert.equal(data.app, 'myMPlayer');
  assert.equal(data.version, 2);
  assert.equal(data.exportedAt, NOW.toISOString());
  assert.deepEqual(data.playlists, [{ id: 'p1', name: 'Jazz', items: [{ id: A, title: 'T', channel: 'C', kind: 'video' }] }]);
  const text = serializeExport(state.playlists, NOW);
  for (const word of ['apiKey', 'quota', 'cache', 'unplayable', 'secret']) assert.ok(!text.includes(word), word);
});
test('roundtrip esporta -> importa', () => {
  let state = createPlaylists();
  state = createPlaylist(state, 'Jazz', [A, B, C].map((id) => ({ id, title: `Titolo ${id} “è”`, channel: 'Canale' })), makeId).state;
  state = createPlaylist(state, 'Vuota', [], makeId).state;
  const result = parseImport(serializeExport(state.playlists, NOW));
  assert.equal(result.ok, true);
  assert.deepEqual(result.playlists, state.playlists.map(({ name, items }) => ({ name, items })));
  assert.deepEqual(result.stats, { playlists: 2, items: 3, discardedPlaylists: 0, discardedItems: 0 });
});
test('roundtrip: nome al limite di lunghezza e titolo al limite', () => {
  const name = 'n'.repeat(MAX_PLAYLIST_NAME_LENGTH);
  const title = 't'.repeat(MAX_TITLE_LENGTH);
  const { state } = createPlaylist(createPlaylists(), name, [{ id: A, title, channel: title }], makeId);
  const result = parseImport(serializeExport(state.playlists, NOW));
  assert.equal(result.playlists[0].name, name);
  assert.equal(result.playlists[0].items[0].title, title);
});
/* ---------- importazione: contenitore ---------- */
test('import: JSON malformato o non testo', () => {
  for (const bad of ['', '{', 'not json', '{"app":', '[1,', null, undefined, 42, {}]) {
    assert.deepEqual(parseImport(bad), { ok: false, reason: 'not-json' }, String(bad));
  }
});
test('import: JSON valido ma non è un export di myMPlayer', () => {
  const bad = ['null', '5', '"x"', '[]', '{}', '{"playlists":[]}', file([], { app: 'altro' }), file([], { app: undefined }), file([], { version: 'uno' }), file([], { version: 0 }), file([], { version: 1.5 }), file([], { version: undefined }), file('no'), file(null), JSON.stringify({ app: 'myMPlayer', version: 1 })];
  for (const text of bad) assert.deepEqual(parseImport(text), { ok: false, reason: 'not-export' }, text);
});
test('import: versione più recente', () => {
  assert.deepEqual(parseImport(file([pl('x')], { version: 3 })), { ok: false, reason: 'newer-version' });
  assert.equal(parseImport(file([pl('x')], { version: 1 })).ok, true);
  assert.equal(parseImport(file([pl('x')], { version: 2 })).ok, true);
});
test('import: file troppo grande, misurato in byte', () => {
  const big = file([pl('x')], { padding: 'y'.repeat(MAX_IMPORT_BYTES) });
  assert.deepEqual(parseImport(big), { ok: false, reason: 'too-large' });
  const justOver = `${' '.repeat(MAX_IMPORT_BYTES + 1)}`;
  assert.equal(parseImport(justOver).reason, 'too-large');
  // 2 byte per carattere: la lunghezza in caratteri è sotto il limite, quella in byte no.
  const wide = file([pl('x')], { padding: 'è'.repeat(MAX_IMPORT_BYTES / 2) });
  assert.ok(wide.length < MAX_IMPORT_BYTES);
  assert.equal(parseImport(wide).reason, 'too-large');
  assert.equal(parseImport(file([pl('x')]), { maxBytes: 10 }).reason, 'too-large');
  assert.equal(parseImport(file([pl('x')]), { maxBytes: 100000 }).ok, true);
});
test('import: BOM iniziale tollerato', () => {
  assert.equal(parseImport(`\uFEFF${file([pl('x')])}`).ok, true);
});
test('import: nessuna playlist valida', () => {
  assert.deepEqual(parseImport(file([])), { ok: false, reason: 'nothing-valid' });
  assert.deepEqual(parseImport(file([null, 5, { name: 'x' }, { items: [] }])), { ok: false, reason: 'nothing-valid' });
});
/* ---------- importazione: contenuto ---------- */
test('import: tipi errati per playlist e brani', () => {
  const result = parseImport(
    file([
      pl('Ok', [A]),
      null,
      'stringa',
      [],
      { id: 'p', name: 12, items: [] },
      { id: 'p', name: 'senza brani' },
      { id: 'p', name: 'brani non array', items: { 0: 1 } },
      { id: 'p', name: '   ', items: [] },
    ]),
  );
  assert.equal(result.ok, true);
  assert.deepEqual(result.playlists.map((p) => p.name), ['Ok']);
  assert.equal(result.stats.discardedPlaylists, 7);
});
test('import: id video non validi o non stringhe, titoli e canali di tipo errato', () => {
  const items = [
    { id: A, title: 'ok', channel: 'c' },
    { id: 'corto', title: 't' },
    { id: 'aaaaaaaaaaaa', title: 't' },
    { id: 'aaaaaaaaaa!', title: 't' },
    { id: 'aaaaaaaaaa ', title: 't' },
    { id: '<script>ab', title: 't' },
    { id: 12345678901, title: 't' },
    { id: null, title: 't' },
    { title: 't' },
    { id: B, title: 5 },
    { id: B, title: null },
    { id: B },
    { id: B, title: 't', channel: 5 },
    { id: B, title: 't', channel: { a: 1 } },
    null,
    7,
    'aaaaaaaaaaa',
    [A],
    { id: C, title: 'solo titolo' },
  ];
  const result = parseImport(file([{ id: 'p', name: 'P', items }]));
  assert.deepEqual(result.playlists[0].items.map((i) => i.id), [A, C]);
  assert.deepEqual(result.playlists[0].items[1], { id: C, title: 'solo titolo', channel: '' });
  assert.equal(result.stats.discardedItems, items.length - 2);
});
test('import: brani ripetuti nella stessa playlist si scartano', () => {
  const result = parseImport(file([pl('P', [A, B, A, A, C])]));
  assert.deepEqual(result.playlists[0].items.map((i) => i.id), [A, B, C]);
  assert.equal(result.stats.discardedItems, 2);
});
test('import: campi sconosciuti ignorati, nessun campo extra copiato', () => {
  const text = file([{ id: 'p1', name: 'P', color: 'red', items: [{ id: A, title: 't', channel: 'c', kind: 'video', url: 'https://evil.example', html: '<img onerror=x>' }], __extra: 1 }], { apiKey: 'AIza-secret', cache: {} });
  const result = parseImport(text);
  assert.deepEqual(Object.keys(result.playlists[0]).sort(), ['items', 'name']);
  assert.deepEqual(Object.keys(result.playlists[0].items[0]).sort(), ['channel', 'id', 'title']);
  assert.ok(!JSON.stringify(result).includes('AIza'));
  assert.ok(!JSON.stringify(result).includes('evil'));
});
test('import: prototype pollution con __proto__ e constructor in ogni livello', () => {
  const text =
    `{"__proto__":{"polluted":"radice"},"constructor":{"prototype":{"polluted":"ctor"}},"app":"myMPlayer","version":1,"playlists":[` +
    `{"__proto__":{"polluted":"pl"},"constructor":{"prototype":{"polluted":"ctor"}},"id":"p1","name":"P","items":[` +
    `{"__proto__":{"polluted":"item"},"constructor":"x","prototype":{"polluted":1},"id":"${A}","title":"t","channel":"c"}]}]}`;
  const result = parseImport(text);
  assert.equal(result.ok, true);
  assert.equal(({}).polluted, undefined);
  assert.equal(Object.prototype.polluted, undefined);
  assert.equal(result.playlists[0].polluted, undefined);
  assert.equal(result.playlists[0].items[0].polluted, undefined);
  assert.deepEqual(Object.keys(result.playlists[0].items[0]).sort(), ['channel', 'id', 'title']);
  const plan = planImport(createPlaylists(), result.playlists, { makeId });
  assert.equal(plan.playlists[0].polluted, undefined);
  assert.equal(({}).polluted, undefined);
});
test('import: un nome di playlist "__proto__" o "constructor" è solo testo', () => {
  const result = parseImport(file([pl('__proto__'), pl('constructor')]));
  assert.deepEqual(result.playlists.map((p) => p.name), ['__proto__', 'constructor']);
  const plan = planImport(createPlaylists(), result.playlists, { makeId });
  assert.equal(plan.added, 2);
  assert.equal(({}).items, undefined);
});
test('import: app, version e playlists ereditati dal prototipo non contano', () => {
  assert.equal(parseImport('{"__proto__":{"app":"myMPlayer","version":1,"playlists":[]}}').reason, 'not-export');
});
test('import: nomi vuoti, lunghi e con caratteri strani', () => {
  const result = parseImport(file([pl('   ', [A]), pl('x'.repeat(500)), pl('  Rock\n\u0000 &  <b>Roll</b>  '), pl('\u202eGnirts')]));
  assert.deepEqual(result.playlists.map((p) => p.name), ['x'.repeat(MAX_PLAYLIST_NAME_LENGTH), 'Rock & <b>Roll</b>', 'Gnirts']);
  assert.equal(result.stats.discardedPlaylists, 1);
});
test('import: titoli e canali lunghi si troncano', () => {
  const long = 'z'.repeat(10000);
  const result = parseImport(file([{ id: 'p', name: 'P', items: [{ id: A, title: long, channel: long }] }]));
  assert.equal(result.playlists[0].items[0].title.length, MAX_TITLE_LENGTH);
  assert.equal(result.playlists[0].items[0].channel.length, MAX_TITLE_LENGTH);
});
test('import: titolo vuoto o di soli spazi diventa l\'id', () => {
  const result = parseImport(file([{ id: 'p', name: 'P', items: [{ id: A, title: '   ' }] }]));
  assert.equal(result.playlists[0].items[0].title, A);
});
test('import: troppi brani in una playlist', () => {
  const ids = manyIds(MAX_PLAYLIST_ITEMS + 30);
  const result = parseImport(file([pl('Grande', ids), pl('Piccola', [A])]));
  assert.equal(result.playlists[0].items.length, MAX_PLAYLIST_ITEMS);
  assert.equal(result.playlists[1].items.length, 1);
  assert.equal(result.stats.discardedItems, 30);
  assert.equal(result.stats.items, MAX_PLAYLIST_ITEMS + 1);
});
test('import: troppe playlist', () => {
  const list = Array.from({ length: MAX_PLAYLISTS + 7 }, (_, i) => pl(`P${i}`, [A, B]));
  const result = parseImport(file(list));
  assert.equal(result.playlists.length, MAX_PLAYLISTS);
  assert.equal(result.stats.discardedPlaylists, 7);
  assert.equal(result.stats.discardedItems, 14);
});
test('import: file molto grande di elementi entro il limite di byte non blocca', () => {
  const items = Array.from({ length: 20000 }, () => ({ id: 'bad' }));
  const result = parseImport(file([{ id: 'p', name: 'P', items }]), { maxBytes: 10 * MAX_IMPORT_BYTES });
  assert.equal(result.ok, true);
  assert.equal(result.playlists[0].items.length, 0);
  assert.equal(result.stats.discardedItems, 20000);
});
test('import: playlist vuota ma valida si importa', () => {
  const result = parseImport(file([pl('Vuota', [])]));
  assert.equal(result.ok, true);
  assert.deepEqual(result.playlists, [{ name: 'Vuota', items: [] }]);
});
test('import: l\'oggetto di partenza non viene modificato né riusato', () => {
  const result = parseImport(file([pl('P')]));
  const a = result.playlists[0];
  const plan = planImport(createPlaylists(), result.playlists, { makeId });
  assert.notEqual(plan.playlists[0], a);
  assert.notEqual(plan.playlists[0].items, a.items);
  assert.notEqual(plan.playlists[0].items[0], a.items[0]);
});
/* ---------- unione ---------- */
function existing(...names) {
  let state = createPlaylists();
  for (const name of names) state = createPlaylist(state, name, [], makeId).state;
  return state;
}
test('unione: nomi uguali (anche con maiuscole diverse) diventano "Nome (2)"', () => {
  const imported = [{ name: 'jazz', items: [] }, { name: 'Rock', items: [] }, { name: 'ROCK', items: [] }];
  const plan = planImport(existing('Jazz'), imported, { makeId });
  assert.deepEqual(plan.playlists.map((p) => p.name), ['jazz (2)', 'Rock', 'ROCK (2)']);
  assert.equal(plan.added, 3);
  assert.equal(plan.renamed, 2);
  assert.equal(plan.skipped, 0);
});
test('unione: il suffisso salta quelli già usati e resta entro il limite', () => {
  const long = 'q'.repeat(MAX_PLAYLIST_NAME_LENGTH);
  const plan = planImport(existing('Jazz', 'Jazz (2)', long), [{ name: 'Jazz', items: [] }, { name: long, items: [] }], { makeId });
  assert.equal(plan.playlists[0].name, 'Jazz (3)');
  assert.equal(plan.playlists[1].name.length, MAX_PLAYLIST_NAME_LENGTH);
  assert.ok(plan.playlists[1].name.endsWith(' (2)'));
});
test('unione: gli id del file non si usano e sono tutti diversi da quelli esistenti', () => {
  const state = existing('Uno');
  const clash = () => state.playlists[0].id;
  let calls = 0;
  const makeClashing = () => (calls++ < 3 ? clash() : `z${calls}`);
  const plan = planImport(state, [{ name: 'Due', items: [] }], { makeId: makeClashing });
  assert.notEqual(plan.playlists[0].id, state.playlists[0].id);
  const ids = planImport(state, [{ name: 'A', items: [] }, { name: 'B', items: [] }], { makeId: () => 'same' }).playlists.map((p) => p.id);
  assert.equal(new Set(ids).size, 2);
});
test('saltare: i nomi già presenti (e ripetuti nel file) non si importano', () => {
  const imported = [{ name: 'jazz', items: [{ id: A, title: 't', channel: '' }] }, { name: 'Nuova', items: [{ id: B, title: 't', channel: '' }] }, { name: 'nuova', items: [] }];
  const plan = planImport(existing('Jazz'), imported, { mode: 'skip', makeId });
  assert.deepEqual(plan.playlists.map((p) => p.name), ['Nuova']);
  assert.equal(plan.skipped, 2);
  assert.equal(plan.renamed, 0);
  assert.equal(plan.items, 1);
});
test('unione: oltre il numero massimo di playlist le altre non entrano', () => {
  let state = createPlaylists();
  for (let i = 0; i < MAX_PLAYLISTS - 2; i += 1) state = createPlaylist(state, `P${i}`, [], makeId).state;
  const plan = planImport(state, [1, 2, 3, 4].map((n) => ({ name: `N${n}`, items: [] })), { makeId });
  assert.equal(plan.added, 2);
  assert.equal(plan.overflow, 2);
});
test('unione: conta i brani importati', () => {
  const result = parseImport(file([pl('A', [A, B]), pl('B', [C])]));
  const plan = planImport(createPlaylists(), result.playlists, { makeId });
  assert.equal(plan.items, 3);
  assert.equal(plan.added, 2);
});
/* ---------- testi ---------- */
test('messaggi di import in italiano', () => {
  assert.equal(importErrorMessage('not-json'), 'File non valido: non è un export di myMPlayer.');
  assert.equal(importErrorMessage('not-export'), 'File non valido: non è un export di myMPlayer.');
  assert.equal(importErrorMessage('too-large'), 'Il file supera 5 MB.');
  assert.match(importErrorMessage('newer-version'), /più recente/);
  assert.match(importErrorMessage('nothing-valid'), /nessuna|non contiene/i);
  assert.equal(importPreviewMessage({ playlists: 3, items: 41, discardedPlaylists: 0, discardedItems: 0 }), '3 playlist, 41 brani.');
  assert.match(importPreviewMessage({ playlists: 1, items: 1, discardedPlaylists: 0, discardedItems: 2 }), /^1 playlist, 1 brano\. 2 elementi non validi verranno scartati\.$/);
  const plan = { added: 3, items: 41, renamed: 0, skipped: 0, overflow: 0 };
  assert.equal(importResultMessage(plan, { discardedPlaylists: 0, discardedItems: 0 }), 'Importate 3 playlist, 41 brani.');
  assert.equal(importResultMessage({ ...plan, added: 1, items: 1, overflow: 1 }, { discardedPlaylists: 1, discardedItems: 2 }), 'Importata 1 playlist, 1 brano; 4 scartati.');
  assert.match(importResultMessage({ ...plan, skipped: 2, renamed: 1 }, { discardedPlaylists: 0, discardedItems: 0 }), /2 saltate perché già presenti; 1 rinominata\.$/);
});
