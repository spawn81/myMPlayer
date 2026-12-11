import { SEEK_BACK_SECONDS, SEEK_FORWARD_SECONDS } from '../config.js';
import { formatRate } from '../progress.js';
import { thumbnailUrl } from '../url.js';
import { formatTime } from './dom.js';

const NO_TRACK_TITLE = 'Nessun brano';
const PLAY_ICON = '#i-play';
const PAUSE_ICON = '#i-pause';

function byId(id) {
  return document.getElementById(id);
}

/**
 * Mini-player (markup statico in index.html). controls: { togglePlay, next, previous, seek, skip(secondi), cycleRate }.
 * render({ item, playing, ready, hasNext, episode }) aggiorna testi e pulsanti; per un episodio compare
 * la riga con -15 s, +30 s e velocità;
 * setProgress(secondi, durata) aggiorna la barra; setRate(velocità) mostra la velocità reale del player.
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
  const root = document.querySelector('.mini');
  const extra = byId('mini-podcast');
  const back = byId('mini-back');
  const forward = byId('mini-forward');
  const rateButton = byId('mini-rate');
  let dragging = false;
  let shownCover = null;

  prev.addEventListener('click', controls.previous);
  play.addEventListener('click', controls.togglePlay);
  next.addEventListener('click', controls.next);
  back.textContent = `−${SEEK_BACK_SECONDS} s`;
  back.setAttribute('aria-label', `Indietro di ${SEEK_BACK_SECONDS} secondi`);
  forward.textContent = `+${SEEK_FORWARD_SECONDS} s`;
  forward.setAttribute('aria-label', `Avanti di ${SEEK_FORWARD_SECONDS} secondi`);
  back.addEventListener('click', () => controls.skip(-SEEK_BACK_SECONDS));
  forward.addEventListener('click', () => controls.skip(SEEK_FORWARD_SECONDS));
  rateButton.addEventListener('click', controls.cycleRate);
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

  function setRate(rate) {
    const text = formatRate(rate);
    rateButton.textContent = text;
    rateButton.setAttribute('aria-label', `Velocità ${text}. Tocca per cambiare.`);
  }
  function render({ item, playing, ready, hasNext, episode = false }) {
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
    // Riga podcast (-15 s, +30 s, velocità): solo per un episodio, attiva quando il player è pronto.
    const podcast = Boolean(item) && episode;
    root.classList.toggle('mini--podcast', podcast);
    extra.hidden = !podcast;
    for (const button of [back, forward, rateButton]) button.disabled = !podcast || !ready;
    if (!item) setProgress(0, 0);
  }

  return { render, setProgress, setRate };
}
