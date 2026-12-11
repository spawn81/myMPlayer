import { ApiError, fetchOembedTitle } from '../api.js';
import { logEvent } from '../diagnostics.js';
import { linkFallbackReason } from '../link-fallback.js';
import { MAX_QUERY_LENGTH, PODCAST_LABEL, SEARCH_KINDS } from '../config.js';
import * as service from '../service.js';
import { getApiKey } from '../storage.js';
import { parseVideoLink } from '../url.js';
import { el, icon, uniqueId } from './dom.js';
import { createFollowButton } from './follow-button.js';
import { apiErrorMessage, MESSAGES } from './messages.js';
import { pageHeading } from './router.js';
import { createBulkPlaylistPicker, createPlaylistPicker } from './playlist-picker.js';
import { createTabs } from './tabs.js';
import { renderSkeleton, renderTrackList } from './track-list.js';

const KIND_LABELS = Object.freeze({
  music: SEARCH_KINDS.music.label,
  episodes: `${PODCAST_LABEL}, episodi`,
  series: `${PODCAST_LABEL}, serie`,
});
const LINK_INTRO = Object.freeze({
  'no-key': 'Senza chiave API puoi comunque aggiungere un video incollando il link.',
  quota: 'Ricerca esaurita per oggi: puoi comunque aggiungere un video incollando il link.',
});
const LINK_ERRORS = Object.freeze({
  empty: 'Incolla un link YouTube.',
  'not-video': 'Per ora accetto solo link a un video.',
  default: 'Questo non sembra un link a un video YouTube.',
});

function blankKind() {
  return { query: '', status: 'idle', items: [], error: null };
}

// Lo stato resta in memoria: tornando su Cerca si ritrovano query e risultati.
const state = {
  draft: '',
  submitted: '',
  tab: 'music',
  sub: 'episodes',
  kinds: { music: blankKind(), episodes: blankKind(), series: blankKind() },
  series: null,
  linkDraft: '',
};

const activeKind = () => (state.tab === 'music' ? 'music' : state.sub);
// Dalla scheda Podcast (episodi e dettaglio di una serie) i brani sono episodi; da Musica e dai link incollati sono video.
const toTrack = (item) => ({ id: item.id, title: item.title, channel: item.channel, kind: state.tab === 'podcast' ? 'episode' : 'video' });

function block(text, children = [], urgent = false) {
  return el('div', { class: 'block', attrs: urgent ? { role: 'alert' } : {} }, [el('p', { text }), ...children]);
}

/**
 * "Riproduci tutti" e "Aggiungi tutti a playlist" per un elenco con più di un brano; `label` descrive l'elenco per chi usa lo screen reader.
 * `extras` sono altri pulsanti (es. "Segui") messi nella stessa riga, subito dopo "Riproduci tutti"; senza due brani resta solo la riga con gli extra.
 * Il selettore delle playlist si apre in linea sotto i pulsanti e, chiudendolo, il focus torna sul pulsante.
 */
function playAllButton(items, label, ctx, extras = []) {
  const tracks = items.filter((item) => item.kind !== 'playlist').map(toTrack);
  if (tracks.length < 2) return extras.length > 0 ? el('div', { class: 'bulk-actions' }, [el('div', { class: 'button-row' }, extras)]) : null;
  const button = el('button', {
    class: 'btn btn--primary',
    text: `Riproduci tutti (${tracks.length})`,
    attrs: { type: 'button', 'aria-label': `Riproduci tutti i ${tracks.length} brani: ${label}` },
  });
  button.prepend(icon('play', true));
  button.addEventListener('click', () => ctx.playAll(tracks));
  const toPlaylist = el('button', {
    class: 'btn',
    text: 'Aggiungi tutti a playlist',
    attrs: { type: 'button', 'aria-expanded': 'false', 'aria-label': `Aggiungi tutti i ${tracks.length} brani a una playlist: ${label}` },
  });
  const slot = el('div', { class: 'slot' });
  function close(refocus) {
    slot.replaceChildren();
    toPlaylist.setAttribute('aria-expanded', 'false');
    if (refocus) toPlaylist.focus();
  }
  toPlaylist.addEventListener('click', () => {
    if (toPlaylist.getAttribute('aria-expanded') === 'true') {
      close(true);
      return;
    }
    const picker = createBulkPlaylistPicker(ctx, tracks, label, () => close(true));
    slot.replaceChildren(picker);
    toPlaylist.setAttribute('aria-expanded', 'true');
    picker.querySelector('[data-focus="picker"]')?.focus();
  });
  return el('div', { class: 'bulk-actions' }, [el('div', { class: 'button-row' }, [button, ...extras, toPlaylist]), slot]);
}
function settingsLink() {
  return el('a', { class: 'btn', text: 'Vai a Impostazioni', attrs: { href: '#/impostazioni' } });
}

