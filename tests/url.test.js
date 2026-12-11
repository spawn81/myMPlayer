import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isValidVideoId, parseVideoLink, safeThumbnailUrl, thumbnailUrl } from '../js/url.js';

const ID = 'aqz-KE-bpKQ';

test('accetta i formati di link a un video', () => {
  const links = [
    `https://youtu.be/${ID}`,
    `https://youtu.be/${ID}?si=abc&t=10`,
    `https://www.youtube.com/watch?v=${ID}`,
    `https://youtube.com/watch?v=${ID}&list=PLxxxxxxxxxxxx`,
    `https://m.youtube.com/watch?v=${ID}`,
    `https://music.youtube.com/watch?v=${ID}&si=zz`,
    `https://www.youtube.com/shorts/${ID}`,
    `https://www.youtube.com/embed/${ID}`,
    `https://www.youtube.com/live/${ID}`,
    `  https://youtu.be/${ID}  `,
    `https://WWW.YOUTUBE.COM/watch?v=${ID}`,
  ];
  for (const link of links) assert.deepEqual(parseVideoLink(link), { ok: true, id: ID }, link);
});

test('rifiuta host non ammessi', () => {
  for (const link of [
    `https://evil.com/watch?v=${ID}`,
    `https://youtube.com.evil.com/watch?v=${ID}`,
    `https://notyoutube.com/watch?v=${ID}`,
    `https://www.youtube.com@evil.com/watch?v=${ID}`,
    `https://youtu.be.evil.com/${ID}`,
  ]) {
    assert.equal(parseVideoLink(link).reason, 'host', link);
  }
});

test('rifiuta protocolli diversi da https', () => {
  assert.equal(parseVideoLink(`http://youtu.be/${ID}`).reason, 'protocol');
  assert.equal(parseVideoLink('javascript:alert(1)').reason, 'protocol');
  assert.equal(parseVideoLink('data:text/html,hi').reason, 'protocol');
});

test('rifiuta ID non validi', () => {
  for (const link of [
    'https://youtu.be/short',
    `https://youtu.be/${ID}x`,
    'https://www.youtube.com/watch?v=aaaa%20aaaaaa',
    'https://www.youtube.com/watch?v=aaaa<script>',
    'https://www.youtube.com/shorts/a.b.c.d.e.f',
  ]) {
    assert.equal(parseVideoLink(link).reason, 'id', link);
  }
});

test('rifiuta link che non puntano a un video', () => {
  for (const link of [
    'https://www.youtube.com/playlist?list=PLxxxxxxxxxxxx',
    'https://www.youtube.com/@canale',
    'https://www.youtube.com/',
    'https://youtu.be/',
    'https://www.youtube.com/watch',
    'https://www.youtube.com/embed/',
  ]) {
    assert.equal(parseVideoLink(link).reason, 'not-video', link);
  }
});

test('gestisce input vuoti, malformati o non stringa', () => {
  assert.equal(parseVideoLink('').reason, 'empty');
  assert.equal(parseVideoLink('   ').reason, 'empty');
  assert.equal(parseVideoLink('non un link').reason, 'malformed');
  assert.equal(parseVideoLink('youtu.be/' + ID).reason, 'malformed');
  assert.equal(parseVideoLink('https://').reason, 'malformed');
  assert.equal(parseVideoLink(null).reason, 'malformed');
  assert.equal(parseVideoLink(42).reason, 'malformed');
  assert.equal(parseVideoLink(`https://youtu.be/${ID}?${'a'.repeat(3000)}`).reason, 'malformed');
});

test('isValidVideoId e miniature', () => {
  assert.equal(isValidVideoId(ID), true);
  assert.equal(isValidVideoId('abc'), false);
  assert.equal(isValidVideoId(undefined), false);
  assert.equal(thumbnailUrl(ID), `https://i.ytimg.com/vi/${ID}/mqdefault.jpg`);
  assert.equal(thumbnailUrl('../x'), null);
  assert.equal(safeThumbnailUrl('https://i.ytimg.com/vi/x/mqdefault.jpg'), 'https://i.ytimg.com/vi/x/mqdefault.jpg');
  assert.equal(safeThumbnailUrl('https://evil.com/a.jpg'), null);
  assert.equal(safeThumbnailUrl('http://i.ytimg.com/a.jpg'), null);
  assert.equal(safeThumbnailUrl(5), null);
});
