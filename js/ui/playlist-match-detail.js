import { MATCH_BATCH_SIZES } from '../config.js';
import { runMatchBatch } from '../match-batch.js';
import {
  applySearchOutcome,
  confirmItem,
  countStates,
  effectiveBatchSize,
  pickBatch,
  playableItems,
  stateOf,
  useAlternative,
  useVideoLink,
} from '../playlist-match.js';
import * as service from '../service.js';
import { buildQuery, chooseMatch, cleanQuery } from '../spotify-match.js';
import { getApiKey } from '../storage.js';
import { parseVideoLink, thumbnailUrl } from '../url.js';
import { el, icon, iconButton, uniqueId } from './dom.js';
import {
  altUsedAnnounce,
  batchAria,
  batchBanner,
  batchDoneAnnounce,
  batchHint,
  batchLabel,
  batchLastLine,
  batchProgress,
  batchStartAnnounce,
  batchStepAnnounce,
  batchStoppedAnnounce,
  confirmedAnnounce,
  EMPTY_FILTER,
  filterAnnounce,
  FILTERS,
  foundAnnounce,
  ignoredLine,
  linkAnnounce,
  MATCH_TEXT,
  quotaLine,
  ROW_TEXT,
  searchOutcomeText,
  statusSentence,
} from './match-messages.js';
import { buildMatchRow, rowKey } from './match-row.js';
import { apiErrorMessage, nameErrorMessage, PLAYLIST_MESSAGES, quoted, trackCount } from './messages.js';
import { removeTrackWithUndo, reportSave } from './playlist-forms.js';
import { createManageGroup } from './playlist-manage.js';
import { createTabs } from './tabs.js';

const LIST_HASH = '#/libreria/playlist';
const FILTER_OF = Object.freeze({ 'da-confermare': 'confirm', 'da-abbinare': 'unmatched', abbinato: 'matched' });
const filterOf = (item) => FILTER_OF[stateOf(item)];
const NO_VIDEO_TEXT = 'Nessun brano ha ancora un video. Abbinali qui sotto.';

/**
 * Dettaglio di una playlist importata da Spotify (brief §6.6.B-E): stato dei brani, "Riproduci tutti" solo sui brani con video,
 * pannello Abbinamento (lotti da 10/25/50, una ricerca alla volta, "Ferma"), filtro per stato e righe con Azioni ⋯.
 * Il lotto vive solo mentre la pagina è aperta e in primo piano; ogni brano cercato si salva subito nell'archivio.
 * Durante un lotto si aggiornano "in linea" solo conteggi, barra e pannello: le righe si ridisegnano a fine lotto (o a un'azione
 * dell'utente), così il focus sul pulsante "Ferma" non si sposta. All'apertura il focus va al titolo (`claimFocus()` avvisa il router).
 * Restituisce la funzione che toglie gli ascoltatori.
 */
