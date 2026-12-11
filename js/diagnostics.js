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
/** Errori JavaScript non gestiti: finiscono nel registro (solo messaggio, file e riga) per capire cosa si è interrotto. */
window.addEventListener('error', (event) => {
  const file = typeof event.filename === 'string' ? event.filename.split('/').pop() : '';
  logEvent('errore', `${event.message} ${file}:${event.lineno}:${event.colno}`);
});
window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason instanceof Error ? `${event.reason.name}: ${event.reason.message}` : String(event.reason);
  logEvent('errore promessa', reason);
});
