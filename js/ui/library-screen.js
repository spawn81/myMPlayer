import { PLAYLIST_ID_LOCAL_PATTERN } from '../config.js';
import { el, uniqueId } from './dom.js';
import { mountListened } from './listened-view.js';
import { mountPlaylistDetail } from './playlist-detail.js';
import { mountPlaylists } from './playlists-view.js';
import { mountQueue } from './queue-view.js';
import { pageHeading } from './router.js';
import { createTabs } from './tabs.js';
const SECTIONS = Object.freeze({ queue: '#/libreria/coda', playlists: '#/libreria/playlist', listened: '#/libreria/ascoltati' });
// true quando il cambio di segmento lo ha chiesto l'utente dalle schede: il focus resta sulla scheda.
let keepTabFocus = false;
// Impostato da mount e letto una sola volta dal router, che altrimenti sposterebbe il focus sul titolo.
let focusHandled = false;
/** Segmento e playlist indicati dall'indirizzo: #/libreria/coda, #/libreria/playlist, #/libreria/playlist/<id>, #/libreria/ascoltati. */
export function parseLibraryPath(hash) {
  const parts = hash.replace(/^#\/?/, '').split('/');
  if (parts[1] === 'playlist') {
    const id = parts[2];
    return { section: 'playlists', playlistId: id !== undefined && PLAYLIST_ID_LOCAL_PATTERN.test(id) ? id : null };
  }
  if (parts[1] === 'ascoltati') return { section: 'listened', playlistId: null };
  return { section: 'queue', playlistId: null };
}
function mount(outlet, ctx) {
  const { section, playlistId } = parseLibraryPath(location.hash);
  const panelId = uniqueId('library');
  const tabs = createTabs({
    label: 'Libreria',
    tabs: [
      { id: 'queue', label: 'Coda' },
      { id: 'playlists', label: 'Playlist' },
      { id: 'listened', label: 'Ascoltati' },
    ],
    selected: section,
    manual: false,
    panelId,
    onSelect(id) {
      keepTabFocus = true;
      location.hash = SECTIONS[id];
    },
  });
  const panel = el('div', { class: 'results', attrs: { id: panelId, role: 'tabpanel', 'aria-labelledby': tabs.tabButtonId(section) } });
  outlet.replaceChildren(pageHeading('Libreria'), tabs.element, panel);
  focusHandled = keepTabFocus;
  if (keepTabFocus) document.getElementById(tabs.tabButtonId(section))?.focus();
  keepTabFocus = false;
  if (section === 'queue') return mountQueue(panel, ctx);
  if (section === 'listened') return mountListened(panel, ctx);
  if (playlistId !== null) return mountPlaylistDetail(panel, ctx, playlistId);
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
