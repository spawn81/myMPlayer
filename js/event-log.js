/**
 * STRUMENTO DI DIAGNOSTICA (rimovibile): registro eventi per capire che cosa succede a schermo spento.
 *
 * Nota per il README: "Registro eventi (diagnostica). In Impostazioni > Registro eventi l'app conserva gli ultimi 200
 * eventi di riproduzione (stato del player, errori, cambi brano, comandi inviati al player, azioni dalla notifica,
 * visibilità della pagina) con ora e stato schermo. Si salva in localStorage perché a schermo spento la pagina può
 * essere congelata. Contiene gli id dei video riprodotti (una cronologia di ascolto), nessuna chiave API (key=... e AIza... vengono oscurate). Pulsanti: Svuota e Copia. Per rimuoverlo: js/event-log.js,
 * js/diagnostics.js, js/ui/event-log-view.js, css/diagnostics.css e i punti che chiamano logEvent.
 * Il file è un modulo puro: lo stoccaggio (read/write) e l'ora arrivano dal chiamante.
 */
export const MAX_ENTRIES = 200;
export const MAX_BYTES = 40000;
const MAX_EVENT_LENGTH = 32;
const MAX_DETAIL_LENGTH = 80;
const MAX_CONTEXT_LENGTH = 24;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/g;

const KEY_PARAM = /([?&;\s]key=)[^&\s]*/gi;
const API_KEY_LIKE = /AIza[0-9A-Za-z_-]*/g;
/** Difesa in profondità: toglie parametri `key=...` e stringhe simili a chiavi Google API da un testo da registrare. */
export function redactSecrets(value) {
  return String(value ?? '').replace(KEY_PARAM, '$1[nascosto]').replace(API_KEY_LIKE, '[nascosto]');
}
function clean(value, limit) {
  return redactSecrets(String(value ?? '').replace(CONTROL_CHARS, ' ')).slice(0, limit);
}

/** Voce normalizzata: { t: millisecondi, c: contesto (visibilità), e: evento, d: dettaglio }. */
export function makeEntry(time, context, event, detail = '') {
  return { t: Number.isFinite(time) ? Math.trunc(time) : 0, c: clean(context, MAX_CONTEXT_LENGTH), e: clean(event, MAX_EVENT_LENGTH), d: clean(detail, MAX_DETAIL_LENGTH) };
}

function isEntry(value) {
  return value !== null && typeof value === 'object' && Number.isFinite(value.t) && ['c', 'e', 'd'].every((key) => typeof value[key] === 'string');
}

/** Aggiunge una voce in coda e tiene al massimo `max` voci e `maxBytes` caratteri serializzati (scartando le più vecchie). */
export function appendEntry(list, entry, { max = MAX_ENTRIES, maxBytes = MAX_BYTES } = {}) {
  let next = [...list, entry];
  if (next.length > max) next = next.slice(next.length - max);
  while (next.length > 1 && JSON.stringify(next).length > maxBytes) next = next.slice(1);
  return next;
}

/** Legge il testo salvato: ignora tutto ciò che non ha la forma attesa (può essere vecchio o corrotto). */
export function parseLog(text, { max = MAX_ENTRIES } = {}) {
  if (typeof text !== 'string') return [];
  try {
    const data = JSON.parse(text);
    if (!Array.isArray(data)) return [];
    return data.filter(isEntry).map((item) => makeEntry(item.t, item.c, item.e, item.d)).slice(-max);
  } catch {
    return [];
  }
}

const pad = (value, size = 2) => String(value).padStart(size, '0');

/** "2025-01-31 10:05:03.007" nell'ora locale. */
export function formatTimestamp(time) {
  const date = new Date(time);
  if (Number.isNaN(date.getTime())) return '—';
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`;
}

export function formatEntry(entry) {
  const detail = entry.d === '' ? '' : ` ${entry.d}`;
  return `${formatTimestamp(entry.t)} [${entry.c}] ${entry.e}${detail}`;
}

export function formatLog(list) {
  return list.map(formatEntry).join('\n');
}

/**
 * Registro con memoria e salvataggio.
 * options: { read(): string|null, write(text), now(): ms, context(): string, max, maxBytes }.
 * Un errore di lettura o scrittura non interrompe mai la riproduzione.
 */
export function createEventLog({ read, write, now = Date.now, context = () => '', max = MAX_ENTRIES, maxBytes = MAX_BYTES }) {
  let list = [];
  try {
    list = parseLog(read(), { max });
  } catch {
    list = [];
  }
  function persist() {
    try {
      write(JSON.stringify(list));
    } catch {
      // Spazio esaurito o storage non disponibile: il registro resta in memoria.
    }
  }
  return {
    record(event, detail = '') {
      let ctx = '';
      try {
        ctx = context();
      } catch {
        ctx = '';
      }
      list = appendEntry(list, makeEntry(now(), ctx, event, detail), { max, maxBytes });
      persist();
    },
    entries: () => [...list],
    clear() {
      list = [];
      persist();
    },
    text: () => formatLog(list),
  };
}
