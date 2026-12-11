import { logEvent } from './diagnostics.js';
import { PLAYER_LOAD_TIMEOUT_MS, PLAYER_STATE, YOUTUBE_API_SCRIPT } from './config.js';

const IFRAME_TITLE = 'Video: player YouTube';
const EMBED_URL = 'https://www.youtube.com/embed/';
// Stessi permessi che YT.Player assegna agli iframe che crea da solo (il prototipo che funziona a schermo spento li usava).
// Servono davvero autoplay (la riproduzione parte da un tocco, ma l'iframe è di un'altra origine) ed encrypted-media;
// gli altri sono quelli di default della libreria e sono stati riallineati per eliminare ogni differenza dal prototipo.
const IFRAME_ALLOW = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
const IFRAME_REFERRER_POLICY = 'strict-origin-when-cross-origin';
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
    load: (ids, index, seconds = 0) => {
      logEvent('cmd loadPlaylist', `n=${ids.length} idx=${index} s=${seconds}`);
      return yt.loadPlaylist(ids, index, seconds);
    },
    /** Come load, ma senza avviare la riproduzione (evento CUED). Argument syntax: loadPlaylist/cuePlaylist(Array, index, startSeconds). */
    cue: (ids, index, seconds = 0) => {
      logEvent('cmd cuePlaylist', `n=${ids.length} idx=${index} s=${seconds}`);
      return yt.cuePlaylist(ids, index, seconds);
    },
    stop: () => {
      logEvent('cmd stopVideo');
      return yt.stopVideo();
    },
    playlistIndex: () => {
      const index = yt.getPlaylistIndex();
      return Number.isInteger(index) ? index : -1;
    },
    /** true se sta suonando o sta caricando per suonare. */
    isActive: () => {
      const state = yt.getPlayerState();
      return state === PLAYER_STATE.PLAYING || state === PLAYER_STATE.BUFFERING;
    },
    play: () => {
      logEvent('cmd playVideo');
      return yt.playVideo();
    },
    pause: () => {
      logEvent('cmd pauseVideo');
      return yt.pauseVideo();
    },
    next: () => {
      logEvent('cmd nextVideo');
      return yt.nextVideo();
    },
    previous: () => {
      logEvent('cmd previousVideo');
      return yt.previousVideo();
    },
    seek: (seconds) => {
      logEvent('cmd seekTo', `s=${Math.floor(seconds)}`);
      return yt.seekTo(seconds, true);
    },
    state: () => yt.getPlayerState(),
    isPlaying: () => yt.getPlayerState() === PLAYER_STATE.PLAYING,
    currentTime: () => yt.getCurrentTime() || 0,
    duration: () => yt.getDuration() || 0,
    /** Velocità offerte per il video corrente (può essere vuoto se il player non risponde). */
    rates: () => {
      try {
        const list = yt.getAvailablePlaybackRates?.();
        return Array.isArray(list) ? list : [];
      } catch {
        return [];
      }
    },
    rate: () => {
      const value = yt.getPlaybackRate?.();
      return typeof value === 'number' && Number.isFinite(value) ? value : 1;
    },
    setRate: (rate) => {
      logEvent('cmd setPlaybackRate', `r=${rate}`);
      return yt.setPlaybackRate?.(rate);
    },
    videoData: () => {
      const data = yt.getVideoData() || {};
      return { id: data.video_id || '', title: data.title || '', author: data.author || '' };
    },
  };
}

/**
 * Crea l'iframe a mano dentro `container` (che viene svuotato) e lo collega a YT.Player. Restituisce una
 * promessa con il controller; fallisce se l'API o il player non si caricano.
 * handlers: onStateChange(stato), onError(codice), onAutoplayBlocked(), onPlaybackRateChange(velocità).
 */
export async function createPlayer(container, handlers) {
  await loadYouTubeApi();
  const frame = document.createElement('iframe');
  const params = new URLSearchParams({ enablejsapi: '1', playsinline: '1', rel: '0', fs: '0', origin: location.origin });
  frame.title = IFRAME_TITLE;
  frame.referrerPolicy = IFRAME_REFERRER_POLICY;
  frame.allow = IFRAME_ALLOW;
  frame.setAttribute('width', '100%');
  frame.setAttribute('height', '100%');
  frame.src = `${EMBED_URL}?${params}`;
  container.replaceChildren(frame);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('youtube-player-timeout')), PLAYER_LOAD_TIMEOUT_MS);
    const yt = new window.YT.Player(frame, {
      events: {
        onReady: () => {
          clearTimeout(timer);
          resolve(controllerFor(yt));
        },
        onStateChange: (event) => handlers.onStateChange(event.data),
        onError: (event) => handlers.onError(event.data),
        onAutoplayBlocked: () => handlers.onAutoplayBlocked(),
        onPlaybackRateChange: (event) => handlers.onPlaybackRateChange?.(event.data),
      },
    });
  });
}
