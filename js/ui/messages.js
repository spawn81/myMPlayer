import { MAX_FOLLOWED, MAX_IMPORT_BYTES, MAX_PLAYLISTS, MAX_PLAYLIST_ITEMS, MAX_PLAYLIST_NAME_LENGTH, MAX_QUEUE_LENGTH } from '../config.js';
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

/** Coda finale di un messaggio quando alcuni brani di una playlist non hanno ancora un video: " 60 senza video, saltati." */
export const skippedSuffix = (n) => (n > 0 ? ` ${n} senza video, saltati.` : '');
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
/* ---------- playlist ---------- */
const plural = (n, one, many) => (n === 1 ? `1 ${one}` : `${n} ${many}`);
export const trackCount = (n) => plural(n, 'brano', 'brani');
export const playlistCount = (n) => plural(n, 'playlist', 'playlist');
export const PLAYLIST_MESSAGES = Object.freeze({
  storageFull: 'Spazio esaurito nel browser: la modifica non è stata salvata. Esporta le playlist ed elimina quelle che non ti servono.',
  notSaved: 'Il browser non permette di salvare: le playlist resteranno solo finché l’app è aperta.',
  notFound: 'Questa playlist non esiste più.',
  playlistFull: `Hai raggiunto il massimo di ${MAX_PLAYLISTS} playlist.`,
  nothingToExport: 'Non ci sono playlist da esportare.',
  exportFailed: 'Non sono riuscito a creare il file. Riprova.',
  importRead: 'Non riesco a leggere il file.',
  importWorking: 'Lettura del file in corso…',
  playlistEmpty: 'La playlist è vuota.',
  restored: 'Playlist ripristinata.',
});
export function nameErrorMessage(reason) {
  switch (reason) {
    case 'empty':
      return 'Scrivi un nome.';
    case 'too-long':
      return `Il nome può avere al massimo ${MAX_PLAYLIST_NAME_LENGTH} caratteri.`;
    case 'duplicate':
      return 'Esiste già una playlist con questo nome.';
    case 'full':
      return PLAYLIST_MESSAGES.playlistFull;
    case 'storage-full':
      return PLAYLIST_MESSAGES.storageFull;
    default:
      return PLAYLIST_MESSAGES.notFound;
  }
}
export function importErrorMessage(reason) {
  switch (reason) {
    case 'too-large':
      return `Il file supera ${Math.round(MAX_IMPORT_BYTES / (1024 * 1024))} MB.`;
    case 'spotify-file':
      return 'Questo è un file di Spotify. Usa «Importa da Spotify» qui sopra.';
    case 'newer-version':
      return 'Il file viene da una versione più recente di myMPlayer: aggiorna l’app per importarlo.';
    case 'nothing-valid':
      return 'Il file non contiene playlist valide.';
    case 'read':
      return PLAYLIST_MESSAGES.importRead;
    default:
      return 'File non valido: non è un export di myMPlayer.';
  }
}
/** Riepilogo mostrato dopo aver scelto il file, prima di importare. */
export function importPreviewMessage(stats) {
  const base = `${playlistCount(stats.playlists)}, ${trackCount(stats.items)}.`;
  const dropped = stats.discardedPlaylists + stats.discardedItems;
  return dropped > 0 ? `${base} ${plural(dropped, 'elemento non valido verrà scartato', 'elementi non validi verranno scartati')}.` : base;
}
/** Esito di planImport + stats di parseImport -> testo ("Importate N playlist, M brani; K scartati"). */
export function importResultMessage(plan, stats) {
  const discarded = stats.discardedPlaylists + stats.discardedItems + plan.overflow;
  const head = `${plan.added === 1 ? 'Importata' : 'Importate'} ${playlistCount(plan.added)}, ${trackCount(plan.items)}`;
  const parts = [head];
  if (discarded > 0) parts.push(`${discarded} scartati`);
  if (plan.skipped > 0) parts.push(`${plural(plan.skipped, 'saltata perché già presente', 'saltate perché già presenti')}`);
  if (plan.renamed > 0) parts.push(`${plural(plan.renamed, 'rinominata', 'rinominate')}`);
  return `${parts.join('; ')}.`;
}
/** Domanda di conferma prima di "Sostituisci tutto". */
export const importReplaceConfirmMessage = (n) => (n === 1 ? 'Sostituire la playlist attuale con quelle del file?' : `Sostituire le ${n} playlist attuali con quelle del file?`);
/** Esito di planImport('replace') + stats -> testo del toast con Annulla. */
export function importReplaceResultMessage(plan, stats) {
  const discarded = stats.discardedPlaylists + stats.discardedItems + plan.overflow;
  const tail = discarded > 0 ? `; ${discarded} scartati` : '';
  return `Sostituite ${playlistCount(plan.replaced)} con ${playlistCount(plan.added)}, ${trackCount(plan.items)}${tail}.`;
}
/** Esito di addTracks -> testo per il toast; `first` è il primo brano che si voleva aggiungere. */
export function playlistAddMessage(result, playlistName, first) {
  const { added, duplicates, rejected } = result;
  const where = quoted(playlistName);
  if (added.length === 1 && duplicates === 0 && rejected === 0) return `${quoted(first.title || first.id)} aggiunto a ${where}.`;
  if (added.length === 0 && rejected > 0) return `${where} è piena: massimo ${MAX_PLAYLIST_ITEMS} brani.`;
  if (added.length === 0) return duplicates === 1 ? `${quoted(first.title || first.id)} è già in ${where}.` : `Questi brani sono già in ${where}.`;
  const parts = [`${added.length} aggiunti a ${where}`];
  if (duplicates > 0) parts.push(`${duplicates} già presenti`);
  if (rejected > 0) parts.push(`${rejected} non aggiunti: playlist piena`);
  return `${parts.join(', ')}.`;
}
/** Esito di addItemsToPlaylist -> testo per il toast dell'aggiunta in blocco. */
export function playlistAddAllMessage(result, playlistName) {
  const { added, duplicates, rejected } = result;
  const where = quoted(playlistName);
  const present = duplicates > 0 ? ` (${duplicates} già presenti)` : '';
  if (added.length === 0 && rejected > 0) return `${where} è piena: massimo ${MAX_PLAYLIST_ITEMS} brani.`;
  if (added.length === 0) return `Questi brani sono già in ${where}.`;
  if (rejected > 0) return `Aggiunti ${added.length} di ${added.length + rejected} brani a ${where}: playlist piena${present}.`;
  return `${added.length === 1 ? 'Aggiunto' : 'Aggiunti'} ${trackCount(added.length)} a ${where}${present}.`;
}
/** Playlist nuova creata con un elenco: `total` sono i brani validi non duplicati che si volevano mettere. */
export function playlistCreatedAllMessage(playlistName, count, total) {
  const where = quoted(playlistName);
  if (count < total) return `Playlist ${where} creata con ${count} di ${total} brani: playlist piena.`;
  return `Playlist ${where} creata con ${trackCount(count)}.`;
}
/* ---------- podcast seguiti ---------- */
export const FOLLOW_MESSAGES = Object.freeze({
  storageFull: 'Spazio esaurito nel browser: non sono riuscito a salvare. Svuota la cache in Impostazioni e riprova.',
  notSaved: 'Il browser non permette di salvare: i podcast che segui resteranno solo finché l’app è aperta.',
  tooMany: `Puoi seguire al massimo ${MAX_FOLLOWED} podcast.`,
  invalid: 'Non posso seguire questa serie.',
  restored: 'Podcast ripristinato.',
  following: (title) => `Ora segui ${quoted(title)}. La trovi in Libreria, Podcast.`,
  unfollowed: (title) => `Non segui più ${quoted(title)}.`,
});
/** Motivo di un esito `{ ok: false }` dell'archivio dei seguiti -> testo. */
export function followErrorMessage(reason) {
  if (reason === 'storage-full') return FOLLOW_MESSAGES.storageFull;
  if (reason === 'full') return FOLLOW_MESSAGES.tooMany;
  return FOLLOW_MESSAGES.invalid;
}
export const SERIES_MESSAGES = Object.freeze({
  noKeyBlock: 'Per vedere gli episodi serve una chiave API.',
  noKeyHelp: 'I podcast che segui restano qui. Puoi sempre incollare un link YouTube.',
  noKeyRefresh: 'Per aggiornare l’elenco serve una chiave API.',
  quotaBlock: 'Le richieste di oggi sono esaurite. Tornano disponibili intorno alle 09:00.',
  networkBlock: 'Non riesco a collegarmi.',
  networkHelp: 'Controlla la connessione e riprova.',
  offlineBlock: 'Sei offline.',
  incomplete: 'Non sono riuscito a caricare tutta la serie. Vedi gli episodi caricati finora.',
  gone: 'Questa serie non è più disponibile su YouTube.',
  goneHelp: 'Puoi smettere di seguirla.',
  empty: 'Questa serie non ha episodi riproducibili.',
  allListened: 'Hai ascoltato tutti gli episodi.',
  truncated: (max) => `Mostro i ${max} episodi più recenti tra quelli scaricati. La serie è più lunga: i più recenti potrebbero mancare.`,
  costHint: 'Ogni richiesta usa 1 unità della quota giornaliera.',
  refreshNoKey: 'Senza una chiave API non posso aggiornare l’elenco.',
  refreshQuota: 'Aggiorna torna disponibile quando la quota si azzera.',
});
