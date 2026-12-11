import { MAX_QUEUE_LENGTH, PLAYER_STATE, PROGRESS_REFRESH_MS, REFERER_ERROR_CODE, STORAGE_KEYS, UNDO_CLEAR_MS, UNPLAYABLE_ERROR_CODES } from './config.js';
import { setupMediaSession, updateMediaSession } from './media-session.js';
import { createPlaylistStore } from './playlist-store.js';
import * as queueOps from './queue.js';
import * as storage from './storage.js';
import { createPlayer } from './youtube-player.js';
import { createFeedback } from './ui/toast.js';
import { libraryRoute } from './ui/library-screen.js';
import { addResultMessage, MESSAGES, playAllMessage, queueFullMessage } from './ui/messages.js';
import { createMiniPlayer } from './ui/mini-player.js';
import { createRouter } from './ui/router.js';
import { searchRoute } from './ui/search-screen.js';
import { settingsRoute } from './ui/settings-screen.js';

const byId = (id) => document.getElementById(id);

const feedback = createFeedback(byId('toast-host'), byId('live'));
const isObject = (value) => value !== null && typeof value === 'object';
const playlists = createPlaylistStore({
  read: () => storage.readJson(STORAGE_KEYS.playlists, isObject, null),
  write: (data) => storage.writeJson(STORAGE_KEYS.playlists, data),
});
let queue = queueOps.restoreQueue(storage.readJson(STORAGE_KEYS.queue, isObject, null));
let player = null;
let playing = false;
// true se l'ultimo comando o stato dice che il brano deve suonare (non in pausa, non solo "pronto").
let intent = false;
// Id caricati nel player: la sua playlist deve sempre coincidere con la coda.
let playerIds = [];
// Id del brano sostituito: gli eventi che lo riguardano ancora per qualche istante vanno ignorati.
let staleId = null;
// Indice (nella coda) del brano non riproducibile già saltato: evita di saltarlo due volte.
let skippedFrom = -1;
// Secondo con cui è stata caricata l'ultima playlist: serve se il player non ha ancora una posizione propria (stato "pronto").
let positionHint = 0;
let ticker = 0;
// Annulla dello svuotamento: { toast, queue } finché la coda non cambia.
let undoClear = null;
const listeners = new Set();
/* ---------- stato e interfaccia ---------- */
const mini = createMiniPlayer({
  togglePlay: () => {
    if (!player || queueOps.currentItem(queue) === null) return;
    if (player.isPlaying()) player.pause();
    else player.play();
  },
  next: () => {
    if (player && queueOps.hasNext(queue)) player.next();
  },
  previous: () => goPrevious(),
  seek: (seconds) => player?.seek(seconds),
});
function goPrevious() {
  if (!player) return;
  if (queueOps.previousAction(queue, player.currentTime()) === 'restart') player.seek(0);
  else player.previous();
}
function refreshProgress() {
  if (player) mini.setProgress(player.currentTime(), player.duration());
}
function render() {
  const item = queueOps.currentItem(queue);
  mini.render({ item, playing, ready: player !== null, hasNext: queueOps.hasNext(queue) });
  updateMediaSession(item, playing);
  for (const listener of listeners) listener();
}
function persistQueue() {
  storage.writeJson(STORAGE_KEYS.queue, queueOps.serializeQueue(queue));
}
function invalidateUndo() {
  if (undoClear === null) return;
  undoClear.toast.dismiss();
  undoClear = null;
}
function setQueue(next) {
  if (next === queue) return;
  invalidateUndo();
  queue = next;
  persistQueue();
  render();
}
function updateTicker() {
  clearInterval(ticker);
  ticker = 0;
  if (playing && !document.hidden) ticker = setInterval(refreshProgress, PROGRESS_REFRESH_MS);
}
/* ---------- allineamento della playlist del player ---------- */
/**
 * Unico punto in cui la coda arriva al player: loadPlaylist (suona) o
 * cuePlaylist (pronto, non parte), sempre con la lista completa, l'indice e i secondi.
 * mode: 'keep' conserva lo stato (suona solo se suonava e riparte dallo stesso
 * secondo se il brano corrente è lo stesso), 'play' suona dall'inizio, 'cue' prepara senza suonare.
 */
