import {
  MAX_QUEUE_LENGTH,
  PLAYER_STATE,
  PROGRESS_REFRESH_MS,
  PROGRESS_SAVE_MS,
  RATE_APPLY_ATTEMPTS,
  REFERER_ERROR_CODE,
  STORAGE_KEYS,
  UNDO_CLEAR_MS,
  UNPLAYABLE_ERROR_CODES,
} from './config.js';
import { autoResumeOffer } from './auto-resume.js';
import { logEvent } from './diagnostics.js';
import { isEpisode } from './kind.js';
import { setupMediaSession, updateMediaSession, updatePositionState } from './media-session.js';
import { createFollowedStore } from './followed-store.js';
import { createPlaylistStore } from './playlist-store.js';
import { clampSeek, nextRate, normalizeRate, rateOptions } from './progress.js';
import { createProgressStore } from './progress-store.js';
import * as queueOps from './queue.js';
import * as storage from './storage.js';
import { createPlayer } from './youtube-player.js';
import { createFeedback } from './ui/toast.js';
import { libraryRoute } from './ui/library-screen.js';
import { formatTime } from './ui/dom.js';
import { addResultMessage, MESSAGES, playAllMessage, queueFullMessage, skippedSuffix } from './ui/messages.js';
import { createMiniPlayer } from './ui/mini-player.js';
import { createRouter } from './ui/router.js';
import { searchRoute } from './ui/search-screen.js';
import { settingsRoute } from './ui/settings-screen.js';

const STATE_NAMES = Object.freeze({ [-1]: 'UNSTARTED', 0: 'ENDED', 1: 'PLAYING', 2: 'PAUSED', 3: 'BUFFERING', 5: 'CUED' });
const byId = (id) => document.getElementById(id);

