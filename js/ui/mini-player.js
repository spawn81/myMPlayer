import { thumbnailUrl } from '../url.js';
import { formatTime } from './dom.js';

const NO_TRACK_TITLE = 'Nessun brano';
const PLAY_ICON = '#i-play';
const PAUSE_ICON = '#i-pause';

function byId(id) {
  return document.getElementById(id);
}

/**
 * Mini-player (markup statico in index.html). controls: { togglePlay, next, previous, seek }.
 * render({ item, playing, ready, hasNext }) aggiorna testi e pulsanti;
 * setProgress(secondi, durata) aggiorna la barra.
 */
export function createMiniPlayer(controls) {
  const info = byId('mini-info');
  const cover = byId('mini-cover');
  const title = byId('mini-title');
  const channel = byId('mini-channel');
  const prev = byId('mini-prev');
  const play = byId('mini-play');
  const playIcon = byId('mini-play-icon');
  const next = byId('mini-next');
  const seek = byId('mini-seek');
  const elapsed = byId('mini-elapsed');
  const total = byId('mini-total');
  let dragging = false;
  let shownCover = null;

  prev.addEventListener('click', controls.previous);
  play.addEventListener('click', controls.togglePlay);
  next.addEventListener('click', controls.next);
  seek.addEventListener('input', () => {
    dragging = true;
    elapsed.textContent = formatTime(Number(seek.value));
  });
  seek.addEventListener('change', () => {
    dragging = false;
    controls.seek(Number(seek.value));
  });

  function setCover(id) {
    if (shownCover === id) return;
    shownCover = id;
    const url = id ? thumbnailUrl(id) : null;
    if (url) {
      cover.src = url;
      cover.hidden = false;
    } else {
      cover.removeAttribute('src');
      cover.hidden = true;
    }
  }

  function setProgress(seconds, duration) {
    if (dragging) return;
    const known = duration > 0;
    seek.disabled = !known;
    seek.max = known ? String(Math.floor(duration)) : '0';
    seek.value = known ? String(Math.floor(seconds)) : '0';
    elapsed.textContent = known ? formatTime(seconds) : '—:—';
    total.textContent = known ? formatTime(duration) : '—:—';
    seek.setAttribute('aria-valuetext', known ? `${formatTime(seconds)} di ${formatTime(duration)}` : 'Posizione non disponibile');
  }

  function render({ item, playing, ready, hasNext }) {
    const name = item ? item.title : NO_TRACK_TITLE;
    title.textContent = name;
    channel.textContent = item ? item.channel : '';
    info.setAttribute('aria-label', item ? `Apri la coda. In riproduzione: ${name}` : 'Apri la coda. Nessun brano in riproduzione.');
    setCover(item ? item.id : null);

    prev.disabled = !item;
    next.disabled = !item || !hasNext;
    play.disabled = !ready || !item;
    play.setAttribute('aria-busy', String(!ready));
    play.setAttribute('aria-label', playing ? 'Pausa' : 'Riproduci');
    playIcon.setAttribute('href', playing ? PAUSE_ICON : PLAY_ICON);
    if (!item) setProgress(0, 0);
  }

  return { render, setProgress };
}
