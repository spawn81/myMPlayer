export const MESSAGES = Object.freeze({
  noKey: 'Per cercare serve una chiave API. Puoi comunque incollare un link YouTube.',
  quota: 'Le ricerche di oggi sono esaurite. Tornano disponibili intorno alle 09:00. Coda, playlist e link funzionano ancora.',
  network: 'Non riesco a collegarmi. Controlla la connessione e riprova.',
  offline: 'Sei offline. Puoi consultare coda e playlist.',
  keyRejected: 'La chiave non è valida o non è abilitata per questo sito.',
  playerFailed: 'Il player di YouTube non si carica. Controlla la connessione.',
  playerLoading: 'Caricamento del player…',
  unplayable: 'Video non incorporabile, salto al successivo',
  noPlayable: 'Nessun brano riproducibile in coda.',
  refererMissing: "Apri l'app dall'indirizzo del sito, non dal file.",
  autoplayBlocked: "Il browser ha bloccato l'avvio automatico. Tocca Play per riprodurre.",
  playerNotReady: 'Il player non è ancora pronto. Riprova tra un istante.',
});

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
