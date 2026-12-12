import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { buttonWithText, fakeDocument, installFakeDom, text, until } from './helpers/fake-dom.js';

installFakeDom();
const { createPlaylistStore } = await import('../js/playlist-store.js');
const { combineSpotifyFiles, parseSpotifyFile, planSpotifyImport } = await import('../js/spotify-import.js');
const { createPlaylists } = await import('../js/playlists.js');
const { mountMatchDetail } = await import('../js/ui/playlist-match-detail.js');
const { mountPlaylists } = await import('../js/ui/playlists-view.js');
const { createSpotifyImport } = await import('../js/ui/spotify-import-view.js');

localStorage.setItem('myMPlayer.apiKey', 'A'.repeat(30));
// Ogni prova parte con la quota di oggi a zero (il contatore sta in localStorage).
beforeEach(() => localStorage.removeItem('myMPlayer.quota'));
const names = ['Uno', 'Due (Live)', 'Tre', 'Quattro', 'Cinque', 'Sei', 'Sette'];
const spotifyData = (list, extra = []) => JSON.stringify({ playlists: [{ name: 'Mia', items: list.map((trackName) => ({ track: { trackName, artistName: 'Art', albumName: 'Alb' } })).concat(extra) }] });
const importInto = (store, json, makeId) => store.append(planSpotifyImport(store.get(), combineSpotifyFiles([{ name: 'f', result: parseSpotifyFile(json) }]), { makeId }).playlists);
function makeCtx(store, queue = { items: [], index: -1 }) {
  const log = { toasts: [], announces: [], played: [], undo: [] };
  const ctx = {
    playlists: store,
    toast(message, options) {
      log.toasts.push([message, options?.action?.label]);
      if (options?.action) log.undo.push(options.action.onAction);
      return { dismiss() {} };
    },
    announce: (message) => log.announces.push(message),
    getQueue: () => queue,
    subscribe: () => () => {},
    playAll(items, options) {
      log.played.push(['all', items.length, options]);
      return {};
    },
    addToQueue(items, options) {
      log.played.push(['add', items.length, options]);
      return {};
    },
    playNow(item) {
      log.played.push(['now', item.id]);
      return true;
    },
  };
  return { ctx, log };
}
const host = () => {
  const node = fakeDocument.createElement('div');
  fakeDocument.body.append(node);
  return node;
};
const memoryStore = (makeId = () => 'pl1') => createPlaylistStore({ read: () => null, write: () => 'ok' }, makeId);
const result = (id, title) => ({ id: { videoId: id.padEnd(11, 'z') }, snippet: { title, channelTitle: 'Canale' } });

