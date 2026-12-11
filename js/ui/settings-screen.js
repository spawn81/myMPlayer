import { ApiError } from '../api.js';
import { APP_VERSION, KEY_HELP_URL } from '../config.js';
import * as service from '../service.js';
import * as storage from '../storage.js';
import { el, uniqueId } from './dom.js';
import { eventLogPanel } from './event-log-view.js';
import { apiErrorMessage } from './messages.js';
import { pageHeading } from './router.js';

const METER_STATE_TEXT = Object.freeze({ ok: 'Disponibile', near: 'Quasi esaurita', exhausted: 'Esaurita' });
const BYTES_PER_KB = 1024;
const KEY_TAIL_LENGTH = 4;

function mount(outlet, ctx) {
  const keyId = uniqueId('key');

  /* ---------- chiave API ---------- */
  const keyStatus = el('p', { attrs: { id: `${keyId}-status` } });
  const keyInput = el('input', {
    class: 'field',
    attrs: {
      id: keyId,
      type: 'password',
      autocomplete: 'off',
      autocapitalize: 'off',
      spellcheck: 'false',
      'aria-describedby': `${keyId}-status ${keyId}-help`,
    },
  });
  const toggle = el('button', { class: 'btn', text: 'Mostra', attrs: { type: 'button', 'aria-pressed': 'false', 'aria-label': 'Mostra la chiave' } });
  const save = el('button', { class: 'btn btn--primary', text: 'Salva', attrs: { type: 'submit' } });
  const verify = el('button', { class: 'btn', text: 'Verifica (1 richiesta)', attrs: { type: 'button' } });
  const clear = el('button', { class: 'btn btn--danger', text: 'Rimuovi chiave', attrs: { type: 'button' } });
  const keyMessage = el('p', { class: 'form-message', attrs: { role: 'status' } });
  const keyForm = el('form', { class: 'stack' }, [
    keyStatus,
    el('label', { class: 'label', text: 'Chiave API YouTube (Data API v3)', attrs: { for: keyId } }),
    el('div', { class: 'form-row__controls' }, [keyInput, toggle]),
    el('div', { class: 'button-row' }, [save, verify, clear]),
    keyMessage,
    el('p', { class: 'hint', attrs: { id: `${keyId}-help` } }, [
      document.createTextNode('La chiave resta su questo telefono (localStorage). Limitala al dominio di questo sito dalla Google Cloud Console. '),
      el('a', { text: 'Come ottenerla', attrs: { href: KEY_HELP_URL, rel: 'noopener noreferrer', target: '_blank' } }),
    ]),
  ]);

  /* ---------- quota e cache ---------- */
  const quotaBox = el('div', { class: 'stack' });
  const cacheText = el('p');
  const cacheButton = el('button', { class: 'btn', text: 'Svuota cache', attrs: { type: 'button' } });

  // Ogni sezione è un gruppo: titolo h2 fuori e sopra, card (pannello) sotto.
  const group = (suffix, title, children) =>
    el('section', { class: 'group', attrs: { 'aria-labelledby': `${keyId}-${suffix}` } }, [
      el('h2', { class: 'section-title', text: title, attrs: { id: `${keyId}-${suffix}` } }),
      el('div', { class: 'panel' }, children),
    ]);
  outlet.replaceChildren(
    pageHeading('Impostazioni'),
    group('h', 'Chiave API YouTube', [keyForm]),
    group('q', 'Quota (stima)', [quotaBox]),
    group('c', 'Cache', [
      cacheText,
      el('p', { class: 'hint', text: 'La cache contiene risultati di ricerca ed elenchi di episodi: non coda, playlist, podcast seguiti o chiave.' }),
      el('div', { class: 'button-row' }, [cacheButton]),
    ]),
    group('l', 'Registro eventi', eventLogPanel()),
    group('i', 'Informazioni', [
      el('p', { text: `myMPlayer, versione ${APP_VERSION}.` }),
      el('p', { class: 'hint', text: 'Per ascoltare a schermo spento tieni il player in riproduzione prima di bloccare il telefono.' }),
    ]),
  );

  /* ---------- disegno ---------- */
  function paintKey() {
    const key = storage.getApiKey();
    keyStatus.textContent = key === null ? 'Nessuna chiave impostata.' : `Chiave impostata: …${key.slice(-KEY_TAIL_LENGTH)}`;
    verify.disabled = key === null;
    clear.disabled = key === null;
  }

  function quotaRow(label, entry) {
    const text = `${entry.used} / ${entry.limit}`;
    const meterId = uniqueId('meter');
    return el('div', { class: 'quota-row' }, [
      el('label', { class: 'label', text: label, attrs: { for: meterId } }),
      el('meter', { class: 'meter', text, attrs: { id: meterId, min: 0, max: entry.limit, value: Math.min(entry.used, entry.limit) } }),
      el('p', { class: 'quota-row__text', text: `${text}. ${METER_STATE_TEXT[entry.state]}` }),
    ]);
  }

  function paintQuota() {
    const summary = service.getQuotaSummary();
    const nodes = [quotaRow('Ricerche', summary.searches), quotaRow('Altre richieste', summary.other)];
    if (summary.exceeded) nodes.push(el('p', { class: 'banner', text: 'Esaurita (segnalata da YouTube).', attrs: { role: 'status' } }));
    nodes.push(el('p', { class: 'hint', text: 'Stima locale. Si azzera a mezzanotte del Pacifico, circa le 09:00 in Italia.' }));
    quotaBox.replaceChildren(...nodes);
  }

  function paintCache() {
    const info = service.getCacheInfo();
    cacheText.textContent = `${info.count} risultati di ricerca e ${info.series} elenchi di episodi salvati (≈ ${Math.ceil(info.bytes / BYTES_PER_KB)} KB)`;
  }

  function paintAll() {
    paintKey();
    paintQuota();
    paintCache();
  }

  /* ---------- eventi ---------- */
  toggle.addEventListener('click', () => {
    const show = keyInput.type === 'password';
    keyInput.type = show ? 'text' : 'password';
    toggle.setAttribute('aria-pressed', String(show));
  });

  keyForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const value = keyInput.value.trim();
    if (!storage.isValidApiKeyFormat(value)) {
      keyMessage.textContent = 'La chiave non ha un formato valido. Controlla di averla copiata per intero.';
      keyInput.setAttribute('aria-invalid', 'true');
      keyInput.focus();
      return;
    }
    if (storage.setApiKey(value) !== 'ok') {
      keyMessage.textContent = 'Non riesco a salvare la chiave su questo browser.';
      return;
    }
    keyInput.removeAttribute('aria-invalid');
    keyInput.value = '';
    keyInput.type = 'password';
    toggle.setAttribute('aria-pressed', 'false');
    keyMessage.textContent = 'Chiave salvata.';
    paintKey();
  });

  verify.addEventListener('click', async () => {
    verify.disabled = true;
    keyMessage.textContent = 'Verifica in corso…';
    try {
      await service.verifyKey();
      keyMessage.textContent = 'La chiave funziona.';
    } catch (error) {
      keyMessage.textContent = apiErrorMessage(error instanceof ApiError ? error : new ApiError('http'));
    }
    paintAll();
  });

  clear.addEventListener('click', () => {
    storage.clearApiKey();
    keyMessage.textContent = 'Chiave rimossa.';
    paintKey();
    keyInput.focus();
  });

  cacheButton.addEventListener('click', () => {
    service.clearCache();
    paintCache();
    ctx.toast('Cache svuotata');
  });

  paintAll();
}

export const settingsRoute = { name: 'impostazioni', pattern: /^\/impostazioni/, title: 'Impostazioni', mount };
