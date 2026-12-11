import { RESUME_MIN_SECONDS } from './config.js';
import { isEpisode } from './kind.js';
import { resumePosition } from './progress.js';

/**
 * Decide se offrire "Riprendi da …" dopo un passaggio automatico al brano successivo, funzione pura.
 * - `previousId`: id del brano corrente della coda prima dell'evento del player; `item`: il brano su cui il player è arrivato.
 *   Se la pagina aveva già scelto quel brano (avvio manuale con loadPlaylist) i due id coincidono: nessuna offerta.
 * - `entry`: voce salvata dell'episodio (stessa logica di "riprendi" di resumePosition: soglia e non finito).
 * - `currentTime`: secondo attuale del player; se è già oltre l'inizio la ripresa è avvenuta.
 * Restituisce i secondi da offrire, oppure 0 (nessuna offerta).
 */
export function autoResumeOffer({ previousId, item, entry, currentTime }) {
  if (!item || typeof item.id !== 'string' || previousId === item.id) return 0;
  if (!isEpisode(item) || item.unplayable === true) return 0;
  const seconds = resumePosition(entry);
  if (seconds <= 0) return 0;
  const now = typeof currentTime === 'number' && Number.isFinite(currentTime) ? currentTime : 0;
  return now < RESUME_MIN_SECONDS ? seconds : 0;
}
