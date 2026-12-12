import assert from 'node:assert/strict';
import { test } from 'node:test';
import { STORAGE_KEYS } from '../js/config.js';
import { createPlaylistStore } from '../js/playlist-store.js';
const A = 'aaaaaaaaaaa';
const B = 'bbbbbbbbbbb';
let counter = 0;
const makeId = () => `s${(counter += 1)}`;
function memory(initial = null, outcome = 'ok') {
  const box = { data: initial, writes: 0, outcome };
  return {
    box,
    io: {
      read: () => box.data,
      write(data) {
        if (box.outcome !== 'ok') return box.outcome;
        box.data = JSON.parse(JSON.stringify(data));
        box.writes += 1;
        return 'ok';
      },
    },
  };
}
test('la chiave di salvataggio è dedicata', () => {
  assert.equal(STORAGE_KEYS.playlists, 'myMPlayer.playlists');
  assert.equal(new Set(Object.values(STORAGE_KEYS)).size, Object.values(STORAGE_KEYS).length);
});
test('crea, salva e rilegge', () => {
  const { box, io } = memory();
  const store = createPlaylistStore(io, makeId);
  const created = store.create('Jazz', [{ id: A, title: 't', channel: 'c' }]);
  assert.equal(created.ok, true);
  assert.equal(created.saved, true);
  assert.equal(box.data.v, 2);
  const again = createPlaylistStore(io, makeId);
  assert.deepEqual(again.get(), store.get());
});
test('dati corrotti all\'avvio: si parte da vuoto', () => {
  for (const bad of ['x', 5, [], { v: 9 }, { v: 1, playlists: 3 }]) {
    assert.deepEqual(createPlaylistStore(memory(bad).io, makeId).get(), { playlists: [] });
  }
});
test('chi ascolta viene avvisato solo se qualcosa cambia', () => {
  const store = createPlaylistStore(memory().io, makeId);
  let calls = 0;
  const off = store.subscribe(() => {
    calls += 1;
  });
  const { playlist } = store.create('P', [{ id: A, title: 't' }]);
  assert.equal(calls, 1);
  store.addTracks(playlist.id, [{ id: A, title: 't' }]);
  assert.equal(calls, 1);
  store.create('P');
  assert.equal(calls, 1);
  off();
  store.create('Q');
  assert.equal(calls, 1);
});
test('spazio esaurito: la modifica non si applica e c\'è un errore', () => {
  const { box, io } = memory();
  const store = createPlaylistStore(io, makeId);
  store.create('Uno');
  box.outcome = 'full';
  assert.deepEqual(store.create('Due'), { ok: false, reason: 'storage-full' });
  assert.deepEqual(store.get().playlists.map((p) => p.name), ['Uno']);
  assert.deepEqual(store.append([{ id: 'x', name: 'Tre', items: [] }]), { ok: false, reason: 'storage-full' });
  assert.equal(store.get().playlists.length, 1);
});
test('salvataggio non disponibile: resta in memoria e lo dice', () => {
  const { io } = memory(null, 'unavailable');
  const store = createPlaylistStore(io, makeId);
  const result = store.create('Uno');
  assert.equal(result.ok, true);
  assert.equal(result.saved, false);
  assert.equal(store.get().playlists.length, 1);
});
test('eliminare e annullare', () => {
  const store = createPlaylistStore(memory().io, makeId);
  const a = store.create('A', [{ id: A, title: 't' }]).playlist;
  const b = store.create('B').playlist;
  const removed = store.remove(a.id);
  assert.equal(removed.ok, true);
  assert.deepEqual(store.get().playlists.map((p) => p.id), [b.id]);
  assert.equal(removed.undo(), true);
  assert.deepEqual(store.get().playlists.map((p) => p.name), ['A', 'B']);
  assert.equal(store.find(a.id).items.length, 1);
  assert.equal(store.remove('nope').reason, 'not-found');
});
test('annullare non vale più dopo un\'altra modifica', () => {
  const store = createPlaylistStore(memory().io, makeId);
  const a = store.create('A').playlist;
  const removed = store.remove(a.id);
  store.create('Nuova');
  assert.equal(removed.undo(), false);
  assert.deepEqual(store.get().playlists.map((p) => p.name), ['Nuova']);
});
test('rinominare, aggiungere, spostare e rimuovere brani passano dall\'archivio', () => {
  const { box, io } = memory();
  const store = createPlaylistStore(io, makeId);
  const { playlist } = store.create('P');
  assert.equal(store.addTracks(playlist.id, [{ id: A, title: 'a' }, { id: B, title: 'b' }]).added.length, 2);
  assert.equal(store.moveTrack(playlist.id, 1, 0).ok, true);
  assert.deepEqual(store.find(playlist.id).items.map((i) => i.id), [B, A]);
  assert.equal(store.removeTrack(playlist.id, 0).removed.id, B);
  assert.equal(store.rename(playlist.id, 'Nuovo').playlist.name, 'Nuovo');
  assert.equal(box.data.playlists[0].name, 'Nuovo');
  assert.equal(box.data.playlists[0].items.length, 1);
});
test('append aggiunge playlist importate', () => {
  const store = createPlaylistStore(memory().io, makeId);
  const result = store.append([{ id: 'i1', name: 'Importata', items: [{ id: A, title: 't', channel: '' }] }]);
  assert.deepEqual([result.ok, result.added, result.overflow, result.saved], [true, 1, 0, true]);
  assert.equal(store.get().playlists[0].name, 'Importata');
});
test('addItems: tanti brani con una sola scrittura', () => {
  const { io, box } = memory();
  const store = createPlaylistStore(io, makeId);
  const { playlist } = store.create('P');
  const before = box.writes;
  const result = store.addItems(playlist.id, [A, B, 'ccccccccccc'].map((id) => ({ id, title: id, channel: '' })));
  assert.equal(result.ok, true);
  assert.equal(result.added.length, 3);
  assert.equal(box.writes, before + 1);
  assert.equal(store.find(playlist.id).items.length, 3);
});
test('addItems: spazio esaurito annulla la modifica', () => {
  const { io, box } = memory();
  const store = createPlaylistStore(io, makeId);
  const { playlist } = store.create('P');
  box.outcome = 'full';
  assert.deepEqual(store.addItems(playlist.id, [{ id: A, title: 'a', channel: '' }]), { ok: false, reason: 'storage-full' });
  assert.equal(store.find(playlist.id).items.length, 0);
});
