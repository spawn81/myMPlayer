import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_PLAYLISTS, MAX_PLAYLIST_ITEMS, MAX_PLAYLIST_NAME_LENGTH, MAX_QUEUE_LENGTH, MAX_TITLE_LENGTH } from '../js/config.js';
import {
  addItemsToPlaylist, addTracks, appendPlaylists, cleanText, createPlaylist, createPlaylists, deletePlaylist, generateId, getPlaylist, moveTrack, nameKey, normalizeName,
  removeTrack, renamePlaylist, restorePlaylists, sanitizePlaylist, serializePlaylists, toPlaylistItem, uniqueName, validateName,
} from '../js/playlists.js';
const A = 'aaaaaaaaaaa';
const B = 'bbbbbbbbbbb';
const C = 'ccccccccccc';
const track = (id) => ({ id, title: `t-${id}`, channel: 'ch' });
const tracks = [A, B, C].map(track);
let counter = 0;
const makeId = () => `id${(counter += 1)}`;
const create = (state, name, items = []) => {
  const result = createPlaylist(state, name, items, makeId);
  assert.equal(result.ok, true, JSON.stringify(result));
  return result;
};
const idOf = (state, name) => state.playlists.find((p) => p.name === name).id;
/** Genera n id video distinti e validi (11 caratteri). */
const manyIds = (n) => Array.from({ length: n }, (_, i) => `v${String(i).padStart(10, '0')}`);
test('nomi: spazi tolti e raccolti, caratteri di controllo sostituiti, confronto senza maiuscole', () => {
  assert.equal(normalizeName('  Jazz   del\tmattino \n'), 'Jazz del mattino');
  assert.equal(normalizeName('a\u0000b\u202eC'), 'a b C');
  assert.equal(normalizeName(42), '');
  assert.equal(nameKey('  JAZZ '), nameKey('jazz'));
});
test('cleanText non spezza le coppie surrogate e non lascia spazi in coda', () => {
  const text = `ab${'😀'}`;
  assert.equal(cleanText(text, 3), 'ab');
  assert.equal(cleanText('ab cd', 3), 'ab');
  assert.equal(cleanText('x'.repeat(10), 4), 'xxxx');
});
test('creare una playlist: vuota, con brani puliti e senza duplicati', () => {
  const state = createPlaylists();
  const { state: next, playlist } = create(state, '  Rock ', [...tracks, track(A), { id: 'x' }, null, { id: B, title: 5 }]);
  assert.deepEqual(state, { playlists: [] });
  assert.equal(playlist.name, 'Rock');
  assert.deepEqual(playlist.items.map((i) => i.id), [A, B, C]);
  assert.equal(playlist.items[0].title, `t-${A}`);
  assert.equal(next.playlists.length, 1);
});
test('creare: il titolo mancante diventa l\'id, il campo unplayable non si salva', () => {
  const { playlist } = create(createPlaylists(), 'P', [{ id: A, unplayable: true }]);
  assert.deepEqual(playlist.items, [{ id: A, title: A, channel: '' }]);
});
test('creare: nome vuoto, solo spazi, troppo lungo', () => {
  const state = createPlaylists();
  for (const name of ['', '   ', null, undefined, 5]) assert.deepEqual(createPlaylist(state, name), { ok: false, reason: 'empty' });
  assert.equal(createPlaylist(state, 'x'.repeat(MAX_PLAYLIST_NAME_LENGTH + 1)).reason, 'too-long');
  assert.equal(createPlaylist(state, 'x'.repeat(MAX_PLAYLIST_NAME_LENGTH)).ok, true);
});
test('creare: due playlist non possono avere lo stesso nome, senza distinguere le maiuscole', () => {
  const { state } = create(createPlaylists(), 'Jazz');
  assert.equal(createPlaylist(state, 'jazz').reason, 'duplicate');
  assert.equal(createPlaylist(state, '  JAZZ  ').reason, 'duplicate');
  assert.equal(createPlaylist(state, 'Jazz 2').ok, true);
});
test('creare: limite al numero di playlist', () => {
  let state = createPlaylists();
  for (let i = 0; i < MAX_PLAYLISTS; i += 1) state = create(state, `P${i}`).state;
  assert.deepEqual(createPlaylist(state, 'una in più', [], makeId), { ok: false, reason: 'full' });
});
test('creare: gli id sono unici anche se il generatore ripete un valore', () => {
  const { state } = create(createPlaylists(), 'Uno');
  const again = createPlaylist(state, 'Due', [], () => state.playlists[0].id);
  assert.equal(again.ok, true);
  assert.notEqual(again.playlist.id, state.playlists[0].id);
});
test('generateId produce id validi e diversi', () => {
  const a = generateId();
  const b = generateId(() => 0.123456789, () => 1700000000000);
  assert.match(a, /^[\w-]{1,40}$/);
  assert.match(b, /^[\w-]{1,40}$/);
  assert.notEqual(generateId(() => 0.1), generateId(() => 0.9));
});
test('rinominare: ok, uguale a se stessa (anche con maiuscole diverse), duplicato, vuoto, inesistente', () => {
  let { state } = create(createPlaylists(), 'Jazz');
  state = create(state, 'Rock').state;
  const jazz = idOf(state, 'Jazz');
  const renamed = renamePlaylist(state, jazz, '  Blues ');
  assert.equal(renamed.ok, true);
  assert.equal(getPlaylist(renamed.state, jazz).name, 'Blues');
  assert.equal(getPlaylist(state, jazz).name, 'Jazz');
  const jazzUpper = renamePlaylist(state, jazz, 'JAZZ');
  assert.equal(jazzUpper.ok, true);
  assert.equal(getPlaylist(jazzUpper.state, jazz).name, 'JAZZ');
  assert.equal(renamePlaylist(state, jazz, 'Jazz').state, state);
  assert.equal(renamePlaylist(state, jazz, 'rock').reason, 'duplicate');
  assert.equal(renamePlaylist(state, jazz, ' ').reason, 'empty');
  assert.equal(renamePlaylist(state, jazz, 'x'.repeat(61)).reason, 'too-long');
  assert.equal(renamePlaylist(state, 'nope', 'Altro').reason, 'not-found');
});
test('validateName ignora la playlist esclusa', () => {
  const { state, playlist } = create(createPlaylists(), 'Jazz');
  assert.equal(validateName(state, 'jazz').reason, 'duplicate');
  assert.deepEqual(validateName(state, 'jazz', playlist.id), { ok: true, name: 'jazz' });
});
test('eliminare: restituisce la playlist e la posizione, lascia le altre', () => {
  let state = create(createPlaylists(), 'A', tracks).state;
  state = create(state, 'B').state;
  state = create(state, 'C').state;
  const result = deletePlaylist(state, idOf(state, 'B'));
  assert.equal(result.ok, true);
  assert.equal(result.index, 1);
  assert.equal(result.removed.name, 'B');
  assert.deepEqual(result.state.playlists.map((p) => p.name), ['A', 'C']);
  assert.equal(state.playlists.length, 3);
  assert.equal(deletePlaylist(state, 'nope').reason, 'not-found');
});
test('dopo l\'eliminazione il nome si può riusare', () => {
  const { state, playlist } = create(createPlaylists(), 'Jazz');
  const empty = deletePlaylist(state, playlist.id).state;
  assert.equal(createPlaylist(empty, 'jazz', [], makeId).ok, true);
});
test('aggiungere brani: nuovi, duplicati e id non validi', () => {
  const { state, playlist } = create(createPlaylists(), 'P', [track(A)]);
  const result = addTracks(state, playlist.id, [track(A), track(B), { id: 'x' }, { id: C, title: 'c', unplayable: true }]);
  assert.equal(result.ok, true);
  assert.equal(result.duplicates, 1);
  assert.equal(result.rejected, 0);
  assert.deepEqual(getPlaylist(result.state, playlist.id).items.map((i) => i.id), [A, B, C]);
  assert.deepEqual(getPlaylist(result.state, playlist.id).items[2], { id: C, title: 'c', channel: '' });
  assert.equal(getPlaylist(state, playlist.id).items.length, 1);
});
test('aggiungere solo duplicati non cambia lo stato', () => {
  const { state, playlist } = create(createPlaylists(), 'P', [track(A)]);
  const result = addTracks(state, playlist.id, [track(A)]);
  assert.equal(result.state, state);
  assert.equal(result.added.length, 0);
  assert.equal(result.duplicates, 1);
});
test('aggiungere brani: il limite per playlist non supera quello della coda', () => {
  assert.ok(MAX_PLAYLIST_ITEMS <= MAX_QUEUE_LENGTH);
  const ids = manyIds(MAX_PLAYLIST_ITEMS + 5);
  const { state, playlist } = create(createPlaylists(), 'P', ids.slice(0, MAX_PLAYLIST_ITEMS - 1).map(track));
  const result = addTracks(state, playlist.id, ids.slice(MAX_PLAYLIST_ITEMS - 1).map(track));
  assert.equal(result.added.length, 1);
  assert.equal(result.rejected, 5);
  assert.equal(getPlaylist(result.state, playlist.id).items.length, MAX_PLAYLIST_ITEMS);
  const full = addTracks(result.state, playlist.id, [track(A)]);
  assert.equal(full.rejected, 1);
  assert.equal(full.state, result.state);
});
test('creare con troppi brani li taglia al limite', () => {
  const { playlist } = create(createPlaylists(), 'P', manyIds(MAX_PLAYLIST_ITEMS + 10).map(track));
  assert.equal(playlist.items.length, MAX_PLAYLIST_ITEMS);
});
test('aggiungere a una playlist inesistente', () => {
  assert.deepEqual(addTracks(createPlaylists(), 'nope', tracks), { ok: false, reason: 'not-found' });
});
test('rimuovere un brano', () => {
  const { state, playlist } = create(createPlaylists(), 'P', tracks);
  const result = removeTrack(state, playlist.id, 1);
  assert.equal(result.ok, true);
  assert.equal(result.removed.id, B);
  assert.deepEqual(getPlaylist(result.state, playlist.id).items.map((i) => i.id), [A, C]);
  assert.equal(getPlaylist(state, playlist.id).items.length, 3);
  for (const bad of [-1, 3, 1.5, NaN, '1']) assert.equal(removeTrack(state, playlist.id, bad).reason, 'position');
  assert.equal(removeTrack(state, 'nope', 0).reason, 'not-found');
});
test('rimuovere l\'ultimo brano lascia la playlist vuota ma viva', () => {
  const { state, playlist } = create(createPlaylists(), 'P', [track(A)]);
  const result = removeTrack(state, playlist.id, 0);
  assert.deepEqual(getPlaylist(result.state, playlist.id).items, []);
});
test('spostare i brani su e giù e nei casi limite', () => {
  const { state, playlist } = create(createPlaylists(), 'P', tracks);
  const ids = (s) => getPlaylist(s, playlist.id).items.map((i) => i.id);
  assert.deepEqual(ids(moveTrack(state, playlist.id, 2, 1).state), [A, C, B]);
  assert.deepEqual(ids(moveTrack(state, playlist.id, 0, 1).state), [B, A, C]);
  assert.deepEqual(ids(moveTrack(state, playlist.id, 0, 2).state), [B, C, A]);
  assert.equal(moveTrack(state, playlist.id, 0, -1).reason, 'position');
  assert.equal(moveTrack(state, playlist.id, 2, 3).reason, 'position');
  assert.equal(moveTrack(state, playlist.id, 1, 1).reason, 'position');
  assert.equal(moveTrack(state, 'nope', 0, 1).reason, 'not-found');
  assert.deepEqual(ids(state), [A, B, C]);
});
test('appendPlaylists rispetta il limite di playlist', () => {
  let state = createPlaylists();
  for (let i = 0; i < MAX_PLAYLISTS - 1; i += 1) state = create(state, `P${i}`).state;
  const extra = [1, 2, 3].map((n) => ({ id: `x${n}`, name: `N${n}`, items: [] }));
  const result = appendPlaylists(state, extra);
  assert.equal(result.added, 1);
  assert.equal(result.overflow, 2);
  assert.equal(result.state.playlists.length, MAX_PLAYLISTS);
  const none = appendPlaylists(result.state, extra);
  assert.equal(none.added, 0);
  assert.equal(none.state, result.state);
});
test('uniqueName aggiunge un suffisso e resta entro il limite', () => {
  assert.equal(uniqueName('Jazz', new Set()), 'Jazz');
  assert.equal(uniqueName('Jazz', new Set(['jazz'])), 'Jazz (2)');
  assert.equal(uniqueName('Jazz', new Set(['jazz', 'jazz (2)'])), 'Jazz (3)');
  const long = 'x'.repeat(MAX_PLAYLIST_NAME_LENGTH);
  const result = uniqueName(long, new Set([nameKey(long)]));
  assert.equal(result.length, MAX_PLAYLIST_NAME_LENGTH);
  assert.ok(result.endsWith(' (2)'));
});
test('toPlaylistItem: id non validi, campi mancanti, testi lunghi', () => {
  assert.equal(toPlaylistItem(null), null);
  assert.equal(toPlaylistItem({ id: 'corto' }), null);
  assert.equal(toPlaylistItem('aaaaaaaaaaa'), null);
  assert.deepEqual(toPlaylistItem({ id: A }), { id: A, title: A, channel: '' });
  assert.equal(toPlaylistItem({ id: A, title: 'x'.repeat(500) }).title.length, MAX_TITLE_LENGTH);
});
test('serializzazione e ripristino: roundtrip', () => {
  let { state } = create(createPlaylists(), 'Jazz', tracks);
  state = create(state, 'Vuota').state;
  const raw = JSON.parse(JSON.stringify(serializePlaylists(state)));
  assert.equal(raw.v, 2);
  assert.deepEqual(restorePlaylists(raw), state);
});
test('ripristino: contenitore corrotto dà uno stato vuoto', () => {
  const empty = { playlists: [] };
  for (const bad of [null, undefined, 'x', 5, [], {}, { v: 3, playlists: [] }, { v: 0, playlists: [] }, { v: 1 }, { v: 1, playlists: 'no' }, { v: 1, playlists: {} }]) {
    assert.deepEqual(restorePlaylists(bad), empty);
  }
});
test('ripristino: una playlist corrotta si scarta, le altre restano', () => {
  const raw = {
    v: 1,
    playlists: [
      null,
      5,
      { id: 'a', name: '', items: [] },
      { id: 'b', name: 'senza elenco' },
      { id: 'c', name: 'Buona', items: [{ id: A, title: 't', channel: 'c' }, { id: 'x', title: 't' }, { id: B, title: 7 }, null] },
    ],
  };
  const state = restorePlaylists(raw);
  assert.equal(state.playlists.length, 1);
  assert.deepEqual(state.playlists[0], { id: 'c', name: 'Buona', items: [{ id: A, title: 't', channel: 'c' }] });
});
test('ripristino: nomi ripetuti diventano unici, id non validi o ripetuti si rigenerano', () => {
  const raw = {
    v: 1,
    playlists: [
      { id: 'same', name: 'Jazz', items: [] },
      { id: 'same', name: 'jazz', items: [] },
      { id: 'con spazi!', name: 'Rock', items: [] },
      { name: 'Senza id', items: [] },
    ],
  };
  const state = restorePlaylists(raw);
  assert.deepEqual(state.playlists.map((p) => p.name), ['Jazz', 'jazz (2)', 'Rock', 'Senza id']);
  const ids = state.playlists.map((p) => p.id);
  assert.equal(new Set(ids).size, 4);
  for (const id of ids) assert.match(id, /^[\w-]{1,40}$/);
});
test('ripristino: rispetta i limiti di numero e di brani', () => {
  const many = Array.from({ length: MAX_PLAYLISTS + 5 }, (_, i) => ({ id: `p${i}`, name: `P${i}`, items: [] }));
  assert.equal(restorePlaylists({ v: 1, playlists: many }).playlists.length, MAX_PLAYLISTS);
  const big = { id: 'p', name: 'Grande', items: manyIds(MAX_PLAYLIST_ITEMS + 20).map((id) => ({ id, title: 't', channel: '' })) };
  assert.equal(restorePlaylists({ v: 1, playlists: [big] }).playlists[0].items.length, MAX_PLAYLIST_ITEMS);
});
test('sanitizePlaylist: copia solo i campi noti e ignora __proto__ e constructor', () => {
  const raw = JSON.parse(
    `{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},"name":"N","extra":1,` +
      `"items":[{"id":"${A}","title":"t","channel":"c","__proto__":{"polluted":true},"constructor":"x","extra":2}]}`,
  );
  const clean = sanitizePlaylist(raw);
  assert.deepEqual(clean, { id: null, name: 'N', items: [{ id: A, title: 't', channel: 'c' }], discardedItems: 0 });
  assert.equal(Object.keys(clean.items[0]).sort().join(), 'channel,id,title');
  assert.equal(({}).polluted, undefined);
  assert.equal(Object.prototype.polluted, undefined);
});
test('sanitizePlaylist non legge proprietà ereditate', () => {
  const inherited = Object.create({ name: 'Ereditato', items: [] });
  assert.equal(sanitizePlaylist(inherited), null);
});
test('sanitizePlaylist: tipi errati, nome troncato, brani ripetuti e oltre il limite', () => {
  assert.equal(sanitizePlaylist({ name: 5, items: [] }), null);
  assert.equal(sanitizePlaylist({ name: 'x', items: 'no' }), null);
  assert.equal(sanitizePlaylist([]), null);
  assert.equal(sanitizePlaylist('x'), null);
  const long = sanitizePlaylist({ name: 'y'.repeat(100), items: [] });
  assert.equal(long.name.length, MAX_PLAYLIST_NAME_LENGTH);
  const dup = sanitizePlaylist({ name: 'n', items: [{ id: A, title: 't' }, { id: A, title: 'u' }, { id: B, title: 't', channel: 3 }] });
  assert.equal(dup.items.length, 1);
  assert.equal(dup.discardedItems, 2);
  const over = sanitizePlaylist({ name: 'n', items: manyIds(10).map((id) => ({ id, title: 't' })) }, 4);
  assert.equal(over.items.length, 4);
  assert.equal(over.discardedItems, 6);
});
test('addItemsToPlaylist: caso base, ordine e kind', () => {
  const { state, playlist } = create(createPlaylists(), 'P', [track(A)]);
  const items = [B, C].map((id) => ({ ...track(id), kind: 'episode' }));
  const result = addItemsToPlaylist(state, playlist.id, items);
  assert.equal(result.ok, true);
  assert.deepEqual(result.added.map((i) => i.id), [B, C]);
  assert.deepEqual(getPlaylist(result.state, playlist.id).items.map((i) => i.id), [A, B, C]);
  assert.equal(getPlaylist(result.state, playlist.id).items[1].kind, 'episode');
  assert.equal(getPlaylist(result.state, playlist.id).items[0].kind, undefined);
  assert.deepEqual([result.duplicates, result.rejected, result.invalid], [0, 0, 0]);
  assert.equal(getPlaylist(state, playlist.id).items.length, 1);
});
test('addItemsToPlaylist: salta i duplicati, anche ripetuti nell\'elenco', () => {
  const { state, playlist } = create(createPlaylists(), 'P', [track(A)]);
  const result = addItemsToPlaylist(state, playlist.id, [track(A), track(B), track(B)]);
  assert.deepEqual(getPlaylist(result.state, playlist.id).items.map((i) => i.id), [A, B]);
  assert.equal(result.duplicates, 2);
  const only = addItemsToPlaylist(state, playlist.id, [track(A)]);
  assert.equal(only.state, state);
});
test('addItemsToPlaylist: rispetta il limite per playlist', () => {
  const ids = manyIds(MAX_PLAYLIST_ITEMS + 5);
  const { state, playlist } = create(createPlaylists(), 'P', ids.slice(0, MAX_PLAYLIST_ITEMS - 2).map(track));
  const result = addItemsToPlaylist(state, playlist.id, ids.slice(MAX_PLAYLIST_ITEMS - 2).map(track));
  assert.equal(result.added.length, 2);
  assert.equal(result.rejected, 5);
  assert.equal(getPlaylist(result.state, playlist.id).items.length, MAX_PLAYLIST_ITEMS);
  assert.deepEqual(result.added.map((i) => i.id), ids.slice(MAX_PLAYLIST_ITEMS - 2, MAX_PLAYLIST_ITEMS));
});
test('addItemsToPlaylist: ignora gli elementi non validi e conta gli id errati', () => {
  const { state, playlist } = create(createPlaylists(), 'P');
  const result = addItemsToPlaylist(state, playlist.id, [null, 'x', { id: 'corto' }, { id: 5 }, track(A)]);
  assert.deepEqual(result.added.map((i) => i.id), [A]);
  assert.equal(result.invalid, 4);
});
test('addItemsToPlaylist: playlist inesistente', () => {
  assert.deepEqual(addItemsToPlaylist(createPlaylists(), 'nope', tracks), { ok: false, reason: 'not-found' });
});
