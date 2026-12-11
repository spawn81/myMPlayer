import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LISTENED_RATIO, MAX_PROGRESS_ENTRIES, RESUME_MIN_SECONDS, STORAGE_KEYS } from '../js/config.js';
import {
  categoryOf, clampSeek, createProgress, formatRate, getEntry, isListened, listGroups, markListened, mediaPositionState, nextRate, normalizeRate,
  prune, rateOptions, recordPosition, removeEntry, resetPosition, restoreProgress, resumePosition, serializeProgress,
} from '../js/progress.js';
const A = 'aaaaaaaaaaa';
const B = 'bbbbbbbbbbb';
const C = 'ccccccccccc';
const ep = (id, extra = {}) => ({ id, title: `Episodio ${id}`, channel: 'Canale', ...extra });
const record = (state, id, position, duration, now = 1000) => recordPosition(state, ep(id), position, duration, now).state;
/* ---------- soglie ---------- */
test('chiavi di salvataggio dedicate', () => {
  assert.equal(STORAGE_KEYS.progress, 'myMPlayer.progress');
  assert.equal(STORAGE_KEYS.rate, 'myMPlayer.rate');
});
test('isListened: 95 % della durata oppure ultimi 30 secondi', () => {
  assert.equal(LISTENED_RATIO, 0.95);
  assert.equal(isListened(2700 * 0.95, 2700), true); // 45 min al 95 %
  assert.equal(isListened(2700 * 0.95 - 1, 2700), false);
  assert.equal(isListened(280, 300), true); // 5 min: ultimi 30 s (270) prima del 95 % (285)
  assert.equal(isListened(269, 300), false);
  assert.equal(isListened(5130, 5400), true); // 90 min: conta il 95 %, non gli ultimi 30 s
  assert.equal(isListened(5129, 5400), false);
});
test('isListened: durata breve e valori non validi non danno "ascoltato" a inizio episodio', () => {
  assert.equal(isListened(1, 30), false);
  assert.equal(isListened(0, 100), false);
  assert.equal(isListened(29, 30), true);
  for (const bad of [Number.NaN, Infinity, -1, '10', null, undefined]) {
    assert.equal(isListened(bad, 100), false);
    assert.equal(isListened(50, bad), false);
  }
  assert.equal(isListened(50, 0), false);
});
/* ---------- registrazione ---------- */
test('recordPosition salva posizione e durata interi con titolo e canale', () => {
  const { state, becameListened } = recordPosition(createProgress(), ep(A), 754.8, 2710.4, 5000);
  assert.equal(becameListened, false);
  assert.deepEqual(getEntry(state, A), { position: 754, duration: 2710, updatedAt: 5000, done: false, title: `Episodio ${A}`, channel: 'Canale' });
  assert.equal(resumePosition(getEntry(state, A)), 754);
});
test('recordPosition: oltre la soglia l\'episodio è ascoltato e la posizione si azzera', () => {
  let state = record(createProgress(), A, 600, 2700);
  const result = recordPosition(state, ep(A), 2600, 2700, 9000);
  assert.equal(result.becameListened, true);
  assert.deepEqual([getEntry(result.state, A).done, getEntry(result.state, A).position], [true, 0]);
  assert.equal(resumePosition(getEntry(result.state, A)), 0);
  state = result.state;
  // Una voce finita non cambia più da sola (neanche se si riascolta dall'inizio).
  assert.equal(recordPosition(state, ep(A), 300, 2700).state, state);
  assert.equal(recordPosition(state, ep(A), 2650, 2700).becameListened, false);
});
test('recordPosition: sotto la soglia di ripresa non salva e non cancella una posizione più avanti', () => {
  const empty = createProgress();
  assert.equal(recordPosition(empty, ep(A), RESUME_MIN_SECONDS - 1, 1000).state, empty);
  const saved = record(empty, A, 754, 2700);
  assert.equal(recordPosition(saved, ep(A), 4, 2700).state, saved);
  assert.equal(getEntry(recordPosition(saved, ep(A), 800, 2700).state, A).position, 800);
});
test('recordPosition ignora id e numeri non validi e non cambia lo stato', () => {
  const state = createProgress();
  assert.equal(recordPosition(state, ep('corto'), 50, 100).state, state);
  assert.equal(recordPosition(state, null, 50, 100).state, state);
  for (const [p, d] of [[Number.NaN, 100], [50, Number.NaN], [50, 0], [-5, 100], [Infinity, 100], [50, Infinity], ['50', 100]]) {
    assert.equal(recordPosition(state, ep(A), p, d).state, state, `${p} ${d}`);
  }
});
test('recordPosition non riscrive se nulla è cambiato e conserva il titolo se il nuovo manca', () => {
  const state = record(createProgress(), A, 300, 1000);
  assert.equal(recordPosition(state, ep(A), 300.4, 1000).state, state);
  const again = recordPosition(state, { id: A, title: '', channel: '' }, 400, 1000, 2000).state;
  assert.equal(getEntry(again, A).title, `Episodio ${A}`);
  assert.equal(getEntry(again, A).channel, 'Canale');
});
test('markListened, removeEntry e resetPosition', () => {
  let state = record(createProgress(), A, 300, 1000);
  state = markListened(state, ep(A), 0, 3000);
  assert.deepEqual([getEntry(state, A).done, getEntry(state, A).position, getEntry(state, A).duration], [true, 0, 1000]);
  assert.equal(resetPosition(state, A), state); // una voce finita non si azzera con "dall'inizio"
  const progress = record(createProgress(), B, 300, 1000);
  assert.equal(getEntry(resetPosition(progress, B), B), null);
  assert.equal(getEntry(removeEntry(state, A), A), null);
  assert.equal(removeEntry(state, C), state);
  assert.equal(markListened(createProgress(), ep('x')).entries.size, 0);
  assert.equal(getEntry(markListened(createProgress(), ep(C)), C).done, true);
});
test('categoryOf e listGroups: In corso e Finiti, dal più recente', () => {
  let state = createProgress();
  state = record(state, A, 300, 1000, 10);
  state = record(state, B, 400, 1000, 30);
  state = markListened(state, ep(C), 900, 20);
  state = record(state, 'ddddddddddd', 3, 1000, 40); // sotto soglia: non compare
  const groups = listGroups(state);
  assert.deepEqual(groups.inProgress.map((e) => e.id), [B, A]);
  assert.deepEqual(groups.done.map((e) => e.id), [C]);
  assert.deepEqual([categoryOf(getEntry(state, A)), categoryOf(getEntry(state, C)), categoryOf(null)], ['progress', 'done', 'none']);
});
/* ---------- ripresa ---------- */
test('resumePosition: voce assente, finita o sotto soglia riparte da 0', () => {
  assert.equal(resumePosition(null), 0);
  assert.equal(resumePosition({ position: 900, duration: 1000, done: true }), 0);
  assert.equal(resumePosition({ position: 9.9, duration: 1000, done: false }), 0);
  assert.equal(resumePosition({ position: 10, duration: 1000, done: false }), 10);
  assert.equal(resumePosition({ position: 754.9, duration: 2700, done: false }), 754);
  assert.equal(resumePosition({ position: 2690, duration: 2700, done: false }), 0); // già nella zona "ascoltato"
  assert.equal(resumePosition({ position: Number.NaN, duration: 100, done: false }), 0);
});
/* ---------- potatura ---------- */
test('prune tiene le voci più recenti', () => {
  let state = createProgress();
  for (let i = 0; i < 5; i += 1) state = record(state, `v${String(i).padStart(10, '0')}`, 100, 1000, i + 1);
  const pruned = prune(state, 3);
  assert.deepEqual([...pruned.entries.keys()].sort(), ['v0000000002', 'v0000000003', 'v0000000004']);
  assert.equal(prune(state, 10), state);
});
test('recordPosition rispetta il tetto di voci', () => {
  let state = createProgress();
  for (let i = 0; i < 12; i += 1) state = recordPosition(state, ep(`v${String(i).padStart(10, '0')}`), 100, 1000, i + 1, 10).state;
  assert.equal(state.entries.size, 10);
  assert.equal(getEntry(state, 'v0000000000'), null);
  assert.ok(getEntry(state, 'v0000000011'));
  assert.equal(MAX_PROGRESS_ENTRIES, 500);
});
/* ---------- salvataggio e ripristino ---------- */
test('serialize -> restore: roundtrip con versione', () => {
  let state = record(createProgress(), A, 300, 1000, 10);
  state = markListened(state, ep(B), 500, 20);
  const raw = JSON.parse(JSON.stringify(serializeProgress(state)));
  assert.equal(raw.v, 1);
  assert.deepEqual(Object.keys(raw.entries).sort(), [A, B]);
  assert.deepEqual(restoreProgress(raw), state);
});
test('restoreProgress: contenitore anomalo o versione diversa dà uno stato vuoto', () => {
  for (const raw of [null, undefined, 5, 'x', [], {}, { v: 2, entries: {} }, { v: '1', entries: {} }, { v: 1 }, { v: 1, entries: [] }, { v: 1, entries: 'x' }]) {
    assert.equal(restoreProgress(raw).entries.size, 0, JSON.stringify(raw));
  }
});
test('restoreProgress scarta le voci corrotte e tiene le buone', () => {
  const good = { position: 120.7, duration: 900, updatedAt: 5, done: false, title: ' Titolo\u200b ', channel: 'C' };
  const raw = {
    v: 1,
    entries: {
      [A]: good,
      corto: good,
      [B]: { ...good, position: -1 },
      [C]: { ...good, duration: Number.POSITIVE_INFINITY },
      ddddddddddd: { ...good, updatedAt: 'ieri' },
      eeeeeeeeeee: { ...good, done: 'sì' },
      fffffffffff: 'testo',
      ggggggggggg: null,
      hhhhhhhhhhh: { ...good, title: 42, channel: {} },
    },
  };
  const state = restoreProgress(JSON.parse(JSON.stringify(raw)));
  assert.deepEqual([...state.entries.keys()].sort(), [A, 'hhhhhhhhhhh']);
  assert.deepEqual(getEntry(state, A), { position: 120, duration: 900, updatedAt: 5, done: false, title: 'Titolo', channel: 'C' });
  assert.equal(getEntry(state, 'hhhhhhhhhhh').title, 'hhhhhhhhhhh');
});
test('restoreProgress: una voce finita ha posizione 0; id come "constructor" e "__proto__" non rompono nulla', () => {
  const raw = JSON.parse('{"v":1,"entries":{"constructor":{"position":50,"duration":100,"updatedAt":1,"done":true,"title":"x","channel":""},"__proto__":{"position":1,"duration":1,"updatedAt":1,"done":false}}}');
  const state = restoreProgress(raw);
  assert.deepEqual([...state.entries.keys()], ['constructor']);
  assert.equal(getEntry(state, 'constructor').position, 0);
  assert.equal(({}).position, undefined);
});
test('restoreProgress applica il tetto partendo dalle voci meno recenti', () => {
  const entries = {};
  for (let i = 0; i < 8; i += 1) entries[`v${String(i).padStart(10, '0')}`] = { position: 100, duration: 1000, updatedAt: i, done: false, title: 't', channel: '' };
  const state = restoreProgress({ v: 1, entries }, 3);
  assert.deepEqual([...state.entries.keys()].sort(), ['v0000000005', 'v0000000006', 'v0000000007']);
});
/* ---------- salti ---------- */
test('clampSeek resta tra 0 e la durata', () => {
  assert.equal(clampSeek(100, -15, 1000), 85);
  assert.equal(clampSeek(100, 30, 1000), 130);
  assert.equal(clampSeek(10, -15, 1000), 0);
  assert.equal(clampSeek(990, 30, 1000), 1000);
  assert.equal(clampSeek(100, 30, 0), 130); // durata ignota: nessun tetto
  assert.equal(clampSeek(Number.NaN, 30, 1000), 30);
  assert.equal(clampSeek(-5, -15, 1000), 0);
  assert.equal(clampSeek(100, Number.NaN, 1000), 100);
  assert.equal(clampSeek(2000, 30, 1000), 1000);
});
/* ---------- velocità ---------- */
test('rateOptions: solo le velocità ammesse, con 1× sempre presente; senza risposta del player, tutte', () => {
  assert.deepEqual(rateOptions([0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]), [0.75, 1, 1.25, 1.5, 1.75, 2]);
  assert.deepEqual(rateOptions([1.5, 2]), [1, 1.5, 2]);
  for (const bad of [undefined, null, [], 'x', [3, 4], [Number.NaN]]) assert.deepEqual(rateOptions(bad), [0.75, 1, 1.25, 1.5, 1.75, 2]);
});
test('normalizeRate: valori sconosciuti tornano a 1×', () => {
  const options = [0.75, 1, 1.5];
  assert.equal(normalizeRate(1.5, options), 1.5);
  for (const bad of [1.25, '1.5', null, undefined, Number.NaN, 0, -1]) assert.equal(normalizeRate(bad, options), 1);
  assert.equal(normalizeRate(2), 2);
});
test('nextRate gira in ciclo e formatRate usa la virgola', () => {
  const options = [0.75, 1, 1.25];
  assert.equal(nextRate(0.75, options), 1);
  assert.equal(nextRate(1.25, options), 0.75);
  assert.equal(nextRate(9, options), 0.75);
  assert.equal(formatRate(1.25), '1,25×');
  assert.equal(formatRate(1), '1×');
});
/* ---------- Media Session ---------- */
test('mediaPositionState accetta solo dati validi e limita la posizione', () => {
  assert.deepEqual(mediaPositionState(100, 1000, 1.5), { duration: 1000, position: 100, playbackRate: 1.5 });
  assert.equal(mediaPositionState(1200, 1000, 1).position, 1000);
  assert.equal(mediaPositionState(-3, 1000, 1).position, 0);
  for (const args of [[1, 0, 1], [1, Number.NaN, 1], [Number.NaN, 10, 1], [1, 10, 0], [1, 10, Number.NaN], [1, Infinity, 1]]) assert.equal(mediaPositionState(...args), null);
});
