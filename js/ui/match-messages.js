import { MAX_IMPORT_BYTES, MAX_SPOTIFY_FILES } from '../config.js';
import { quoted } from './messages.js';
/** Testi dell'import da Spotify e dell'abbinamento (solo stringhe e funzioni pure, nessun DOM). */
const plural = (n, one, many) => (n === 1 ? `1 ${one}` : `${n} ${many}`);
const MB = Math.round(MAX_IMPORT_BYTES / (1024 * 1024));

/* ---------- import ---------- */
export const SPOTIFY_TEXT = Object.freeze({
  groupTitle: 'Importa da Spotify',
  intro: 'Porta qui le tue playlist di Spotify dal file «Scarica i tuoi dati». I brani restano «da abbinare» finché non hanno un video YouTube.',
  howTitle: 'Come ottengo il file?',
  howBody:
    "Su spotify.com, Account, Privacy, «Scarica i tuoi dati». Chiedi i «Dati dell'account». Spotify te li manda per email e può volerci qualche giorno. Nello zip cerca i file che iniziano con «Playlist» (Playlist1.json…).",
  fileLabel: 'File delle playlist',
  privacy: 'Il file resta su questo telefono. A YouTube arrivano solo titolo e artista di ogni brano, quando li abbini.',
  backupLabel: 'Importa un backup di myMPlayer',
  working: 'Lettura dei file in corso…',
  summaryLabel: 'Riepilogo importazione da Spotify',
  nothing: 'Nei file non ci sono brani da importare.',
  cancelled: 'Importazione annullata',
  tooManyFiles: `Puoi scegliere al massimo ${MAX_SPOTIFY_FILES} file alla volta.`,
  spotifyInBackup: 'Questo è un file di Spotify. Usa «Importa da Spotify» qui sopra.',
});
/** Motivo di un file scartato -> testo. */
export function spotifyFileError(name, reason) {
  const file = `«${name}»`;
  switch (reason) {
    case 'too-large':
      return `${file} supera ${MB} MB.`;
    case 'app-backup':
      return `${file}: questo è un backup di myMPlayer. Usa «Importa un backup di myMPlayer» qui sotto.`;
    case 'not-spotify':
      return `${file}: non sembra un file delle playlist di Spotify. Cerca i file che iniziano con «Playlist».`;
    case 'read':
      return `Non riesco a leggere ${file}. Riprova.`;
    default:
      return `${file}: il file non è leggibile.`;
  }
}
/** Riga principale del riepilogo: "2 file letti: 5 playlist, 412 brani da abbinare." */
export function spotifySummaryHead(stats) {
  const files = stats.files === 1 ? '1 file letto' : `${stats.files} file letti`;
  return `${files}: ${plural(stats.playlists, 'playlist', 'playlist')}, ${plural(stats.tracks, 'brano da abbinare', 'brani da abbinare')}.`;
}
/** Righe secondarie del riepilogo (solo quelle con un numero > 0). `plan` è l'esito di planSpotifyImport. */
export function spotifySummaryNotes(stats, plan) {
  const notes = [];
  if (stats.ignoredLocal > 0 || stats.ignoredEpisodes > 0) {
    const parts = [];
    if (stats.ignoredLocal > 0) parts.push(plural(stats.ignoredLocal, 'brano locale', 'brani locali'));
    if (stats.ignoredEpisodes > 0) parts.push(plural(stats.ignoredEpisodes, 'episodio di podcast', 'episodi di podcast'));
    notes.push(`Ignorati: ${parts.join(' e ')}.`);
  }
  if (stats.empty > 0) notes.push(`${plural(stats.empty, 'playlist vuota non importata', 'playlist vuote non importate')}.`);
  if (stats.discardedItems > 0) notes.push(`${plural(stats.discardedItems, 'elemento non leggibile scartato', 'elementi non leggibili scartati')}.`);
  if (plan.renamed > 0) notes.push('I nomi uguali a playlist che hai già diventano «Nome (2)».');
  for (const entry of plan.overLimit) notes.push(`Oltre i limiti dell'app: ${plural(entry.dropped, 'brano', 'brani')} di ${quoted(entry.name)} non importati.`);
  if (plan.overflow > 0) notes.push(`Oltre i limiti dell'app: ${plural(plan.overflow, 'playlist non importata', 'playlist non importate')} (massimo 50 playlist).`);
  return notes;
}
export const spotifyAnnounce = (plan) => `${plural(plan.added, 'playlist', 'playlist')}, ${plural(plan.items, 'brano da abbinare', 'brani da abbinare')}. Importa o Annulla`;
export const spotifyImportedMessage = (plan) => `${plan.added === 1 ? 'Importata' : 'Importate'} ${plural(plan.added, 'playlist', 'playlist')} da Spotify: ${plural(plan.items, 'brano da abbinare', 'brani da abbinare')}.`;

