import assert from 'node:assert/strict';
import { test } from 'node:test';
import { autoResumeOffer } from '../js/auto-resume.js';
import { RESUME_MIN_SECONDS } from '../js/config.js';
const A = 'aaaaaaaaaaa';
const B = 'bbbbbbbbbbb';
const episode = { id: B, title: 'Ep', channel: 'C', kind: 'episode' };
const entry = (extra = {}) => ({ position: 754, duration: 3000, updatedAt: 1, done: false, title: 'Ep', channel: 'C', ...extra });
const offer = (extra = {}) => autoResumeOffer({ previousId: A, item: episode, entry: entry(), currentTime: 0, ...extra });

test('passaggio automatico a un episodio con posizione utile: offre i secondi salvati', () => {
  assert.equal(offer(), 754);
  assert.equal(offer({ currentTime: RESUME_MIN_SECONDS - 1 }), 754);
});
test('avvio manuale (stesso id già scelto dalla pagina): nessuna offerta', () => {
  assert.equal(offer({ previousId: B }), 0);
});
test("ripresa già avvenuta (il player è oltre l'inizio): nessuna offerta", () => {
  assert.equal(offer({ currentTime: 754 }), 0);
  assert.equal(offer({ currentTime: RESUME_MIN_SECONDS }), 0);
});
test('musica o brano non riproducibile: nessuna offerta', () => {
  assert.equal(offer({ item: { id: B, title: 'Brano' } }), 0);
  assert.equal(offer({ item: { ...episode, unplayable: true } }), 0);
});
test('posizione assente, sotto soglia, finita o quasi finita: nessuna offerta', () => {
  assert.equal(offer({ entry: null }), 0);
  assert.equal(offer({ entry: entry({ position: RESUME_MIN_SECONDS - 1 }) }), 0);
  assert.equal(offer({ entry: entry({ position: 0, done: true }) }), 0);
  assert.equal(offer({ entry: entry({ position: 2990 }) }), 0);
});
test('input anomali: nessun errore', () => {
  assert.equal(autoResumeOffer({ previousId: A, item: null, entry: entry(), currentTime: 0 }), 0);
  assert.equal(offer({ currentTime: Number.NaN }), 754);
  assert.equal(offer({ currentTime: undefined }), 754);
});
