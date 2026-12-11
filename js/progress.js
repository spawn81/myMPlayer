import {
  DEFAULT_PLAYBACK_RATE,
  DEFAULT_PLAYBACK_RATES,
  LISTENED_RATIO,
  LISTENED_TAIL_MIN_DURATION,
  LISTENED_TAIL_SECONDS,
  MAX_PROGRESS_ENTRIES,
  MAX_PROGRESS_SECONDS,
  MAX_TITLE_LENGTH,
  PROGRESS_STORAGE_VERSION,
  RESUME_MIN_SECONDS,
} from './config.js';
import { cleanText, isRecord, own } from './playlists.js';
import { isValidVideoId } from './url.js';
/**
 * Posizione e stato "ascoltato" degli episodi, funzioni pure.
 * Lo stato è { entries: Map(id -> { position, duration, updatedAt, done, title, channel }) }.
 * Una voce "done" ha sempre position 0: un episodio finito riparte dall'inizio.
 * Il salvataggio ha la forma { v, entries: { id: voce } } ed è sempre ricostruito voce per voce.
 */
export function createProgress() {
  return { entries: new Map() };
}
const finiteNumber = (value) => typeof value === 'number' && Number.isFinite(value);
function clampSeconds(value) {
  return finiteNumber(value) ? Math.min(Math.max(value, 0), MAX_PROGRESS_SECONDS) : 0;
}
/** true se la posizione ha superato la soglia di "ascoltato" (95 % della durata, oppure ultimi 30 s per episodi di almeno 2 minuti). */
export function isListened(position, duration) {
  if (!finiteNumber(position) || !finiteNumber(duration) || duration <= 0 || position <= 0) return false;
  if (position >= duration * LISTENED_RATIO) return true;
  return duration >= LISTENED_TAIL_MIN_DURATION && duration - position <= LISTENED_TAIL_SECONDS;
}
/** Secondi da cui riprendere (interi) oppure 0 se si riparte dall'inizio: voce assente, finita, o con posizione sotto la soglia. */
export function resumePosition(entry) {
  if (!entry || entry.done === true) return 0;
  const seconds = Math.floor(clampSeconds(entry.position));
  if (seconds < RESUME_MIN_SECONDS) return 0;
  if (entry.duration > 0 && isListened(seconds, entry.duration)) return 0;
  return seconds;
}
export function getEntry(state, id) {
  return state.entries.get(id) ?? null;
}
/** 'done' | 'progress' | 'none': in quale gruppo di "Ascoltati" compare una voce. */
export function categoryOf(entry) {
  if (!entry) return 'none';
  if (entry.done === true) return 'done';
  return resumePosition(entry) > 0 ? 'progress' : 'none';
}
/** Tiene al massimo `max` voci: si potano le meno recenti. */
export function prune(state, max = MAX_PROGRESS_ENTRIES) {
  if (state.entries.size <= max) return state;
  const sorted = [...state.entries].sort((a, b) => b[1].updatedAt - a[1].updatedAt);
  return { entries: new Map(sorted.slice(0, max)) };
}
function track(raw) {
  const title = cleanText(raw?.title, MAX_TITLE_LENGTH);
  return { title, channel: cleanText(raw?.channel, MAX_TITLE_LENGTH) };
}
function put(state, id, entry, max) {
  const entries = new Map(state.entries);
  entries.delete(id);
  entries.set(id, entry);
  return prune({ entries }, max);
}
/**
 * Registra la posizione di un episodio. `trackInfo` = { id, title, channel }.
 * - id non valido, durata o posizione non valide: nessun cambio.
 * - voce già finita: nessun cambio (si cambia solo a mano).
 * - posizione oltre la soglia: l'episodio diventa "ascoltato" e la posizione si azzera.
 * - una posizione sotto la soglia di ripresa non si salva e non cancella una posizione salvata più avanti.
 * Esito: { state, becameListened } (state è lo stesso oggetto se nulla è cambiato).
 */
