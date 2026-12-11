import { el } from './dom.js';

const BASE_TITLE = 'myMPlayer';

/**
 * Router a hash. routes: [{ name, pattern, title, mount(outlet, ctx) -> cleanup|undefined }].
 * Una rotta sconosciuta mostra la prima. A ogni cambio schermata: focus sul
 * titolo, document.title aggiornato e area scorrevole riportata in cima.
 * Una rotta può avere `keepsFocus()`: se restituisce true ha già gestito il focus (es. cambio di scheda).
 */
export function createRouter({ outlet, navLinks, routes, ctx }) {
  let cleanup = null;
  let first = true;

  function resolve() {
    const path = location.hash.replace(/^#/, '');
    return routes.find((route) => route.pattern.test(path)) ?? routes[0];
  }

  function show() {
    const route = resolve();
    if (cleanup) cleanup();
    cleanup = null;
    outlet.replaceChildren();
    outlet.scrollTop = 0;
    cleanup = route.mount(outlet, ctx) ?? null;
    document.title = `${route.title} · ${BASE_TITLE}`;
    for (const link of navLinks) {
      if (link.dataset.route === route.name) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    const handled = route.keepsFocus?.() === true;
    if (!first && !handled) outlet.querySelector('h1')?.focus();
    first = false;
  }

  window.addEventListener('hashchange', show);
  return { start: show };
}

export function pageHeading(text) {
  return el('h1', { class: 'screen__title', text, attrs: { tabindex: '-1' } });
}
