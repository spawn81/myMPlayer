import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  batchAria,
  batchBanner,
  batchHint,
  batchLabel,
  batchLastLine,
  FILTERS,
  ignoredLine,
  listRowLabel,
  listStatus,
  quotaLine,
  rowLabel,
  spotifyAnnounce,
  spotifyFileError,
  spotifyImportedMessage,
  spotifySummaryHead,
  spotifySummaryNotes,
  statusSentence,
  unmatchedReasonText,
  videoLine,
} from '../js/ui/match-messages.js';
import { importErrorMessage, skippedSuffix } from '../js/ui/messages.js';

test('frase di stato: zeri omessi, singolare e plurale', () => {
  assert.equal(statusSentence({ matched: 32, confirm: 8, unmatched: 60 }), '32 abbinati, 8 da confermare, 60 da abbinare');
  assert.equal(statusSentence({ matched: 1, confirm: 0, unmatched: 3 }), '1 abbinato, 3 da abbinare');
  assert.equal(statusSentence({ matched: 0, confirm: 0, unmatched: 0 }), '');
});
test('stato nell’elenco: "8 da confermare · 60 da abbinare" oppure null se tutti abbinati', () => {
  assert.equal(listStatus({ confirm: 8, unmatched: 60 }), '8 da confermare · 60 da abbinare');
  assert.equal(listStatus({ confirm: 0, unmatched: 100 }), '100 da abbinare');
  assert.equal(listStatus({ confirm: 0, unmatched: 0 }), null);
  assert.equal(listRowLabel('Rock', 100, { confirm: 8, unmatched: 60 }), 'Apri «Rock». 100 brani. 8 da confermare, 60 da abbinare');
  assert.equal(listRowLabel('Rock', 1, { confirm: 0, unmatched: 0 }), 'Apri «Rock». 1 brano. Tutti abbinati');
});
test('motivi dei brani da abbinare', () => {
  assert.equal(unmatchedReasonText({ kind: 'never', live: 0 }), 'Non ancora cercato');
  assert.equal(unmatchedReasonText({ kind: 'none', live: 0 }), 'Nessun risultato su YouTube');
  assert.equal(unmatchedReasonText({ kind: 'live', live: 3 }), 'Trovati solo video live (3)');
});
test('riga: titolo del video distinto da quello di Spotify, link incollato, etichette', () => {
  assert.equal(videoLine({ videoTitle: 'Titolo YT', videoChannel: 'Canale' }), 'Video: «Titolo YT» · Canale');
  assert.equal(videoLine({ videoTitle: 'Titolo YT', videoChannel: '' }), 'Video: «Titolo YT»');
  assert.equal(videoLine({ videoTitle: '', videoChannel: '' }), 'Video: link incollato');
  const item = { title: 'Song', channel: 'Band', spotify: { videoTitle: 'Song HD' } };
  assert.equal(rowLabel(item, 'abbinato', null), 'Riproduci da «Song», Band. Video: «Song HD». Abbinato');
  assert.equal(rowLabel({ title: 'Song', channel: 'Band' }, 'da-abbinare', { kind: 'never', live: 0 }), '«Song», Band. Da abbinare, non ancora cercato. Apri le azioni');
  assert.deepEqual(FILTERS.map((f) => f.label), ['Da confermare', 'Da abbinare', 'Abbinati']);
});
test('riepilogo dell’import', () => {
  const stats = { files: 2, playlists: 5, tracks: 412, ignoredLocal: 6, ignoredEpisodes: 3, empty: 1, discardedItems: 0 };
  const plan = { added: 5, items: 412, renamed: 1, overflow: 0, overLimit: [{ name: 'Grande', dropped: 31 }] };
  assert.equal(spotifySummaryHead(stats), '2 file letti: 5 playlist, 412 brani da abbinare.');
  assert.equal(spotifySummaryHead({ files: 1, playlists: 1, tracks: 1 }), '1 file letto: 1 playlist, 1 brano da abbinare.');
  assert.deepEqual(spotifySummaryNotes(stats, plan), [
    'Ignorati: 6 brani locali e 3 episodi di podcast.',
    '1 playlist vuota non importata.',
    'I nomi uguali a playlist che hai già diventano «Nome (2)».',
    "Oltre i limiti dell'app: 31 brani di «Grande» non importati.",
  ]);
  assert.deepEqual(spotifySummaryNotes({ ...stats, ignoredLocal: 0, ignoredEpisodes: 0, empty: 0 }, { ...plan, renamed: 0, overLimit: [] }), []);
  assert.equal(spotifyAnnounce(plan), '5 playlist, 412 brani da abbinare. Importa o Annulla');
  assert.equal(spotifyImportedMessage(plan), 'Importate 5 playlist da Spotify: 412 brani da abbinare.');
  assert.equal(ignoredLine({ local: 2, episodes: 1 }), 'Ignorati dal file: 2 brani locali, 1 episodio.');
  assert.equal(ignoredLine({ local: 0, episodes: 0 }), null);
});
test('errori per file e backup nel campo sbagliato (in tutti e due i versi)', () => {
  assert.equal(spotifyFileError('Playlist2.json', 'not-json'), '«Playlist2.json»: il file non è leggibile.');
  assert.match(spotifyFileError('dati.json', 'not-spotify'), /non sembra un file delle playlist di Spotify\. Cerca i file che iniziano con «Playlist»\./);
  assert.match(spotifyFileError('b.json', 'app-backup'), /backup di myMPlayer\. Usa «Importa un backup di myMPlayer» qui sotto\./);
  assert.equal(spotifyFileError('Playlist1.json', 'too-large'), '«Playlist1.json» supera 5 MB.');
  assert.equal(spotifyFileError('Playlist1.json', 'read'), 'Non riesco a leggere «Playlist1.json». Riprova.');
  assert.equal(importErrorMessage('spotify-file'), 'Questo è un file di Spotify. Usa «Importa da Spotify» qui sopra.');
});
test('pannello Abbinamento: etichette, numeri e quota', () => {
  assert.equal(batchLabel(25), 'Abbina i prossimi 25 brani (25 ricerche)');
  assert.equal(batchLabel(1), 'Abbina i prossimi 1 brano (1 ricerca)');
  assert.equal(batchAria('Rock', 25, 63), 'Abbina i prossimi 25 brani di «Rock». Usa 25 delle 63 ricerche rimaste oggi.');
  assert.equal(batchHint({ chosen: 25, n: 25, left: 63, never: 58 }), 'Dopo questo lotto te ne restano 38 oggi (stima). Brani mai cercati: 58.');
  assert.equal(batchHint({ chosen: 25, n: 8, left: 8, never: 58 }), 'Oggi ne restano solo 8: il lotto si ferma lì.');
  assert.equal(batchHint({ chosen: 25, n: 8, left: 63, never: 8 }), 'Restano solo 8 brani da cercare.');
  assert.equal(quotaLine(37, 100, false), 'Oggi: 37 ricerche su 100 (stima). Ne restano 63. Ogni brano usa 1 ricerca, in comune con Cerca.');
  assert.equal(quotaLine(100, 100, false), 'Le ricerche di oggi sono esaurite (segnalato da YouTube).');
  assert.equal(quotaLine(10, 100, true), 'Le ricerche di oggi sono esaurite (segnalato da YouTube).');
  assert.equal(batchLastLine(25, { matched: 21, unmatched: 4 }), 'Ultimo lotto: 25 brani cercati. 21 da confermare, 4 senza risultato adatto.');
});
test('banner di fine lotto', () => {
  const out = (status, done = 14, total = 25) => batchBanner({ status, done, total });
  assert.deepEqual(out('quota'), { role: 'status', text: 'Quota esaurita dopo 14 brani su 25. Gli altri 11 restano da cercare. Riprendi domani, intorno alle 09:00.', retry: false });
  assert.deepEqual(out('network', 7), { role: 'alert', text: 'Non riesco a collegarmi. Ho abbinato 7 brani su 25. Gli altri restano da cercare.', retry: true });
  assert.equal(out('invalid-key').settings, true);
  assert.equal(out('invalid-key').role, 'alert');
  assert.equal(out('storage-full').role, 'alert');
  assert.equal(out('completed'), null);
  assert.equal(out('stopped'), null);
});
test('coda del messaggio "senza video, saltati"', () => {
  assert.equal(skippedSuffix(0), '');
  assert.equal(skippedSuffix(60), ' 60 senza video, saltati.');
});
