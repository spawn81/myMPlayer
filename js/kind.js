import { EPISODE_KIND } from './config.js';
/**
 * Tipo di un brano: 'video' (musica, link incollati) oppure 'episode' (podcast).
 * Qualsiasi altro valore, anche di un file importato, diventa 'video'.
 */
export function normalizeKind(value) {
  return value === EPISODE_KIND ? EPISODE_KIND : 'video';
}
export function isEpisode(item) {
  return item !== null && typeof item === 'object' && Object.hasOwn(item, 'kind') && item.kind === EPISODE_KIND;
}
/** Aggiunge `kind` a un oggetto solo se è un episodio (i brani 'video' non portano il campo). */
export function withKind(target, kind) {
  if (normalizeKind(kind) === EPISODE_KIND) target.kind = EPISODE_KIND;
  return target;
}
