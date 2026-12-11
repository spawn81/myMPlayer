import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { MAX_PLAYLISTS } from '../js/config.js';
import { createLatest } from '../js/latest.js';
import { parseImport, planImport, sanitizeFileName } from '../js/playlist-io.js';
import { createPlaylistStore } from '../js/playlist-store.js';
import { appendPlaylists, cleanText, createPlaylist, createPlaylists, nameKey, replacePlaylists, validateName } from '../js/playlists.js';
import { importReplaceConfirmMessage, importReplaceResultMessage } from '../js/ui/messages.js';
const A = 'aaaaaaaaaaa';
const B = 'bbbbbbbbbbb';
const C = 'ccccccccccc';
let counter = 0;
const makeId = () => `n${(counter += 1)}`;
const item = (id) => ({ id, title: `t-${id}`, channel: '' });
function memory(outcome = 'ok') {
  const box = { data: null, outcome };
  return { box, io: { read: () => box.data, write: (data) => (box.outcome === 'ok' ? ((box.data = JSON.parse(JSON.stringify(data))), 'ok') : box.outcome) } };
}
/* ---------- S-01: caratteri invisibili ---------- */
const INVISIBLE = ['\u200b', '\u200c', '\u200d', '\u2060', '\u00ad', '\u3164', '\u2800', '\u115f', '\u1160', '\uffa0', '\ufeff', '\u{e0001}', '\u{e0041}', '\u{e007f}'];
test('S-01: un nome fatto solo di caratteri invisibili è vuoto', () => {
  for (const ch of INVISIBLE) {
    assert.equal(cleanText(ch, 60), '', `U+${ch.codePointAt(0).toString(16)}`);
    assert.equal(cleanText(`${ch}${ch}${ch}`, 60), '');
    assert.deepEqual(validateName(createPlaylists(), ch), { ok: false, reason: 'empty' });
  }
});
test('S-F4: nomi fatti solo di braille vuoto o riempitivi Hangul sono vuoti anche in import', () => {
  for (const ch of ['\u2800', '\u115f', '\u1160', '\uffa0']) {
    assert.equal(cleanText(ch, 60), '');
    assert.deepEqual(validateName(createPlaylists(), ch), { ok: false, reason: 'empty' });
    const file = JSON.stringify({ app: 'myMPlayer', version: 1, playlists: [{ name: ch, items: [{ id: A, title: 't' }] }] });
    assert.equal(parseImport(file).reason, 'nothing-valid');
  }
});
test('S-01: i caratteri invisibili in mezzo si tolgono e i controlli di direzione restano spazi', () => {
  for (const ch of INVISIBLE) assert.equal(cleanText(`A${ch}B`, 60), 'AB');
  assert.equal(cleanText('a\u202eb', 60), 'a b');
  assert.equal(cleanText('Caffè', 60), 'Caffè');
  assert.equal(cleanText('日本語', 60), '日本語');
});
test('S-01: due nomi che differiscono solo per un carattere invisibile sono duplicati', () => {
  const { state } = createPlaylist(createPlaylists(), 'AB', [], makeId);
  for (const ch of INVISIBLE) {
    assert.equal(nameKey(`A${ch}B`), nameKey('AB'));
    assert.deepEqual(validateName(state, `A${ch}B`), { ok: false, reason: 'duplicate' });
    assert.equal(createPlaylist(state, `A${ch}B`, [], makeId).reason, 'duplicate');
  }
});
test('S-01: file importato con nomi invisibili: scartati o riconosciuti come duplicati', () => {
  const file = (names) => JSON.stringify({ app: 'myMPlayer', version: 1, playlists: names.map((name) => ({ name, items: [{ id: A, title: 't' }] })) });
  assert.equal(parseImport(file(['\u200b', '\u3164\ufeff'])).reason, 'nothing-valid');
  const result = parseImport(file(['AB', 'A\u200bB', '\u2060']));
  assert.deepEqual(result.playlists.map((p) => p.name), ['AB', 'AB']);
  assert.equal(result.stats.discardedPlaylists, 1);
  const plan = planImport(createPlaylists(), result.playlists, { makeId });
  assert.deepEqual(plan.playlists.map((p) => p.name), ['AB', 'AB (2)']);
  assert.equal(plan.renamed, 1);
  // Anche se i dati non passano da parseImport.
  const raw = planImport(createPlaylists(), [{ name: 'AB', items: [] }, { name: 'A\u200bB', items: [] }, { name: '\u200b', items: [] }], { makeId });
  assert.deepEqual(raw.playlists.map((p) => p.name), ['AB', 'AB (2)']);
});
/* ---------- S-03: vince l'ultimo ---------- */
test('S-03: createLatest scarta le richieste superate o annullate', () => {
  const guard = createLatest();
  const first = guard.next();
  const second = guard.next();
  assert.equal(guard.isCurrent(first), false);
  assert.equal(guard.isCurrent(second), true);
  guard.cancel();
  assert.equal(guard.isCurrent(second), false);
  assert.equal(guard.isCurrent(guard.next()), true);
});
test('S-03: lettura lenta del primo file dopo il secondo: il secondo vince', async () => {
  const guard = createLatest();
  let shown = null;
  const pick = async (name, delay) => {
    const token = guard.next();
    await new Promise((resolve) => setTimeout(resolve, delay));
    if (!guard.isCurrent(token)) return;
    shown = name;
  };
  await Promise.all([pick('A', 20), pick('B', 1)]);
  assert.equal(shown, 'B');
});
/* ---------- S-04 ---------- */
test('S-04: planImport rigenera gli id che non rispettano il pattern o sono già usati', () => {
  const bad = ['../x', 'a b', '', 'x'.repeat(41), 'n9', 'n9'];
  let i = 0;
  const plan = planImport(createPlaylists(), [{ name: 'Uno', items: [] }, { name: 'Due', items: [] }], { makeId: () => bad[(i += 1) % bad.length] });
  const ids = plan.playlists.map((p) => p.id);
  assert.equal(new Set(ids).size, 2);
  for (const id of ids) assert.match(id, /^[\w-]{1,40}$/);
});
test('S-04: appendPlaylists ricontrolla id, nomi e brani', () => {
  const { state } = createPlaylist(createPlaylists(), 'Jazz', [], () => 'p1');
  const result = appendPlaylists(state, [
    { id: '../evil', name: 'Jazz', items: [item(A), { id: 'corto', title: 'x' }, item(A)] },
    { id: 'p1', name: 'Rock', items: [item(B)] },
    { id: 'ok-id', name: '\u200b', items: [] },
    { id: 'ok-id', name: 'Pop', items: 'non un array' },
    'testo',
  ]);
  assert.equal(result.added, 3);
  const added = result.state.playlists.slice(1);
  assert.deepEqual(added.map((p) => p.name), ['Jazz (2)', 'Rock', 'Pop']);
  const ids = result.state.playlists.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) assert.match(id, /^[\w-]{1,40}$/);
  assert.deepEqual(added[0].items.map((x) => x.id), [A]);
  assert.deepEqual(added[2].items, []);
});
test('S-04: sanitizeFileName lascia solo caratteri sicuri', () => {
  assert.equal(sanitizeFileName('myMPlayer-playlist-2025-03-09.json', 'x.json'), 'myMPlayer-playlist-2025-03-09.json');
  assert.equal(sanitizeFileName('../../etc/passwd', 'x.json'), 'etc-passwd');
  assert.equal(sanitizeFileName('a\\b:c*d?.json', 'x.json'), 'a-b-c-d-.json');
  assert.equal(sanitizeFileName('.hidden.json', 'x.json'), 'hidden.json');
  assert.equal(sanitizeFileName('\u202eevil\u0000.json', 'x.json'), 'evil-.json');
  assert.equal(sanitizeFileName('日本語', 'x.json'), 'x.json');
  assert.equal(sanitizeFileName('', 'x.json'), 'x.json');
  assert.equal(sanitizeFileName(null, 'x.json'), 'x.json');
  assert.equal(sanitizeFileName(`${'a'.repeat(300)}.json`, 'x.json').length <= 100, true);
  assert.ok(!sanitizeFileName('a/b\\c', 'x').includes('/'));
});
/* ---------- Annulla su Rimuovi brano ---------- */
test('removeTrack: undo rimette il brano al suo posto', () => {
  const store = createPlaylistStore(memory().io, makeId);
  const { playlist } = store.create('P', [item(A), item(B), item(C)]);
  const result = store.removeTrack(playlist.id, 1);
  assert.deepEqual(store.find(playlist.id).items.map((i) => i.id), [A, C]);
  assert.equal(result.undo(), true);
  assert.deepEqual(store.find(playlist.id).items.map((i) => i.id), [A, B, C]);
});
test('removeTrack: l\'undo scade alla prima altra modifica', () => {
  const { io, box } = memory();
  const store = createPlaylistStore(io, makeId);
  const { playlist } = store.create('P', [item(A), item(B)]);
  const result = store.removeTrack(playlist.id, 0);
  store.rename(playlist.id, 'Altro');
  assert.equal(result.undo(), false);
  assert.deepEqual(store.find(playlist.id).items.map((i) => i.id), [B]);
  assert.equal(box.data.playlists[0].name, 'Altro');
});
test('removeTrack: posizione errata non dà undo; undo con spazio esaurito non perde dati', () => {
  const { io, box } = memory();
  const store = createPlaylistStore(io, makeId);
  const { playlist } = store.create('P', [item(A)]);
  assert.equal(store.removeTrack(playlist.id, 5).ok, false);
  const result = store.removeTrack(playlist.id, 0);
  box.outcome = 'full';
  assert.equal(result.undo(), false);
  assert.deepEqual(store.find(playlist.id).items, []);
});
test('remove (elimina playlist) mantiene il suo undo', () => {
  const store = createPlaylistStore(memory().io, makeId);
  const { playlist } = store.create('P', [item(A)]);
  const result = store.remove(playlist.id);
  assert.equal(store.get().playlists.length, 0);
  assert.equal(result.undo(), true);
  assert.equal(store.get().playlists.length, 1);
});
/* ---------- Sostituisci tutto ---------- */
test('planImport replace: le playlist attuali non contano né per i nomi né per il limite', () => {
  let state = createPlaylists();
  for (let i = 0; i < MAX_PLAYLISTS; i += 1) state = createPlaylist(state, `P${i}`, [], makeId).state;
  const imported = [{ name: 'P0', items: [item(A)] }, { name: 'p0', items: [] }, { name: 'Nuova', items: [] }];
  const plan = planImport(state, imported, { mode: 'replace', makeId });
  assert.deepEqual(plan.playlists.map((p) => p.name), ['P0', 'p0 (2)', 'Nuova']);
  assert.deepEqual([plan.added, plan.renamed, plan.skipped, plan.overflow, plan.replaced], [3, 1, 0, 0, MAX_PLAYLISTS]);
  const merge = planImport(state, imported, { mode: 'merge', makeId });
  assert.equal(merge.added, 0);
  assert.equal(merge.overflow, 3);
  assert.equal(merge.replaced, 0);
});
test('replacePlaylists: sostituisce tutto, ricontrolla e conta', () => {
  let state = createPlaylists();
  state = createPlaylist(state, 'Vecchia', [item(A)], makeId).state;
  const result = replacePlaylists(state, [{ id: 'x1', name: 'Nuova', items: [item(B)] }, { id: 'x2', name: '  ', items: [] }]);
  assert.deepEqual([result.added, result.replaced], [1, 1]);
  assert.deepEqual(result.state.playlists.map((p) => [p.id, p.name]), [['x1', 'Nuova']]);
});
test('store.replaceAll: sostituisce, salva e l\'undo ripristina tutto com\'era', () => {
  const { io, box } = memory();
  const store = createPlaylistStore(io, makeId);
  store.create('Uno', [item(A)]);
  store.create('Due', [item(B)]);
  const before = store.get();
  const result = store.replaceAll([{ id: 'i1', name: 'Dal file', items: [item(C)] }]);
  assert.deepEqual([result.ok, result.added, result.replaced, result.saved], [true, 1, 2, true]);
  assert.deepEqual(store.get().playlists.map((p) => p.name), ['Dal file']);
  assert.deepEqual(box.data.playlists.map((p) => p.name), ['Dal file']);
  assert.equal(result.undo(), true);
  assert.equal(store.get(), before);
  assert.deepEqual(box.data.playlists.map((p) => p.name), ['Uno', 'Due']);
});
test('store.replaceAll: undo non vale dopo un\'altra modifica; spazio esaurito non cambia nulla', () => {
  const { io, box } = memory();
  const store = createPlaylistStore(io, makeId);
  store.create('Uno', []);
  const result = store.replaceAll([{ id: 'i1', name: 'Nuova', items: [] }]);
  store.create('Tre', []);
  assert.equal(result.undo(), false);
  assert.deepEqual(store.get().playlists.map((p) => p.name), ['Nuova', 'Tre']);
  box.outcome = 'full';
  assert.deepEqual(store.replaceAll([{ id: 'i2', name: 'Altra', items: [] }]), { ok: false, reason: 'storage-full' });
  assert.deepEqual(store.get().playlists.map((p) => p.name), ['Nuova', 'Tre']);
});
test('messaggi di "Sostituisci tutto"', () => {
  assert.equal(importReplaceConfirmMessage(3), 'Sostituire le 3 playlist attuali con quelle del file?');
  assert.equal(importReplaceConfirmMessage(1), 'Sostituire la playlist attuale con quelle del file?');
  const plan = { replaced: 2, added: 3, items: 41, overflow: 0 };
  assert.equal(importReplaceResultMessage(plan, { discardedPlaylists: 0, discardedItems: 0 }), 'Sostituite 2 playlist con 3 playlist, 41 brani.');
  assert.equal(importReplaceResultMessage(plan, { discardedPlaylists: 1, discardedItems: 2 }), 'Sostituite 2 playlist con 3 playlist, 41 brani; 3 scartati.');
});
/* ---------- controllo statico ---------- */
function sources(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? sources(join(dir, entry.name)) : entry.name.endsWith('.js') ? [join(dir, entry.name)] : []));
}
test('nessun innerHTML, eval, document.write né console.* nel codice dell\'app', () => {
  const forbidden = /\b(innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function|console\.)/;
  for (const file of sources(new URL('../js', import.meta.url).pathname)) {
    const lines = readFileSync(file, 'utf8').split('\n');
    lines.forEach((line, n) => assert.ok(!forbidden.test(line), `${file}:${n + 1}: ${line.trim()}`));
  }
});
