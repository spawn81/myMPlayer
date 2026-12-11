import { EXPORT_URL_REVOKE_MS } from '../config.js';
import { el } from './dom.js';
/**
 * Scarica un testo come file con Blob e <a download>. Restituisce true se il
 * download è stato avviato (non si può sapere se l'utente lo ha poi salvato).
 */
export function downloadText(filename, text, type = 'application/json') {
  let url = null;
  try {
    url = URL.createObjectURL(new Blob([text], { type }));
    const link = el('a', { attrs: { href: url, download: filename, hidden: true, rel: 'noopener' } });
    document.body.append(link);
    link.click();
    link.remove();
  } catch {
    if (url !== null) URL.revokeObjectURL(url);
    return false;
  }
  setTimeout(() => URL.revokeObjectURL(url), EXPORT_URL_REVOKE_MS);
  return true;
}