/* ---------- conteggi e stati ---------- */
export const FILTERS = Object.freeze([
  { id: 'confirm', label: 'Da confermare' },
  { id: 'unmatched', label: 'Da abbinare' },
  { id: 'matched', label: 'Abbinati' },
]);
/** "32 abbinati, 8 da confermare, 60 da abbinare" (zeri omessi). */
export function statusSentence(counts) {
  const parts = [];
  if (counts.matched > 0) parts.push(plural(counts.matched, 'abbinato', 'abbinati'));
  if (counts.confirm > 0) parts.push(`${counts.confirm} da confermare`);
  if (counts.unmatched > 0) parts.push(`${counts.unmatched} da abbinare`);
  return parts.join(', ');
}
/** Stato nella riga dell'elenco playlist: "8 da confermare · 60 da abbinare" oppure null se tutti abbinati. */
export function listStatus(counts) {
  const parts = [];
  if (counts.confirm > 0) parts.push(`${counts.confirm} da confermare`);
  if (counts.unmatched > 0) parts.push(`${counts.unmatched} da abbinare`);
  return parts.length === 0 ? null : parts.join(' · ');
}
export const filterAnnounce = (filter, count) => `${FILTERS.find((entry) => entry.id === filter).label}, ${plural(count, 'brano', 'brani')}`;
export const EMPTY_FILTER = Object.freeze({ confirm: 'Nessun brano da confermare.', unmatched: 'Nessun brano da abbinare.', matched: 'Nessun brano abbinato ancora.' });
export const ignoredLine = (ignored) => {
  const parts = [];
  if (ignored.local > 0) parts.push(plural(ignored.local, 'brano locale', 'brani locali'));
  if (ignored.episodes > 0) parts.push(plural(ignored.episodes, 'episodio', 'episodi'));
  return parts.length === 0 ? null : `Ignorati dal file: ${parts.join(', ')}.`;
};

/* ---------- righe ---------- */
/** Motivo di un "Da abbinare" (riga secondaria). */
export function unmatchedReasonText(reason) {
  if (reason.kind === 'live') return `Trovati solo video live (${reason.live})`;
  if (reason.kind === 'none') return 'Nessun risultato su YouTube';
  return 'Non ancora cercato';
}
export const STATE_LABELS = Object.freeze({ 'da-abbinare': 'Da abbinare', 'da-confermare': 'Da confermare', abbinato: 'Abbinato' });
export function videoLine(meta) {
  if (meta.videoTitle === '') return 'Video: link incollato';
  return `Video: ${quoted(meta.videoTitle)}${meta.videoChannel === '' ? '' : ` · ${meta.videoChannel}`}`;
}
/** Etichetta del tocco sulla riga. */
export function rowLabel(item, state, reason) {
  const who = `${quoted(item.title)}${item.channel === '' ? '' : `, ${item.channel}`}`;
  if (state === 'da-abbinare') return `${who}. Da abbinare, ${reason.kind === 'never' ? 'non ancora cercato' : unmatchedReasonText(reason).toLowerCase()}. Apri le azioni`;
  const video = item.spotify !== undefined && item.spotify.videoTitle !== '' ? ` Video: ${quoted(item.spotify.videoTitle)}.` : '';
  return `Riproduci da ${who}.${video} ${STATE_LABELS[state]}`;
}
export const listRowLabel = (name, total, counts) => {
  const status = listStatus(counts);
  return `Apri ${quoted(name)}. ${plural(total, 'brano', 'brani')}.${status === null ? ' Tutti abbinati' : ` ${status.replace(' · ', ', ')}`}`;
};

