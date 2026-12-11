import { PLAYER_STATE, PROGRESS_REFRESH_MS, UNPLAYABLE_ERROR_CODES, REFERER_ERROR_CODE } from './config.js';
import { setupMediaSession, updateMediaSession } from './media-session.js';
import * as queueOps from './queue.js';
import { createPlayer } from './youtube-player.js';
import { createFeedback } from './ui/toast.js';
import { libraryRoute } from './ui/library-screen.js';
import { MESSAGES } from './ui/messages.js';
import { createMiniPlayer } from './ui/mini-player.js';
import { createRouter } from './ui/router.js';
import { searchRoute } from './ui/search-screen.js';
import { settingsRoute } from './ui/settings-screen.js';

const byId = (id) => document.getElementById(id);

const feedback = createFeedback(byId('toast-host'), byId('live'));
let queue = queueOps.createQueue();
let player = null;
let playing = false;
let ticker = 0;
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

function setQueue(next) {
  if (next === queue) return;
  queue = next;
  render();
}

function updateTicker() {
  clearInterval(ticker);
  ticker = 0;
  if (playing && !document.hidden) ticker = setInterval(refreshProgress, PROGRESS_REFRESH_MS);
}

/* ---------- eventi del player ---------- */
function syncCurrentTrack() {
  const data = player.videoData();
  if (data.id === '') return;
  const found = queueOps.setCurrentById(queue, data.id);
  setQueue(queueOps.updateItem(found, data.id, { title: data.title, channel: data.author }));
}

function onStateChange(state) {
  playing = state === PLAYER_STATE.PLAYING;
  syncCurrentTrack();
  render();
  updateTicker();
  refreshProgress();
}

function onError(code) {
  syncCurrentTrack();
  if (code === REFERER_ERROR_CODE) {
    feedback.toast(MESSAGES.refererMissing, { urgent: true });
  } else if (UNPLAYABLE_ERROR_CODES.includes(code)) {
    if (queueOps.hasNext(queue)) {
      feedback.toast(MESSAGES.unplayable, { urgent: true });
      player.next();
    } else {
      feedback.toast(MESSAGES.noPlayable, { urgent: true });
    }
  } else {
    feedback.toast(`Errore di riproduzione (codice ${code}).`, { urgent: true });
  }
}

/* ---------- contesto per le schermate ---------- */
const ctx = {
  toast: feedback.toast,
  announce: feedback.announce,
  getQueue: () => queue,
  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  /** Riproduce ora `items` (come nel prototipo) partendo da `startId`. */
  playItems(items, startId) {
    const next = queueOps.playNow(items, startId);
    if (next.index < 0) return;
    if (!player) {
      feedback.toast(MESSAGES.playerNotReady);
      return;
    }
    queue = next;
    player.load(queueOps.idsOf(queue), queue.index, 0);
    render();
  },
  playQueueAt(index) {
    if (!player) return;
    setQueue(queueOps.setCurrentIndex(queue, index));
    player.load(queueOps.idsOf(queue), queue.index, 0);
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
