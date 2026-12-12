import { PLAYLIST_ID_LOCAL_PATTERN } from '../config.js';
import { isValidPlaylistId } from '../followed.js';
import { el, uniqueId } from './dom.js';
import { mountListened } from './listened-view.js';
import { isMatchPlaylist } from '../playlist-match.js';
import { mountPlaylistDetail } from './playlist-detail.js';
import { mountMatchDetail } from './playlist-match-detail.js';
import { mountPodcastDetail } from './podcast-detail.js';
import { LIST_HASH, setListFocus } from './podcast-nav.js';
import { mountPlaylists } from './playlists-view.js';
import { mountQueue } from './queue-view.js';
import { pageHeading } from './router.js';
import { createTabs } from './tabs.js';
const SECTIONS = Object.freeze({ queue: '#/libreria/coda', playlists: '#/libreria/playlist', podcast: LIST_HASH });
// true quando il cambio di segmento lo ha chiesto l'utente dalle schede: il focus resta sulla scheda.
let keepTabFocus = false;
// Impostato da mount e letto una sola volta dal router, che altrimenti sposterebbe il focus sul titolo.
let focusHandled = false;
/**
 * Segmento, playlist e podcast indicati dall'indirizzo: #/libreria/coda, #/libreria/playlist, #/libreria/playlist/<id>,
 * #/libreria/podcast, #/libreria/podcast/<id playlist YouTube>; #/libreria/ascoltati è un alias di #/libreria/podcast.
 */
export function parseLibraryPath(hash) {
  const parts = hash.replace(/^#\/?/, '').split('/');
  if (parts[1] === 'playlist') {
    const id = parts[2];
    return { section: 'playlists', playlistId: id !== undefined && PLAYLIST_ID_LOCAL_PATTERN.test(id) ? id : null, seriesId: null };
  }
  if (parts[1] === 'podcast' || parts[1] === 'ascoltati') {
    const id = parts[1] === 'podcast' ? parts[2] : undefined;
    return { section: 'podcast', playlistId: null, seriesId: isValidPlaylistId(id) ? id : null };
  }
  return { section: 'queue', playlistId: null, seriesId: null };
}
function mount(outlet, ctx) {
  const { section, playlistId, seriesId } = parseLibraryPath(location.hash);
  const panelId = uniqueId('library');
  const tabs = createTabs({
    label: 'Libreria',
    tabs: [
      { id: 'queue', label: 'Coda' },
      { id: 'playlists', label: 'Playlist' },
      { id: 'podcast', label: 'Podcast' },
    ],
    selected: section,
    manual: false,
    panelId,
    onSelect(id) {
      keepTabFocus = true;
      location.hash = SECTIONS[id];
    },
    // Dal dettaglio di un podcast o di una playlist, ritoccare la scheda attiva riporta al suo elenco.
    onReselect(id) {
      if (playlistId === null && seriesId === null) return;
      keepTabFocus = true;
      location.hash = SECTIONS[id];
    },
  });
  const panel = el('div', { class: 'results', attrs: { id: panelId, role: 'tabpanel', 'aria-labelledby': tabs.tabButtonId(section) } });
  outlet.replaceChildren(pageHeading('Libreria'), tabs.element, panel);
  focusHandled = keepTabFocus;
  // Il focus da restituire all'elenco dei podcast vale solo tornando dal dettaglio, non cambiando segmento o schermata.
  if (keepTabFocus || section !== 'podcast') setListFocus(null);
  if (keepTabFocus) document.getElementById(tabs.tabButtonId(section))?.focus();
  keepTabFocus = false;
  if (section === 'queue') return mountQueue(panel, ctx);
  const claimFocus = () => {
    focusHandled = true;
  };
  if (section === 'podcast') {
    // Un podcast non seguito (o un id sconosciuto) mostra l'elenco dei seguiti.
    if (seriesId !== null && ctx.followed.find(seriesId) !== null) return mountPodcastDetail(panel, ctx, seriesId, claimFocus);
    return mountListened(panel, ctx, claimFocus);
  }
  if (playlistId !== null) return isMatchPlaylist(ctx.playlists.find(playlistId)) ? mountMatchDetail(panel, ctx, playlistId, claimFocus) : mountPlaylistDetail(panel, ctx, playlistId);
  return mountPlaylists(panel, ctx);
}
export const libraryRoute = {
  name: 'libreria',
  pattern: /^\/libreria/,
  title: 'Libreria',
  mount,
  keepsFocus() {
    const handled = focusHandled;
    focusHandled = false;
    return handled;
  },
};
