import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SEARCH_KINDS } from '../js/config.js';
import { buildQuery, chooseMatch, cleanQuery, isLiveTitle, queryTitle } from '../js/spotify-match.js';

const r = (id, title, channel = 'Canale') => ({ id: id.padEnd(11, 'x'), title, channel });

/* ---------- query ---------- */
test('query: "artista titolo"', () => {
  assert.equal(buildQuery({ title: 'Wonderwall', artist: 'Oasis' }), 'Oasis Wonderwall');
  assert.equal(buildQuery({ title: 'Solo titolo', artist: '' }), 'Solo titolo');
  assert.equal(buildQuery({ title: '  Due   spazi ', artist: ' Art ' }), 'Art Due spazi');
});
test('query: toglie i suffissi Remaster(ed) in coda', () => {
  const cases = {
    'Hey Jude - Remastered 2015': 'Hey Jude',
    'Hey Jude - Remastered': 'Hey Jude',
    'Hey Jude - Remaster': 'Hey Jude',
    'Hey Jude - 2015 Remaster': 'Hey Jude',
    'Hey Jude - 2009 Remastered Version': 'Hey Jude',
    'Hey Jude - Remastered Version': 'Hey Jude',
    'Hey Jude (Remastered 2011)': 'Hey Jude',
    'Hey Jude (Remastered)': 'Hey Jude',
    'Hey Jude [2011 Remaster]': 'Hey Jude',
    'Hey Jude - REMASTERED 2011': 'Hey Jude',
    'Hey Jude - remastered 2011': 'Hey Jude',
  };
  for (const [input, expected] of Object.entries(cases)) assert.equal(queryTitle(input), expected, input);
});
test('query: non toglie altro (live, feat., remix, remaster nel mezzo)', () => {
  for (const title of ['Song (Live)', 'Song - Live at X', 'Song (feat. Altro)', 'Song - Remix', 'Remaster Blues', 'The Remastered Man', 'Song - Remastered 2011 Live', 'Song (Remastered 2011) - Live', 'Song - Remasterizzato']) {
    assert.equal(queryTitle(title), title, title);
  }
});
test('query: un titolo che è solo "Remastered" resta com’è (mai query vuota)', () => {
  assert.equal(queryTitle('(Remastered)'), '(Remastered)');
  assert.equal(queryTitle('[2011 Remaster]'), '[2011 Remaster]');
  assert.equal(buildQuery({ title: '(Remastered)', artist: '' }), '(Remastered)');
});
test('query: il titolo mostrato non cambia (si usa solo nella ricerca)', () => {
  const track = { title: 'Hey Jude - Remastered 2015', artist: 'The Beatles' };
  assert.equal(buildQuery(track), 'The Beatles Hey Jude');
  assert.equal(track.title, 'Hey Jude - Remastered 2015');
});
test('query: troncata a 100 caratteri, senza caratteri strani', () => {
  const q = buildQuery({ title: 'x'.repeat(300), artist: 'a\u200Bb\u0007c' });
  assert.ok(q.length <= 100);
  assert.ok(q.startsWith('ab c '));
  assert.equal(buildQuery(null), '');
  assert.equal(cleanQuery('  a   b  '), 'a b');
  assert.equal(cleanQuery('z'.repeat(150)).length, 100);
});

/* ---------- filtro live ---------- */
test('live: parola intera, maiuscole indifferenti', () => {
  for (const title of ['Song (Live)', 'Song - Live', 'Live at Wembley', 'LIVE', 'song live', 'Song [LIVE]', 'Song (live version)', 'Song, Live!', 'Song Live.', 'Song/Live', '“Live”', 'Dal vivo - Live', 'Live-Aid 85', 'Song (Live_)'.replace('_', '')]) {
    assert.equal(isLiveTitle(title), true, title);
  }
});
test('live: non scatta dentro altre parole', () => {
  for (const title of ['Olive', 'Deliver', 'Alive', 'Lively', 'Livestream', 'Liverpool', 'Outlive', 'Oliver', 'Delivery', 'Living', 'Believe', 'Live2', '2Live Crew', 'Live_set', 'Liveé', 'éLive', 'Sulive', 'Stayin Alive', '']) {
    assert.equal(isLiveTitle(title), false, title);
  }
});
test('live: confini Unicode (lettere accentate, cirillico, CJK)', () => {
  assert.equal(isLiveTitle('Cançon Live'), true);
  assert.equal(isLiveTitle('Живой Live Концерт'), true);
  assert.equal(isLiveTitle('Éliveé'), false);
  assert.equal(isLiveTitle('Пliveп'), false);
  assert.equal(isLiveTitle('日本 Live 日本'), true);
});
test('live: valori non stringa', () => {
  for (const v of [null, undefined, 5, {}, []]) assert.equal(isLiveTitle(v), false);
});