test('dettaglio: lotto completo, stati, focus e annunci', async () => {
  const store = memoryStore();
  importInto(store, spotifyData(names, [{ episode: { name: 'e' } }]), () => 'pl1');
  const { ctx, log } = makeCtx(store);
  const searches = [];
  let calls = 0;
  globalThis.fetch = async (url) => {
    calls += 1;
    const query = new URL(String(url)).searchParams.get('q');
    searches.push(query);
    const items = query.includes('Cinque') && calls < 10 ? [] : query.includes('Sette') ? [result(`s${calls}`, 'Sette (Live)'), result(`t${calls}`, 'LIVE Sette')] : [result(`a${calls}`, `${query} official`), result(`b${calls}`, `${query} lyrics`)];
    return { ok: true, status: 200, json: async () => ({ items }) };
  };
  const container = host();
  const stop = mountMatchDetail(container, ctx, 'pl1');
  const head = () => text(container.querySelector('.detail-head'));
  const rows = () => container.querySelectorAll('li.row--match');
  assert.match(head(), /7 da abbinare/);
  assert.match(head(), /Ignorati dal file: 1 episodio\./);
  assert.equal(rows().length, 7);
  assert.ok(buttonWithText(container, 'Abbina i prossimi 7 brani (7 ricerche)'));
  assert.equal(container.querySelector('[data-focus="play-all"]').getAttribute('aria-disabled'), 'true');
  const batch = container.querySelector('[data-focus="batch"]');
  batch.focus();
  batch.click();
  assert.equal(text(batch), 'Ferma');
  await until(() => store.find('pl1').items.every((item) => item.spotify.searched));
  await until(() => text(container.querySelector('.panel')).includes('Ultimo lotto'));
  assert.deepEqual(searches, ['Art Uno', 'Art Due (Live)', 'Art Tre', 'Art Quattro', 'Art Cinque', 'Art Sei', 'Art Sette']);
  assert.deepEqual(store.find('pl1').items.map((item) => item.spotify.state), ['da-confermare', 'da-confermare', 'da-confermare', 'da-confermare', 'da-abbinare', 'da-confermare', 'da-abbinare']);
  assert.match(head(), /5 da confermare, 2 da abbinare/);
  assert.deepEqual(log.announces.slice(0, 2), ['Abbinamento avviato, 7 brani', '5 di 7']);
  assert.match(log.announces.at(-1), /^Fatto\. 5 da confermare, 2 da abbinare\. Ricerche di oggi: 7 su 100/);
  assert.ok(container.contains(fakeDocument.activeElement), 'il focus resta nella pagina');
  // il brano "Sette" ha solo risultati live: da abbinare con il motivo, nessun video
  const sette = store.find('pl1').items[6];
  assert.equal(sette.id, null);
  assert.equal(sette.spotify.alternatives.every((alt) => alt.live), true);
  // filtro, conferma e focus sulla riga seguente
  const tabs = () => container.querySelectorAll('[role="tab"]');
  assert.deepEqual(tabs().map(text), ['Da confermare5', 'Da abbinare2', 'Abbinati0']);
  tabs()[0].click();
  assert.equal(rows().length, 5);
  assert.equal(log.announces.at(-1), 'Da confermare, 5 brani');
  const confirm = container.querySelector('[data-focus$=":confirm"]');
  confirm.focus();
  confirm.click();
  assert.match(head(), /1 abbinato, 4 da confermare, 2 da abbinare/);
  assert.equal(fakeDocument.activeElement.getAttribute('data-focus'), 'row:s2:confirm');
  assert.match(log.announces.at(-1), /abbinato\. 4 da confermare/);
  // "Da abbinare": menu, risultati live scartati, "Usa questo"
  tabs()[1].click();
  container.querySelector('[data-focus="row:s7:more"]').click();
  assert.equal(fakeDocument.activeElement.getAttribute('data-focus'), 'row:s7:menu');
  const menu = text(container.querySelector('.row__menu'));
  assert.match(menu, /Trovati solo video live/);
  assert.match(menu, /Cerca di nuovo \(1 ricerca\)/);
  assert.ok(!menu.includes('Aggiungi in coda'), 'un brano senza video non va in coda');
  buttonWithText(container, 'Usa questo').click();
  assert.equal(store.find('pl1').items[6].spotify.state, 'abbinato');
  assert.equal(store.find('pl1').items[6].id.startsWith('s'), true);
  assert.match(log.announces.at(-1), /«Sette» abbinato/);
  // "Cerca di nuovo": campo precompilato "artista titolo", 1 ricerca, trova un video -> la riga lascia il filtro
  container.querySelector('[data-focus="row:s5:more"]').click();
  buttonWithText(container, 'Cerca di nuovo (1 ricerca)').click();
  const field = container.querySelector('input[type="search"]');
  assert.equal(field.value, 'Art Cinque');
  assert.equal(fakeDocument.activeElement, field);
  const before = searches.length;
  calls = 20;
  container.querySelector('form').dispatch('submit');
  await until(() => store.find('pl1').items[4].spotify.state === 'da-confermare');
  assert.equal(searches.length, before + 1);
  assert.equal(searches.at(-1), 'Art Cinque');
  assert.match(log.announces.at(-1), /trovato un video, da confermare/);
  assert.equal(container.querySelectorAll('li.row--match').length, 0);
  assert.match(text(container), /Nessun brano da abbinare\./);
  // link: validazione e uso (brano da confermare)
  tabs()[0].click();
  container.querySelector('[data-focus="row:s3:more"]').click();
  buttonWithText(container, 'Incolla un link').click();
  const form = container.querySelector('form');
  form.querySelector('input').value = 'https://evil.example/watch?v=dQw4w9WgXcQ';
  form.dispatch('submit');
  assert.equal(text(form.querySelector('.field-error')), 'Questo non sembra un link a un video YouTube.');
  assert.equal(form.querySelector('input').getAttribute('aria-invalid'), 'true');
  form.querySelector('input').value = 'https://youtu.be/dQw4w9WgXcQ';
  form.dispatch('submit');
  assert.equal(store.find('pl1').items[2].id, 'dQw4w9WgXcQ');
  assert.equal(store.find('pl1').items[2].spotify.state, 'abbinato');
  assert.match(log.announces.at(-1), /abbinato al link/);
  // Riproduci tutti: tutti i brani ora hanno un video
  container.querySelector('[data-focus="play-all"]').click();
  assert.deepEqual(log.played.at(-1), ['all', 7, { skipped: 0 }]);
  container.querySelector('[data-focus="add-all"]').click();
  assert.deepEqual(log.played.at(-1), ['add', 7, { skipped: 0 }]);
  stop();
});

