import { SERIES_MAX_EPISODES, UNDO_CLEAR_MS } from '../config.js';
import { createLatest } from '../latest.js';
import * as seriesOps from '../series.js';
import * as service from '../service.js';
import { getApiKey } from '../storage.js';
import { el, formatTime, icon, uniqueId } from './dom.js';
import { FOLLOW_MESSAGES, followErrorMessage, quoted, SERIES_MESSAGES } from './messages.js';
import { createPlaylistPicker } from './playlist-picker.js';
import { isOnPodcastList, LIST_HASH, setListFocus } from './podcast-nav.js';
import { renderSkeleton, renderTrackList } from './track-list.js';
const trackOf = (episode) => ({ id: episode.id, title: episode.title, channel: episode.channel, kind: 'episode' });
const plural = (n, one, many) => (n === 1 ? one : many);
/** "di 9 ore fa", "di ieri", "di adesso" per la frase "Vedi l'elenco di …". */
const listAge = (age) => (age === 'ora' ? 'di adesso' : `di ${age}`);
/**
 * Dettaglio di un podcast seguito (#/libreria/podcast/<id>), in linea nel pannello della Libreria.
 * Gli episodi si scaricano solo all'apertura (se la cache ha più di 6 ore o manca) o con "Aggiorna"; altrimenti nessuna richiesta.
 * Gruppi In corso e Da ascoltare (e Ascoltati a richiesta), "Riproduci tutti" e "Aggiungi tutti in coda" solo su In corso + Da ascoltare.
 * `claimFocus()` dice al router che il focus lo decide questa vista. Restituisce la funzione che toglie gli ascoltatori.
 */
