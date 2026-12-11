import { STORAGE_KEYS } from './config.js';
import { createEventLog } from './event-log.js';
import * as storage from './storage.js';

const CONTEXT_VISIBLE = 'schermo acceso';
const CONTEXT_HIDDEN = 'spento/background';

/** Registro eventi condiviso (vedi js/event-log.js). */
export const eventLog = createEventLog({
  read: () => storage.readString(STORAGE_KEYS.eventLog),
  write: (text) => storage.writeString(STORAGE_KEYS.eventLog, text),
  context: () => (document.hidden ? CONTEXT_HIDDEN : CONTEXT_VISIBLE),
});

export function logEvent(event, detail = '') {
  eventLog.record(event, detail);
}