test('dettaglio: quota esaurita durante il lotto, nessun riavvio da solo', async () => {
  const store = memoryStore(() => 'q1');
  importInto(store, JSON.stringify({ playlists: [{ name: 'Q', items: Array.from({ length: 12 }, (_, i) => ({ track: { trackName: `T${i}`, artistName: 'A' } })) }] }), () => 'q1');
  const { ctx, log } = makeCtx(store);
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    if (calls === 4) return { ok: false, status: 403, json: async () => ({ error: { errors: [{ reason: 'quotaExceeded' }] } }) };
    return { ok: true, status: 200, json: async () => ({ items: [result(`v${calls}`, 'T')] }) };
  };
  const container = host();
  const stop = mountMatchDetail(container, ctx, 'q1');
  const button = container.querySelector('[data-focus="batch"]');
  button.focus();
  button.click();
  await until(() => container.querySelector('.banner') !== null);
  const banner = container.querySelector('.banner');
  assert.equal(banner.getAttribute('role'), 'status');
  assert.match(text(banner), /Quota esaurita dopo 3 brani su 10\. Gli altri 7 restano da cercare\./);
  assert.deepEqual(store.find('q1').items.map((item) => (item.spotify.searched ? 1 : 0)).join(''), '111000000000');
  assert.equal(container.querySelector('[data-focus="batch"]').getAttribute('aria-disabled'), 'true');
  const calledBefore = calls;
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(calls, calledBefore, 'nessuna richiesta parte da sola');
  assert.match(log.announces.at(-1), /Quota esaurita/);
  stop();
});

test('dettaglio: "Ferma" termina dopo la richiesta in corso e salva', async () => {
  const store = memoryStore(() => 'f1');
  importInto(store, JSON.stringify({ playlists: [{ name: 'F', items: Array.from({ length: 6 }, (_, i) => ({ track: { trackName: `T${i}`, artistName: 'A' } })) }] }), () => 'f1');
  const { ctx, log } = makeCtx(store);
  let calls = 0;
  let release;
  globalThis.fetch = async () => {
    calls += 1;
    if (calls === 2) await new Promise((resolve) => (release = resolve));
    return { ok: true, status: 200, json: async () => ({ items: [result(`w${calls}`, 'T')] }) };
  };
  const container = host();
  const stop = mountMatchDetail(container, ctx, 'f1');
  const button = container.querySelector('[data-focus="batch"]');
  button.focus();
  button.click();
  await until(() => calls === 2);
  button.click();
  release();
  await until(() => log.announces.some((message) => message.startsWith('Fermato dopo')));
  assert.equal(calls, 2);
  assert.equal(store.find('f1').items.filter((item) => item.spotify.searched).length, 2);
  assert.equal(log.announces.at(-1), 'Fermato dopo 2 brani su 6');
  assert.equal(fakeDocument.activeElement, button);
  stop();
});

test('dettaglio: senza chiave l’abbinamento automatico non c’è, resta Impostazioni', () => {
  localStorage.removeItem('myMPlayer.apiKey');
  const store = memoryStore();
  importInto(store, spotifyData(['A']), () => 'pl1');
  const container = host();
  const stop = mountMatchDetail(container, makeCtx(store).ctx, 'pl1');
  assert.equal(container.querySelector('[data-focus="batch"]'), null);
  assert.match(text(container.querySelector('.block')), /Per abbinare i brani serve una chiave API\./);
  assert.ok(container.querySelectorAll('a').some((node) => node.getAttribute('href') === '#/impostazioni'));
  stop();
  localStorage.setItem('myMPlayer.apiKey', 'A'.repeat(30));
});

