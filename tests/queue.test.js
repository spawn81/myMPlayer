import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createQueue, currentItem, hasNext, hasPrevious, idsOf, playNow, previousAction, setCurrentById, setCurrentIndex, updateItem,
} from '../js/queue.js';

const A = 'aaaaaaaaaaa';
const B = 'bbbbbbbbbbb';
const C = 'ccccccccccc';
const items = [A, B, C].map((id) => ({ id, title: `t-${id}`, channel: 'ch' }));

test('coda vuota', () => {
  const q = createQueue();
  assert.equal(currentItem(q), null);
  assert.equal(hasNext(q), false);
  assert.equal(hasPrevious(q), false);
});

test('playNow parte dall\'elemento scelto', () => {
  const q = playNow(items, B);
  assert.deepEqual(idsOf(q), [A, B, C]);
  assert.equal(currentItem(q).id, B);
  assert.equal(hasNext(q), true);
  assert.equal(hasPrevious(q), true);
});

test('playNow con id sconosciuto parte dal primo; elenco vuoto non ha indice', () => {
  assert.equal(playNow(items, 'zzzzzzzzzzz').index, 0);
  assert.equal(playNow([], A).index, -1);
});

test('playNow scarta id non validi e duplicati, completa i campi mancanti', () => {
  const q = playNow([{ id: A }, { id: A, title: 'dup' }, { id: 'x' }, null, { id: B, title: 'b' }], A);
  assert.deepEqual(q.items, [
    { id: A, title: A, channel: '' },
    { id: B, title: 'b', channel: '' },
  ]);
});

test('playNow non modifica l\'elenco di partenza', () => {
  const copy = JSON.parse(JSON.stringify(items));
  playNow(items, B);
  assert.deepEqual(items, copy);
});

test('setCurrentIndex e setCurrentById', () => {
  const q = playNow(items, A);
  assert.equal(setCurrentIndex(q, 2).index, 2);
  assert.equal(setCurrentIndex(q, 9), q);
  assert.equal(setCurrentIndex(q, -1), q);
  assert.equal(setCurrentIndex(q, 1.5), q);
  assert.equal(setCurrentById(q, C).index, 2);
  assert.equal(setCurrentById(q, 'zzzzzzzzzzz'), q);
  assert.equal(q.index, 0);
});

test('limiti di hasNext e hasPrevious', () => {
  const q = playNow(items, C);
  assert.equal(hasNext(q), false);
  assert.equal(hasPrevious(playNow(items, A)), false);
});

test('updateItem cambia solo titolo e canale non vuoti', () => {
  const q = playNow(items, A);
  const u = updateItem(q, B, { title: 'nuovo', channel: '' });
  assert.equal(u.items[1].title, 'nuovo');
  assert.equal(u.items[1].channel, 'ch');
  assert.equal(u.index, 0);
  assert.equal(q.items[1].title, `t-${B}`);
  assert.equal(updateItem(q, B, { title: `t-${B}` }), q);
  assert.equal(updateItem(q, 'zzzzzzzzzzz', { title: 'x' }), q);
  assert.equal(updateItem(q, B, { title: 5 }), q);
});

test('previousAction: oltre 3 s o al primo brano riparte, altrimenti precedente', () => {
  const middle = playNow(items, B);
  assert.equal(previousAction(middle, 3.1), 'restart');
  assert.equal(previousAction(middle, 3), 'previous');
  assert.equal(previousAction(middle, 0), 'previous');
  assert.equal(previousAction(playNow(items, A), 0), 'restart');
  assert.equal(previousAction(createQueue(), 0), 'restart');
});