/* ---------- pannello Abbinamento ---------- */
export const MATCH_TEXT = Object.freeze({
  groupTitle: 'Abbinamento',
  noKey: 'Per abbinare i brani serve una chiave API.',
  noKeyHelp: 'Puoi comunque incollare un link YouTube per ogni brano, da Azioni ⋯.',
  allMatched: 'Tutti i brani hanno un video.',
  allSearched: 'Ho già cercato tutti i brani. Per quelli rimasti da abbinare apri Azioni ⋯: Cerca di nuovo o Incolla un link.',
  offline: 'Sei offline. Puoi comunque riprodurre i brani abbinati.',
  keepOpen: "Puoi fermare quando vuoi: i brani già abbinati restano. Tieni l'app aperta e lo schermo acceso finché finisce.",
  quotaBefore: 'Le ricerche di oggi sono esaurite. Tornano disponibili intorno alle 09:00. Riprendi domani da qui: i brani già abbinati restano.',
  keyInvalid: 'La chiave non è valida o non è abilitata per questo sito.',
  storageFull: 'Spazio esaurito nel browser: i brani già abbinati sono salvati, gli altri restano da cercare. Esporta o elimina le playlist che non ti servono.',
  quotaShort: 'Le ricerche di oggi sono esaurite (segnalato da YouTube)',
});
export const quotaLine = (used, limit, exceeded) => {
  if (exceeded || used >= limit) return `${MATCH_TEXT.quotaShort}.`;
  return `Oggi: ${used} ricerche su ${limit} (stima). Ne restano ${limit - used}. Ogni brano usa 1 ricerca, in comune con Cerca.`;
};
export const batchLabel = (n) => `Abbina i prossimi ${plural(n, 'brano', 'brani')} (${plural(n, 'ricerca', 'ricerche')})`;
export const batchAria = (name, n, left) => `Abbina i prossimi ${plural(n, 'brano', 'brani')} di ${quoted(name)}. Usa ${n} delle ${left} ricerche rimaste oggi.`;
export function batchHint({ chosen, n, left, never }) {
  if (n < chosen && n === left) return `Oggi ne restano solo ${left}: il lotto si ferma lì.`;
  if (n < chosen) return `Restano solo ${plural(never, 'brano', 'brani')} da cercare.`;
  return `Dopo questo lotto te ne restano ${left - n} oggi (stima). Brani mai cercati: ${never}.`;
}
export const batchProgress = (done, total) => `Abbino i brani… ${done} di ${total}`;
export const batchStartAnnounce = (total) => `Abbinamento avviato, ${plural(total, 'brano', 'brani')}`;
export const batchStepAnnounce = (done, total) => `${done} di ${total}`;
export function batchLastLine(total, results) {
  const confirm = results.matched > 0 ? `${results.matched} da confermare` : null;
  const none = results.unmatched > 0 ? `${results.unmatched} senza risultato adatto` : null;
  return `Ultimo lotto: ${plural(total, 'brano cercato', 'brani cercati')}.${[confirm, none].filter(Boolean).length > 0 ? ` ${[confirm, none].filter(Boolean).join(', ')}.` : ''}`;
}
export const batchDoneAnnounce = (results, used, limit) => `Fatto. ${results.matched} da confermare, ${results.unmatched} da abbinare. Ricerche di oggi: ${used} su ${limit} (stima)`;
export const batchStoppedAnnounce = (done, total) => `Fermato dopo ${done} brani su ${total}`;
/** Banner di fine lotto: { role, text, retry } oppure null. */
export function batchBanner(outcome) {
  const left = outcome.total - outcome.done;
  switch (outcome.status) {
    case 'quota':
      return { role: 'status', text: `Quota esaurita dopo ${outcome.done} brani su ${outcome.total}. Gli altri ${left} restano da cercare. Riprendi domani, intorno alle 09:00.`, retry: false };
    case 'invalid-key':
      return { role: 'alert', text: MATCH_TEXT.keyInvalid, retry: false, settings: true };
    case 'network':
      return { role: 'alert', text: `Non riesco a collegarmi. Ho abbinato ${outcome.done} brani su ${outcome.total}. Gli altri restano da cercare.`, retry: true };
    case 'storage-full':
      return { role: 'alert', text: MATCH_TEXT.storageFull, retry: false };
    case 'error':
      return { role: 'alert', text: `Qualcosa è andato storto. Ho abbinato ${outcome.done} brani su ${outcome.total}. Gli altri restano da cercare.`, retry: true };
    default:
      return null;
  }
}

/* ---------- azioni sul brano ---------- */
export const ROW_TEXT = Object.freeze({
  sameQuota: 'Dalla stessa ricerca. Non usa altre ricerche.',
  noOther: "Nessun'altra versione salvata. Puoi cercare di nuovo o incollare un link.",
  liveTitle: 'Trovati solo video live',
  liveHelp: 'Li ho scartati perché sono live. Se ti va bene uno, sceglilo.',
  searching: 'Cerco…',
  noResult: 'Nessun risultato adatto.',
  linkLabel: 'Link YouTube',
  linkInvalid: 'Questo non sembra un link a un video YouTube.',
  searchLabel: 'Cosa cercare',
  noKey: 'Per cercare serve una chiave API. Puoi comunque incollare un link.',
  quota: 'Le ricerche di oggi sono esaurite. Puoi comunque incollare un link.',
});
export const searchHint = (left) => `Usa 1 ricerca. Oggi ne restano ${left} (stima).`;
export function searchOutcomeText(outcome) {
  const n = outcome.alternatives.length;
  if (outcome.chosen !== null) return `Trovati ${plural(n, 'risultato', 'risultati')}. Il primo è da confermare.`;
  if (n === 0) return ROW_TEXT.noResult;
  return `${ROW_TEXT.noResult} ${n === 1 ? 'Il risultato trovato è live' : `I ${n} risultati trovati sono live`}.`;
}
export const confirmedAnnounce = (title, remaining) => `${quoted(title)} abbinato.${remaining > 0 ? ` ${remaining} da confermare` : ''}`;
export const foundAnnounce = (title) => `${quoted(title)}: trovato un video, da confermare. Lo trovi in Da confermare.`;
export const linkAnnounce = (title) => `${quoted(title)} abbinato al link`;
export const altUsedAnnounce = (title) => `${quoted(title)} abbinato`;