function alignPlayer(mode, fromId) {
  skippedFrom = -1;
  staleId = null;
  if (!player) return;
  const ids = queueOps.idsOf(queue);
  const item = queueOps.currentItem(queue);
  playerIds = ids;
  if (item === null) {
    staleId = fromId;
    intent = false;
    player.stop();
    return;
  }
  const sameVideo = item.id === fromId;
  const play = mode === 'play' || (mode === 'keep' && player.isActive());
  const state = player.state();
  const settled = state === PLAYER_STATE.PLAYING || state === PLAYER_STATE.PAUSED || state === PLAYER_STATE.BUFFERING;
  const seconds = mode === 'keep' && sameVideo ? Math.floor(settled ? player.currentTime() : positionHint) : 0;
  positionHint = seconds;
  staleId = sameVideo ? null : fromId;
  intent = play;
  if (play) player.load(ids, queue.index, seconds);
  else player.cue(ids, queue.index, seconds);
}
/** Applica una nuova coda: salva, riallinea il player (una sola volta) e ridisegna. */
function commit(next, { mode = 'keep', fromId = queueOps.currentItem(queue)?.id ?? null } = {}) {
  invalidateUndo();
  queue = next;
  persistQueue();
  alignPlayer(mode, fromId);
  render();
}
/* ---------- eventi del player ---------- */
function syncCurrentTrack() {
  const data = player.videoData();
  if (data.id === '' || data.id === staleId) return;
  staleId = null;
  const found = queueOps.setCurrentById(queue, data.id);
  setQueue(queueOps.updateItem(found, data.id, { title: data.title, channel: data.author }));
}
function onStateChange(state) {
  playing = state === PLAYER_STATE.PLAYING;
  if (playing || state === PLAYER_STATE.BUFFERING) intent = true;
  else if (state === PLAYER_STATE.PAUSED || state === PLAYER_STATE.CUED) intent = false;
  if (playing) skippedFrom = -1;
  syncCurrentTrack();
  render();
  updateTicker();
  refreshProgress();
}
/** Posizione nella coda del video su cui il player è fermo, dall'indice reale della sua playlist. */
function failingIndex() {
  const playerIndex = player.playlistIndex();
  const id = playerIndex >= 0 ? playerIds[playerIndex] : undefined;
  const position = id === undefined ? -1 : queue.items.findIndex((item) => item.id === id);
  return position >= 0 ? position : queue.index;
}
/**
 * Salta un video non incorporabile una sola volta. Il salto è assoluto
 * (loadPlaylist verso l'indice successivo al video fallito, calcolato da
 * getPlaylistIndex), non un "avanti" relativo: se YouTube è già passato al
 * brano seguente per conto suo si arriva comunque allo stesso brano.
 */
