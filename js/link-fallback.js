/**
 * Decide se nella schermata Cerca va mostrato il blocco "Incolla un link".
 * Serve solo quando la ricerca non è disponibile: chiave API assente o quota esaurita.
 * Restituisce il motivo ('no-key' | 'quota') oppure null se il blocco va nascosto.
 */
export function linkFallbackReason({ hasKey, quotaExceeded }) {
  if (!hasKey) return 'no-key';
  if (quotaExceeded) return 'quota';
  return null;
}
