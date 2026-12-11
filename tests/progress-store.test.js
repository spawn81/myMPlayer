import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createProgressStore } from '../js/progress-store.js';
const A = 'aaaaaaaaaaa';
const B = 'bbbbbbbbbbb';
const ep = (id) => ({ id, title: `Ep ${id}`, channel: 'C' });
function memory(initial = null, outcomes = []) {
  const box = { data: initial, writes: 0, queue: outcomes.slice() };
  return {
    box,
    io: {
      read: () => box.data,
      write(data) {
        const outcome = box.queue.length > 0 ? box.queue.shift() : 'ok';
        if (outcome !== 'ok') return outcome;
        box.data = JSON.parse(JSON.stringify(data));
        box.writes += 1;
        return 'ok';
      },
    },
  };
}
const clock = () => {
  let t = 0;
  return () => (t += 1);
};
test('record salva su localStorage e si ritrova alla riapertura', () => {
  const { box, io } = memory();
  const store = createProgressStore(io, { now: clock() });
  assert.equal(store.record(ep(A), 754, 2700).saved, true);
  assert.equal(store.resumeAt(A), 754);
  assert.equal(box.data.v, 1);
  const reopened = createProgressStore(io);
  assert.equal(reopened.resumeAt(A), 754);
  assert.equal(reopened.entry(A).duration, 2700);
});
test('dati corrotti nel salvataggio: archivio vuoto, nessuna eccezione', () => {
  for (const data of ['testo', 42, { v: 9 }, { v: 1, entries: 3 }]) assert.equal(createProgressStore(memory(data).io).get().entries.size, 0);
});
test('avvisa solo quando cambia ciò che si vede, non a ogni posizione', () => {
  const store = createProgressStore(memory().io, { now: clock() });
  let calls = 0;
  store.subscribe(() => {
    calls += 1;
  });
  store.record(ep(A), 5, 1000); // sotto soglia: nulla
  assert.equal(calls, 0);
  store.record(ep(A), 100, 1000); // entra in "In corso"
  assert.equal(calls, 1);
  store.record(ep(A), 200, 1000);
  store.record(ep(A), 300, 1000);
  assert.equal(calls, 1);
  const result = store.record(ep(A), 990, 1000); // diventa ascoltato
  assert.equal(result.becameListened, true);
  assert.equal(calls, 2);
  assert.equal(store.isListened(A), true);
  store.remove(A);
  assert.equal(calls, 3);
  assert.equal(store.isListened(A), false);
  store.remove(A);
  assert.equal(calls, 3);
});
test('markListened a mano e a fine episodio; reset cancella la posizione', () => {
  const { box, io } = memory();
  const store = createProgressStore(io, { now: clock() });
  store.record(ep(A), 300, 1000);
  store.reset(A);
  assert.equal(store.entry(A), null);
  store.markListened(ep(B), 800);
  assert.equal(store.isListened(B), true);
  assert.equal(box.data.entries[B].done, true);
  assert.equal(store.resumeAt(B), 0);
  assert.deepEqual(store.groups().done.map((e) => e.id), [B]);
});
test('spazio esaurito: si pota la metà più vecchia e si riprova', () => {
  const { box, io } = memory(null, []);
  const store = createProgressStore(io, { now: clock() });
  for (let i = 0; i < 6; i += 1) store.record(ep(`v${String(i).padStart(10, '0')}`), 100, 1000);
  box.queue.push('full'); // il prossimo salvataggio fallisce, il successivo riesce
  const result = store.record(ep('v0000000009'), 100, 1000);
  assert.equal(result.saved, true);
  assert.equal(store.get().entries.size, 3);
  assert.ok(store.entry('v0000000009'));
  assert.equal(store.entry('v0000000000'), null);
  assert.equal(Object.keys(box.data.entries).length, 3);
});
test('spazio esaurito anche dopo la potatura o salvataggio non disponibile: resta in memoria, saved false', () => {
  const { io } = memory(null, ['full', 'full']);
  const store = createProgressStore(io, { now: clock() });
  assert.equal(store.record(ep(A), 100, 1000).saved, false);
  assert.equal(store.resumeAt(A), 100);
  const off = createProgressStore(memory(null, ['unavailable']).io);
  assert.equal(off.record(ep(B), 100, 1000).saved, false);
  assert.equal(off.resumeAt(B), 100);
});
test('il tetto di voci vale anche nell\'archivio', () => {
  const store = createProgressStore(memory().io, { now: clock(), max: 4 });
  for (let i = 0; i < 9; i += 1) store.record(ep(`v${String(i).padStart(10, '0')}`), 100, 1000);
  assert.equal(store.get().entries.size, 4);
});
