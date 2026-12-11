/**
 * Garanzia "vince l'ultima richiesta" per operazioni asincrone: chi parte prende un token con `next()`;
 * quando finisce controlla `isCurrent(token)` e, se nel frattempo è partita un'altra richiesta
 * (o è stato chiamato `cancel()`), butta il proprio risultato.
 */
export function createLatest() {
  let current = 0;
  return {
    next: () => {
      current += 1;
      return current;
    },
    isCurrent: (token) => token === current,
    cancel: () => {
      current += 1;
    },
  };
}
