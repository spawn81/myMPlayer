import { MAX_QUEUE_LENGTH, MAX_TITLE_LENGTH, QUEUE_STORAGE_VERSION, RESTART_THRESHOLD_SECONDS } from './config.js';
import { withKind } from './kind.js';
import { isValidVideoId } from './url.js';

/**
 * Coda, funzioni pure (ogni operazione restituisce una nuova coda).
 * Un elemento è { id, title, channel, unplayable? }. Gli id sono unici: un
 * brano già in coda non si aggiunge una seconda volta.
 * Il passaggio al brano successivo lo decide il player di YouTube: qui si
 * tiene solo l'elenco e l'indice del brano corrente.
 */
export function createQueue() {
  return { items: [], index: -1 };
}

function clean(value, fallback) {
  return typeof value === 'string' && value !== '' ? value.slice(0, MAX_TITLE_LENGTH) : fallback;
}
function cleanItem(item) {
  const result = { id: item.id, title: clean(item.title, item.id), channel: clean(item.channel, '') };
  withKind(result, item.kind);
  if (item.unplayable === true) result.unplayable = true;
  return result;
}
function uniqueValid(items, max = MAX_QUEUE_LENGTH) {
  const seen = new Set();
  const result = [];
  for (const item of items) {
    if (result.length >= max) break;
    if (!item || !isValidVideoId(item.id) || seen.has(item.id)) continue;
    seen.add(item.id);
    result.push(cleanItem(item));
  }
  return result;
}

/** Sostituisce la coda con `items` e parte da `startId` (o dal primo). */
export function playNow(items, startId) {
  const list = uniqueValid(items);
  const found = list.findIndex((item) => item.id === startId);
  return { items: list, index: list.length === 0 ? -1 : Math.max(found, 0) };
}

export function idsOf(queue) {
  return queue.items.map((item) => item.id);
}

export function currentItem(queue) {
  return queue.items[queue.index] ?? null;
}

export function setCurrentIndex(queue, index) {
  if (!Number.isInteger(index) || index < 0 || index >= queue.items.length || index === queue.index) return queue;
  return { items: queue.items, index };
}

export function setCurrentById(queue, id) {
  const index = queue.items.findIndex((item) => item.id === id);
  return index < 0 ? queue : setCurrentIndex(queue, index);
}

export function updateItem(queue, id, patch) {
  const index = queue.items.findIndex((item) => item.id === id);
  if (index < 0) return queue;
  const current = queue.items[index];
  const title = typeof patch.title === 'string' && patch.title !== '' ? patch.title : current.title;
  const channel = typeof patch.channel === 'string' && patch.channel !== '' ? patch.channel : current.channel;
  if (title === current.title && channel === current.channel) return queue;
  const items = queue.items.slice();
  items[index] = { ...current, title: clean(title, current.id), channel: clean(channel, '') };
  return { items, index: queue.index };
}

export function hasNext(queue) {
  return queue.index >= 0 && queue.index < queue.items.length - 1;
}

export function hasPrevious(queue) {
  return queue.index > 0;
}

/** 'restart' riporta il brano a 0; 'previous' passa al brano precedente. */
export function previousAction(queue, seconds) {
  return seconds > RESTART_THRESHOLD_SECONDS || !hasPrevious(queue) ? 'restart' : 'previous';
}

/* ---------- modifiche alla coda ---------- */
export function isFull(queue, max = MAX_QUEUE_LENGTH) {
  return queue.items.length >= max;
}
/**
 * Aggiunge in fondo. Salta id non validi e già presenti (`duplicates`) e si
 * ferma al limite (`rejected`). Se la coda era vuota il primo brano diventa quello corrente.
 * Risultato: { queue, added: [item], duplicates: n, rejected: n }.
 */
export function addItems(queue, items, max = MAX_QUEUE_LENGTH) {
  const known = new Set(queue.items.map((item) => item.id));
  const added = [];
  let duplicates = 0;
  let rejected = 0;
  for (const candidate of items) {
    if (!candidate || !isValidVideoId(candidate.id)) continue;
    if (known.has(candidate.id)) {
      duplicates += 1;
    } else if (queue.items.length + added.length >= max) {
      rejected += 1;
    } else {
      known.add(candidate.id);
      added.push(cleanItem(candidate));
    }
  }
  if (added.length === 0) return { queue, added, duplicates, rejected };
  const next = { items: queue.items.concat(added), index: queue.index < 0 ? 0 : queue.index };
  return { queue: next, added, duplicates, rejected };
}
/**
 * Mette `item` subito dopo il brano corrente e lo rende corrente. Se è già in
 * coda ci si sposta senza spostarlo. Risultato: { queue, status: 'inserted' | 'existing' | 'full' | 'invalid' }.
 */
export function playItem(queue, item, max = MAX_QUEUE_LENGTH) {
  if (!item || !isValidVideoId(item.id)) return { queue, status: 'invalid' };
  const existing = queue.items.findIndex((entry) => entry.id === item.id);
  if (existing >= 0) return { queue: setCurrentIndex(queue, existing), status: 'existing' };
  if (queue.items.length >= max) return { queue, status: 'full' };
  const at = queue.index + 1;
  const items = queue.items.slice();
  items.splice(at, 0, cleanItem(item));
  return { queue: { items, index: at }, status: 'inserted' };
}
/**
 * "Riproduci tutti": mette gli elementi validi subito dopo il brano corrente,
 * nell'ordine dato, saltando id già in coda o ripetuti nell'elenco, fino al
 * limite. Il brano corrente diventa il primo elemento dell'elenco presente in
 * coda (appena inserito o già esistente). Gli altri brani non si spostano.
 * Risultato: { queue, added: [item], duplicates, rejected, total, startId, continuesCurrent }
 * dove `total` sono gli elementi validi dell'elenco, `startId` è null se non c'è nulla da avviare
 * e `continuesCurrent` è true se `startId` è già il brano corrente (e non è segnato non riproducibile):
 * in tal caso il chiamante non deve riavviarlo.
 */
