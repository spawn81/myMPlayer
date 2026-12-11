import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
const css = async (name) => readFile(new URL(`../css/${name}`, import.meta.url), 'utf8');
// Regola di spaziatura dei pulsanti: gruppi sempre in .button-row, con distanza di 12 px e ritorno a capo.
test('.button-row: gap --space-3 e flex-wrap', async () => {
  const screens = await css('screens.css');
  const rule = screens.match(/^\.button-row\s*\{([^}]*)\}/m);
  assert.ok(rule, '.button-row deve esistere in screens.css');
  assert.match(rule[1], /display:\s*flex/);
  assert.match(rule[1], /flex-wrap:\s*wrap/);
  assert.match(rule[1], /gap:\s*var\(--space-3\)/);
});
test('i pulsanti dei podcast seguiti stanno in una .button-row', async () => {
  const sources = await Promise.all(['follow-button.js', 'track-list.js', 'podcast-detail.js', 'search-screen.js'].map((name) => readFile(new URL(`../js/ui/${name}`, import.meta.url), 'utf8')));
  const [, trackList, detail, search] = sources;
  assert.match(trackList, /row__follow'\s*\},\s*\[el\('div',\s*\{\s*class:\s*'button-row'/);
  assert.match(detail, /class: 'button-row' \}, \[playAll, addAll, refreshNode\]/);
  assert.match(detail, /class: 'button-row' \}, \[unfollowButton\(\)\]/);
  assert.match(detail, /class: 'button-row' \}, \[button\]/);
  assert.match(search, /class: 'button-row' \}, \[button, \.\.\.extras, toPlaylist\]/);
});