test('import da Spotify: errori per file, riepilogo, spazio esaurito, Importa e Annulla', async () => {
  let full = false;
  const store = createPlaylistStore({ read: () => null, write: () => (full ? 'full' : 'ok') }, () => 'pl9');
  const { ctx, log } = makeCtx(store);
  const view = createSpotifyImport(ctx);
  const container = host();
  container.append(view.element);
  const input = container.querySelector('input');
  const file = (name, content, size) => ({ name, size: size ?? content.length, text: async () => content });
  const good = JSON.stringify({ playlists: [{ name: 'A', items: [{ track: { trackName: 'x', artistName: 'y' } }, { episode: {} }, { localTrack: {} }] }, { name: 'Vuota', items: [] }] });
  input.files = [file('Playlist1.json', good), file('Playlist2.json', 'rotto'), file('backup.json', JSON.stringify({ app: 'myMPlayer', version: 2, playlists: [] })), file('grande.json', '{}', 99999999), file('x.json', '{"a":1}')];
  input.dispatch('change');
  await until(() => container.querySelector('[role="group"]') !== null);
  const errors = text(container.querySelector('.field-error'));
  assert.match(errors, /«Playlist2\.json»: il file non è leggibile\./);
  assert.match(errors, /«backup\.json»: questo è un backup di myMPlayer\. Usa «Importa un backup di myMPlayer»/);
  assert.match(errors, /«grande\.json» supera 5 MB\./);
  assert.match(errors, /«x\.json»: non sembra un file delle playlist di Spotify/);
  assert.equal(container.querySelector('.field-error').getAttribute('role'), 'alert');
  assert.match(text(container.querySelector('[role="group"]')), /1 file letto: 1 playlist, 1 brano da abbinare\.Ignorati: 1 brano locale e 1 episodio di podcast\.1 playlist vuota non importata\./);
  assert.equal(fakeDocument.activeElement.getAttribute('data-focus'), 'spotify-run');
  assert.equal(log.announces.at(-1), '1 playlist, 1 brano da abbinare. Importa o Annulla');
  assert.equal(store.get().playlists.length, 0, 'il riepilogo non tocca le playlist');
  full = true;
  buttonWithText(container, 'Importa').click();
  assert.equal(store.get().playlists.length, 0);
  assert.match(log.toasts.at(-1)[0], /Spazio esaurito/);
  assert.ok(buttonWithText(container, 'Importa'), 'il riepilogo resta');
  full = false;
  buttonWithText(container, 'Importa').click();
  assert.deepEqual(store.get().playlists.map((p) => [p.name, p.items.length, p.source]), [['A', 1, 'spotify']]);
  assert.deepEqual(log.toasts.at(-1), ['Importata 1 playlist da Spotify: 1 brano da abbinare.', 'Annulla']);
  assert.equal(fakeDocument.activeElement, input);
  assert.equal(container.querySelector('[role="group"]'), null);
  log.undo.at(-1)();
  assert.equal(store.get().playlists.length, 0, 'Annulla toglie le playlist importate');
  // Annulla nel riepilogo
  input.files = [file('Playlist1.json', good)];
  input.dispatch('change');
  await until(() => container.querySelector('[role="group"]') !== null);
  buttonWithText(container, 'Annulla').click();
  assert.equal(log.announces.at(-1), 'Importazione annullata');
  assert.equal(fakeDocument.activeElement, input);
  // nessun brano importabile e troppi file
  input.files = [file('P.json', JSON.stringify({ playlists: [{ name: 'V', items: [] }] }))];
  input.dispatch('change');
  await until(() => container.querySelector('[role="group"]') !== null);
  assert.match(text(container.querySelector('[role="group"]')), /Nei file non ci sono brani da importare\./);
  assert.equal(buttonWithText(container, 'Importa'), null);
  input.files = Array.from({ length: 25 }, (_, i) => file(`p${i}.json`, good));
  input.dispatch('change');
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.match(text(container.querySelector('.field-error')), /al massimo 20 file/);
  view.destroy();
});

test('elenco playlist: riga di una playlist importata con lo stato, campo backup rinominato', () => {
  const store = memoryStore();
  importInto(store, spotifyData(['A', 'B']), () => 'pl1');
  const { ctx } = makeCtx(store);
  const container = host();
  const stop = mountPlaylists(container, ctx);
  const content = text(container);
  assert.match(content, /Mia2 brani2 da abbinare/);
  assert.match(content, /Importa da Spotify/);
  assert.match(content, /Importa un backup di myMPlayer/);
  const link = container.querySelectorAll('a').find((node) => node.getAttribute('href') === '#/libreria/playlist/pl1');
  assert.equal(link.getAttribute('aria-label'), 'Apri «Mia». 2 brani. 2 da abbinare');
  stop();
});
