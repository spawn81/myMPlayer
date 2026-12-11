import { QUOTA_LIMITS, QUOTA_NEAR_RATIO, QUOTA_TIME_ZONE } from './config.js';

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Giorno (AAAA-MM-GG) nel fuso del Pacifico: la quota di Google si azzera lì. */
export function quotaDay(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: QUOTA_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function emptyQuota(day) {
  return { day, searches: 0, other: 0, exceeded: false };
}

function isCount(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

/** Valida il valore letto da localStorage; se è corrotto o di un altro giorno riparte da zero. */
export function normalizeQuota(raw, day) {
  const valid =
    raw !== null &&
    typeof raw === 'object' &&
    typeof raw.day === 'string' &&
    DAY_PATTERN.test(raw.day) &&
    isCount(raw.searches) &&
    isCount(raw.other) &&
    typeof raw.exceeded === 'boolean';
  if (!valid || raw.day !== day) return emptyQuota(day);
  return { day, searches: raw.searches, other: raw.other, exceeded: raw.exceeded };
}

export function recordRequest(quota, kind) {
  return kind === 'search'
    ? { ...quota, searches: quota.searches + 1 }
    : { ...quota, other: quota.other + 1 };
}

export function markExceeded(quota) {
  return { ...quota, exceeded: true };
}

export function meterState(used, limit) {
  if (used >= limit) return 'exhausted';
  return used >= limit * QUOTA_NEAR_RATIO ? 'near' : 'ok';
}

export function describeQuota(quota) {
  return {
    searches: { used: quota.searches, limit: QUOTA_LIMITS.searches, state: meterState(quota.searches, QUOTA_LIMITS.searches) },
    other: { used: quota.other, limit: QUOTA_LIMITS.other, state: meterState(quota.other, QUOTA_LIMITS.other) },
    exceeded: quota.exceeded,
  };
}