export function mountPodcastDetail(container, ctx, id, claimFocus) {
  const followedItem = ctx.followed.find(id);
  const latest = createLatest();
  const costHintId = uniqueId('series-cost');
  const view = { loading: false, count: 0, series: null, partial: false, error: null, showListened: false };
  let wantFocus = ['fallback'];
  let shown = '';
  let infoNode = null;
  let refreshNode = null;
  /* ---------- aiuti ---------- */
  function focusAfterPaint() {
    const keys = wantFocus;
    wantFocus = [];
    for (const key of keys) {
      const target = container.querySelector(`[data-focus="${CSS.escape(key)}"]`);
      if (target instanceof HTMLElement) {
        target.focus();
        return;
      }
    }
    container.querySelector('[data-focus="fallback"]')?.focus();
  }
  const groupsNow = () => (view.series === null ? { inProgress: [], toListen: [], listened: [] } : seriesOps.groupEpisodes(view.series.episodes, ctx.progress.get()));
  const currentId = () => {
    const queue = ctx.getQueue();
    return queue.items[queue.index]?.id ?? '';
  };
  const ageNow = () => (view.series === null ? '' : seriesOps.formatAge(Date.now() - view.series.fetchedAt));
  function reportSave(result) {
    if (result.saved === false) ctx.toast(FOLLOW_MESSAGES.notSaved, { urgent: true });
  }
  /* ---------- testi che cambiano durante il caricamento ---------- */
  const countSuffix = () => (view.count > 0 ? ` ${view.count}` : '');
  function requestsText() {
    if (view.series === null || view.series.truncated) return `fino a ${seriesOps.requestsFor(Number.NaN)} richieste`;
    const n = seriesOps.requestsFor(view.series.episodes.length);
    return `${n} ${plural(n, 'richiesta', 'richieste')}`;
  }
  const refreshLabel = () => (view.loading ? `Aggiorno…${countSuffix()}` : `Aggiorna (${requestsText()})`);
  function infoText() {
    if (view.loading) return view.series === null ? `Carico gli episodi…${countSuffix()}` : `Aggiorno l'elenco…${countSuffix()}`;
    const parts = [];
    if (followedItem.channel !== '') parts.push(followedItem.channel);
    if (view.series !== null) {
      const groups = groupsNow();
      parts.push(seriesOps.describeCount(view.series.episodes.length, groups.inProgress.length + groups.toListen.length));
      parts.push(`aggiornato ${ageNow()}`);
    }
    return parts.join(' · ');
  }
  function showProgress() {
    if (infoNode !== null) infoNode.textContent = infoText();
    if (refreshNode !== null) refreshNode.textContent = refreshLabel();
  }
  /* ---------- caricamento ---------- */
  function start(force) {
    const token = latest.next();
    const hadSeries = view.series !== null;
    view.loading = true;
    view.count = 0;
    view.error = null;
    if (!hadSeries) ctx.announce('Carico gli episodi');
    paint(true);
    service
      .loadSeries(id, {
        force,
        onProgress: (count) => {
          if (!latest.isCurrent(token)) return;
          view.count = count;
          showProgress();
        },
      })
      .then((result) => {
        // Serie rimossa o di nuovo disponibile: si ricorda anche se nel frattempo l'utente è uscito.
        if (result.ok) ctx.followed.setGone(id, false);
        else if (result.error.kind === 'not-found') ctx.followed.setGone(id, true);
        if (!latest.isCurrent(token)) return;
        view.loading = false;
        view.error = result.ok ? null : result.error;
        if (result.series !== null) {
          view.series = result.series;
          view.partial = result.ok ? false : result.partial;
        }
        paint(true);
        if (result.ok) {
          const groups = groupsNow();
          const left = groups.inProgress.length + groups.toListen.length;
          const summary = result.series.episodes.length === 0 ? 'Nessun episodio' : `${left} da ascoltare`;
          ctx.announce(hadSeries || force ? `Elenco aggiornato, ${summary}` : summary);
        }
      });
  }
  /* ---------- azioni ---------- */
  function unfollowHere() {
    const list = ctx.followed.list();
    const index = list.findIndex((item) => item.id === id);
    const neighbour = list[index + 1] ?? list[index - 1];
    const result = ctx.followed.unfollow(id);
    if (!result.ok) {
      ctx.toast(followErrorMessage(result.reason), { urgent: true });
      return;
    }
    reportSave(result);
    setListFocus(neighbour ? `${neighbour.id}:open` : 'cta');
    location.replace(LIST_HASH);
    ctx.toast(FOLLOW_MESSAGES.unfollowed(followedItem.title), {
      durationMs: UNDO_CLEAR_MS,
      action: {
        label: 'Annulla',
        onAction() {
          if (isOnPodcastList()) setListFocus(`${id}:open`);
          const restored = result.undo();
          if (!restored.ok) {
            setListFocus(null);
            ctx.toast(followErrorMessage(restored.reason), { urgent: true });
          }
        },
      },
    });
  }
  function toggleListened(episode, list) {
    const index = list.indexOf(episode);
    const neighbour = list[index + 1] ?? list[index - 1];
    wantFocus = [`${episode.id}:more`, ...(neighbour ? [`${neighbour.id}:more`] : []), 'fallback'];
    if (ctx.progress.isListened(episode.id)) {
      ctx.progress.remove(episode.id);
      ctx.announce(`${quoted(episode.title)}: da ascoltare`);
    } else {
      ctx.progress.markListened(trackOf(episode));
      ctx.announce(`${quoted(episode.title)}: ascoltato`);
    }
  }
  /* ---------- pezzi di interfaccia ---------- */
  function episodeList(list) {
    const now = currentId();
    return renderTrackList(list, {
      onPlay: (item) => ctx.playNow(trackOf(item)),
      onAdd: (item) => ctx.addToQueue([trackOf(item)]),
      createPicker: (item, close) => createPlaylistPicker(ctx, trackOf(item), close),
      isListened: (item) => ctx.progress.isListened(item.id),
      onToggleListened: (item) => toggleListened(item, list),
      isCurrent: (item) => item.id === now,
      playLabel: (item, context) => {
        const seconds = ctx.progress.resumeAt(item.id);
        return seconds > 0 ? `Riprendi ${quoted(item.title)} da ${formatTime(seconds)}` : `Riproduci ${context}`;
      },
      extraMeta(item) {
        const nodes = [];
        const entry = ctx.progress.entry(item.id);
        if (ctx.progress.resumeAt(item.id) > 0 && entry !== null) {
          nodes.push(el('span', { class: 'row__meta', text: `In corso · ${formatTime(entry.position)}${entry.duration > 0 ? ` di ${formatTime(entry.duration)}` : ''}` }));
          if (entry.duration > 0) {
            const bar = el('i');
            bar.style.width = `${Math.min(100, Math.round((entry.position / entry.duration) * 100))}%`;
            nodes.push(el('span', { class: 'row__progress', attrs: { 'aria-hidden': 'true' } }, [bar]));
          }
        }
        const published = seriesOps.formatPublished(item.publishedAt);
        if (published !== '') nodes.push(el('time', { class: 'row__meta', text: published, attrs: { datetime: seriesOps.isoDate(item.publishedAt) } }));
        return nodes;
      },
    });
  }
  const group = (title, children) =>
    el('section', { class: 'group', attrs: { 'aria-label': title } }, [el('h2', { class: 'group__title', text: title }), ...children]);
  function block(text, children = [], urgent = false) {
    return el('div', { class: 'block', attrs: urgent ? { role: 'alert' } : {} }, [el('p', { text }), ...children]);
  }
  const help = (text) => el('p', { class: 'hint', text });
  const settingsLink = (primary) => el('a', { class: primary ? 'btn btn--primary' : 'btn', text: 'Vai a Impostazioni', attrs: { href: '#/impostazioni' } });
  function retryButton(primary) {
    const button = el('button', { class: primary ? 'btn btn--primary' : 'btn btn--ghost', text: 'Riprova', attrs: { type: 'button', 'data-focus': 'retry' } });
    button.addEventListener('click', () => {
      wantFocus = ['retry', 'fallback'];
      start(true);
    });
    return button;
  }
  function banner(text, extra = null) {
    const children = [el('p', { text })];
    if (extra !== null) children.push(el('div', { class: 'button-row' }, [extra]));
    return el('div', { class: 'banner', attrs: { role: 'status' } }, children);
  }
  function unfollowButton() {
    const button = el('button', { class: 'btn btn--danger', text: 'Non seguire più', attrs: { type: 'button', 'aria-label': `Non seguire più ${quoted(followedItem.title)}`, 'data-focus': 'unfollow' } });
    button.addEventListener('click', unfollowHere);
    return button;
  }
  /** Avvisi e blocchi di stato. `manageInside` = il pulsante "Non seguire più" sta già nel blocco (serie rimossa o vuota). */
  function notice() {
    const error = view.error;
    const hasList = view.series !== null;
    const age = ageNow();
    const seeList = hasList ? ` Vedi l'elenco ${listAge(age)}.` : '';
    if (error === null) {
      if (hasList && view.series.episodes.length === 0) return { nodes: [block(SERIES_MESSAGES.empty, [unfollowButton()])], manageInside: true };
      return { nodes: [], manageInside: false };
    }
    switch (error.kind) {
      case 'no-key':
        return {
          nodes: [hasList ? banner(`${SERIES_MESSAGES.noKeyRefresh}${seeList}`) : block(SERIES_MESSAGES.noKeyBlock, [help(SERIES_MESSAGES.noKeyHelp), settingsLink(true)])],
          manageInside: false,
        };
      case 'quota':
        return { nodes: [hasList ? banner(`${SERIES_MESSAGES.quotaBlock}${seeList}`) : block(SERIES_MESSAGES.quotaBlock)], manageInside: false };
      case 'invalid-key':
      case 'forbidden':
        return {
          nodes: [hasList ? banner('La chiave non è valida o non è abilitata per questo sito.', settingsLink(false)) : block('La chiave non è valida o non è abilitata per questo sito.', [settingsLink(true)], true)],
          manageInside: false,
        };
      case 'not-found':
        return { nodes: [block(SERIES_MESSAGES.gone, [help(SERIES_MESSAGES.goneHelp), unfollowButton()], true)], manageInside: true };
      default: {
        const offline = navigator.onLine === false;
        if (!hasList) return { nodes: [block(offline ? SERIES_MESSAGES.offlineBlock : SERIES_MESSAGES.networkBlock, [help(SERIES_MESSAGES.networkHelp), retryButton(true)], true)], manageInside: false };
        if (view.partial) return { nodes: [banner(SERIES_MESSAGES.incomplete, retryButton(false))], manageInside: false };
        return {
          nodes: [banner(`${offline ? SERIES_MESSAGES.offlineBlock : 'Non riesco ad aggiornare.'} ${offline ? `Vedi l'elenco ${listAge(age)}.` : `Questo è l'elenco ${listAge(age)}.`}`, retryButton(false))],
          manageInside: false,
        };
      }
    }
  }
  function actionsRow(playable) {
    const n = playable.length;
    const tracks = playable.map(trackOf);
    const title = quoted(followedItem.title);
    const what = n === 1 ? "l'episodio" : `i ${n} episodi`;
    const playAll = el('button', {
      class: 'btn btn--primary',
      attrs: { type: 'button', 'aria-label': `Riproduci tutti ${what} di ${title}`, 'aria-disabled': n === 0 ? 'true' : null, 'data-focus': 'play-all' },
    }, [icon('play', true), el('span', { text: 'Riproduci tutti' })]);
    playAll.addEventListener('click', () => {
      if (n > 0) ctx.playAll(tracks);
    });
    const addAll = el('button', {
      class: 'btn',
      attrs: { type: 'button', 'aria-label': `Aggiungi tutti ${what} di ${title} in coda`, 'aria-disabled': n === 0 ? 'true' : null, 'data-focus': 'add-all' },
    }, [icon('list-plus'), el('span', { text: 'Aggiungi tutti in coda' })]);
    addAll.addEventListener('click', () => {
      if (n > 0) ctx.addToQueue(tracks);
    });
    const noKey = getApiKey() === null;
    const exhausted = service.isQuotaExceeded();
    const blocked = view.loading || noKey || exhausted;
    refreshNode = el('button', {
      class: 'btn',
      text: refreshLabel(),
      attrs: { type: 'button', 'aria-disabled': blocked ? 'true' : null, 'aria-describedby': costHintId, 'data-focus': 'refresh' },
    });
    refreshNode.addEventListener('click', () => {
      if (blocked) return;
      wantFocus = ['refresh'];
      start(true);
    });
    let costText = SERIES_MESSAGES.costHint;
    if (noKey) costText = SERIES_MESSAGES.refreshNoKey;
    else if (exhausted) costText = SERIES_MESSAGES.refreshQuota;
    return [el('div', { class: 'button-row' }, [playAll, addAll, refreshNode]), el('p', { class: 'hint', text: costText, attrs: { id: costHintId } })];
  }
  function toggleButton(listenedCount) {
    const on = view.showListened;
    const button = el('button', { class: 'btn', attrs: { type: 'button', 'aria-pressed': String(on), 'data-focus': 'toggle' } }, [
      ...(on ? [icon('check')] : []),
      el('span', { text: 'Mostra anche ascoltati' }),
    ]);
    button.addEventListener('click', () => {
      wantFocus = ['toggle'];
      view.showListened = !view.showListened;
      ctx.announce(view.showListened ? `Ascoltati mostrati, ${listenedCount} ${plural(listenedCount, 'episodio', 'episodi')}` : 'Ascoltati nascosti');
      paint(true);
    });
    return el('div', { class: 'button-row' }, [button]);
  }
  /* ---------- disegno ---------- */
  function paint(force) {
    if (!force && container.querySelector('.row__menu')) return;
    const groups = groupsNow();
    const playable = [...groups.inProgress, ...groups.toListen];
    const signature = JSON.stringify([
      view.loading,
      view.error?.kind ?? null,
      view.partial,
      view.showListened,
      view.series?.fetchedAt ?? null,
      groups.inProgress.map((e) => e.id),
      groups.toListen.length,
      groups.toListen[0]?.id ?? null,
      groups.listened.length,
      currentId(),
    ]);
    if (!force && signature === shown) return;
    shown = signature;
    const active = document.activeElement;
    if (wantFocus.length === 0 && active instanceof HTMLElement && container.contains(active) && active.dataset.focus) wantFocus = [active.dataset.focus];
    infoNode = el('p', { class: 'hint', text: infoText() });
    const title = el('h2', { class: 'detail-title', text: followedItem.title, attrs: { tabindex: '-1', 'data-focus': 'fallback' } });
    const back = el('a', { class: 'btn btn--ghost back', attrs: { href: LIST_HASH } }, [el('span', { text: '‹', attrs: { 'aria-hidden': 'true' } }), el('span', { text: ' Podcast' })]);
    const head = [back, title, infoNode];
    refreshNode = null;
    const hasList = view.series !== null;
    if (hasList && view.series.truncated) head.push(el('p', { class: 'hint', text: SERIES_MESSAGES.truncated(SERIES_MAX_EPISODES) }));
    if (hasList) head.push(...actionsRow(playable));
    const status = notice();
    const nodes = [el('div', { class: 'detail-head' }, head), ...status.nodes];
    if (view.loading && !hasList) {
      nodes.push(renderSkeleton());
    } else if (hasList && view.series.episodes.length > 0) {
      const toggle = groups.listened.length > 0 ? toggleButton(groups.listened.length) : null;
      if (groups.inProgress.length > 0) nodes.push(group(`In corso (${groups.inProgress.length})`, [episodeList(groups.inProgress)]));
      if (groups.toListen.length > 0) {
        nodes.push(group(`Da ascoltare (${groups.toListen.length})`, [episodeList(groups.toListen)]));
        if (toggle !== null) nodes.push(toggle);
      } else if (groups.inProgress.length === 0) {
        nodes.push(group('Da ascoltare (0)', [block(SERIES_MESSAGES.allListened, toggle === null ? [] : [toggle])]));
      } else if (toggle !== null) {
        nodes.push(toggle);
      }
      if (view.showListened && groups.listened.length > 0) nodes.push(group(`Ascoltati (${groups.listened.length})`, [episodeList(groups.listened)]));
    }
    if (!status.manageInside) nodes.push(group('Gestisci', [el('div', { class: 'panel' }, [el('div', { class: 'button-row' }, [unfollowButton()])])]));
    container.replaceChildren(...nodes);
    focusAfterPaint();
  }
  /* ---------- avvio ---------- */
  // Tornando all'elenco (pulsante, Indietro di Android) il focus va sulla riga di questo podcast.
  setListFocus(`${id}:open`);
  claimFocus();
  const cached = service.peekSeries(id);
  if (cached !== null) {
    view.series = cached;
    paint(true);
  }
  if (cached === null || !cached.fresh) start(false);
  const stopProgress = ctx.progress.subscribe(() => paint(false));
  const stopQueue = ctx.subscribe(() => paint(false));
  return () => {
    latest.cancel();
    stopProgress();
    stopQueue();
    if (!isOnPodcastList()) setListFocus(null);
  };
}
