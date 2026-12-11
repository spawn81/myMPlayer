import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readdirSync, readFileSync } from 'node:fs';
import { MAX_QUEUE_LENGTH, MAX_TITLE_LENGTH } from '../js/config.js';
import {
  addItems, clearQueue, createQueue, currentItem, hasNext, hasPrevious, idsOf, insertManyAfterCurrent, isFull, markUnplayable, moveDown, moveItem, moveUp,
  nextPlayableIndex, playItem, playNow, previousAction, removeAt, restoreQueue, serializeQueue, setCurrentById, setCurrentIndex, updateItem,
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

/* ---------- fase 2: modifiche alla coda ---------- */
const D = 'ddddddddddd';
const E = 'eeeeeeeeeee';
const track = (id) => ({ id, title: `t-${id}`, channel: 'ch' });
const ids = (queue) => idsOf(queue);

test('addItems su coda vuota: il primo brano diventa corrente', () => {
  const r = addItems(createQueue(), [track(A), track(B)]);
  assert.deepEqual(ids(r.queue), [A, B]);
  assert.equal(r.queue.index, 0);
  assert.equal(r.added.length, 2);
});
test('addItems accoda in fondo e non cambia il brano corrente', () => {
  const q = playNow(items, B);
  const r = addItems(q, [track(D), track(E)]);
  assert.deepEqual(ids(r.queue), [A, B, C, D, E]);
  assert.equal(currentItem(r.queue).id, B);
  assert.deepEqual(ids(q), [A, B, C]);
});
test('addItems: duplicati ignorati e contati, anche dentro la stessa richiesta', () => {
  const q = playNow(items, A);
  const r = addItems(q, [track(B), track(D), track(D), { id: 'corto' }, null]);
  assert.deepEqual(ids(r.queue), [A, B, C, D]);
  assert.equal(r.duplicates, 2);
  assert.equal(r.rejected, 0);
  const none = addItems(q, [track(A)]);
  assert.equal(none.queue, q);
  assert.equal(none.duplicates, 1);
});
test('addItems rispetta il limite e conta i rifiutati', () => {
  const q = playNow(items, A);
  const r = addItems(q, [track(D), track(E)], 4);
  assert.deepEqual(ids(r.queue), [A, B, C, D]);
  assert.equal(r.rejected, 1);
  assert.equal(isFull(r.queue, 4), true);
  const full = addItems(r.queue, [track(E)], 4);
  assert.equal(full.queue, r.queue);
  assert.equal(full.added.length, 0);
  assert.equal(full.rejected, 1);
});
test('il limite predefinito è quello di config e vale anche su playNow e restoreQueue', () => {
  const many = Array.from({ length: MAX_QUEUE_LENGTH + 20 }, (_, i) => track(`v${String(i).padStart(10, '0')}`));
  assert.equal(playNow(many, many[0].id).items.length, MAX_QUEUE_LENGTH);
  assert.equal(addItems(createQueue(), many).queue.items.length, MAX_QUEUE_LENGTH);
  assert.equal(restoreQueue({ v: 1, index: 0, items: many }).items.length, MAX_QUEUE_LENGTH);
});
test('addItems limita le lunghezze di titolo e canale', () => {
  const long = 'x'.repeat(MAX_TITLE_LENGTH + 50);
  const r = addItems(createQueue(), [{ id: A, title: long, channel: long }]);
  assert.equal(r.queue.items[0].title.length, MAX_TITLE_LENGTH);
  assert.equal(r.queue.items[0].channel.length, MAX_TITLE_LENGTH);
});
test('playItem: inserisce dopo il corrente, ci passa se già in coda, rispetta il limite', () => {
  const q = playNow(items, B);
  const inserted = playItem(q, track(D));
  assert.equal(inserted.status, 'inserted');
  assert.deepEqual(ids(inserted.queue), [A, B, D, C]);
  assert.equal(currentItem(inserted.queue).id, D);
  const existing = playItem(q, track(C));
  assert.equal(existing.status, 'existing');
  assert.deepEqual(ids(existing.queue), [A, B, C]);
  assert.equal(existing.queue.index, 2);
  assert.equal(playItem(q, track(D), 3).status, 'full');
  assert.equal(playItem(q, { id: 'x' }).status, 'invalid');
  const first = playItem(createQueue(), track(A));
  assert.deepEqual([ids(first.queue), first.queue.index], [[A], 0]);
});
test('removeAt: prima del corrente sposta l\'indice indietro', () => {
  const r = removeAt(playNow(items, C), 0);
  assert.deepEqual(ids(r.queue), [B, C]);
  assert.equal(r.queue.index, 1);
  assert.equal(currentItem(r.queue).id, C);
  assert.equal(r.removedCurrent, false);
  assert.equal(r.removed.id, A);
});
test('removeAt: dopo il corrente lascia l\'indice', () => {
  const r = removeAt(playNow(items, A), 2);
  assert.deepEqual(ids(r.queue), [A, B]);
  assert.equal(r.queue.index, 0);
  assert.equal(r.removedCurrent, false);
});
test('removeAt del corrente: passa al successivo', () => {
  const r = removeAt(playNow(items, B), 1);
  assert.deepEqual(ids(r.queue), [A, C]);
  assert.equal(currentItem(r.queue).id, C);
  assert.equal(r.removedCurrent, true);
  assert.equal(r.ended, false);
});
test('removeAt del corrente che era l\'ultimo: la coda finisce e il corrente è il precedente', () => {
  const r = removeAt(playNow(items, C), 2);
  assert.deepEqual(ids(r.queue), [A, B]);
  assert.equal(r.queue.index, 1);
  assert.equal(r.ended, true);
});
test('removeAt dell\'unico brano svuota la coda; posizioni non valide non fanno nulla', () => {
  const single = playNow([track(A)], A);
  const r = removeAt(single, 0);
  assert.deepEqual([r.queue.items, r.queue.index, r.ended], [[], -1, true]);
  for (const bad of [-1, 1, 1.5, NaN, undefined]) {
    const none = removeAt(single, bad);
    assert.equal(none.queue, single);
    assert.equal(none.removed, null);
  }
});
test('moveUp e moveDown cambiano l\'ordine e la coda originale resta intatta', () => {
  const q = playNow(items, A);
  assert.deepEqual(ids(moveDown(q, 0)), [B, A, C]);
  assert.deepEqual(ids(moveUp(q, 2)), [A, C, B]);
  assert.deepEqual(ids(q), [A, B, C]);
});
test('sposta su/giù ai bordi: nessun cambiamento (stessa coda)', () => {
  const q = playNow(items, B);
  assert.equal(moveUp(q, 0), q);
  assert.equal(moveDown(q, 2), q);
  assert.equal(moveItem(q, 1, 1), q);
  assert.equal(moveItem(q, 5, 0), q);
  assert.equal(moveItem(q, 0, -1), q);
  assert.equal(moveItem(q, 0.5, 1), q);
});
test('lo spostamento fa seguire l\'indice al brano corrente', () => {
  const four = playNow([...items, track(D)], A).items;
  const at = (index) => ({ items: four, index });
  assert.equal(moveItem(at(1), 1, 2).index, 2);
  assert.equal(moveItem(at(1), 0, 1).index, 0);
  assert.equal(moveItem(at(1), 0, 3).index, 0);
  assert.equal(moveItem(at(1), 3, 0).index, 2);
  assert.equal(moveItem(at(1), 2, 3).index, 1);
  assert.equal(moveItem(at(1), 2, 0).index, 2);
  for (let index = 0; index < 4; index += 1) {
    for (let from = 0; from < 4; from += 1) {
      for (let to = 0; to < 4; to += 1) {
        const moved = moveItem(at(index), from, to);
        assert.equal(currentItem(moved).id, four[index].id, `${index} ${from}->${to}`);
      }
    }
  }
});
test('clearQueue restituisce una coda vuota', () => {
  const q = clearQueue();
  assert.deepEqual([q.items, q.index], [[], -1]);
});
test('markUnplayable segna il brano e lo lascia in coda; nextPlayableIndex lo salta', () => {
  const q = playNow(items, A);
  const marked = markUnplayable(q, B);
  assert.equal(marked.items[1].unplayable, true);
  assert.equal(marked.items.length, 3);
  assert.equal(q.items[1].unplayable, undefined);
  assert.equal(markUnplayable(marked, B), marked);
  assert.equal(markUnplayable(q, 'zzzzzzzzzzz'), q);
  assert.equal(nextPlayableIndex(marked, 0), 2);
  assert.equal(nextPlayableIndex(markUnplayable(marked, C), 0), -1);
  assert.equal(nextPlayableIndex(marked, 2), -1);
  const freed = markUnplayable(marked, B, false);
  assert.equal(freed.items[1].unplayable, undefined);
  assert.equal(nextPlayableIndex(freed, 0), 1);
});
test('updateItem conserva il segno di non riproducibile', () => {
  const q = markUnplayable(playNow(items, A), B);
  assert.equal(updateItem(q, B, { title: 'nuovo' }).items[1].unplayable, true);
});
test('serializzazione e ripristino: andata e ritorno', () => {
  const q = markUnplayable(playNow(items, B), C);
  const copy = JSON.parse(JSON.stringify(serializeQueue(q)));
  assert.deepEqual(restoreQueue(copy), q);
});
test('restoreQueue: dati corrotti o di altra forma danno una coda vuota', () => {
  const empty = { items: [], index: -1 };
  const good = { id: A, title: 'a', channel: 'c' };
  const bad = [null, undefined, 5, 'x', [], {}, { v: 2, items: [good], index: 0 }, { v: 1, items: 'no', index: 0 }, { v: 1, items: [], index: 0 },
    { v: 1, items: [null, 3, { id: 'corto' }, { id: 5 }], index: 0 }];
  for (const raw of bad) assert.deepEqual(restoreQueue(raw), empty, JSON.stringify(raw));
});
test('restoreQueue: scarta le voci non valide e duplicate e ripara indice e testi', () => {
  const raw = {
    v: 1,
    index: 4,
    items: [{ id: A, title: 'a', channel: 'c' }, { id: 'no' }, { id: A, title: 'dup' }, { id: B, title: 5, channel: null, unplayable: 'si' }, { id: C, title: 'c', unplayable: true }],
  };
  const q = restoreQueue(raw);
  assert.deepEqual(q.items, [
    { id: A, title: 'a', channel: 'c' },
    { id: B, title: B, channel: '' },
    { id: C, title: 'c', channel: '', unplayable: true },
  ]);
  assert.equal(currentItem(q).id, C);
  for (const index of [-1, 99, 1.5, '1', null]) assert.equal(restoreQueue({ ...raw, index }).index, 0);
});
test('restoreQueue limita i testi lunghi', () => {
  const long = 'y'.repeat(MAX_TITLE_LENGTH * 3);
  const q = restoreQueue({ v: 1, index: 0, items: [{ id: A, title: long, channel: long }] });
  assert.equal(q.items[0].title.length, MAX_TITLE_LENGTH);
  assert.equal(q.items[0].channel.length, MAX_TITLE_LENGTH);
});
test('restoreQueue ignora proprietà ereditate o inattese', () => {
  const raw = JSON.parse('{"v":1,"index":0,"__proto__":{"polluted":true},"items":[{"id":"aaaaaaaaaaa","title":"a","extra":"x","__proto__":{"channel":"zz"}}]}');
  const q = restoreQueue(raw);
  assert.deepEqual(q.items, [{ id: A, title: 'a', channel: '' }]);
  assert.equal({}.polluted, undefined);
});
test('sicurezza statica: nessun innerHTML, eval o console nei file sotto js/', () => {
  const files = [];
  for (const dir of ['js', 'js/ui']) {
    for (const name of readdirSync(new URL(`../${dir}/`, import.meta.url))) {
      if (name.endsWith('.js')) files.push(`${dir}/${name}`);
    }
  }
  const forbidden = /innerHTML|outerHTML|insertAdjacent|document\.write|\beval\(|new Function|console\./;
  for (const file of files) {
    const text = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    assert.equal(forbidden.test(text), false, file);
  }
});
test('insertManyAfterCurrent inserisce dopo il corrente in ordine e parte dal primo', () => {
  const q = playNow(items, A);
  const D = 'ddddddddddd';
  const E = 'eeeeeeeeeee';
  const r = insertManyAfterCurrent(q, [{ id: D, title: 'D' }, { id: E, title: 'E' }]);
  assert.deepEqual(idsOf(r.queue), [A, D, E, B, C]);
  assert.equal(r.queue.index, 1);
  assert.equal(r.startId, D);
  assert.equal(r.added.length, 2);
  assert.equal(r.total, 2);
});
test('insertManyAfterCurrent salta duplicati, anche ripetuti nell\'elenco, e parte dal primo presente', () => {
  const q = playNow(items, A);
  const D = 'ddddddddddd';
  const r = insertManyAfterCurrent(q, [{ id: C, title: 'C' }, { id: D, title: 'D' }, { id: D, title: 'D' }, { id: 'x' }]);
  assert.deepEqual(idsOf(r.queue), [A, D, B, C]);
  assert.equal(r.duplicates, 1);
  assert.equal(r.total, 2);
  assert.equal(currentItem(r.queue).id, C);
});
test('insertManyAfterCurrent rispetta il limite', () => {
  const q = playNow(items, A);
  const r = insertManyAfterCurrent(q, [{ id: 'ddddddddddd' }, { id: 'eeeeeeeeeee' }, { id: 'fffffffffff' }], 5);
  assert.equal(r.queue.items.length, 5);
  assert.equal(r.added.length, 2);
  assert.equal(r.rejected, 1);
  assert.equal(r.total, 3);
});
test('insertManyAfterCurrent con coda piena e nessun presente non cambia nulla', () => {
  const q = playNow(items, A);
  const r = insertManyAfterCurrent(q, [{ id: 'ddddddddddd' }], 3);
  assert.equal(r.queue, q);
  assert.equal(r.startId, null);
  assert.equal(r.rejected, 1);
});
test('insertManyAfterCurrent su coda vuota parte da 0 e non modifica la coda originale', () => {
  const q = createQueue();
  const r = insertManyAfterCurrent(q, items);
  assert.deepEqual(idsOf(r.queue), [A, B, C]);
  assert.equal(r.queue.index, 0);
  assert.deepEqual(q, { items: [], index: -1 });
});
test('insertManyAfterCurrent: se il primo è il brano corrente lo conserva e accoda gli altri dopo di lui', () => {
  const q = playNow(items, B);
  const D = 'ddddddddddd';
  const E = 'eeeeeeeeeee';
  const r = insertManyAfterCurrent(q, [{ id: B, title: 'B' }, { id: D, title: 'D' }, { id: E, title: 'E' }]);
  assert.deepEqual(idsOf(r.queue), [A, B, D, E, C]);
  assert.equal(r.queue.index, q.index);
  assert.equal(currentItem(r.queue).id, B);
  assert.equal(r.startId, B);
  assert.equal(r.duplicates, 1);
  assert.deepEqual(r.added.map((item) => item.id), [D, E]);
  assert.equal(r.continuesCurrent, true);
});
test('insertManyAfterCurrent: continuesCurrent è false se il primo non è il corrente o è non riproducibile', () => {
  const q = playNow(items, A);
  assert.equal(insertManyAfterCurrent(q, [{ id: 'ddddddddddd' }]).continuesCurrent, false);
  assert.equal(insertManyAfterCurrent(q, [{ id: C }]).continuesCurrent, false);
  assert.equal(insertManyAfterCurrent(q, [{ id: 'ddddddddddd' }, { id: A }]).continuesCurrent, false);
  assert.equal(insertManyAfterCurrent(createQueue(), items).continuesCurrent, false);
  assert.equal(insertManyAfterCurrent(q, []).continuesCurrent, false);
  assert.equal(insertManyAfterCurrent(markUnplayable(q, A), [{ id: A }]).continuesCurrent, false);
});
test('insertManyAfterCurrent: elenco fatto solo del brano corrente non cambia la coda', () => {
  const q = playNow(items, B);
  const r = insertManyAfterCurrent(q, [{ id: B }]);
  assert.deepEqual(idsOf(r.queue), [A, B, C]);
  assert.equal(r.queue.index, 1);
  assert.equal(r.continuesCurrent, true);
});
