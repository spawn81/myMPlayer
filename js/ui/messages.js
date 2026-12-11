import { MAX_QUEUE_LENGTH } from '../config.js';
export const MESSAGES = Object.freeze({
  noKey: 'Per cercare serve una chiave API. Puoi comunque incollare un link YouTube.',
  quota: 'Le ricerche di oggi sono esaurite. Tornano disponibili intorno alle 09:00. Coda, playlist e link funzionano ancora.',
  network: 'Non riesco a collegarmi. Controlla la connessione e riprova.',
  offline: 'Sei offline. Puoi consultare coda e playlist.',
  keyRejected: 'La chiave non è valida o non è abilitata per questo sito.',
  playerFailed: 'Il player di YouTube non si carica. Controlla la connessione.',
  playerLoading: 'Caricamento del player…',
  unplayable: 'Video non incorporabile, salto al successivo',
  unplayableLast: 'Video non incorporabile. Fine della coda.',
  endOfQueue: 'Fine della coda',
  noPlayable: 'Nessun brano riproducibile in coda.',
  refererMissing: "Apri l'app dall'indirizzo del sito, non dal file.",
  autoplayBlocked: "Il browser ha bloccato l'avvio automatico. Tocca Play per riprodurre.",
  queueCleared: 'Coda svuotata.',
  queueRestored: 'Coda ripristinata.',
  playerNotReady: 'Il player non è ancora pronto. Riprova tra un istante.',
});

const SHORT_TITLE_LENGTH = 60;
export function quoted(title) {
  const text = title.length > SHORT_TITLE_LENGTH ? `${title.slice(0, SHORT_TITLE_LENGTH)}…` : title;
  return `«${text}»`;
}
export const queueFullMessage = (max) => `La coda è piena: massimo ${max} brani.`;
/** Esito di addItems -> testo per toast; `first` è il primo elemento che si voleva aggiungere. */
export function addResultMessage(result, first) {
  const { added, duplicates, rejected } = result;
  const title = quoted(first.title || first.id);
  if (added.length === 1 && rejected === 0 && duplicates === 0) return `${title} aggiunto in coda.`;
  if (added.length === 0 && rejected > 0) return queueFullMessage(MAX_QUEUE_LENGTH);
  if (added.length === 0) return duplicates === 1 ? `${title} è già in coda.` : 'Questi brani sono già in coda.';
  const parts = [`${added.length} aggiunti in coda`];
  if (duplicates > 0) parts.push(`${duplicates} già presenti`);
  if (rejected > 0) parts.push(`${rejected} non aggiunti: coda piena`);
  return `${parts.join(', ')}.`;
}

/** Esito di insertManyAfterCurrent -> testo per toast ("Riproduci tutti"). */
export function playAllMessage(result) {
  const { added, duplicates, rejected, total, continuesCurrent } = result;
  const start = continuesCurrent ? 'Il brano in corso continua.' : 'Parte il primo.';
  if (added.length === 0 && rejected > 0) return queueFullMessage(MAX_QUEUE_LENGTH);
  if (added.length === 0) return `Questi brani sono già in coda. ${start}`;
  const noun = added.length === 1 ? '1 brano' : `${added.length} brani`;
  const dup = duplicates > 0 ? ` (${duplicates} già presenti)` : '';
  if (rejected > 0) return `Aggiunti ${added.length} di ${total}: coda piena${dup}. ${start}`;
  return `Aggiunti ${noun}${dup}. ${start}`;
}
/** Testo italiano per un ApiError; non contiene mai la chiave né l'URL della richiesta. */
export function apiErrorMessage(error) {
  switch (error?.kind) {
    case 'no-key':
      return MESSAGES.noKey;
    case 'quota':
      return MESSAGES.quota;
    case 'invalid-key':
    case 'forbidden':
      return MESSAGES.keyRejected;
    case 'network':
      return navigator.onLine === false ? MESSAGES.offline : MESSAGES.network;
    default:
      return `Qualcosa è andato storto${error?.status ? ` (errore ${error.status})` : ''}. Riprova più tardi.`;
  }
}