export function mountMatchDetail(container, ctx, id, claimFocus = () => {}) {
  const store = ctx.playlists;
  const ui = {
    filter: null,
    menu: null,
    form: null,
    outcome: null,
    choice: MATCH_BATCH_SIZES[0],
    batch: null, // { total, done, stop }
    banner: null, // esito di un lotto interrotto: { role, text, retry, settings }
    last: null,
    searching: false,
    reordering: false,
    renaming: false,
    deleting: false,
  };
  let wantFocus = null;
  let leaving = false;
  let destroyed = false;
  let muted = 0; // > 0: le modifiche all'archivio le ridisegna chi le ha fatte
  let lastCurrentKey = null;
  const ids = { quota: uniqueId('match-quota'), hint: uniqueId('match-hint'), noVideo: uniqueId('match-novideo'), panel: uniqueId('match-list'), radio: uniqueId('match-size') };

  const backLink = (fallback) => el('a', { class: 'btn btn--ghost back', text: '‹ Playlist', attrs: { href: LIST_HASH, 'aria-label': 'Torna alle playlist', 'data-focus': fallback ? 'fallback' : null } });
  const headSlot = el('div', { class: 'slot' });
  const panelSlot = el('div', { class: 'slot' });
  const listSlot = el('div', { class: 'slot' });
  const manageSlot = el('div', { class: 'slot' });
  let head = null; // riferimenti del blocco in testa
  let panel = null; // riferimenti del pannello Abbinamento

  /* ---------- aiuti ---------- */
  function quotaState() {
    const summary = service.getQuotaSummary();
    const { used, limit } = summary.searches;
    const exhausted = summary.exceeded || used >= limit;
    return { used, limit, exhausted, left: exhausted ? 0 : limit - used, hasKey: getApiKey() !== null, online: navigator.onLine !== false, exceeded: summary.exceeded };
  }
  function focusAfterPaint() {
    if (wantFocus === null) return;
    const key = wantFocus;
    wantFocus = null;
    const find = (name) => container.querySelector(`[data-focus="${CSS.escape(name)}"]`);
    let target = find(key);
    if (target === null && key === 'tab') target = container.querySelector('[role="tab"][aria-selected="true"]');
    if (target === null && key.endsWith(':menu')) target = find(key.replace(/:menu$/, ':more'));
    (target ?? find('fallback'))?.focus();
  }
  /** Chiave data-focus dell'elemento che ha il focus, se è dentro la pagina. */
  function activeFocusKey() {
    const active = document.activeElement;
    return active instanceof HTMLElement && container.contains(active) && active.dataset.focus ? active.dataset.focus : null;
  }
  function currentKey(playlist) {
    const queue = ctx.getQueue();
    const current = queue.items[queue.index]?.id;
    if (current === undefined) return null;
    const found = playlist.items.find((item) => item.id === current);
    return found === undefined ? null : rowKey(found);
  }
  /** Dove va il focus quando la riga `key` lascia il filtro: il pulsante della riga seguente nello stesso filtro, altrimenti la voce del filtro. */
  function nextFocusAfter(key) {
    const playlist = store.find(id);
    if (playlist === null) return 'fallback';
    const list = playlist.items.filter((item) => filterOf(item) === ui.filter);
    const next = list[list.findIndex((item) => rowKey(item) === key) + 1];
    if (next === undefined) return 'tab';
    return `row:${rowKey(next)}:${stateOf(next) === 'da-confermare' ? 'confirm' : 'more'}`;
  }
  const allMatched = (counts) => counts.confirm === 0 && counts.unmatched === 0;
  function searchAccess(item, q = quotaState()) {
    const base = { left: q.left, defaultQuery: buildQuery({ title: item.title, artist: item.channel }) };
    if (ui.batch !== null) return { ...base, allowed: false, reason: 'Un abbinamento è in corso. Fermalo per cercare a mano.' };
    if (ui.searching) return { ...base, allowed: false, reason: 'Una ricerca è in corso.' };
    if (!q.hasKey) return { ...base, allowed: false, reason: ROW_TEXT.noKey };
    if (q.exhausted) return { ...base, allowed: false, reason: ROW_TEXT.quota };
    if (!q.online) return { ...base, allowed: false, reason: MATCH_TEXT.offline };
    return { ...base, allowed: true, reason: '' };
  }
  /** Ridisegna tutto, tranne durante un lotto (lì solo l'aggiornamento in linea). */
  function refreshAfterAction() {
    if (ui.batch !== null) {
      paintList();
      updateLive();
    } else {
      paintAll();
    }
  }
  function mutate(operation) {
    muted += 1;
    try {
      return store.update(operation);
    } finally {
      muted -= 1;
    }
  }
  function failure(result) {
    ctx.toast(result.reason === 'not-found' ? PLAYLIST_MESSAGES.notFound : nameErrorMessage(result.reason), { urgent: true });
  }

  /* ---------- testa ---------- */
  function paintHead(playlist, counts) {
    const title = el('h2', { class: 'detail-title', text: playlist.name, attrs: { tabindex: '-1', 'data-focus': 'fallback' } });
    const status = el('p', { class: 'hint' });
    const meter = el('meter', { class: 'meter', attrs: { min: 0, max: Math.max(1, counts.total), value: counts.matched, 'aria-hidden': 'true' } });
    const origin = el('p', { class: 'hint', text: `Importata da Spotify · ${trackCount(counts.total)}` });
    const ignored = playlist.ignored === undefined ? null : ignoredLine(playlist.ignored);
    const playAll = el('button', { class: 'btn btn--primary', text: 'Riproduci tutti', attrs: { type: 'button', 'data-focus': 'play-all' } });
    playAll.prepend(icon('play', true));
    const addAll = el('button', { class: 'btn', text: 'Aggiungi tutto in coda', attrs: { type: 'button', 'data-focus': 'add-all' } });
    const noVideo = el('p', { class: 'hint', text: NO_VIDEO_TEXT, attrs: { id: ids.noVideo } });
    const run = (action) => () => {
      const now = store.find(id);
      if (now === null) return;
      const playable = playableItems(now.items);
      if (playable.length === 0) {
        ctx.toast(NO_VIDEO_TEXT);
        return;
      }
      action(playable, now.items.length - playable.length);
    };
    playAll.addEventListener('click', run((playable, skipped) => ctx.playAll(playable, { skipped })));
    addAll.addEventListener('click', run((playable, skipped) => ctx.addToQueue(playable, { skipped })));
    head = { status, meter, playAll, addAll, noVideo, playlistName: playlist.name };
    headSlot.replaceChildren(
      el('div', { class: 'detail-head' }, [title, meter, status, origin, ...(ignored === null ? [] : [el('p', { class: 'hint', text: ignored })])]),
      el('div', { class: 'button-row' }, [playAll, addAll]),
      noVideo,
    );
    updateHead(counts);
  }
  /** Aggiorna in linea frase di stato, barra e pulsanti di riproduzione (senza ricostruirli: il focus resta dov'è). */
  function updateHead(counts) {
    if (head === null) return;
    const now = counts ?? countStates((store.find(id) ?? { items: [] }).items);
    head.status.textContent = statusSentence(now);
    head.meter.max = Math.max(1, now.total);
    head.meter.value = now.matched;
    const none = now.withVideo === 0;
    const name = head.playlistName;
    head.playAll.setAttribute('aria-label', `Riproduci i ${trackCount(now.withVideo)} con video di ${quoted(name)}`);
    head.addAll.setAttribute('aria-label', `Aggiungi in coda i ${trackCount(now.withVideo)} con video di ${quoted(name)}`);
    for (const button of [head.playAll, head.addAll]) {
      if (none) {
        button.setAttribute('aria-disabled', 'true');
        button.setAttribute('aria-describedby', ids.noVideo);
      } else {
        button.removeAttribute('aria-disabled');
        button.removeAttribute('aria-describedby');
      }
    }
    head.noVideo.hidden = !none;
  }

  /* ---------- pannello Abbinamento ---------- */
  function panelCase(counts, q) {
    if (allMatched(counts)) return 'matched';
    if (!q.hasKey && ui.batch === null) return 'nokey';
    if (ui.batch !== null || counts.neverSearched > 0) return 'normal';
    return counts.unmatched === 0 ? 'confirm' : 'searched';
  }
  function bannerNode(spec) {
    const children = [el('p', { text: spec.text })];
    const buttons = [];
    if (spec.retry) {
      const retry = el('button', { class: 'btn', text: 'Riprova', attrs: { type: 'button', 'data-focus': 'batch-retry' } });
      retry.addEventListener('click', () => {
        ui.banner = null;
        startBatch();
      });
      buttons.push(retry);
    }
    if (spec.settings) buttons.push(el('a', { class: 'btn', text: 'Vai a Impostazioni', attrs: { href: '#/impostazioni' } }));
    if (buttons.length > 0) children.push(el('div', { class: 'button-row' }, buttons));
    return el('div', { class: 'banner', attrs: { role: spec.role } }, children);
  }
  function paintPanel() {
    const playlist = store.find(id);
    if (playlist === null) return;
    const counts = countStates(playlist.items);
    const q = quotaState();
    const kind = panelCase(counts, q);
    const hadFocus = panelSlot.contains(document.activeElement);
    panel = { kind };
    const title = el('h2', { class: 'group__title', text: MATCH_TEXT.groupTitle });
    let box;
    if (kind === 'matched') {
      box = el('div', { class: 'panel' }, [el('p', { class: 'hint', text: MATCH_TEXT.allMatched, attrs: { tabindex: '-1', 'data-focus': 'panel-note' } })]);
    } else if (kind === 'nokey') {
      box = el('div', { class: 'block' }, [
        el('p', { text: MATCH_TEXT.noKey, attrs: { tabindex: '-1', 'data-focus': 'panel-note' } }),
        el('a', { class: 'btn btn--primary', text: 'Vai a Impostazioni', attrs: { href: '#/impostazioni' } }),
        el('p', { class: 'hint', text: MATCH_TEXT.noKeyHelp }),
      ]);
    } else {
      panel.quota = el('p', { class: 'hint', attrs: { id: ids.quota } });
      panel.banner = el('div', { class: 'slot' });
      panel.last = el('p', { class: 'hint' });
      const parts = [panel.quota, panel.banner];
      if (kind === 'normal') {
        const radios = MATCH_BATCH_SIZES.map((size) => {
          const input = el('input', { attrs: { type: 'radio', name: ids.radio, value: String(size), 'data-focus': `choice-${size}` } });
          input.addEventListener('change', () => {
            if (!input.checked || ui.batch !== null) return;
            ui.choice = size;
            updatePanel();
          });
          return el('label', { class: 'choice' }, [input, el('span', { text: String(size) })]);
        });
        panel.radios = radios.map((label) => label.firstChild);
        const fieldset = el('fieldset', { class: 'choices' }, [el('legend', { class: 'label', text: 'Quanti brani abbinare' }), el('div', { class: 'choices__row' }, radios)]);
        panel.button = el('button', { class: 'btn btn--primary btn--block', attrs: { type: 'button', 'aria-describedby': ids.hint, 'data-focus': 'batch' } });
        panel.button.addEventListener('click', () => {
          if (ui.batch !== null) stopBatch();
          else if (panel.button.getAttribute('aria-disabled') !== 'true') startBatch();
        });
        panel.hint = el('p', { class: 'hint', attrs: { id: ids.hint } });
        panel.progress = el('p', { class: 'hint' });
        panel.meter = el('meter', { class: 'meter', attrs: { min: 0, max: 1, value: 0, 'aria-hidden': 'true' } });
        panel.keepOpen = el('p', { class: 'hint', text: MATCH_TEXT.keepOpen });
        parts.push(fieldset, panel.button, panel.hint, panel.progress, panel.meter, panel.keepOpen, panel.last);
      } else {
        const text = kind === 'confirm' ? `Restano ${counts.confirm === 1 ? '1 brano da confermare' : `${counts.confirm} brani da confermare`}.` : MATCH_TEXT.allSearched;
        parts.push(el('p', { text, attrs: { tabindex: '-1', 'data-focus': 'panel-note' } }), panel.last);
      }
      box = el('div', { class: 'panel' }, parts);
    }
    panelSlot.replaceChildren(el('section', { class: 'group' }, [title, box]));
    updatePanel();
    if (hadFocus && !panelSlot.contains(document.activeElement)) container.querySelector('[data-focus="panel-note"]')?.focus();
  }
  /** Aggiorna testi, stato dei pulsanti e barra del pannello, senza ricostruirlo (se la sua forma non cambia). */
  function updatePanel() {
    const playlist = store.find(id);
    if (playlist === null) return;
    const counts = countStates(playlist.items);
    const q = quotaState();
    if (panel === null || panel.kind !== panelCase(counts, q)) {
      paintPanel();
      return;
    }
    if (panel.quota === undefined) return;
    panel.quota.textContent = quotaLine(q.used, q.limit, q.exceeded);
    const banner = ui.banner ?? (q.exhausted && ui.batch === null ? { role: 'status', text: MATCH_TEXT.quotaBefore, retry: false } : null);
    panel.banner.replaceChildren(...(banner === null ? [] : [bannerNode(banner)]));
    panel.last.hidden = ui.batch !== null || ui.last === null;
    panel.last.textContent = ui.last ?? '';
    if (panel.button === undefined) return;
    const running = ui.batch !== null;
    for (const input of panel.radios) {
      input.disabled = running;
      input.checked = Number(input.value) === ui.choice;
    }
    const n = effectiveBatchSize(ui.choice, counts.neverSearched, q.left);
    const button = panel.button;
    if (running) {
      button.textContent = 'Ferma';
      button.className = 'btn btn--block';
      button.setAttribute('aria-label', "Ferma l'abbinamento");
      button.removeAttribute('aria-disabled');
      panel.hint.hidden = true;
    } else {
      const shown = n > 0 ? n : Math.min(ui.choice, Math.max(1, counts.neverSearched));
      button.textContent = batchLabel(shown);
      button.className = 'btn btn--primary btn--block';
      button.setAttribute('aria-label', batchAria(playlist.name, shown, q.left));
      let reason = '';
      if (!q.online) reason = MATCH_TEXT.offline;
      else if (q.exhausted) reason = MATCH_TEXT.quotaBefore;
      else if (ui.searching) reason = 'Una ricerca è in corso.';
      if (reason !== '' || n === 0) button.setAttribute('aria-disabled', 'true');
      else button.removeAttribute('aria-disabled');
      panel.hint.hidden = false;
      panel.hint.textContent = reason !== '' ? reason : batchHint({ chosen: ui.choice, n, left: q.left, never: counts.neverSearched });
    }
    const batch = ui.batch;
    panel.progress.hidden = !running;
    panel.meter.hidden = !running;
    panel.keepOpen.hidden = !running;
    if (running) {
      panel.progress.textContent = batch.stop ? 'Fermo dopo la ricerca in corso…' : batchProgress(batch.done, batch.total);
      panel.meter.max = Math.max(1, batch.total);
      panel.meter.value = batch.done;
    }
  }
  /** Aggiornamento "in linea" a ogni brano salvato durante un lotto. */
  function updateLive() {
    updateHead();
    updatePanel();
  }

  /* ---------- lotto ---------- */
  function startBatch() {
    const playlist = store.find(id);
    if (playlist === null || ui.batch !== null || ui.searching) return;
    const q = quotaState();
    const counts = countStates(playlist.items);
    const n = effectiveBatchSize(ui.choice, counts.neverSearched, q.left);
    if (n === 0 || !q.hasKey || !q.online) return;
    const batch = pickBatch(playlist, n);
    const state = { total: batch.length, done: 0, stop: false };
    ui.batch = state;
    ui.banner = null;
    ui.last = null;
    ctx.announce(batchStartAnnounce(batch.length));
    updatePanel();
    runMatchBatch({
      batch,
      search: (query) => service.searchForMatch(query),
      save(uid, query, outcome) {
        const saved = mutate((current) => applySearchOutcome(current, id, uid, query, outcome));
        reportSave(ctx, saved);
        return saved;
      },
      // Anche una playlist eliminata nel frattempo (es. Annulla dell'import) ferma il lotto: niente ricerche a vuoto.
      shouldStop: () => state.stop || destroyed || document.hidden || ctx.playlists.find(id) === null,
      onProgress(done, total) {
        state.done = done;
        if (destroyed) return;
        updateLive();
        if (done % 5 === 0 && done < total) ctx.announce(batchStepAnnounce(done, total));
      },
    }).then(
      (outcome) => finishBatch(state, outcome),
      () => finishBatch(state, { status: 'error', done: state.done, total: state.total, results: { matched: 0, unmatched: 0 } }),
    );
  }
  function stopBatch() {
    if (ui.batch === null || ui.batch.stop) return;
    ui.batch.stop = true;
    if (!destroyed) updatePanel();
  }
  function finishBatch(state, outcome) {
    if (ui.batch === state) ui.batch = null;
    if (destroyed) return;
    ui.last = outcome.done > 0 ? batchLastLine(outcome.done, outcome.results) : null;
    ui.banner = batchBanner(outcome);
    const q = quotaState();
    if (outcome.status === 'completed') ctx.announce(batchDoneAnnounce(outcome.results, q.used, q.limit));
    else if (outcome.status === 'stopped') ctx.announce(batchStoppedAnnounce(outcome.done, outcome.total));
    else if (ui.banner?.role === 'status') ctx.announce(ui.banner.text);
    paintList();
    updateHead();
    updatePanel();
  }

  /* ---------- azioni sulle righe ---------- */
  const handlers = {
    play(position) {
      const playlist = store.find(id);
      if (playlist === null) return;
      const rest = playlist.items.slice(position);
      const playable = playableItems(rest);
      ctx.playAll(playable, { skipped: rest.length - playable.length });
    },
    toggleMenu(key) {
      const opening = ui.menu !== key;
      ui.menu = opening ? key : null;
      ui.form = null;
      ui.outcome = null;
      wantFocus = opening ? `row:${key}:menu` : `row:${key}:more`;
      paintList();
    },
    closeMenu(key) {
      ui.menu = null;
      ui.form = null;
      wantFocus = `row:${key}:more`;
      paintList();
    },
    openForm(key, kind) {
      const previous = ui.form;
      ui.form = kind;
      ui.outcome = null;
      wantFocus = kind === null ? `row:${key}:btn-${previous ?? 'search'}` : `row:${key}:${kind}`;
      paintList();
    },
    confirm(item) {
      const key = rowKey(item);
      const next = nextFocusAfter(key);
      const result = mutate((state) => confirmItem(state, id, item.spotify.uid));
      if (!result.ok) return failure(result);
      reportSave(ctx, result);
      wantFocus = next;
      const counts = countStates(store.find(id).items);
      ctx.announce(confirmedAnnounce(item.title, counts.confirm));
      refreshAfterAction();
    },
    useAlternative(item, alt) {
      const key = rowKey(item);
      const next = nextFocusAfter(key);
      const result = mutate((state) => useAlternative(state, id, item.spotify.uid, alt.id));
      if (!result.ok) return failure(result);
      reportSave(ctx, result);
      leaveRow(key, next, altUsedAnnounce(item.title));
    },
    submitLink(item, text) {
      const parsed = parseVideoLink(text);
      if (!parsed.ok) return ROW_TEXT.linkInvalid;
      const key = rowKey(item);
      const next = nextFocusAfter(key);
      const result = mutate((state) => useVideoLink(state, id, item.spotify.uid, parsed.id));
      if (!result.ok) {
        failure(result);
        return null;
      }
      reportSave(ctx, result);
      leaveRow(key, next, linkAnnounce(item.title));
      return null;
    },
    runSearch: searchOne,
    remove(item, position) {
      const key = rowKey(item);
      wantFocus = nextFocusAfter(key);
      ui.menu = null;
      ui.form = null;
      ui.outcome = null;
      removeTrackWithUndo(ctx, id, position);
      if (ui.batch !== null) {
        paintList();
        updateLive();
      }
    },
    listen(alt) {
      if (ctx.playNow({ id: alt.id, title: alt.title, channel: alt.channel })) ctx.announce(`In riproduzione ${quoted(alt.title)}`);
    },
    addToQueue(item) {
      ctx.addToQueue([{ id: item.id, title: item.title, channel: item.channel }]);
    },
  };
  /** La riga ha cambiato stato per un'azione dell'utente: se ha lasciato il filtro corrente il focus passa alla riga seguente, altrimenti resta sul suo ⋯. */
  function leaveRow(key, next, message) {
    ui.menu = null;
    ui.form = null;
    ui.outcome = null;
    const playlist = store.find(id);
    const after = playlist?.items.find((item) => rowKey(item) === key);
    const left = after !== undefined && !allMatched(countStates(playlist.items)) && filterOf(after) !== ui.filter;
    wantFocus = left ? next : `row:${key}:more`;
    ctx.announce(message);
    refreshAfterAction();
  }
  async function searchOne(item, rawQuery) {
    const key = rowKey(item);
    const access = searchAccess(item);
    if (!access.allowed) {
      ctx.toast(access.reason);
      return;
    }
    const query = cleanQuery(rawQuery);
    if (query === '') {
      ctx.announce('Scrivi cosa cercare.');
      container.querySelector(`[data-focus="row:${key}:search"]`)?.focus();
      return;
    }
    const uid = item.spotify.uid;
    const next = nextFocusAfter(key);
    ui.searching = true;
    ui.form = null;
    ui.outcome = { text: ROW_TEXT.searching, role: null };
    wantFocus = `row:${key}:outcome`;
    paintList();
    updatePanel();
    let found;
    try {
      found = await service.searchForMatch(query);
    } catch (error) {
      ui.searching = false;
      if (destroyed) return;
      ui.outcome = { text: apiErrorMessage(error), role: 'alert' };
      wantFocus = `row:${key}:outcome`;
      paintList();
      updatePanel();
      return;
    }
    ui.searching = false;
    const outcome = chooseMatch({ title: item.title, artist: item.channel }, found);
    const result = mutate((state) => applySearchOutcome(state, id, uid, query, outcome));
    if (destroyed) return;
    if (!result.ok) {
      ui.outcome = { text: result.reason === 'storage-full' ? PLAYLIST_MESSAGES.storageFull : PLAYLIST_MESSAGES.notFound, role: 'alert' };
      wantFocus = `row:${key}:outcome`;
      refreshAfterAction();
      return;
    }
    reportSave(ctx, result);
    const stays = filterOf(result.item) === ui.filter || allMatched(countStates(store.find(id).items));
    if (stays) {
      ui.outcome = { text: searchOutcomeText(outcome), role: 'status' };
      wantFocus = `row:${key}:outcome`;
      ctx.announce(ui.outcome.text);
    } else {
      ui.menu = null;
      ui.outcome = null;
      wantFocus = next;
      ctx.announce(foundAnnounce(item.title));
    }
    refreshAfterAction();
  }

  /* ---------- elenco con filtro ---------- */
  function reorderRow(playlist, item, position) {
    const key = rowKey(item);
    const total = playlist.items.length;
    const up = iconButton('up', `Sposta su ${quoted(item.title)}`, `row:${key}:up`, 'up', position === 0);
    const down = iconButton('down', `Sposta giù ${quoted(item.title)}`, `row:${key}:down`, 'down', position === total - 1);
    const row = el('li', { class: 'row row--queue', attrs: { 'data-id': key } });
    row.append(
      el('div', { class: 'row__main row__main--static' }, [
        el('span', { class: 'row__cover' }, [el('img', { attrs: { src: thumbnailUrl(item.id), alt: '', width: 80, height: 45, loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' } })]),
        el('span', { class: 'row__text' }, [el('span', { class: 'row__title', text: item.title }), el('span', { class: 'row__meta', text: item.channel })]),
      ]),
      up,
      down,
    );
    for (const [button, delta, edge] of [[up, -1, 'in cima'], [down, 1, 'in fondo']]) {
      button.addEventListener('click', () => {
        const to = position + delta;
        if (to < 0 || to >= total) {
          ctx.announce(`${quoted(item.title)} è già ${edge}.`);
          return;
        }
        wantFocus = `row:${key}:${button.dataset.action}`;
        const result = store.moveTrack(id, position, to);
        if (result.ok) {
          ctx.announce(`${quoted(item.title)} spostato in posizione ${to + 1} di ${total}`);
          reportSave(ctx, result);
        } else {
          ctx.toast(nameErrorMessage(result.reason), { urgent: true });
        }
      });
    }
    return row;
  }
  function paintList({ focus = true } = {}) {
    const playlist = store.find(id);
    if (playlist === null) return;
    const q = quotaState();
    const key = wantFocus === null ? activeFocusKey() : null;
    if (key !== null && listSlot.contains(document.activeElement)) wantFocus = key;
    const counts = countStates(playlist.items);
    const done = allMatched(counts);
    if (done) ui.reordering = ui.reordering && playlist.items.length > 1;
    else ui.reordering = false;
    if (ui.filter === null) ui.filter = FILTERS.find((entry) => counts[entry.id] > 0)?.id ?? 'matched';
    const current = currentKey(playlist);
    lastCurrentKey = current;
    const buildRows = (items) => {
      const rows = el('ol', { class: 'rows card' });
      const wanted = new Set(items);
      for (const [position, item] of playlist.items.entries()) {
        if (!wanted.has(item)) continue;
        if (ui.reordering) {
          rows.append(reorderRow(playlist, item, position));
          continue;
        }
        const rowId = rowKey(item);
        rows.append(
          buildMatchRow({
            ctx,
            item,
            position,
            key: rowId,
            isCurrent: current === rowId,
            menuOpen: ui.menu === rowId,
            form: ui.menu === rowId ? ui.form : null,
            outcome: ui.menu === rowId ? ui.outcome : null,
            search: item.spotify === undefined ? { allowed: false, reason: '', left: 0, defaultQuery: '' } : searchAccess(item, q),
            h: handlers,
          }),
        );
      }
      return rows;
    };
    if (playlist.items.length === 0) {
      listSlot.replaceChildren(
        el('section', { class: 'group' }, [
          el('div', { class: 'block' }, [el('p', { text: 'Questa playlist è vuota. Aggiungi brani da Cerca.' }), el('a', { class: 'btn btn--primary', text: 'Vai a Cerca', attrs: { href: '#/cerca' } })]),
        ]),
      );
      if (focus) focusAfterPaint();
      return;
    }
    if (done) {
      const reorder = el('button', { class: 'btn', text: 'Riordina', attrs: { type: 'button', 'aria-pressed': String(ui.reordering), 'data-focus': 'reorder' } });
      reorder.addEventListener('click', () => {
        ui.reordering = !ui.reordering;
        ui.menu = null;
        wantFocus = 'reorder';
        ctx.announce(ui.reordering ? 'Modalità Riordina attiva' : 'Modalità Riordina disattivata');
        paintList();
      });
      listSlot.replaceChildren(el('section', { class: 'group' }, [el('div', { class: 'group-head' }, [el('h2', { class: 'group__title', text: 'Brani' }), ...(playlist.items.length > 1 ? [reorder] : [])]), buildRows(playlist.items)]));
      if (focus) focusAfterPaint();
      return;
    }
    const tabs = createTabs({
      label: 'Filtro per stato',
      className: 'tabs--count',
      tabs: FILTERS.map((entry) => ({ id: entry.id, label: entry.label, detail: String(counts[entry.id]) })),
      selected: ui.filter,
      manual: false,
      panelId: ids.panel,
      onSelect(filter) {
        ui.filter = filter;
        ui.menu = null;
        ui.form = null;
        ui.outcome = null;
        wantFocus = 'tab';
        ctx.announce(filterAnnounce(filter, counts[filter]));
        paintList();
      },
    });
    const shown = playlist.items.filter((item) => filterOf(item) === ui.filter);
    const body = shown.length === 0 ? el('div', { class: 'block' }, [el('p', { text: EMPTY_FILTER[ui.filter] })]) : buildRows(shown);
    const tabpanel = el('div', { class: 'results', attrs: { id: ids.panel, role: 'tabpanel', 'aria-labelledby': tabs.tabButtonId(ui.filter) } }, [body]);
    listSlot.replaceChildren(el('section', { class: 'group' }, [tabs.element, tabpanel]));
    if (focus) focusAfterPaint();
  }

  /* ---------- gestione ---------- */
  function paintManage() {
    const playlist = store.find(id);
    if (playlist === null) return;
    manageSlot.replaceChildren(
      createManageGroup({
        ctx,
        id,
        playlist,
        renaming: ui.renaming,
        deleting: ui.deleting,
        set(patch) {
          if ('renaming' in patch) ui.renaming = patch.renaming;
          if ('deleting' in patch) ui.deleting = patch.deleting;
          if ('focus' in patch) wantFocus = patch.focus;
        },
        repaint: paintAll,
        leave: () => {
          leaving = true;
        },
      }),
    );
  }

  /* ---------- tutto ---------- */
  function paintAll() {
    if (leaving || destroyed) return;
    const playlist = store.find(id);
    if (playlist === null) {
      head = null;
      panel = null;
      container.replaceChildren(el('div', { class: 'group' }, [el('div', { class: 'block' }, [el('p', { text: PLAYLIST_MESSAGES.notFound }), backLink(true)])]));
      return;
    }
    if (wantFocus === null) wantFocus = activeFocusKey();
    container.replaceChildren(backLink(false), headSlot, panelSlot, listSlot, manageSlot);
    paintHead(playlist, countStates(playlist.items));
    paintPanel();
    paintList({ focus: false });
    paintManage();
    focusAfterPaint();
  }
  paintAll();
  claimFocus();
  container.querySelector('[data-focus="fallback"]')?.focus();

  /* ---------- ascoltatori ---------- */
  const stopStore = store.subscribe(() => {
    if (leaving || destroyed || muted > 0) return;
    if (ui.batch !== null) updateLive();
    else paintAll();
  });
  const stopQueue = ctx.subscribe(() => {
    if (leaving || destroyed || ui.reordering) return;
    const playlist = store.find(id);
    if (playlist === null || currentKey(playlist) === lastCurrentKey) return;
    paintList();
  });
  const onVisibility = () => {
    if (document.hidden) stopBatch();
  };
  const onConnection = () => {
    if (!destroyed) updatePanel();
  };
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('online', onConnection);
  window.addEventListener('offline', onConnection);
  return () => {
    destroyed = true;
    stopBatch();
    stopStore();
    stopQueue();
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('online', onConnection);
    window.removeEventListener('offline', onConnection);
  };
}