function skipUnplayable() {
  const failed = failingIndex();
  if (failed < 0 || failed === skippedFrom) return;
  const item = queue.items[failed];
  const already = item.unplayable === true;
  const marked = queueOps.markUnplayable(queueOps.setCurrentIndex(queue, failed), item.id);
  const target = queueOps.nextPlayableIndex(marked, failed);
  if (target < 0) {
    setQueue(marked);
    feedback.toast(MESSAGES.unplayableLast, { urgent: true });
    skippedFrom = failed;
    return;
  }
  if (!already) feedback.toast(MESSAGES.unplayable, { urgent: true });
  commit(queueOps.setCurrentIndex(marked, target), { mode: intent ? 'play' : 'cue', fromId: item.id });
  skippedFrom = failed;
}
function onError(code) {
  if (code === REFERER_ERROR_CODE) {
    syncCurrentTrack();
    feedback.toast(MESSAGES.refererMissing, { urgent: true });
  } else if (UNPLAYABLE_ERROR_CODES.includes(code)) {
    skipUnplayable();
  } else {
    syncCurrentTrack();
    feedback.toast(`Errore di riproduzione (codice ${code}).`, { urgent: true });
  }
}
/* ---------- contesto per le schermate ---------- */
function requirePlayer() {
  if (player) return true;
  feedback.toast(MESSAGES.playerNotReady);
  return false;
}
function playQueueAt(index) {
  if (!requirePlayer()) return;
  if (!Number.isInteger(index) || index < 0 || index >= queue.items.length) return;
  if (index === queue.index && queue.items[index].unplayable !== true) {
    if (!player.isActive()) {
      intent = true;
      player.play();
    }
    return;
  }
  const target = queueOps.setCurrentIndex(queue, index);
  commit(queueOps.markUnplayable(target, queue.items[index].id, false), { mode: 'play' });
}
const ctx = {
  toast: feedback.toast,
  announce: feedback.announce,
  getQueue: () => queue,
  playlists,
  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  /** Aggiunge in fondo alla coda (senza duplicati, con limite). Restituisce l'esito di addItems. */
  addToQueue(items) {
    const result = queueOps.addItems(queue, items);
    if (result.added.length > 0) commit(result.queue);
    if (items.length > 0) feedback.toast(addResultMessage(result, items[0]));
    return result;
  },
  /** Riproduce ora: mette il brano subito dopo quello corrente (o ci passa, se già in coda). */
  playNow(item) {
    if (!requirePlayer()) return false;
    const result = queueOps.playItem(queue, item);
    if (result.status === 'invalid') return false;
    if (result.status === 'full') {
      feedback.toast(queueFullMessage(MAX_QUEUE_LENGTH));
      return false;
    }
    if (result.status === 'existing') {
      playQueueAt(result.queue.index);
      return true;
    }
    commit(result.queue, { mode: 'play' });
    return true;
  },
  playQueueAt,
  /**
   * "Riproduci tutti": mette gli elementi dopo il brano corrente (ordine
   * dell'elenco, senza duplicati, fino al limite) e avvia il primo. Se il primo è
   * già il brano in corso, non lo riavvia: la playlist si ricarica dallo stesso
   * secondo e con lo stesso stato (mode 'keep'). Una sola ricarica della playlist. Restituisce l'esito di insertManyAfterCurrent o null.
   */
  playAll(items) {
    if (!requirePlayer()) return null;
    const result = queueOps.insertManyAfterCurrent(queue, items);
    if (result.startId === null) {
      if (result.total > 0) feedback.toast(queueFullMessage(MAX_QUEUE_LENGTH));
      return null;
    }
    if (result.added.length === 0) playQueueAt(result.queue.index);
    else commit(result.queue, { mode: result.continuesCurrent ? 'keep' : 'play' });
    feedback.toast(playAllMessage(result));
    return result;
  },
  /** Rimuove la voce in `index`. Restituisce { removed, ended } oppure null. */
  removeAt(index) {
    const result = queueOps.removeAt(queue, index);
    if (result.removed === null) return null;
    commit(result.queue, { mode: result.ended ? 'cue' : 'keep' });
    return { removed: result.removed, ended: result.ended };
  },
  moveItem(from, to) {
    const next = queueOps.moveItem(queue, from, to);
    if (next === queue) return false;
    commit(next);
    return true;
  },
  clearQueue() {
    if (queue.items.length === 0) return;
    const before = queue;
    commit(queueOps.clearQueue());
    const toast = feedback.toast(MESSAGES.queueCleared, {
      durationMs: UNDO_CLEAR_MS,
      action: {
        label: 'Annulla',
        onAction: () => {
          if (undoClear === null) return;
          undoClear = null;
          // Il player riparte dallo stato "pronto" (in pausa, dall'inizio del brano).
          commit(before, { mode: 'cue', fromId: null });
          feedback.announce(MESSAGES.queueRestored);
          byId('main').focus();
        },
      },
    });
    undoClear = { toast };
  },
  updateTrack(id, patch) {
    setQueue(queueOps.updateItem(queue, id, patch));
  },
};
/* ---------- avvio del player ---------- */
const slot = byId('player-slot');
const status = byId('player-status');
const statusText = byId('player-status-text');
const retry = byId('player-retry');

/** All'avvio la coda salvata va al player in stato "pronto": nessuna riproduzione parte da sola. */
function restorePlayerQueue() {
  if (queue.items.length === 0) return;
  playerIds = queueOps.idsOf(queue);
  intent = false;
  player.cue(playerIds, queue.index, 0);
}
async function startPlayer() {
  status.hidden = false;
  retry.hidden = true;
  statusText.textContent = MESSAGES.playerLoading;
  try {
    player = await createPlayer(slot, {
      onStateChange,
      onError,
      onAutoplayBlocked: () => feedback.toast(MESSAGES.autoplayBlocked, { urgent: true }),
    });
    status.hidden = true;
    restorePlayerQueue();
    render();
  } catch {
    statusText.textContent = MESSAGES.playerFailed;
    retry.hidden = false;
  }
}

retry.addEventListener('click', startPlayer);
document.addEventListener('visibilitychange', () => {
  updateTicker();
  if (!document.hidden) refreshProgress();
});
byId('skip-link').addEventListener('click', (event) => {
  event.preventDefault();
  byId('main').focus();
});

setupMediaSession({
  play: () => player?.play(),
  pause: () => player?.pause(),
  next: () => {
    if (player && queueOps.hasNext(queue)) player.next();
  },
  previous: () => goPrevious(),
});

createRouter({
  outlet: byId('main'),
  navLinks: document.querySelectorAll('.nav__link'),
  routes: [searchRoute, libraryRoute, settingsRoute],
  ctx,
}).start();
render();
startPlayer();
