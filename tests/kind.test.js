import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isEpisode, normalizeKind, withKind } from '../js/kind.js';
import { buildExport, parseImport, planImport, serializeExport } from '../js/playlist-io.js';
import { addTracks, createPlaylist, createPlaylists, parseStoredItem, restorePlaylists, serializePlaylists, setTrackKind, toPlaylistItem } from '../js/playlists.js';
import * as queueOps from '../js/queue.js';
const A = 'aaaaaaaaaaa';
const B = 'bbbbbbbbbbb';
test('normalizeKind: solo "episode" è un episodio, tutto il resto è "video"', () => {
  assert.equal(normalizeKind('episode'), 'episode');
  for (const bad of ['video', 'Episode', 'audio', '', null, undefined, 1, {}, ['episode'], true]) assert.equal(normalizeKind(bad), 'video');
  assert.equal(isEpisode({ kind: 'episode' }), true);
  assert.equal(isEpisode({ kind: 'video' }), false);
  assert.equal(isEpisode(null), false);
  assert.equal(isEpisode(Object.create({ kind: 'episode' })), false);
  assert.deepEqual(withKind({ id: A }, 'video'), { id: A });
  assert.deepEqual(withKind({ id: A }, 'episode'), { id: A, kind: 'episode' });
});
test('coda: il tipo si conserva, si valida e si salva', () => {
  let queue = queueOps.addItems(queueOps.createQueue(), [{ id: A, title: 'a', channel: '', kind: 'episode' }, { id: B, title: 'b', channel: '', kind: 'strano' }]).queue;
  assert.deepEqual(queue.items.map((i) => i.kind), ['episode', undefined]);
  const restored = queueOps.restoreQueue(JSON.parse(JSON.stringify(queueOps.serializeQueue(queue))));
  assert.deepEqual(restored.items.map((i) => i.kind), ['episode', undefined]);
  // Una coda salvata prima della fase 4 (senza kind) resta valida: tutto 'video'.
  assert.equal(queueOps.restoreQueue({ v: 1, index: 0, items: [{ id: A, title: 'a', channel: '' }] }).items[0].kind, undefined);
  queue = queueOps.updateItem(queue, A, { title: 'nuovo' });
  assert.equal(queue.items[0].kind, 'episode');
});
test('coda: setKind segna come podcast o musica senza toccare il resto', () => {
  const queue = queueOps.addItems(queueOps.createQueue(), [{ id: A, title: 'a', channel: 'c' }, { id: B, title: 'b', channel: '' }]).queue;
  const marked = queueOps.setKind(queue, B, 'episode');
  assert.equal(marked.items[1].kind, 'episode');
  assert.equal(marked.index, queue.index);
  assert.equal(marked.items[0], queue.items[0]);
  assert.equal(queueOps.setKind(marked, B, 'episode'), marked);
  assert.equal(queueOps.setKind(queue, B, 'video'), queue);
  assert.equal(queueOps.setKind(queue, 'zzzzzzzzzzz', 'episode'), queue);
  assert.equal('kind' in queueOps.setKind(marked, B, 'video').items[1], false);
  assert.equal(queueOps.setKind(marked, B, 'boh').items[1].kind, undefined);
});
test('playlist: toPlaylistItem e parseStoredItem accettano solo la whitelist', () => {
  assert.deepEqual(toPlaylistItem({ id: A, title: 't', channel: 'c', kind: 'episode', extra: 1 }), { id: A, title: 't', channel: 'c', kind: 'episode' });
  assert.deepEqual(parseStoredItem({ id: A, title: 't', kind: 'episode' }), { id: A, title: 't', channel: '', kind: 'episode' });
  assert.deepEqual(parseStoredItem({ id: A, title: 't', kind: 'video' }), { id: A, title: 't', channel: '' });
  for (const kind of ['audio', 7, null, {}, ['episode'], '__proto__']) assert.deepEqual(parseStoredItem({ id: A, title: 't', kind }), { id: A, title: 't', channel: '' });
});
test('playlist: salvataggio, ripristino e setTrackKind', () => {
  const { state } = createPlaylist(createPlaylists(), 'Podcast', [{ id: A, title: 'a', channel: '', kind: 'episode' }, { id: B, title: 'b', channel: '' }], () => 'p1');
  const raw = JSON.parse(JSON.stringify(serializePlaylists(state)));
  assert.deepEqual(raw.playlists[0].items.map((i) => i.kind), ['episode', undefined]);
  assert.deepEqual(restorePlaylists(raw), state);
  const changed = setTrackKind(state, 'p1', B, 'episode');
  assert.equal(changed.state.playlists[0].items[1].kind, 'episode');
  assert.equal(setTrackKind(changed.state, 'p1', B, 'episode').state, changed.state);
  assert.equal(setTrackKind(state, 'p1', 'zzzzzzzzzzz', 'episode').reason, 'position');
  assert.equal(setTrackKind(state, 'nope', B, 'episode').reason, 'not-found');
  assert.equal('kind' in setTrackKind(changed.state, 'p1', B, 'video').state.playlists[0].items[1], false);
  assert.equal(addTracks(state, 'p1', [{ id: 'ccccccccccc', title: 'c', kind: 'episode' }]).state.playlists[0].items[2].kind, 'episode');
});
test('esporta e importa: kind "episode" arriva intatto, il resto diventa "video"', () => {
  const { state } = createPlaylist(createPlaylists(), 'Misto', [{ id: A, title: 'a', channel: '', kind: 'episode' }, { id: B, title: 'b', channel: '' }], () => 'p1');
  const data = buildExport(state.playlists, new Date(2025, 0, 1));
  assert.deepEqual(data.playlists[0].items.map((i) => i.kind), ['episode', 'video']);
  const result = parseImport(serializeExport(state.playlists));
  assert.deepEqual(result.playlists[0].items.map((i) => i.kind), ['episode', undefined]);
  const plan = planImport(createPlaylists(), result.playlists, { makeId: () => 'n1' });
  assert.deepEqual(plan.playlists[0].items.map((i) => i.kind), ['episode', 'video']);
  const hostile = JSON.stringify({ app: 'myMPlayer', version: 1, playlists: [{ name: 'X', items: [{ id: A, title: 't', kind: '<img onerror=x>' }, { id: B, title: 't', kind: 'episode' }] }] });
  assert.deepEqual(parseImport(hostile).playlists[0].items.map((i) => i.kind), [undefined, 'episode']);
});
