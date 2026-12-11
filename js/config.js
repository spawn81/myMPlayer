export const APP_VERSION = '1.1.2';

export const STORAGE_KEYS = Object.freeze({
  apiKey: 'myMPlayer.apiKey',
  quota: 'myMPlayer.quota',
  cache: 'myMPlayer.cache',
  queue: 'myMPlayer.queue',
  playlists: 'myMPlayer.playlists',
  progress: 'myMPlayer.progress',
  rate: 'myMPlayer.rate',
  eventLog: 'myMPlayer.eventLog',
  followed: 'myMPlayer.followed',
  series: 'myMPlayer.series',
});

export const VIDEO_ID_PATTERN = /^[\w-]{11}$/;
export const PLAYLIST_ID_PATTERN = /^[\w-]{10,64}$/;
export const API_KEY_PATTERN = /^[\w-]{20,80}$/;

export const ALLOWED_HOSTS = Object.freeze([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
]);
export const SHORT_HOST = 'youtu.be';
export const PATH_PREFIXES_WITH_ID = Object.freeze(['shorts', 'embed', 'live']);
export const MAX_LINK_LENGTH = 2048;

export const YOUTUBE_API_SCRIPT = 'https://www.youtube.com/iframe_api';
export const PLAYER_LOAD_TIMEOUT_MS = 15000;
export const THUMBNAIL_BASE = 'https://i.ytimg.com/vi/';
export const THUMBNAIL_FILE = 'mqdefault.jpg';
export const THUMBNAIL_HOST = 'i.ytimg.com';

export const PLAYER_STATE = Object.freeze({
  UNSTARTED: -1,
  ENDED: 0,
  PLAYING: 1,
  PAUSED: 2,
  BUFFERING: 3,
  CUED: 5,
});
export const UNPLAYABLE_ERROR_CODES = Object.freeze([100, 101, 150]);
export const REFERER_ERROR_CODE = 153;
export const RESTART_THRESHOLD_SECONDS = 3;
export const PROGRESS_REFRESH_MS = 1000;

export const API_BASE = 'https://www.googleapis.com/youtube/v3/';
export const OEMBED_URL = 'https://www.youtube.com/oembed';
export const WATCH_URL = 'https://www.youtube.com/watch';
export const API_TIMEOUT_MS = 12000;
export const SEARCH_MAX_RESULTS = 20;
export const PLAYLIST_ITEMS_PAGE_SIZE = 50;
export const MUSIC_CATEGORY_ID = '10';
export const VERIFY_VIDEO_ID = 'aqz-KE-bpKQ';
export const MAX_TITLE_LENGTH = 200;
export const MAX_PAGE_TOKEN_LENGTH = 256;
// Limite prudente: l'IFrame API non documenta un massimo per loadPlaylist con un array di ID.
export const MAX_QUEUE_LENGTH = 200;
export const QUEUE_STORAGE_VERSION = 1;
export const PLAYLIST_STORAGE_VERSION = 1;
export const MAX_PLAYLISTS = 50;
// Un brano di una playlist deve poter entrare in coda: il limite non supera quello della coda.
export const MAX_PLAYLIST_ITEMS = MAX_QUEUE_LENGTH;
export const MAX_PLAYLIST_NAME_LENGTH = 60;
export const PLAYLIST_ID_LOCAL_PATTERN = /^[\w-]{1,40}$/;
export const EXPORT_APP_NAME = 'myMPlayer';
export const EXPORT_FORMAT_VERSION = 1;
export const EXPORT_FILE_PREFIX = 'myMPlayer-playlist';
export const EPISODE_KIND = 'episode';
export const MAX_IMPORT_BYTES = 1024 * 1024;
export const EXPORT_URL_REVOKE_MS = 30000;
export const EXPORT_BLOB_TYPE = 'application/json;charset=utf-8';
export const DEFAULT_DOWNLOAD_NAME = 'myMPlayer-export.json';
export const MAX_DOWNLOAD_NAME_LENGTH = 100;
export const MAX_QUERY_LENGTH = 100;

export const SEARCH_KINDS = Object.freeze({
  music: Object.freeze({ label: 'Musica', params: { type: 'video', videoCategoryId: MUSIC_CATEGORY_ID, videoEmbeddable: 'true' } }),
  episodes: Object.freeze({ label: 'Episodi', params: { type: 'video', videoDuration: 'long', videoEmbeddable: 'true' } }),
  series: Object.freeze({ label: 'Serie', params: { type: 'playlist' } }),
});
export const PODCAST_LABEL = 'Podcast';

export const QUOTA_LIMITS = Object.freeze({ searches: 100, other: 10000 });
export const QUOTA_NEAR_RATIO = 0.9;
export const QUOTA_TIME_ZONE = 'America/Los_Angeles';

export const CACHE_LIMITS = Object.freeze({
  ttlMs: 24 * 60 * 60 * 1000,
  maxEntries: 40,
  maxBytes: 400 * 1024,
});

export const TOAST_MS = 6000;
export const UNDO_CLEAR_MS = 8000;
export const KEY_HELP_URL = 'https://developers.google.com/youtube/registering_an_application';
export const PROGRESS_STORAGE_VERSION = 1;
export const MAX_PROGRESS_ENTRIES = 500;
export const MAX_PROGRESS_SECONDS = 100 * 60 * 60;
// Sotto questa posizione un episodio riparte dall'inizio.
export const RESUME_MIN_SECONDS = 10;
// Un episodio è "ascoltato" oltre questa quota della durata, oppure negli ultimi secondi (solo se è abbastanza lungo).
export const LISTENED_RATIO = 0.95;
export const LISTENED_TAIL_SECONDS = 30;
export const LISTENED_TAIL_MIN_DURATION = 120;
// Intervallo del solo salvataggio della posizione mentre suona: non decide mai il cambio brano.
export const PROGRESS_SAVE_MS = 10000;
export const SEEK_BACK_SECONDS = 15;
export const SEEK_FORWARD_SECONDS = 30;
export const DEFAULT_PLAYBACK_RATES = Object.freeze([0.75, 1, 1.25, 1.5, 1.75, 2]);
export const DEFAULT_PLAYBACK_RATE = 1;
export const RATE_APPLY_ATTEMPTS = 3;
export const FOLLOWED_STORAGE_VERSION = 1;
export const MAX_FOLLOWED = 100;
// Episodi di una serie: pagine da 50 (1 unità l'una) fino a questo tetto, poi si smette di scaricare.
export const SERIES_MAX_EPISODES = 500;
// Tetto di pagine per uno scaricamento: 500 / 50 = 10, più margine per pagine con voci scartate.
export const SERIES_MAX_PAGES = 12;
export const SERIES_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
// Un elenco più vecchio di SERIES_CACHE_TTL_MS non è "fresco" ma resta consultabile (offline, errori, quota) fino a questo limite.
export const SERIES_CACHE_LIMITS = Object.freeze({
  ttlMs: 30 * 24 * 60 * 60 * 1000,
  maxEntries: 20,
  maxBytes: 1200 * 1024,
});
// Date di pubblicazione plausibili (ms): dopo il 2005 e prima del 2100.
export const MIN_PUBLISHED_MS = Date.UTC(2005, 0, 1);
export const MAX_PUBLISHED_MS = Date.UTC(2100, 0, 1);
