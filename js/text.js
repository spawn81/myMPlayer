const NAMED_ENTITIES = Object.freeze({
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
});
const MAX_CODE_POINT = 0x10ffff;
const ENTITY_PATTERN = /&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|([a-zA-Z]{2,6}));/g;

function fromCodePoint(code) {
  if (code === 0 || code > MAX_CODE_POINT || (code >= 0xd800 && code <= 0xdfff)) return '\ufffd';
  return String.fromCodePoint(code);
}

/**
 * Decodifica le entità HTML più comuni delle risposte YouTube in testo semplice.
 * Il risultato va inserito solo con textContent, mai come HTML.
 */
export function decodeEntities(value) {
  if (typeof value !== 'string') return '';
  return value.replace(ENTITY_PATTERN, (match, dec, hex, name) => {
    if (dec !== undefined) return fromCodePoint(Number.parseInt(dec, 10));
    if (hex !== undefined) return fromCodePoint(Number.parseInt(hex, 16));
    return Object.hasOwn(NAMED_ENTITIES, name) ? NAMED_ENTITIES[name] : match;
  });
}

export function truncate(value, max) {
  return value.length > max ? value.slice(0, max) : value;
}
