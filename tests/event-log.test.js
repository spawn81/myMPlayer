import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appendEntry, createEventLog, formatEntry, formatLog, formatTimestamp, makeEntry, MAX_ENTRIES, parseLog } from '../js/event-log.js';

function memory(initial = null) {
  const box = { text: initial, writes: 0 };
  return { box, read: () => box.text, write: (text) => { box.text = text; box.writes += 1; } };
}

test('makeEntry normalizza e tronca', () => {
  const entry = makeEntry(12.9, 'x'.repeat(100), 'e\nvento', 'd'.repeat(500));
  assert.equal(entry.t, 12);
  assert.equal(entry.c.length, 24);
  assert.equal(entry.e, 'e vento');
  assert.equal(entry.d.length, 80);
  assert.equal(makeEntry(NaN, null, undefined).t, 0);
});

test('appendEntry: buffer circolare a max voci', () => {
  let list = [];
  for (let i = 0; i < 250; i += 1) list = appendEntry(list, makeEntry(i, 'c', 'e', String(i)));
  assert.equal(list.length, MAX_ENTRIES);
  assert.equal(list[0].d, '50');
  assert.equal(list.at(-1).d, '249');
});

test('appendEntry: rispetta il limite di dimensione e tiene almeno la voce nuova', () => {
  let list = [];
  for (let i = 0; i < 20; i += 1) list = appendEntry(list, makeEntry(i, 'c', 'e', 'x'.repeat(50)), { maxBytes: 600 });
  assert.ok(JSON.stringify(list).length <= 600);
  assert.equal(list.at(-1).t, 19);
  assert.equal(appendEntry([], makeEntry(1, 'c', 'e', 'x'), { maxBytes: 1 }).length, 1);
});

test('parseLog scarta dati non validi', () => {
  assert.deepEqual(parseLog(null), []);
  assert.deepEqual(parseLog('non json'), []);
  assert.deepEqual(parseLog('{"a":1}'), []);
  const text = JSON.stringify([{ t: 1, c: 'a', e: 'b', d: 'c' }, { t: 'x' }, null, 5, { t: 2, c: 1, e: 'b', d: 'c' }]);
  assert.deepEqual(parseLog(text), [{ t: 1, c: 'a', e: 'b', d: 'c' }]);
});

test('formattazione', () => {
  const time = new Date(2025, 0, 31, 10, 5, 3, 7).getTime();
  assert.equal(formatTimestamp(time), '2025-01-31 10:05:03.007');
  assert.equal(formatTimestamp(NaN), '—');
  assert.equal(formatEntry(makeEntry(time, 'schermo acceso', 'state', 'PLAYING')), '2025-01-31 10:05:03.007 [schermo acceso] state PLAYING');
  assert.equal(formatEntry(makeEntry(time, 'c', 'pagehide')), '2025-01-31 10:05:03.007 [c] pagehide');
  assert.equal(formatLog([]), '');
  assert.equal(formatLog([makeEntry(time, 'c', 'a'), makeEntry(time, 'c', 'b')]).split('\n').length, 2);
});

test('createEventLog: registra, salva, ricarica e svuota', () => {
  const store = memory();
  let clock = 1000;
  const log = createEventLog({ read: store.read, write: store.write, now: () => (clock += 1), context: () => 'ctx' });
  log.record('state', 'PLAYING');
  log.record('cmd', 'loadPlaylist');
  assert.equal(log.entries().length, 2);
  assert.equal(log.entries()[0].c, 'ctx');
  const reloaded = createEventLog({ read: store.read, write: store.write });
  assert.deepEqual(reloaded.entries(), log.entries());
  log.clear();
  assert.equal(log.entries().length, 0);
  assert.equal(createEventLog({ read: store.read, write: store.write }).entries().length, 0);
});

test('createEventLog: errori di storage e di contesto non si propagano', () => {
  const log = createEventLog({
    read: () => { throw new Error('read'); },
    write: () => { throw new Error('write'); },
    context: () => { throw new Error('ctx'); },
  });
  log.record('state', 'PLAYING');
  assert.equal(log.entries().length, 1);
  assert.equal(log.entries()[0].c, '');
  assert.match(log.text(), /state PLAYING/);
});