export function insertManyAfterCurrent(queue, items, max = MAX_QUEUE_LENGTH) {
  const known = new Set(queue.items.map((item) => item.id));
  const listed = new Set();
  const added = [];
  let duplicates = 0;
  let rejected = 0;
  let startId = null;
  for (const candidate of items) {
    if (!candidate || !isValidVideoId(candidate.id) || listed.has(candidate.id)) continue;
    listed.add(candidate.id);
    if (known.has(candidate.id)) {
      duplicates += 1;
      startId ??= candidate.id;
    } else if (queue.items.length + added.length >= max) {
      rejected += 1;
    } else {
      known.add(candidate.id);
      added.push(cleanItem(candidate));
      startId ??= candidate.id;
    }
  }
  const total = added.length + duplicates + rejected;
  const current = queue.items[queue.index];
  const continuesCurrent = startId !== null && current !== undefined && current.id === startId && current.unplayable !== true;
  if (startId === null) return { queue, added, duplicates, rejected, total, startId, continuesCurrent };
  const at = queue.index + 1;
  const merged = queue.items.slice();
  merged.splice(at, 0, ...added);
  const index = merged.findIndex((item) => item.id === startId);
  return { queue: { items: merged, index }, added, duplicates, rejected, total, startId, continuesCurrent };
}
/**
 * Rimuove la voce in `position`. Se era quella corrente passa al brano che la
 * segue; se era l'ultima passa al precedente e `ended` è true (il chiamante ferma la riproduzione).
 * Risultato: { queue, removed, removedCurrent, ended }.
 */
export function removeAt(queue, position) {
  if (!Number.isInteger(position) || position < 0 || position >= queue.items.length) {
    return { queue, removed: null, removedCurrent: false, ended: false };
  }
  const items = queue.items.slice();
  const [removed] = items.splice(position, 1);
  const removedCurrent = position === queue.index;
  let index = queue.index;
  let ended = false;
  if (items.length === 0) {
    index = -1;
    ended = removedCurrent;
  } else if (position < queue.index) {
    index -= 1;
  } else if (removedCurrent && position >= items.length) {
    index = items.length - 1;
    ended = true;
  }
  return { queue: { items, index }, removed, removedCurrent, ended };
}
/** Sposta una voce da `from` a `to`; l'indice del brano corrente segue il brano, non la posizione. */
export function moveItem(queue, from, to) {
  const last = queue.items.length - 1;
  const valid = (n) => Number.isInteger(n) && n >= 0 && n <= last;
  if (!valid(from) || !valid(to) || from === to) return queue;
  const items = queue.items.slice();
  const [moved] = items.splice(from, 1);
  items.splice(to, 0, moved);
  let index = queue.index;
  if (index === from) index = to;
  else if (from < index && to >= index) index -= 1;
  else if (from > index && to <= index) index += 1;
  return { items, index };
}
export const moveUp = (queue, position) => moveItem(queue, position, position - 1);
export const moveDown = (queue, position) => moveItem(queue, position, position + 1);
export function clearQueue() {
  return createQueue();
}
/** Segna (o libera) un brano come non riproducibile. Il brano resta in coda. */
export function markUnplayable(queue, id, value = true) {
  const index = queue.items.findIndex((item) => item.id === id);
  if (index < 0 || (queue.items[index].unplayable === true) === value) return queue;
  const items = queue.items.slice();
  items[index] = cleanItem({ ...items[index], unplayable: value });
  return { items, index: queue.index };
}
/** Cambia il tipo di un brano ('video' | 'episode'). Gli altri valori valgono 'video'. */
export function setKind(queue, id, kind) {
  const index = queue.items.findIndex((item) => item.id === id);
  if (index < 0) return queue;
  const wanted = kind === 'episode' ? 'episode' : 'video';
  if ((queue.items[index].kind ?? 'video') === wanted) return queue;
  const items = queue.items.slice();
  items[index] = cleanItem({ ...items[index], kind: wanted });
  return { items, index: queue.index };
}
/** Primo brano dopo `from` non segnato come non riproducibile, oppure -1. */
export function nextPlayableIndex(queue, from) {
  for (let i = from + 1; i < queue.items.length; i += 1) {
    if (queue.items[i].unplayable !== true) return i;
  }
  return -1;
}
/* ---------- salvataggio ---------- */
export function serializeQueue(queue) {
  return { v: QUEUE_STORAGE_VERSION, index: queue.index, items: queue.items.map(cleanItem) };
}
/** Ricostruisce la coda da dati letti da localStorage; qualsiasi anomalia dà una coda vuota. */
export function restoreQueue(raw, max = MAX_QUEUE_LENGTH) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return createQueue();
  if (raw.v !== QUEUE_STORAGE_VERSION || !Array.isArray(raw.items)) return createQueue();
  const items = uniqueValid(raw.items.filter((item) => item !== null && typeof item === 'object'), max);
  if (items.length === 0) return createQueue();
  const savedCurrent = Number.isInteger(raw.index) ? raw.items[raw.index] : null;
  const found = savedCurrent ? items.findIndex((item) => item.id === savedCurrent.id) : -1;
  return { items, index: Math.max(found, 0) };
}
