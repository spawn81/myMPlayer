import {
  ALLOWED_HOSTS,
  MAX_LINK_LENGTH,
  PATH_PREFIXES_WITH_ID,
  SHORT_HOST,
  THUMBNAIL_BASE,
  THUMBNAIL_FILE,
  THUMBNAIL_HOST,
  VIDEO_ID_PATTERN,
} from './config.js';

export function isValidVideoId(value) {
  return typeof value === 'string' && VIDEO_ID_PATTERN.test(value);
}

function failure(reason) {
  return { ok: false, reason };
}

function candidateFromPath(url) {
  const segments = url.pathname.split('/').filter(Boolean);
  if (url.hostname === SHORT_HOST) return segments[0];
  if (segments[0] === 'watch') return url.searchParams.get('v');
  if (PATH_PREFIXES_WITH_ID.includes(segments[0])) return segments[1];
  return null;
}

/**
 * Valida un link incollato dall'utente e ne estrae l'ID del video.
 * Risultato: { ok: true, id } oppure { ok: false, reason } con reason in
 * 'empty' | 'malformed' | 'protocol' | 'host' | 'not-video' | 'id'.
 */
export function parseVideoLink(input) {
  if (typeof input !== 'string') return failure('malformed');
  const text = input.trim();
  if (text === '') return failure('empty');
  if (text.length > MAX_LINK_LENGTH) return failure('malformed');

  let url;
  try {
    url = new URL(text);
  } catch {
    return failure('malformed');
  }
  if (url.protocol !== 'https:') return failure('protocol');
  if (!ALLOWED_HOSTS.includes(url.hostname)) return failure('host');

  const candidate = candidateFromPath(url);
  if (candidate === null || candidate === undefined || candidate === '') return failure('not-video');
  if (!isValidVideoId(candidate)) return failure('id');
  return { ok: true, id: candidate };
}

export function thumbnailUrl(videoId) {
  return isValidVideoId(videoId) ? `${THUMBNAIL_BASE}${videoId}/${THUMBNAIL_FILE}` : null;
}

/** Accetta solo copertine servite da i.ytimg.com (la CSP non ne consente altre). */
export function safeThumbnailUrl(value) {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === THUMBNAIL_HOST ? url.href : null;
  } catch {
    return null;
  }
}
