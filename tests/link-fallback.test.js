import assert from 'node:assert/strict';
import { test } from 'node:test';
import { linkFallbackReason } from '../js/link-fallback.js';

test('senza chiave il blocco compare, con o senza quota esaurita', () => {
  assert.equal(linkFallbackReason({ hasKey: false, quotaExceeded: false }), 'no-key');
  assert.equal(linkFallbackReason({ hasKey: false, quotaExceeded: true }), 'no-key');
});

test('con chiave e quota esaurita il blocco compare', () => {
  assert.equal(linkFallbackReason({ hasKey: true, quotaExceeded: true }), 'quota');
});

test('con chiave e quota disponibile il blocco è nascosto', () => {
  assert.equal(linkFallbackReason({ hasKey: true, quotaExceeded: false }), null);
});
