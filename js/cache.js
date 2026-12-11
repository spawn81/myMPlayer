/**
 * Logica pura della cache dei risultati. Una voce è
 * { savedAt, lastUsed, data } e la mappa è { [chiave]: voce }.
 */
export function normalizeQuery(query) {
  return String(query).normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function makeKey(kind, query) {
  return `${kind}|${normalizeQuery(query)}`;
}

export function estimateBytes(entries) {
  return JSON.stringify(entries).length;
}

function isEntry(value) {
  return (
    value !== null &&
    typeof value === 'object' &&
    Number.isFinite(value.savedAt) &&
    Number.isFinite(value.lastUsed) &&
    value.data !== null &&
    typeof value.data === 'object' &&
    Array.isArray(value.data.items)
  );
}

/**
 * Scarta ciò che non ha la forma attesa; `isValidData` controlla il contenuto.
 * Le chiavi arrivano da localStorage: l'oggetto non ha prototipo e le chiavi
 * senza '|' (come `__proto__`) vengono ignorate.
 */
export function sanitizeEntries(raw, isValidData) {
  const result = Object.create(null);
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return result;
  for (const [key, value] of Object.entries(raw)) {
    if (key.includes('|') && isEntry(value) && isValidData(value.data)) result[key] = value;
  }
  return result;
}

/** Rimuove le voci scadute, poi le meno usate finché numero e dimensione rientrano nei limiti. */
export function prune(entries, { now, ttlMs, maxEntries, maxBytes }) {
  const live = Object.entries(entries).filter(([, entry]) => now - entry.savedAt <= ttlMs);
  live.sort((a, b) => b[1].lastUsed - a[1].lastUsed);
  let kept = live.slice(0, maxEntries);
  let result = Object.fromEntries(kept);
  while (kept.length > 0 && estimateBytes(result) > maxBytes) {
    kept = kept.slice(0, -1);
    result = Object.fromEntries(kept);
  }
  return result;
}

export function lookup(entries, key, now, ttlMs) {
  const entry = entries[key];
  if (!entry || now - entry.savedAt > ttlMs) return null;
  return entry;
}

export function store(entries, key, data, now) {
  return { ...entries, [key]: { savedAt: now, lastUsed: now, data } };
}

export function touch(entries, key, now) {
  const entry = entries[key];
  return entry ? { ...entries, [key]: { ...entry, lastUsed: now } } : entries;
}
