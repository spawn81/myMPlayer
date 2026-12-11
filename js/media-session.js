import { SEEK_BACK_SECONDS, SEEK_FORWARD_SECONDS } from './config.js';
import { mediaPositionState } from './progress.js';
import { thumbnailUrl } from './url.js';
const ARTWORK_SIZE = '320x180';
const ARTWORK_TYPE = 'image/jpeg';
const ACTION_NAMES = Object.freeze({ next: 'nexttrack', previous: 'previoustrack' });
let shown = null;
let episodeHandlers = null;
let episodeActive = false;
function session() {
  return 'mediaSession' in navigator ? navigator.mediaSession : null;
}
function setHandler(media, name, handler) {
  try {
    media.setActionHandler(name, handler);
  } catch {
    // Azione non supportata da questo browser.
  }
}
/**
 * handlers: { next, previous, seekBy(secondi), seekTo(secondi) }.
 * Brano precedente e successivo valgono sempre (come nel prototipo che funziona a schermo spento); i salti
 * (seekbackward, seekforward, seekto) si attivano solo per gli episodi. Play e pausa restano quelli di default del
 * browser e `playbackState` non si scrive mai: lo deriva il browser dal media element.
 */
export function setupMediaSession(handlers) {
  const media = session();
  if (!media) return;
  for (const action of Object.keys(ACTION_NAMES)) {
    if (typeof handlers[action] === 'function') setHandler(media, ACTION_NAMES[action], handlers[action]);
  }
  episodeHandlers = {
    seekbackward: (details) => handlers.seekBy(-(Number.isFinite(details?.seekOffset) && details.seekOffset > 0 ? details.seekOffset : SEEK_BACK_SECONDS)),
    seekforward: (details) => handlers.seekBy(Number.isFinite(details?.seekOffset) && details.seekOffset > 0 ? details.seekOffset : SEEK_FORWARD_SECONDS),
    seekto: (details) => {
      if (Number.isFinite(details?.seekTime)) handlers.seekTo(details.seekTime);
    },
  };
  episodeActive = false;
  syncEpisodeActions(false, true);
}
/** Attiva o toglie i tasti di salto (solo per episodi). */
export function syncEpisodeActions(enabled, force = false) {
  const media = session();
  if (!media || episodeHandlers === null || (!force && enabled === episodeActive)) return;
  episodeActive = enabled;
  for (const [name, handler] of Object.entries(episodeHandlers)) setHandler(media, name, enabled ? handler : null);
  if (!enabled) clearPosition(media);
}
function clearPosition(media) {
  try {
    media.setPositionState();
  } catch {
    // Non supportato.
  }
}
/** Aggiorna la posizione mostrata dal sistema (notifica, schermata di blocco). Solo per episodi; dati non validi si ignorano. */
export function updatePositionState(position, duration, rate) {
  const media = session();
  if (!media || !episodeActive) return;
  const state = mediaPositionState(position, duration, rate);
  if (state === null) return;
  try {
    media.setPositionState(state);
  } catch {
    // Valori rifiutati dal browser: nessun effetto sulla riproduzione.
  }
}
/** Aggiorna i metadata solo quando cambiano. Non scrive `playbackState` e non azzera i metadata mentre si suona. */
export function updateMediaSession(item, playing) {
  const media = session();
  if (!media) return;
  if (item === null) {
    shown = null;
    if (!playing) media.metadata = null;
    syncEpisodeActions(false);
    return;
  }
  const signature = `${item.id}|${item.title}|${item.channel}`;
  if (shown !== signature && typeof window.MediaMetadata === 'function') {
    shown = signature;
    const cover = thumbnailUrl(item.id);
    media.metadata = new window.MediaMetadata({
      title: item.title,
      artist: item.channel,
      artwork: cover ? [{ src: cover, sizes: ARTWORK_SIZE, type: ARTWORK_TYPE }] : [],
    });
  }
  syncEpisodeActions(item.kind === 'episode');
}
