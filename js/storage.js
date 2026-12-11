import { API_KEY_PATTERN, STORAGE_KEYS } from './config.js';

function area() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function isQuotaError(error) {
  return error instanceof Error && (error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED');
}

/** Legge una stringa; se localStorage non è disponibile restituisce null. */
export function readString(key) {
  try {
    return area()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

/** Scrive una stringa. Risultato: 'ok' | 'full' (spazio esaurito) | 'unavailable'. */
export function writeString(key, value) {
  const storage = area();
  if (!storage) return 'unavailable';
  try {
    storage.setItem(key, value);
    return 'ok';
  } catch (error) {
    return isQuotaError(error) ? 'full' : 'unavailable';
  }
}

export function remove(key) {
  try {
    area()?.removeItem(key);
  } catch {
    // localStorage non disponibile: nulla da rimuovere.
  }
}

/** Legge un JSON e lo restituisce solo se `isValid` lo accetta; altrimenti `fallback`. */
export function readJson(key, isValid, fallback) {
  const text = readString(key);
  if (text === null) return fallback;
  try {
    const value = JSON.parse(text);
    return isValid(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

export function writeJson(key, value) {
  return writeString(key, JSON.stringify(value));
}

export function getApiKey() {
  const value = readString(STORAGE_KEYS.apiKey);
  return value !== null && API_KEY_PATTERN.test(value) ? value : null;
}

export function isValidApiKeyFormat(value) {
  return typeof value === 'string' && API_KEY_PATTERN.test(value);
}

export function setApiKey(value) {
  return isValidApiKeyFormat(value) ? writeString(STORAGE_KEYS.apiKey, value) : 'invalid';
}

export function clearApiKey() {
  remove(STORAGE_KEYS.apiKey);
}