export function recordPosition(state, trackInfo, position, duration, now = Date.now(), max = MAX_PROGRESS_ENTRIES) {
  const unchanged = { state, becameListened: false };
  if (!isRecord(trackInfo) || !isValidVideoId(trackInfo.id)) return unchanged;
  if (!finiteNumber(position) || !finiteNumber(duration) || duration <= 0 || position < 0) return unchanged;
  const existing = getEntry(state, trackInfo.id);
  if (existing?.done === true) return unchanged;
  const safeDuration = Math.floor(clampSeconds(duration));
  if (safeDuration <= 0) return unchanged;
  const { title, channel } = track(trackInfo);
  const base = { duration: safeDuration, updatedAt: now, title: title || existing?.title || trackInfo.id, channel: channel || existing?.channel || '' };
  if (isListened(position, safeDuration)) {
    return { state: put(state, trackInfo.id, { ...base, position: 0, done: true }, max), becameListened: true };
  }
  const seconds = Math.floor(clampSeconds(position));
  // Sotto la soglia di ripresa non si salva nulla: non vale la pena, e non si cancella una posizione salvata più avanti
  // (succede se il passaggio automatico ha fatto partire l'episodio da 0).
  if (seconds < RESUME_MIN_SECONDS) return unchanged;
  if (existing && existing.position === seconds && existing.duration === safeDuration) return unchanged;
  return { state: put(state, trackInfo.id, { ...base, position: seconds, done: false }, max), becameListened: false };
}
/** Segna un episodio come ascoltato (a fine riproduzione o a mano). `duration` può mancare (0). */
export function markListened(state, trackInfo, duration = 0, now = Date.now(), max = MAX_PROGRESS_ENTRIES) {
  if (!isRecord(trackInfo) || !isValidVideoId(trackInfo.id)) return state;
  const existing = getEntry(state, trackInfo.id);
  const { title, channel } = track(trackInfo);
  const known = Math.floor(clampSeconds(finiteNumber(duration) && duration > 0 ? duration : existing?.duration ?? 0));
  const entry = { position: 0, duration: known, updatedAt: now, done: true, title: title || existing?.title || trackInfo.id, channel: channel || existing?.channel || '' };
  return put(state, trackInfo.id, entry, max);
}
/** Toglie un episodio dallo storico (torna "da ascoltare", senza posizione salvata). */
export function removeEntry(state, id) {
  if (!state.entries.has(id)) return state;
  const entries = new Map(state.entries);
  entries.delete(id);
  return { entries };
}
/** Azzera la posizione salvata di un episodio non finito ("ricomincia dall'inizio"); la voce sparisce. */
export function resetPosition(state, id) {
  const entry = getEntry(state, id);
  if (!entry || entry.done === true) return state;
  return removeEntry(state, id);
}
/** Elenchi per la schermata "Ascoltati": { inProgress, done }, dal più recente. Ogni voce ha anche `id`. */
export function listGroups(state) {
  const inProgress = [];
  const done = [];
  for (const [id, entry] of state.entries) {
    const category = categoryOf(entry);
    if (category === 'progress') inProgress.push({ id, ...entry });
    else if (category === 'done') done.push({ id, ...entry });
  }
  const recent = (a, b) => b.updatedAt - a.updatedAt;
  return { inProgress: inProgress.sort(recent), done: done.sort(recent) };
}
/* ---------- salvataggio ---------- */
export function serializeProgress(state) {
  const entries = {};
  for (const [id, entry] of state.entries) {
    entries[id] = {
      position: entry.position,
      duration: entry.duration,
      updatedAt: entry.updatedAt,
      done: entry.done === true,
      title: entry.title,
      channel: entry.channel,
    };
  }
  return { v: PROGRESS_STORAGE_VERSION, entries };
}
function parseEntry(raw) {
  if (!isRecord(raw)) return null;
  const position = own(raw, 'position');
  const duration = own(raw, 'duration');
  const updatedAt = own(raw, 'updatedAt');
  const done = own(raw, 'done');
  if (!finiteNumber(position) || !finiteNumber(duration) || !finiteNumber(updatedAt)) return null;
  if (position < 0 || duration < 0 || updatedAt < 0 || typeof done !== 'boolean') return null;
  const rawTitle = own(raw, 'title');
  const rawChannel = own(raw, 'channel');
  return {
    position: done ? 0 : Math.floor(clampSeconds(position)),
    duration: Math.floor(clampSeconds(duration)),
    updatedAt,
    done,
    title: typeof rawTitle === 'string' ? cleanText(rawTitle, MAX_TITLE_LENGTH) : '',
    channel: typeof rawChannel === 'string' ? cleanText(rawChannel, MAX_TITLE_LENGTH) : '',
  };
}
/**
 * Ricostruisce lo stato da dati letti da localStorage. Contenitore anomalo o versione diversa: stato vuoto.
 * Una voce corrotta (id non valido, numeri non finiti o negativi, tipi sbagliati) si scarta da sola;
 * le voci oltre il tetto si potano partendo dalle meno recenti.
 */
