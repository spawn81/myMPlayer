import { PLAYER_LOAD_TIMEOUT_MS, PLAYER_STATE, YOUTUBE_API_SCRIPT } from './config.js';

const IFRAME_TITLE = 'Video: player YouTube';
let apiPromise = null;

function apiIsReady() {
  return Boolean(window.YT && window.YT.Player);
}

/**
 * Carica l'IFrame API una sola volta. window.onYouTubeIframeAPIReady viene
 * assegnata prima di aggiungere lo script, quindi non c'è corsa; se l'API è
 * già pronta si risolve subito. Dopo un errore si può richiamare per riprovare.
 */
export function loadYouTubeApi() {
  if (apiIsReady()) return Promise.resolve();
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    let timer = 0;
    const fail = () => {
      clearTimeout(timer);
      script.remove();
      delete window.YT;
      apiPromise = null;
      reject(new Error('youtube-api-unavailable'));
    };
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      clearTimeout(timer);
      if (typeof previous === 'function') previous();
      resolve();
    };
    script.src = YOUTUBE_API_SCRIPT;
    script.async = true;
    script.addEventListener('error', fail);
    timer = setTimeout(fail, PLAYER_LOAD_TIMEOUT_MS);
    document.head.append(script);
  });
  return apiPromise;
}

function controllerFor(yt) {
  return {
    /** La coda la gestisce il player di YouTube: il cambio brano non dipende dalla pagina. */
    load: (ids, index, seconds = 0) => yt.loadPlaylist(ids, index, seconds),
    play: () => yt.playVideo(),
    pause: () => yt.pauseVideo(),
    next: () => yt.nextVideo(),
    previous: () => yt.previousVideo(),
    seek: (seconds) => yt.seekTo(seconds, true),
    isPlaying: () => yt.getPlayerState() === PLAYER_STATE.PLAYING,
    currentTime: () => yt.getCurrentTime() || 0,
    duration: () => yt.getDuration() || 0,
    videoData: () => {
      const data = yt.getVideoData() || {};
      return { id: data.video_id || '', title: data.title || '', author: data.author || '' };
    },
  };
}

/**
 * Crea il player dentro `container` (che viene svuotato). Restituisce una
 * promessa con il controller; fallisce se l'API o il player non si caricano.
 * handlers: onStateChange(stato), onError(codice), onAutoplayBlocked().
 */
export async function createPlayer(container, handlers) {
  await loadYouTubeApi();
  const host = document.createElement('div');
  container.replaceChildren(host);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('youtube-player-timeout')), PLAYER_LOAD_TIMEOUT_MS);
    const yt = new window.YT.Player(host, {
      width: '100%',
      height: '100%',
      playerVars: { playsinline: 1, rel: 0, fs: 0 },
      events: {
        onReady: () => {
          clearTimeout(timer);
          resolve(controllerFor(yt));
        },
        onStateChange: (event) => handlers.onStateChange(event.data),
        onError: (event) => handlers.onError(event.data),
        onAutoplayBlocked: () => handlers.onAutoplayBlocked(),
      },
    });
    yt.getIframe().title = IFRAME_TITLE;
  });
}
