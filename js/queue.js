import { RESTART_THRESHOLD_SECONDS } from './config.js';
import { isValidVideoId } from './url.js';

/**
 * Coda minima, funzioni pure. Un elemento è { id, title, channel }.
 * Il passaggio al brano successivo lo decide il player di YouTube: qui si
 * tiene solo l'elenco e l'indice del brano corrente.
 */
export function createQueue() {
  return { items: [], index: -1 };
}

function uniqueValid(items) {
  const seen = new Set();
  const result = [];
  for (const item of items) {
    if (!item || !isValidVideoId(item.id) || seen.has(item.id)) continue;
    seen.add(item.id);
    result.push({ id: item.id, title: item.title || item.id, channel: item.channel || '' });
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
  items[index] = { id: current.id, title, channel };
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