export function restoreProgress(raw, max = MAX_PROGRESS_ENTRIES) {
  if (!isRecord(raw) || own(raw, 'v') !== PROGRESS_STORAGE_VERSION) return createProgress();
  const stored = own(raw, 'entries');
  if (!isRecord(stored)) return createProgress();
  const entries = new Map();
  for (const id of Object.keys(stored)) {
    if (!isValidVideoId(id)) continue;
    const entry = parseEntry(stored[id]);
    if (entry === null) continue;
    if (entry.title === '') entry.title = id;
    entries.set(id, entry);
  }
  return prune({ entries }, max);
}
/* ---------- salti ---------- */
/**
 * Nuova posizione dopo un salto di `delta` secondi, entro 0 e la durata (se nota).
 * Posizione o salto non validi: restituisce la posizione (o 0).
 */
export function clampSeek(position, delta, duration) {
  const from = finiteNumber(position) && position > 0 ? position : 0;
  if (!finiteNumber(delta)) return from;
  const target = Math.max(0, from + delta);
  return finiteNumber(duration) && duration > 0 ? Math.min(target, duration) : target;
}
/* ---------- velocità ---------- */
/** Velocità offerte: quelle del player che stanno nell'elenco ammesso (se il player non risponde, tutte). Include sempre 1×. */
export function rateOptions(available) {
  const offered = Array.isArray(available) ? available.filter((rate) => DEFAULT_PLAYBACK_RATES.includes(rate)) : [];
  const list = offered.length > 0 ? offered : DEFAULT_PLAYBACK_RATES.slice();
  if (!list.includes(DEFAULT_PLAYBACK_RATE)) list.push(DEFAULT_PLAYBACK_RATE);
  return list.sort((a, b) => a - b);
}
/** Velocità valida tra le `options`: un valore sconosciuto o non numerico torna 1×. */
export function normalizeRate(value, options = DEFAULT_PLAYBACK_RATES) {
  return typeof value === 'number' && options.includes(value) ? value : DEFAULT_PLAYBACK_RATE;
}
/** Velocità successiva nel ciclo (dopo l'ultima, la prima). */
export function nextRate(current, options) {
  const index = options.indexOf(current);
  return options[(index + 1) % options.length] ?? DEFAULT_PLAYBACK_RATE;
}
/** "1,25×". */
export function formatRate(rate) {
  return `${String(rate).replace('.', ',')}×`;
}
/* ---------- Media Session ---------- */
/** Dati validi per setPositionState (durata finita e positiva, posizione entro la durata, velocità diversa da 0), altrimenti null. */
export function mediaPositionState(position, duration, rate) {
  if (!finiteNumber(duration) || duration <= 0 || !finiteNumber(position) || !finiteNumber(rate) || rate === 0) return null;
  return { duration, position: Math.min(Math.max(position, 0), duration), playbackRate: rate };
}
