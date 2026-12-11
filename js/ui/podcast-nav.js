/**
 * Navigazione tra l'elenco dei podcast e il dettaglio: ricorda quale elemento dell'elenco deve ricevere il focus
 * al prossimo disegno (la riga del podcast appena chiuso, la riga vicina dopo "Non seguire più", il pulsante "Cerca un podcast").
 * La chiave è un valore di data-focus: `<id playlist>:open` oppure 'cta'.
 */
export const LIST_HASH = '#/libreria/podcast';
export const detailHash = (id) => `${LIST_HASH}/${id}`;
let pending = null;
export const setListFocus = (key) => {
  pending = key;
};
export const peekListFocus = () => pending;
export function takeListFocus() {
  const key = pending;
  pending = null;
  return key;
}
/** true se in questo momento si vede l'elenco dei podcast (non il dettaglio). */
export const isOnPodcastList = () => /^#\/libreria\/(?:podcast|ascoltati)\/?$/.test(location.hash);
