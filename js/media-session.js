import { thumbnailUrl } from './url.js';

const ARTWORK_SIZE = '320x180';
const ARTWORK_TYPE = 'image/jpeg';
const ACTION_NAMES = Object.freeze({ play: 'play', pause: 'pause', next: 'nexttrack', previous: 'previoustrack' });
let shown = null;

function session() {
  return 'mediaSession' in navigator ? navigator.mediaSession : null;
}

/** handlers: { play, pause, next, previous }. Le azioni non supportate dal browser vengono ignorate. */
export function setupMediaSession(handlers) {
  const media = session();
  if (!media) return;
  for (const [action, handler] of Object.entries(handlers)) {
    try {
      media.setActionHandler(ACTION_NAMES[action], handler);
    } catch {
      // Azione non supportata da questo browser.
    }
  }
}

export function updateMediaSession(item, playing) {
  const media = session();
  if (!media) return;
  if (item === null) {
    shown = null;
    media.metadata = null;
    media.playbackState = 'none';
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
  media.playbackState = playing ? 'playing' : 'paused';
}
