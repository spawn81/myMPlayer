import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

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
/* ---------- controlli generali dal sorgente ---------- */
const JS_ROOT = fileURLToPath(new URL('../js/', import.meta.url));
async function listJs(dir) {
  const found = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...(await listJs(path)));
    else if (entry.name.endsWith('.js')) found.push(path);
  }
  return found;
}
const stripComments = (code) => code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
/** Nomi esportati da un modulo (parsing delle dichiarazioni `export` statiche). */
function exportedNames(code) {
  const names = new Set();
  const src = stripComments(code);
  for (const m of src.matchAll(/^export\s+(?:async\s+)?(?:function\*?|const|let|var|class)\s+([\w$]+)/gm)) names.add(m[1]);
  for (const m of src.matchAll(/^export\s*\{([^}]*)\}(?:\s*from\s*['"][^'"]+['"])?/gm)) {
    for (const part of m[1].split(',')) {
      const name = part.trim().split(/\s+as\s+/).pop();
      if (name) names.add(name);
    }
  }
  if (/^export\s+default\b/m.test(src)) names.add('default');
  return names;
}
test('ogni nome importato da un modulo locale è esportato da quel modulo', async () => {
  const files = await listJs(JS_ROOT);
  const cache = new Map();
  let checked = 0;
  for (const file of files) {
    const src = stripComments(await readFile(file, 'utf8'));
    for (const m of src.matchAll(/import\s+([^'";]+?)\s+from\s+['"](\.[^'"]+)['"]/g)) {
      const target = resolve(dirname(file), m[2]);
      if (!cache.has(target)) cache.set(target, exportedNames(await readFile(target, 'utf8')));
      const exported = cache.get(target);
      const clause = m[1].trim();
      const braces = clause.match(/\{([^}]*)\}/);
      if (braces) {
        for (const part of braces[1].split(',')) {
          const name = part.trim().split(/\s+as\s+/)[0];
          if (!name) continue;
          assert.ok(exported.has(name), `${relative(JS_ROOT, file)} importa "${name}" da ${m[2]}, che non lo esporta`);
          checked += 1;
        }
      }
      const head = clause.replace(/\{[^}]*\}/, '').replace(/,/g, '').trim();
      if (head !== '' && !head.startsWith('*')) assert.ok(exported.has('default'), `${relative(JS_ROOT, file)}: ${m[2]} non ha export default`);
    }
  }
  assert.ok(checked > 50, 'il controllo deve aver esaminato gli import');
});
test('ogni ctx.X usato in js/ui esiste nell\'oggetto ctx di main.js', async () => {
  const main = stripComments(await readFile(join(JS_ROOT, 'main.js'), 'utf8'));
  const start = main.indexOf('const ctx = {');
  assert.ok(start >= 0, 'main.js deve definire const ctx = { ... }');
  // Il corpo dell'oggetto: si chiude alla prima riga "};" a inizio riga dopo la definizione.
  const end = main.indexOf('\n};', start);
  assert.ok(end > start);
  const body = main.slice(start + 'const ctx = {'.length, end);
  const defined = new Set();
  for (const line of body.split('\n')) {
    const m = line.match(/^ {2}(?:async\s+)?([A-Za-z_$][\w$]*)\s*(?::|\(|,)/);
    if (m) defined.add(m[1]);
  }
  assert.ok(defined.size > 5);
  const used = new Map();
  for (const file of await listJs(join(JS_ROOT, 'ui'))) {
    const src = stripComments(await readFile(file, 'utf8'));
    for (const m of src.matchAll(/\bctx\.([A-Za-z_$][\w$]*)/g)) used.set(m[1], relative(JS_ROOT, file));
  }
  assert.ok(used.size > 5);
  for (const [name, file] of used) assert.ok(defined.has(name), `ctx.${name} è usato in ${file} ma non esiste in main.js`);
});
