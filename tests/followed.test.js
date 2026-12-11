import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FOLLOWED_STORAGE_VERSION, MAX_FOLLOWED, MAX_TITLE_LENGTH, STORAGE_KEYS } from '../js/config.js';
import { follow, getFollowed, restoreFollowed, serializeFollowed, setGone, sortedFollowed, createFollowed } from '../js/followed.js';
import { createFollowedStore } from '../js/followed-store.js';
const P1 = 'PLaaaaaaaaaaaa';
const P2 = 'PLbbbbbbbbbbbb';
const P3 = 'PLcccccccccccc';
const info = (id, title = `Serie ${id}`) => ({ id, title, channel: 'Canale', thumb: 'https://i.ytimg.com/vi/x/mqdefault.jpg' });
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
test('chiavi di salvataggio uniche e dedicate', () => {
  assert.equal(STORAGE_KEYS.followed, 'myMPlayer.followed');
  assert.equal(STORAGE_KEYS.series, 'myMPlayer.series');
  assert.equal(new Set(Object.values(STORAGE_KEYS)).size, Object.values(STORAGE_KEYS).length);
});
test('segue, salva con versione e rilegge', () => {
  const { box, io } = memory();
  const store = createFollowedStore(io, { now: () => 1000 });
  const result = store.follow(info(P1));
  assert.equal(result.ok, true);
  assert.equal(result.saved, true);
  assert.equal(box.data.v, FOLLOWED_STORAGE_VERSION);
  assert.equal(store.isFollowing(P1), true);
  const again = createFollowedStore(io);
  assert.deepEqual(again.get(), store.get());
  assert.equal(again.find(P1).followedAt, 1000);
});
test('follow rifiuta id non validi, doppi e oltre il limite', () => {
  const state = createFollowed();
  for (const id of ['corto', 'a b c d e f g h i j', '<img src=x onerror=1>', 'x'.repeat(65), 42, null, undefined]) {
    assert.deepEqual(follow(state, info(id)), { ok: false, reason: 'invalid' }, String(id));
  }
  assert.equal(follow(state, null).reason, 'invalid');
  const first = follow(state, info(P1));
  assert.equal(follow(first.state, info(P1)).reason, 'duplicate');
  assert.equal(follow(first.state, info(P2), 0, 1).reason, 'full');
  assert.equal(MAX_FOLLOWED, 100);
});
test('titolo e canale si puliscono e si troncano; la copertina solo da i.ytimg.com', () => {
  const long = 'x'.repeat(MAX_TITLE_LENGTH + 50);
  const { item } = follow(createFollowed(), { id: P1, title: `  ${long}\u0000\u202e `, channel: long, thumb: 'https://evil.example/a.jpg' });
  assert.equal(item.title.length, MAX_TITLE_LENGTH);
  assert.equal(item.channel.length, MAX_TITLE_LENGTH);
  assert.equal(item.thumb, null);
  const empty = follow(createFollowed(), { id: P1, title: '   ', channel: 5, thumb: 7 }).item;
  assert.equal(empty.title, P1);
  assert.equal(empty.channel, '');
  assert.equal(empty.thumb, null);
});
test('ordine alfabetico senza distinguere maiuscole e accenti', () => {
  let state = createFollowed();
  for (const [id, title] of [[P1, 'zeta'], [P2, 'Èco'], [P3, 'alfa']]) state = follow(state, info(id, title)).state;
  assert.deepEqual(sortedFollowed(state).map((item) => item.title), ['alfa', 'Èco', 'zeta']);
});
test('lettura rigorosa: dati corrotti danno uno stato vuoto, le voci cattive si scartano', () => {
  for (const bad of [null, 'x', 5, [], { v: 9, items: [] }, { v: 1 }, { v: 1, items: 'no' }, { items: [] }]) {
    assert.deepEqual(restoreFollowed(bad), { items: [] }, JSON.stringify(bad));
  }
  const restored = restoreFollowed({
    v: 1,
    items: [
      { id: P1, title: 'Ok', channel: 'C', thumb: null, followedAt: 5, gone: true },
      { id: P1, title: 'Doppia' },
      { id: 'no', title: 'Id corto' },
      { id: '<script>alert(1)</script>', title: 'x' },
      'stringa',
      null,
      { id: P2, title: 7, channel: {}, thumb: 'javascript:alert(1)', followedAt: 'ieri', gone: 'sì' },
      { id: P3, title: 'Con __proto__', __proto__: { id: 'PLzzzzzzzzzzzz' } },
    ],
  });
  assert.deepEqual(restored.items.map((item) => item.id), [P1, P2, P3]);
  assert.equal(getFollowed(restored, P1).gone, true);
  const second = getFollowed(restored, P2);
  assert.equal(second.title, P2);
  assert.equal(second.thumb, null);
  assert.equal(second.followedAt, 0);
  assert.equal(second.gone, false);
});
test('lettura: oltre il limite si tengono le prime voci', () => {
  const items = Array.from({ length: 150 }, (_, i) => ({ id: `PL${String(i).padStart(12, '0')}`, title: `T${i}` }));
  assert.equal(restoreFollowed({ v: 1, items }).items.length, MAX_FOLLOWED);
  assert.equal(restoreFollowed({ v: 1, items }, 3).items.length, 3);
});
test('serializeFollowed e restoreFollowed sono inversi', () => {
  let state = follow(createFollowed(), info(P1), 7).state;
  state = setGone(state, P1, true);
  assert.deepEqual(restoreFollowed(JSON.parse(JSON.stringify(serializeFollowed(state)))), state);
});
test('setGone: nessun cambio se la serie non è seguita o lo stato è uguale', () => {
  const state = follow(createFollowed(), info(P1)).state;
  assert.equal(setGone(state, P2, true), state);
  assert.equal(setGone(state, P1, false), state);
  assert.equal(getFollowed(setGone(state, P1, true), P1).gone, true);
});
test('Non seguire più: annulla rimette la voce com\'era (data e stato)', () => {
  const { io } = memory();
  const store = createFollowedStore(io, { now: () => 42 });
  store.follow(info(P1, 'B'));
  store.follow(info(P2, 'A'));
  store.setGone(P1, true);
  const removed = store.unfollow(P1);
  assert.equal(removed.ok, true);
  assert.equal(store.isFollowing(P1), false);
  assert.deepEqual(store.list().map((item) => item.id), [P2]);
  assert.equal(removed.undo().ok, true);
  assert.deepEqual(store.list().map((item) => item.id), [P2, P1]);
  assert.equal(store.find(P1).followedAt, 42);
  assert.equal(store.find(P1).gone, true);
  assert.equal(removed.undo().reason, 'duplicate');
  assert.equal(store.unfollow('PLnonseguita000').reason, 'not-found');
});
test('chi ascolta viene avvisato solo se qualcosa cambia', () => {
  const store = createFollowedStore(memory().io);
  let calls = 0;
  const off = store.subscribe(() => {
    calls += 1;
  });
  store.follow(info(P1));
  store.follow(info(P1));
  store.setGone(P1, false);
  store.setGone(P2, true);
  assert.equal(calls, 1);
  store.setGone(P1, true);
  assert.equal(calls, 2);
  off();
  store.unfollow(P1);
  assert.equal(calls, 2);
});
test('spazio esaurito (QuotaExceededError): la modifica non si applica', () => {
  const { box, io } = memory();
  const store = createFollowedStore(io);
  store.follow(info(P1));
  box.outcome = 'full';
  const result = store.follow(info(P2));
  assert.deepEqual(result, { ok: false, reason: 'storage-full' });
  assert.equal(store.isFollowing(P2), false);
  assert.equal(store.unfollow(P1).reason, 'storage-full');
  assert.equal(store.isFollowing(P1), true);
});
test('salvataggio non disponibile: la modifica resta in memoria con saved false', () => {
  const store = createFollowedStore(memory(null, 'unavailable').io);
  const result = store.follow(info(P1));
  assert.equal(result.ok, true);
  assert.equal(result.saved, false);
  assert.equal(store.isFollowing(P1), true);
});
test('limite di seguiti nello store', () => {
  const store = createFollowedStore(memory().io, { max: 2 });
  assert.equal(store.follow(info(P1)).ok, true);
  assert.equal(store.follow(info(P2)).ok, true);
  assert.deepEqual(store.follow(info(P3)), { ok: false, reason: 'full' });
});