let repaint = null;
const refresh = () => repaint?.();

function mount(outlet, ctx) {
  const searchId = uniqueId('search');
  const linkId = uniqueId('link');
  const panelId = uniqueId('results');

  /* ---------- struttura ---------- */
  const input = el('input', {
    class: 'field',
    attrs: { id: searchId, type: 'search', enterkeyhint: 'search', autocomplete: 'off', maxlength: MAX_QUERY_LENGTH, 'aria-describedby': `${searchId}-hint` },
  });
  input.value = state.draft;
  // Dopo un'aggiunta dai risultati (coda o playlist) il campo di ricerca si svuota; i risultati restano visibili.
  function clearSearchField() {
    state.draft = '';
    input.value = '';
  }
  const thenClear = (action, succeeded = () => true) => (...args) => {
    const result = action(...args);
    if (succeeded(result)) clearSearchField();
    return result;
  };
  const playlistSaved = (result) => result?.ok === true;
  const resultsCtx = {
    ...ctx,
    playNow: thenClear(ctx.playNow, (started) => started !== false),
    addToQueue: thenClear(ctx.addToQueue),
    playAll: thenClear(ctx.playAll),
    playlists: {
      ...ctx.playlists,
      addTracks: thenClear(ctx.playlists.addTracks, playlistSaved),
      addItems: thenClear(ctx.playlists.addItems, playlistSaved),
      create: thenClear(ctx.playlists.create, playlistSaved),
    },
  };
  const searchForm = el('form', { class: 'form-row panel panel--raised', attrs: { role: 'search' } }, [
    el('label', { class: 'label', text: 'Cerca su YouTube', attrs: { for: searchId } }),
    el('div', { class: 'form-row__controls' }, [input, el('button', { class: 'btn btn--primary', text: 'Cerca', attrs: { type: 'submit' } })]),
  ]);
  const hint = el('p', { class: 'hint', attrs: { id: `${searchId}-hint` } });
  const banner = el('p', { class: 'banner', attrs: { role: 'status', hidden: true } });

  // aria-labelledby si imposta in selectKind(), chiamato una volta al primo disegno e a ogni cambio di scheda.
  const panel = el('div', { class: 'results', attrs: { id: panelId, role: 'tabpanel' } });
  const mainTabs = createTabs({
    label: 'Tipo di ricerca',
    tabs: [
      { id: 'music', label: SEARCH_KINDS.music.label },
      { id: 'podcast', label: PODCAST_LABEL },
    ],
    selected: state.tab,
    manual: true,
    panelId,
    onSelect: (id) => {
      state.tab = id;
      subSlot.hidden = id !== 'podcast';
      selectKind();
    },
  });
  const subTabs = createTabs({
    label: 'Tipo di podcast',
    tabs: [
      { id: 'episodes', label: SEARCH_KINDS.episodes.label },
      { id: 'series', label: SEARCH_KINDS.series.label },
    ],
    selected: state.sub,
    manual: true,
    panelId,
    onSelect: (id) => {
      state.sub = id;
      selectKind();
    },
  });
  const subSlot = el('div', { attrs: { hidden: state.tab !== 'podcast' } }, [subTabs.element]);

  // Il campo si ricrea dopo ogni azione: un campo nuovo non ha testo "in composizione" che la tastiera di Android possa reinserire.
  const newLinkInput = () => {
    const field = el('input', { class: 'field', attrs: { id: linkId, type: 'url', inputmode: 'url', autocomplete: 'off', 'aria-describedby': `${linkId}-error` } });
    field.addEventListener('input', () => {
      state.linkDraft = field.value;
    });
    return field;
  };
  let linkInput = newLinkInput();
  linkInput.value = state.linkDraft;
  const linkError = el('p', { class: 'field-error', attrs: { id: `${linkId}-error`, role: 'alert' } });
  const playLink = el('button', { class: 'btn', text: 'Riproduci', attrs: { type: 'submit' } });
  const addLink = el('button', { class: 'btn', text: 'Aggiungi in coda', attrs: { type: 'submit' } });
  const linkIntro = el('p', { class: 'hint' });
  const linkForm = el('form', { class: 'link-form' }, [
    linkIntro,
    el('label', { class: 'label link-form__label', text: 'Incolla un link YouTube', attrs: { for: linkId } }),
    linkInput,
    el('div', { class: 'button-row' }, [playLink, addLink]),
    linkError,
  ]);
  const linkSection = el('section', { class: 'link-section panel', attrs: { 'aria-label': 'Link a un video' } }, [linkForm]);
  const linkTop = el('div', { class: 'slot' });
  const linkBottom = el('div', { class: 'slot' });
  const searchGroup = el('div', { class: 'group' }, [searchForm, hint, banner]);
  const tabsGroup = el('div', { class: 'group' }, [mainTabs.element, subSlot]);

  outlet.replaceChildren(
    pageHeading('Cerca'),
    searchGroup,
    linkTop,
    tabsGroup,
    panel,
    linkBottom,
  );

  /* ---------- disegno ---------- */
  function updateHint() {
    const summary = service.getQuotaSummary();
    hint.textContent = `Premi Invio per cercare. Oggi: ${summary.searches.used} ricerche su ${summary.searches.limit} (stima).`;
    banner.hidden = !summary.exceeded;
    banner.textContent = summary.exceeded ? MESSAGES.quota : '';
  }

  function retryButton(onClick) {
    const button = el('button', { class: 'btn', text: 'Riprova', attrs: { type: 'button' } });
    button.addEventListener('click', onClick);
    return button;
  }

  function startView(kind) {
    if (state.submitted === '') return block('Scrivi cosa cerchi e premi Invio.');
    if (getApiKey() === null) return block(MESSAGES.noKey, [settingsLink()]);
    if (service.isQuotaExceeded()) return block(MESSAGES.quota);
    const run = el('button', { class: 'btn btn--primary', text: 'Cerca', attrs: { type: 'button' } });
    run.addEventListener('click', () => runSearch(kind, state.submitted));
    return block(`Cerca «${state.submitted}» in ${KIND_LABELS[kind]}. Usa 1 ricerca.`, [run]);
  }

  function errorView(kind, error) {
    const message = apiErrorMessage(error);
    if (error.kind === 'no-key') return block(message, [settingsLink()]);
    if (error.kind === 'quota') return block(message);
    if (error.kind === 'invalid-key' || error.kind === 'forbidden') return block(message, [settingsLink()], true);
    return block(message, [retryButton(() => runSearch(kind, state.submitted))], true);
  }

  function toggleListened(item) {
    const track = toTrack(item);
    if (ctx.progress.isListened(item.id)) {
      ctx.progress.remove(item.id);
      ctx.announce(`${track.title}: da ascoltare`);
    } else {
      ctx.progress.markListened(track);
      ctx.announce(`${track.title}: ascoltato`);
    }
    paint();
    for (const row of panel.querySelectorAll('.row')) {
      if (row.dataset.id === item.id) row.querySelector('[data-action="more"]')?.focus();
    }
  }
  function trackHandlers() {
    const handlers = {
      onPlay: (item) => resultsCtx.playNow(toTrack(item)),
      onAdd: (item) => resultsCtx.addToQueue([toTrack(item)]),
      createPicker: (item, close) => createPlaylistPicker(resultsCtx, toTrack(item), close),
    };
    if (state.tab === 'podcast') {
      handlers.isListened = (item) => ctx.progress.isListened(item.id);
      handlers.onToggleListened = toggleListened;
    }
    return handlers;
  }
  function seriesView() {
    const s = state.series;
    const back = el('button', { class: 'btn btn--ghost', text: '‹ Serie', attrs: { type: 'button' } });
    back.addEventListener('click', () => {
      const playlistId = s.playlist.id;
      state.series = null;
      paint();
      for (const row of panel.querySelectorAll('.row')) {
        if (row.dataset.id === playlistId) row.querySelector('button')?.focus();
      }
    });
    const nodes = [back, el('h2', { class: 'section-title', text: s.playlist.title, attrs: { tabindex: '-1' } })];
    const follow = createFollowButton(ctx, s.playlist);
    nodes.push(playAllButton(s.items, s.playlist.title, resultsCtx, [follow]) ?? el('div', { class: 'button-row' }, [follow]));
    if (s.items.length > 0) {
      nodes.push(renderTrackList(s.items, { ...trackHandlers(), onOpen: undefined }));
    }
    if (s.status === 'loading') nodes.push(s.items.length === 0 ? renderSkeleton() : el('p', { class: 'hint', text: 'Caricamento…' }));
    else if (s.status === 'error') nodes.push(errorView('series', s.error));
    else if (s.items.length === 0) nodes.push(block('Questa serie non ha episodi riproducibili.'));
    else if (s.nextPageToken !== null) {
      const more = el('button', { class: 'btn', text: 'Altri episodi (1 richiesta)', attrs: { type: 'button' } });
      more.addEventListener('click', () => loadSeriesPage(s.nextPageToken));
      nodes.push(more);
    }
    return nodes;
  }

  function resultsView(kind) {
    if (kind === 'series' && state.series) return seriesView();
    const k = state.kinds[kind];
    if (state.submitted === '' || k.query !== state.submitted || k.status === 'idle') return [startView(kind)];
    if (k.status === 'loading') return [el('p', { class: 'hint', text: 'Ricerca in corso…' }), renderSkeleton()];
    if (k.status === 'error') return [errorView(kind, k.error)];
    if (k.items.length === 0) return [block(`Nessun risultato per «${k.query}».`)];
    return [
      playAllButton(k.items, `risultati per ${k.query}`, resultsCtx),
      renderTrackList(k.items, { ...trackHandlers(), onOpen: openSeries, createFollow: (item) => createFollowButton(ctx, item) }),
    ];
  }

  function paint() {
    const kind = activeKind();
    const k = state.kinds[kind];
    const shown = kind === 'series' && state.series ? state.series.items : k.status === 'ok' ? k.items : [];
    const hasResults = shown.length > 0;
    // Un ridisegno (es. episodi appena caricati) non deve far perdere il focus al pulsante "Segui".
    const active = document.activeElement;
    const followKey = active instanceof HTMLElement && panel.contains(active) && active.dataset.focus?.endsWith(':follow') ? active.dataset.focus : null;
    panel.replaceChildren(...resultsView(kind).filter((node) => node !== null));
    if (followKey !== null) panel.querySelector(`[data-focus="${CSS.escape(followKey)}"]`)?.focus();
    panel.setAttribute('aria-busy', String(k.status === 'loading'));
    const reason = linkFallbackReason({ hasKey: getApiKey() !== null, quotaExceeded: service.isQuotaExceeded() });
    if (reason === null) {
      linkSection.remove();
    } else {
      linkIntro.textContent = LINK_INTRO[reason];
      (hasResults ? linkBottom : linkTop).append(linkSection);
    }
    updateHint();
  }

  /* ---------- azioni ---------- */
  function selectKind() {
    const kind = activeKind();
    const k = state.kinds[kind];
    if (state.submitted !== '' && (k.query !== state.submitted || k.status === 'idle')) {
      const cached = service.peekSearch(kind, state.submitted);
      if (cached !== null) state.kinds[kind] = { query: state.submitted, status: 'ok', items: cached.items, error: null };
    }
    const tabId = state.tab === 'music' ? mainTabs.tabButtonId('music') : subTabs.tabButtonId(state.sub);
    panel.setAttribute('aria-labelledby', tabId);
    paint();
  }

  async function runSearch(kind, query) {
    if (kind === 'series') state.series = null;
    const k = { query, status: 'loading', items: [], error: null };
    state.kinds[kind] = k;
    if (activeKind() === kind) refresh();
    ctx.announce('Ricerca in corso');
    try {
      const { page } = await service.search(kind, query);
      k.items = page.items;
      k.status = 'ok';
      ctx.announce(page.items.length === 0 ? 'Nessun risultato' : `${page.items.length} risultati`);
    } catch (error) {
      k.error = error instanceof ApiError ? error : new ApiError('http');
      k.status = 'error';
      ctx.announce(apiErrorMessage(k.error));
    }
    if (state.kinds[kind] === k) refresh();
  }

  async function loadSeriesPage(token) {
    const s = state.series;
    s.status = 'loading';
    refresh();
    try {
      const { page } = await service.playlistPage(s.playlist.id, token);
      if (state.series !== s) return;
      const firstNew = s.items.length;
      s.items = s.items.concat(page.items);
      s.nextPageToken = page.nextPageToken;
      s.status = 'ok';
      refresh();
      ctx.announce(`${page.items.length} episodi caricati`);
      if (token !== null) outlet.querySelectorAll('.results .row')[firstNew]?.querySelector('button')?.focus();
    } catch (error) {
      if (state.series !== s) return;
      s.error = error instanceof ApiError ? error : new ApiError('http');
      s.status = 'error';
      refresh();
    }
  }

  function openSeries(item) {
    state.series = { playlist: item, items: [], nextPageToken: null, status: 'loading', error: null };
    loadSeriesPage(null);
    panel.querySelector('h2')?.focus();
  }

  /* ---------- eventi ---------- */
  input.addEventListener('input', () => {
    state.draft = input.value;
  });
  searchForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const query = input.value.normalize('NFC').trim().replace(/\s+/g, ' ').slice(0, MAX_QUERY_LENGTH);
    if (query === '') {
      ctx.announce('Scrivi cosa vuoi cercare.');
      input.focus();
      return;
    }
    state.submitted = query;
    state.series = null;
    runSearch(activeKind(), query);
  });

  function clearLink() {
    state.linkDraft = '';
    const fresh = newLinkInput();
    linkInput.replaceWith(fresh);
    linkInput = fresh;
  }
  linkForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const parsed = parseVideoLink(linkInput.value);
    if (!parsed.ok) {
      linkError.textContent = LINK_ERRORS[parsed.reason] ?? LINK_ERRORS.default;
      linkInput.setAttribute('aria-invalid', 'true');
      linkInput.focus();
      return;
    }
    linkError.textContent = '';
    linkInput.removeAttribute('aria-invalid');
    const track = { id: parsed.id, title: parsed.id, channel: '' };
    const wantsAdd = event.submitter === addLink;
    const pasted = linkInput.value;
    // Il campo si svuota appena si sceglie cosa fare (anche se il brano era già in coda), prima di toccare la coda:
    // così nessun problema successivo può lasciarlo pieno. Il testo torna solo se "Riproduci" non è partito.
    clearLink();
    logEvent('link', 'campo svuotato');
    event.submitter?.focus();
    const started = wantsAdd ? (ctx.addToQueue([track]), true) : ctx.playNow(track);
    if (!started) {
      linkInput.value = pasted;
      state.linkDraft = pasted;
      return;
    }
    fetchOembedTitle(parsed.id).then((title) => {
      if (title !== null) ctx.updateTrack(parsed.id, { title });
    });
  });

  repaint = paint;
  selectKind();
  // Un episodio che diventa "ascoltato" mentre suona (o da Libreria) si aggiorna anche qui, se la lista è visibile.
  const stopProgress = ctx.progress.subscribe(() => {
    if (state.tab === 'podcast' && !panel.querySelector('.picker') && !panel.contains(document.activeElement)) paint();
  });
  return () => {
    repaint = null;
    stopProgress();
  };
}

export const searchRoute = { name: 'cerca', pattern: /^\/cerca/, title: 'Cerca', mount };
