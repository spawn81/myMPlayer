import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// I moduli UI dipendono dal DOM e non si importano in Node: qui si controlla dal sorgente che ogni metodo
// del mini-player chiamato da main.js sia davvero restituito da createMiniPlayer (bug reale: mini.setRate mancante).
test('main.js usa solo metodi esportati dal mini-player', async () => {
  const main = await readFile(new URL('../js/main.js', import.meta.url), 'utf8');
  const mini = await readFile(new URL('../js/ui/mini-player.js', import.meta.url), 'utf8');
  const returned = mini.match(/return\s*\{([^}]*)\};\s*\}\s*$/);
  assert.ok(returned, 'createMiniPlayer deve terminare con return { ... }');
  const exported = new Set(returned[1].split(',').map((name) => name.trim()).filter(Boolean));
  const used = new Set([...main.matchAll(/\bmini\.(\w+)/g)].map((match) => match[1]));
  assert.ok(used.size > 0);
  for (const name of used) assert.ok(exported.has(name), `mini.${name} è usato in main.js ma non esportato`);
});

// Bug reale: la riga podcast restava sempre nascosta perché render() non la toccava mai.
test('il mini-player mostra e attiva la riga podcast in render()', async () => {
  const mini = await readFile(new URL('../js/ui/mini-player.js', import.meta.url), 'utf8');
  const render = mini.slice(mini.indexOf('function render('));
  assert.match(render, /extra\.hidden\s*=/);
  assert.match(render, /mini--podcast/);
  for (const name of ['back', 'forward', 'rateButton']) assert.match(render, new RegExp(`\\b${name}\\b`));
});