/* ---------- scelta dei risultati ---------- */
test('scelta: il primo risultato adatto è "da confermare", tutti salvati come alternative', () => {
  const out = chooseMatch({ title: 'Song' }, [r('a1', 'Song (Official)'), r('a2', 'Song (Lyrics)'), r('a3', 'Song cover')]);
  assert.equal(out.state, 'da-confermare');
  assert.equal(out.chosen.id, 'a1xxxxxxxxx');
  assert.deepEqual(out.alternatives.map((a) => [a.id, a.live]), [['a1xxxxxxxxx', false], ['a2xxxxxxxxx', false], ['a3xxxxxxxxx', false]]);
});
test('scelta: i risultati live si scartano, il primo non live è scelto', () => {
  const out = chooseMatch({ title: 'Song' }, [r('a1', 'Song (Live at X)'), r('a2', 'Song - LIVE'), r('a3', 'Song Official'), r('a4', 'Lively Song')]);
  assert.equal(out.chosen.id, 'a3xxxxxxxxx');
  assert.deepEqual(out.alternatives.map((a) => a.live), [true, true, false, false]);
});
test('scelta: titolo di Spotify live, nessuno scarto', () => {
  const out = chooseMatch({ title: 'Song (Live at Wembley)' }, [r('a1', 'Song - Live'), r('a2', 'Song studio')]);
  assert.equal(out.chosen.id, 'a1xxxxxxxxx');
  assert.ok(out.alternatives.every((a) => a.live === false));
});
test('scelta: Spotify "Alive" non è live come parola intera', () => {
  const out = chooseMatch({ title: 'Stayin Alive' }, [r('a1', 'Stayin Alive (Live)'), r('a2', 'Stayin Alive')]);
  assert.equal(out.chosen.id, 'a2xxxxxxxxx');
});
test('scelta: tutti live -> da abbinare, scartati visibili come live', () => {
  const out = chooseMatch({ title: 'Song' }, [r('a1', 'Song (Live)'), r('a2', 'Live: Song'), r('a3', 'Song live 1999')]);
  assert.equal(out.state, 'da-abbinare');
  assert.equal(out.chosen, null);
  assert.equal(out.alternatives.length, 3);
  assert.ok(out.alternatives.every((a) => a.live === true));
});
test('scelta: nessun risultato', () => {
  for (const results of [[], null, undefined, 'x', {}]) {
    assert.deepEqual(chooseMatch({ title: 'Song' }, results), { state: 'da-abbinare', chosen: null, alternatives: [] });
  }
});
test('scelta: al massimo 5 risultati, id ripetuti e voci non valide ignorati, testi troncati', () => {
  const many = [r('a1', 'x'), r('a1', 'doppio'), null, 5, { id: 5, title: 'x' }, r('a2', 'x'.repeat(500), 'c'.repeat(500)), r('a3', 'x'), r('a4', 'x'), r('a5', 'x'), r('a6', 'x'), r('a7', 'x')];
  const out = chooseMatch({ title: 'S' }, many);
  assert.equal(out.alternatives.length, 5);
  assert.deepEqual(out.alternatives.map((a) => a.id), ['a1xxxxxxxxx', 'a2xxxxxxxxx', 'a3xxxxxxxxx', 'a4xxxxxxxxx', 'a5xxxxxxxxx']);
  assert.equal(out.alternatives[1].title.length, 100);
  assert.equal(out.alternatives[1].channel.length, 100);
});
test('scelta: titolo del risultato vuoto -> si usa l’id', () => {
  assert.equal(chooseMatch({ title: 'S' }, [r('a1', '')]).alternatives[0].title, 'a1xxxxxxxxx');
});
test('la ricerca di abbinamento: 5 risultati, video, musica, incorporabili', () => {
  assert.equal(SEARCH_KINDS.match.maxResults, 5);
  assert.deepEqual(SEARCH_KINDS.match.params, { type: 'video', videoCategoryId: '10', videoEmbeddable: 'true' });
});
test('api.searchItems con kind "match": maxResults 5, categoria musica, incorporabile, nessun altro parametro', async () => {
  const { searchItems } = await import('../js/api.js');
  const original = globalThis.fetch;
  let requested = null;
  globalThis.fetch = async (url) => {
    requested = new URL(String(url));
    return { ok: true, status: 200, json: async () => ({ items: [{ id: { videoId: 'aaaaaaaaaaa' }, snippet: { title: 'T &amp; U', channelTitle: 'C' } }] }) };
  };
  try {
    const page = await searchItems('KEY_KEY_KEY_KEY_KEY_KEY', 'match', 'Art Song');
    assert.equal(requested.pathname, '/youtube/v3/search');
    assert.equal(requested.searchParams.get('maxResults'), '5');
    assert.equal(requested.searchParams.get('type'), 'video');
    assert.equal(requested.searchParams.get('videoEmbeddable'), 'true');
    assert.equal(requested.searchParams.get('videoCategoryId'), '10');
    assert.equal(requested.searchParams.get('q'), 'Art Song');
    assert.deepEqual(page.items, [{ kind: 'video', id: 'aaaaaaaaaaa', title: 'T & U', channel: 'C' }]);
    // le altre ricerche restano a 20 risultati
    await searchItems('KEY_KEY_KEY_KEY_KEY_KEY', 'music', 'x');
    assert.equal(requested.searchParams.get('maxResults'), '20');
  } finally {
    globalThis.fetch = original;
  }
});