const feedback = createFeedback(byId('toast-host'), byId('live'));
const isObject = (value) => value !== null && typeof value === 'object';
const playlists = createPlaylistStore({
  read: () => storage.readJson(STORAGE_KEYS.playlists, isObject, null),
  write: (data) => storage.writeJson(STORAGE_KEYS.playlists, data),
});
const progress = createProgressStore({
  read: () => storage.readJson(STORAGE_KEYS.progress, isObject, null),
  write: (data) => storage.writeJson(STORAGE_KEYS.progress, data),
});
const followed = createFollowedStore({
  read: () => storage.readJson(STORAGE_KEYS.followed, isObject, null),
  write: (data) => storage.writeJson(STORAGE_KEYS.followed, data),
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
// true dopo il messaggio "Fine della coda": riparte da capo quando qualcosa torna in riproduzione.
let endOfQueueShown = false;
// Secondo con cui è stata caricata l'ultima playlist, valido per il video `id`: serve se il player non ha ancora una posizione propria (stato "pronto").
let hint = { id: null, seconds: 0 };
let ticker = 0;
// Timer del solo salvataggio della posizione degli episodi: non decide mai il cambio brano.
let saveTimer = 0;
// Velocità degli episodi scelta dall'utente (la musica è sempre a 1×). `rateWanted`: la velocità va verificata e, se serve, riapplicata.
let preferredRate = storage.readJson(STORAGE_KEYS.rate, (value) => typeof value === 'number', 1);
let rateWanted = false;
let rateAttempts = 0;
let rateKey = '';
// Ultimo brano visto dal player: serve solo al registro eventi.
let loggedTrackId = null;
// Annulla dello svuotamento: { toast, queue } finché la coda non cambia.
let undoClear = null;
// Toast "Riprendi da" del passaggio automatico: { id, toast } finché l'episodio non cambia.
let resumeOffer = null;
const listeners = new Set();
/* ---------- stato e interfaccia ---------- */
const mini = createMiniPlayer({
  togglePlay: () => {
    if (!player || queueOps.currentItem(queue) === null) return;
    if (player.isPlaying()) player.pause();
    else player.play();
  },
  next: () => goNext(),
  previous: () => goPrevious(),
  seek: (seconds) => player?.seek(seconds),
  skip: (delta) => skip(delta),
  cycleRate: () => cycleRate(),
});
const hintFor = (id) => (hint.id === id ? hint.seconds : 0);
const isSettled = () => {
  const state = player.state();
  return state === PLAYER_STATE.PLAYING || state === PLAYER_STATE.PAUSED || state === PLAYER_STATE.BUFFERING;
};
/** Brano della coda su cui si trova davvero il player (per id del video), altrimenti il brano corrente. */
function activeItem() {
  const current = queueOps.currentItem(queue);
  if (!player) return current;
  const id = player.videoData().id;
  if (id === '' || id === staleId) return current;
  return queue.items.find((item) => item.id === id) ?? current;
}
/** Un salto verso un brano: un episodio con posizione salvata si avvia con loadPlaylist(secondi), il resto lo fa il player. */
function stepTo(index, viaPlayer) {
  const target = queue.items[index];
  if (target !== undefined && isEpisode(target) && target.unplayable !== true && progress.resumeAt(target.id) > 0) playQueueAt(index);
  else viaPlayer();
}
function goNext() {
  if (!player || !queueOps.hasNext(queue)) return;
  saveProgress();
  stepTo(queue.index + 1, () => player.next());
}
function goPrevious() {
  if (!player) return;
  if (queueOps.previousAction(queue, player.currentTime()) === 'restart') {
    player.seek(0);
    return;
  }
  saveProgress();
  stepTo(queue.index - 1, () => player.previous());
}
function refreshProgress() {
  if (!player) return;
  const item = queueOps.currentItem(queue);
  const saved = item !== null && isEpisode(item) ? progress.entry(item.id) : null;
  const position = isSettled() ? player.currentTime() : hintFor(item?.id ?? null);
  mini.setProgress(position, player.duration() || saved?.duration || 0);
}
/** Posizione per Media Session (notifica, schermata di blocco): solo episodi, aggiornata a ogni evento, non da un timer. */
function publishPosition() {
  if (!player) return;
  const item = queueOps.currentItem(queue);
  if (item === null || !isEpisode(item)) return;
  updatePositionState(isSettled() ? player.currentTime() : hintFor(item.id), player.duration(), player.rate());
}
/* ---------- episodi: posizione salvata, ascoltati ---------- */
/** Salva posizione e durata dell'episodio su cui è il player (mai di un brano 'video'). */
function saveProgress() {
  if (!player || !isSettled()) return;
  const item = activeItem();
  if (item === null || !isEpisode(item)) return;
  progress.record(item, player.currentTime(), player.duration());
}
/** ENDED sull'ultimo brano della coda: annuncia la fine una sola volta (nessun comando al player). */
function announceEndOfQueue() {
  if (queue.items.length === 0 || queue.index !== queue.items.length - 1) return;
  if (endOfQueueShown) return;
  endOfQueueShown = true;
  feedback.announce(MESSAGES.endOfQueue);
  feedback.toast(MESSAGES.endOfQueue);
}
function finishEpisode() {
  const item = activeItem();
  if (item !== null && isEpisode(item)) progress.markListened(item, player.duration());
}
function updateSaveTimer() {
  clearInterval(saveTimer);
  saveTimer = 0;
  if (playing) saveTimer = setInterval(saveProgress, PROGRESS_SAVE_MS);
}
/** Porta l'episodio in `target` secondi (già limitati a 0..durata) e aggiorna barra, Media Session e annuncio. */
function moveTo(item, target, duration) {
  player.seek(target);
  hint = { id: item.id, seconds: Math.floor(target) };
  mini.setProgress(target, duration);
  updatePositionState(target, duration, player.rate());
  feedback.announce(`${formatTime(target)}${duration > 0 ? ` di ${formatTime(duration)}` : ''}`);
}
function episodeContext() {
  if (!player) return null;
  const item = activeItem();
  if (item === null || !isEpisode(item)) return null;
  return {
    item,
    position: isSettled() ? player.currentTime() : hintFor(item.id),
    duration: player.duration() || progress.entry(item.id)?.duration || 0,
  };
}
/** Salto relativo (-15 s, +30 s) con limiti 0..durata. */
function skip(delta) {
  const now = episodeContext();
  if (now !== null) moveTo(now.item, clampSeek(now.position, delta, now.duration), now.duration);
}
/** Salto a una posizione assoluta (Media Session `seekto`). */
function seekTo(seconds) {
  const now = episodeContext();
  if (now !== null) moveTo(now.item, clampSeek(0, seconds, now.duration), now.duration);
}
/* ---------- velocità ---------- */
function desiredRate() {
  const item = activeItem();
  if (item === null || !isEpisode(item)) return 1;
  return normalizeRate(preferredRate, rateOptions(player.rates()));
}
/** Porta il player alla velocità voluta (episodi: la scelta salvata; musica: 1×); ritenta poche volte, perché il player può ignorare o resettare il comando. */
function ensureRate() {
  if (!player) return;
  const actual = player.rate();
  mini.setRate(actual);
  // In background nessun comando parte da solo verso il player: la velocità si riapplica al ritorno in primo piano.
  if (!rateWanted || document.hidden) return;
  const wanted = desiredRate();
  if (actual === wanted) {
    rateWanted = false;
    return;
  }
  if (rateAttempts >= RATE_APPLY_ATTEMPTS) {
    rateWanted = false;
    return;
  }
  rateAttempts += 1;
  player.setRate(wanted);
}
function wantRate() {
  rateWanted = true;
  rateAttempts = 0;
  ensureRate();
}
function cycleRate() {
  if (!player) return;
  const options = rateOptions(player.rates());
  preferredRate = nextRate(normalizeRate(player.rate(), options), options);
  storage.writeJson(STORAGE_KEYS.rate, preferredRate);
  wantRate();
  feedback.announce(`Velocità ${String(preferredRate).replace('.', ',')}×`);
}
function onPlaybackRateChange() {
  ensureRate();
  publishPosition();
}
function render() {
  const item = queueOps.currentItem(queue);
  const episode = item !== null && isEpisode(item);
  mini.render({ item, playing, ready: player !== null, hasNext: queueOps.hasNext(queue), episode });
  updateMediaSession(item, playing);
  const key = `${item?.id ?? ''}|${episode}`;
  if (key !== rateKey) {
    rateKey = key;
    if (player) wantRate();
  }
  // Una schermata che va in errore non deve fermare timer, velocità, barra e Media Session del player.
  for (const listener of listeners) {
    try {
      listener();
    } catch (error) {
      logEvent('errore', `schermata: ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}`);
    }
  }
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
  const continues = mode === 'keep' && sameVideo;
  // Un episodio che parte (o torna pronto) riprende dalla posizione salvata; lo stesso video che continua resta dov'è.
  const resume = !continues && isEpisode(item) ? progress.resumeAt(item.id) : 0;
  const seconds = continues ? Math.floor(settled ? player.currentTime() : hintFor(item.id)) : resume;
  hint = { id: item.id, seconds };
  staleId = sameVideo ? null : fromId;
  intent = play;
  if (play) player.load(ids, queue.index, seconds);
  else player.cue(ids, queue.index, seconds);
  wantRate();
  if (play && resume > 0) announceResume(item, resume);
}
/** "Riprendi da 12:34" con la possibilità di ricominciare dall'inizio (seekTo sullo stesso video: il cambio brano non passa dalla pagina). */
function announceResume(item, seconds) {
  feedback.toast(`Riprendi da ${formatTime(seconds)}`, {
    action: {
      label: "Dall'inizio",
      onAction: () => {
        progress.reset(item.id);
        if (!player || queueOps.currentItem(queue)?.id !== item.id) return;
        player.seek(0);
        hint = { id: item.id, seconds: 0 };
        refreshProgress();
        publishPosition();
        feedback.announce("Riparto dall'inizio");
      },
    },
  });
}
/** Applica una nuova coda: salva, riallinea il player (una sola volta) e ridisegna. */
function commit(next, { mode = 'keep', fromId = queueOps.currentItem(queue)?.id ?? null } = {}) {
  saveProgress();
  invalidateUndo();
  dismissResumeOffer();
  queue = next;
  persistQueue();
  alignPlayer(mode, fromId);
  render();
}
/* ---------- eventi del player ---------- */
function dismissResumeOffer() {
  if (resumeOffer === null) return;
  resumeOffer.toast.dismiss();
  resumeOffer = null;
}
/** Passaggio automatico del player a un episodio con posizione salvata, partito da 0: offre "Riprendi da" (solo seekTo, il cambio brano resta al player). */
function offerAutoResume(previousId, item) {
  if (resumeOffer !== null && resumeOffer.id === item.id) return;
  dismissResumeOffer();
  const seconds = autoResumeOffer({ previousId, item, entry: progress.entry(item.id), currentTime: player.currentTime() });
  if (seconds <= 0) return;
  const toast = feedback.toast(`Riprendi da ${formatTime(seconds)}`, {
    action: {
      label: 'Vai',
      onAction: () => {
        resumeOffer = null;
        if (!player || activeItem()?.id !== item.id) return;
        moveTo(item, seconds, player.duration() || progress.entry(item.id)?.duration || 0);
      },
    },
  });
  resumeOffer = { id: item.id, toast };
}
function syncCurrentTrack() {
  const data = player.videoData();
  if (data.id === '' || data.id === staleId) return;
  staleId = null;
  if (loggedTrackId !== data.id) {
    loggedTrackId = data.id;
    logEvent('track', `id=${data.id} idx=${player.playlistIndex()}`);
  }
  const previousId = queueOps.currentItem(queue)?.id ?? null;
  const found = queueOps.setCurrentById(queue, data.id);
  if (previousId !== data.id) {
    dismissResumeOffer();
    const arrived = found.items[found.index];
    if (arrived !== undefined && arrived.id === data.id) offerAutoResume(previousId, arrived);
  }
  setQueue(queueOps.updateItem(found, data.id, { title: data.title, channel: data.author }));
}
function onStateChange(state) {
  logEvent('onStateChange', STATE_NAMES[state] ?? String(state));
  if (state === PLAYER_STATE.PAUSED) saveProgress();
  else if (state === PLAYER_STATE.ENDED) {
    finishEpisode();
    announceEndOfQueue();
  }
  playing = state === PLAYER_STATE.PLAYING;
  if (playing || state === PLAYER_STATE.BUFFERING) intent = true;
  else if (state === PLAYER_STATE.PAUSED || state === PLAYER_STATE.CUED) intent = false;
  if (playing) {
    skippedFrom = -1;
    endOfQueueShown = false;
  }
  syncCurrentTrack();
  render();
  updateTicker();
  updateSaveTimer();
  ensureRate();
  refreshProgress();
  publishPosition();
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
  logEvent('onError', String(code));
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
/** Un brano che arriva da Podcast e che in coda c'è già come 'video' diventa episodio (mai il contrario). */
function markEpisodes(items) {
  let next = queue;
  for (const item of items) {
    if (isEpisode(item)) next = queueOps.setKind(next, item.id, 'episode');
  }
  setQueue(next);
}
const ctx = {
  toast: feedback.toast,
  announce: feedback.announce,
  getQueue: () => queue,
  playlists,
  progress,
  followed,
  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  /**
   * Aggiunge in fondo alla coda (senza duplicati, con limite). Restituisce l'esito di addItems.
   * `skipped`: brani di una playlist importata che non hanno ancora un video (già tolti da `items`): si dicono nel toast.
   */
  addToQueue(items, { skipped = 0 } = {}) {
    markEpisodes(items);
    const result = queueOps.addItems(queue, items);
    if (result.added.length > 0) commit(result.queue);
    if (items.length > 0) feedback.toast(`${addResultMessage(result, items[0])}${skippedSuffix(skipped)}`);
    else if (skipped > 0) feedback.toast(`Nessun brano ha ancora un video.${skippedSuffix(skipped)}`);
    return result;
  },
  /** Riproduce ora: mette il brano subito dopo quello corrente (o ci passa, se già in coda). */
  playNow(item) {
    if (!requirePlayer()) return false;
    markEpisodes([item]);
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
   * `skipped`: brani senza video già tolti da `items` (playlist importate da Spotify): si dicono nel toast.
   */
  playAll(items, { skipped = 0 } = {}) {
    if (!requirePlayer()) return null;
    markEpisodes(items);
    const result = queueOps.insertManyAfterCurrent(queue, items);
    if (result.startId === null) {
      if (result.total > 0) feedback.toast(queueFullMessage(MAX_QUEUE_LENGTH));
      else if (skipped > 0) feedback.toast(`Nessun brano ha ancora un video.${skippedSuffix(skipped)}`);
      return null;
    }
    if (result.added.length === 0) playQueueAt(result.queue.index);
    else commit(result.queue, { mode: result.continuesCurrent ? 'keep' : 'play' });
    feedback.toast(`${playAllMessage(result)}${skippedSuffix(skipped)}`);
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
  /** Segna un brano della coda come podcast ('episode') o musica ('video'). */
  setKind(id, kind) {
    setQueue(queueOps.setKind(queue, id, kind));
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
  const item = queueOps.currentItem(queue);
  const seconds = item !== null && isEpisode(item) ? progress.resumeAt(item.id) : 0;
  hint = { id: item?.id ?? null, seconds };
  player.cue(playerIds, queue.index, seconds);
}
async function startPlayer() {
  status.hidden = false;
  retry.hidden = true;
  statusText.textContent = MESSAGES.playerLoading;
  try {
    player = await createPlayer(slot, {
      onStateChange,
      onError,
      onAutoplayBlocked: () => {
        logEvent('onAutoplayBlocked');
        feedback.toast(MESSAGES.autoplayBlocked, { urgent: true });
      },
      onPlaybackRateChange,
    });
  } catch (error) {
    logEvent('errore', `player non caricato: ${error instanceof Error ? error.message : String(error)}`);
    statusText.textContent = MESSAGES.playerFailed;
    retry.hidden = false;
    return;
  }
  // Fuori dal try: un errore qui è un bug dell'app, non un player che non si carica, e finisce nel registro (window 'error').
  status.hidden = true;
  restorePlayerQueue();
  render();
  wantRate();
}

retry.addEventListener('click', startPlayer);
document.addEventListener('visibilitychange', () => {
  logEvent('visibilitychange', document.hidden ? 'hidden' : 'visible');
  if (document.hidden) saveProgress();
  updateTicker();
  if (!document.hidden) {
    // Velocità rimandata mentre la pagina era in background.
    if (rateWanted) rateAttempts = 0;
    ensureRate();
    refreshProgress();
    publishPosition();
  }
});
window.addEventListener('pagehide', () => {
  logEvent('pagehide');
  saveProgress();
});
document.addEventListener('freeze', () => logEvent('freeze'));
document.addEventListener('resume', () => logEvent('resume'));
byId('skip-link').addEventListener('click', (event) => {
  event.preventDefault();
  byId('main').focus();
});

setupMediaSession({
  next: () => {
    logEvent('mediasession', 'nexttrack');
    goNext();
  },
  previous: () => {
    logEvent('mediasession', 'previoustrack');
    goPrevious();
  },
  seekBy: (delta) => {
    logEvent('mediasession', `seek ${delta}`);
    skip(delta);
  },
  seekTo: (seconds) => {
    logEvent('mediasession', `seekto ${Math.floor(seconds)}`);
    seekTo(seconds);
  },
});

createRouter({
  outlet: byId('main'),
  navLinks: document.querySelectorAll('.nav__link'),
  routes: [searchRoute, libraryRoute, settingsRoute],
  ctx,
}).start();
render();
startPlayer();
