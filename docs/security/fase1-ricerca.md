# Revisione di sicurezza: fase 1 (player, ricerca, link, impostazioni)

## Esito: APPROVATO CON RISERVE

Nessun finding Critico o Alto. Le riserve sono hardening (Bassa/Info) e tre verifiche da fare nel browser.

Scope esaminato: `index.html`, `manifest.webmanifest`, `js/*.js`, `js/ui/*.js`, `README.md`, `package.json`, `css/*` (solo ricerca di `url(`, `@import`, `font-face`), `.kiro/steering/*.md` (regole già in contesto).
Non verificato:
- Il comportamento reale nel browser: violazioni CSP in console con `iframe_api` e iframe attivi, risposta CORS di `https://www.youtube.com/oembed`, esito di `yt.getIframe()` subito dopo `new YT.Player`. Non avvio server né browser (regola `stack-web`). Vedi S-07.
- Impostazioni nella Google Cloud Console (restrizioni della chiave): non accessibili. Vedi S-01.
- Altri repository GitHub Pages dello stesso account: non visibili. Vedi S-01.
- `tests/*.test.js` letti solo come riferimento; non eseguiti (nessun comando di test in questo ruolo).

Comandi eseguiti (solo lettura): `git ls-files`, `git log --oneline`, `find` sui file, `grep -rnE` per sink DOM (`innerHTML`, `outerHTML`, `insertAdjacent`, `document.write`, `eval`, `new Function`, `srcdoc`, `.style`), `console.`, `AIza`/`key=`, `localStorage`, `url(`/`@import`. Nessun risultato per sink, `console.*` o chiavi hardcoded. `rg` non è installato, uso `grep`. Nessun `npm audit`: `package.json` non ha dipendenze né lockfile.

## Sintesi dei punti richiesti

| Area | Esito |
|---|---|
| Chiave API: solo `localStorage` | Conforme. Unico accesso in `js/storage.js:60-75`, validata con `API_KEY_PATTERN` sia in scrittura sia in lettura. Nessuna chiave nel codice, nei test, nel README. |
| Chiave in log/errori/UI | Conforme. Nessun `console.*`. `ApiError` porta solo `kind` e `status` (`js/api.js:22-30`), mai l'URL; `fetch` fallito è convertito in `ApiError('network')` (`api.js:52-53`). Nella UI compaiono solo le ultime 4 cifre (`settings-screen.js:71`). Input `type=password`, `autocomplete=off`. |
| Chiave in URL | Sì, come query `key=` verso `googleapis.com` (`api.js:71`). Non esce verso terzi (nessun redirect, `Referer` solo origin). Vedi S-05. |
| CSP in `<meta>` | Copre `iframe_api`, iframe, copertine, Data API, oEmbed, manifest, icone. Poco larga ma migliorabile. Vedi S-02, S-03, S-07. |
| Fetch Data API / oEmbed | Parametri passati con `URL.searchParams` (niente concatenazione), `credentials: 'omit'`, timeout con `AbortController`, `response.ok` controllato, body validato. oEmbed non usa la chiave, ID validato prima di costruire l'URL (`api.js:156-168`). |
| Validazione link | `new URL()` + `https:` + allowlist su `hostname` + ID con `^[\w-]{11}$` (`url.js:36-57`). All'iframe arriva solo l'ID, mai l'URL. Conforme. |
| `innerHTML` / sink DOM | Nessun sink. Tutto il testo esterno entra con `textContent` (`ui/dom.js:12`) o `setAttribute` su attributi non eseguibili (`aria-label`, `data-id`). `img.src` costruito da ID validato o da `safeThumbnailUrl` (host `i.ytimg.com`, `https`). `href` solo costanti o `#/...`. |
| Dati da `localStorage` e cache | Quota: validata campo per campo (`quota.js:25-37`). Cache: forma e contenuto controllati da `sanitizeEntries` + `isValidPage` (`cache.js:30-37`, `api.js:79-98`). Ricadono su default se non validi. Vedi S-06. |
| Iframe | `title` impostato (`youtube-player.js:87`). Nessun `referrerpolicy` né `allow` controllati da noi. Vedi S-04. |
| Manifest | `start_url` e `scope` relativi (`./`), icone locali, nessun dato sensibile, `manifest-src 'self'` coerente. Nessun finding. |

## Finding

### S-01 · [BASSA] Origine `*.github.io` condivisa: la chiave è leggibile da altre pagine dello stesso account  (CWE-668 / OWASP A05)
- Dove: `js/storage.js:60-63`, `README.md` (sezione "Creare la chiave API", restrizione referrer `https://TUO-UTENTE.github.io/*`).
- Problema: su GitHub Pages "project site" tutti i repo di `utente.github.io` condividono lo stesso origin, quindi lo stesso `localStorage`. Un JS in un altro repo Pages dello stesso utente può leggere `myMPlayer.apiKey`. La restrizione referrer `https://utente.github.io/*` non distingue i repo: il `Referer` inviato con `strict-origin-when-cross-origin` contiene solo l'origin.
- Scenario di attacco: improbabile per uso personale. Se in un altro repo dello stesso account finisce una pagina con JS di terzi compromesso o un XSS, la chiave viene letta. Impatto: consumo della quota (10.000 unità/giorno), nessun costo diretto se la quota non viene alzata.
- Fix consigliata: (a) pubblicare solo repo fidati sotto lo stesso account, oppure usare un dominio personalizzato per questo sito; (b) in Cloud Console limitare la chiave alla sola YouTube Data API v3 (già nel README) e non attivare la fatturazione; (c) aggiungere al README una riga che spiega il limite.
- Stato: da verificare (esistenza di altri repo Pages dell'account).
- Impatto UX della fix: nessuno.

### S-02 · [BASSA] CSP: `script-src` e `img-src` più larghi del necessario  (CWE-1021 / OWASP A05)
- Dove: `index.html:5`.
- Problema: `script-src 'self' https://www.youtube.com` consente qualsiasi script servito da `www.youtube.com`, non solo `iframe_api` e il widget. `img-src ... data:` non serve: non c'è alcun `data:` URI in HTML, CSS o JS.
- Scenario di attacco: teorico. Serve un'iniezione di `<script>` già presente (non esiste alcun sink, vedi sopra) e un endpoint JSONP su `youtube.com`. Difesa in profondità.
- Fix consigliata:
  - togliere `data:` da `img-src`;
  - restringere con path: `script-src 'self' https://www.youtube.com/iframe_api https://www.youtube.com/s/player/`. I path nelle source list CSP valgono solo senza redirect: se `iframe_api` reindirizza, il path non viene controllato sul secondo salto, ma per il widget (`/s/player/...`) vale il path indicato. Applicare solo dopo la prova nel browser (S-07); in caso di rottura restare sull'host intero.
  - lasciare `frame-src https://www.youtube.com`, `img-src https://i.ytimg.com`, `connect-src https://www.googleapis.com https://www.youtube.com`: sono il minimo per l'app (il secondo host di `connect-src` serve solo a oEmbed).
- Stato: confermato (assenza di `data:` nel codice); la restrizione di path è da provare.
- Impatto UX della fix: nessuno se la prova passa.

### S-03 · [INFO] Clickjacking non mitigabile con la CSP in `<meta>`  (CWE-1021)
- Dove: `index.html:5`.
- Problema: `frame-ancestors` è ignorato in `<meta>` e GitHub Pages non permette header personalizzati. La pagina può essere incorniciata da un sito terzo.
- Scenario di attacco: basso. Le uniche azioni distruttive sono "Rimuovi chiave" e "Svuota cache"; nessun dato di terzi.
- Fix consigliata: accettare il rischio e annotarlo (es. `docs/decisions/`), oppure aggiungere uno script di frame-busting (`if (top !== self)`) solo se l'utente lo vuole: mitigazione debole, non necessaria qui.
- Stato: confermato.
- Impatto UX della fix: nessuno.

### S-04 · [BASSA] Iframe YouTube creato dall'API: `referrerpolicy` e `allow` non controllati  (CWE-1021 / regola `stack-web`)
- Dove: `js/youtube-player.js:73-87`.
- Problema: `YT.Player` crea l'iframe da solo; il codice imposta solo `title` dopo la creazione. `referrerpolicy` e `allow` restano quelli decisi dall'API (`allow` elenca più funzioni del necessario, p.es. `clipboard-write`, `gyroscope`). La regola di progetto chiede `title`, `referrerpolicy` e permessi minimi. Il `Referer` con origin oggi è necessario (errore 153 senza di esso), ed è garantito dal `<meta name="referrer">` a `index.html:6`.
- Scenario di attacco: nessuno concreto; YouTube è già un terzo fidato per questo uso. È una difformità dalla regola di progetto.
- Fix consigliata: creare l'iframe a mano e passarlo a `YT.Player`:
  ```js
  const frame = document.createElement('iframe');
  frame.title = IFRAME_TITLE;
  frame.referrerPolicy = 'strict-origin-when-cross-origin';
  frame.allow = 'autoplay; encrypted-media; picture-in-picture';
  frame.src = `https://www.youtube.com/embed/?enablejsapi=1&playsinline=1&rel=0&fs=0&origin=${encodeURIComponent(location.origin)}`;
  container.replaceChildren(frame);
  new window.YT.Player(frame, { events: { ... } });
  ```
  Provare che `loadPlaylist` e l'autoplay continuino a funzionare. In alternativa documentare la deroga in `docs/decisions/`.
- Stato: confermato.
- Impatto UX della fix: nessuno se l'autoplay su telefono resta consentito; da provare.

### S-05 · [INFO] La chiave viaggia in query string  (CWE-598)
- Dove: `js/api.js:71`.
- Problema: `key=...` è nell'URL delle richieste a `googleapis.com`. Resta visibile negli strumenti di rete del browser, nelle voci `PerformanceResourceTiming` e in eventuali estensioni. Non finisce in log dell'app, errori o `Referer`.
- Scenario di attacco: richiede accesso al dispositivo o a un'estensione con permessi sulla rete. Il valore è lo stesso già leggibile in `localStorage`.
- Fix consigliata: opzionale. La Data API accetta l'header `x-goog-api-key`; costa un preflight CORS per richiesta e va provato prima. Con le restrizioni di S-01 il vantaggio è piccolo; si può lasciare com'è.
- Stato: confermato.
- Impatto UX della fix: nessuno (una richiesta OPTIONS in più).

### S-06 · [INFO] Validazione della cache non copre lunghezze né la chiave `__proto__`  (CWE-1321, CWE-20)
- Dove: `js/cache.js:30-37` (`result[key] = value`), `js/api.js:79-98` (`isValidItem`, `isValidPage`).
- Problema: (1) se `localStorage` contiene una chiave `__proto__`, `result['__proto__'] = value` imposta il prototipo dell'oggetto locale. Non inquina `Object.prototype` e le chiavi di ricerca contengono sempre `|`, quindi non c'è effetto pratico. (2) `title`/`channel` e `nextPageToken` letti dalla cache non hanno limite di lunghezza (`MAX_TITLE_LENGTH` vale solo in parsing). Il rendering usa `textContent`, quindi nessun XSS; il massimo è una UI pesante.
- Scenario di attacco: richiede già scrittura su `localStorage` dello stesso origin (vedi S-01). Nessun impatto oltre a quello.
- Fix consigliata: in `sanitizeEntries` usare `Object.create(null)` oppure saltare le chiavi senza `|`; in `isValidItem` aggiungere `title.length <= MAX_TITLE_LENGTH` e limite su `nextPageToken`; aggiungere un test con JSON `{"__proto__": {...}}`.
- Stato: confermato.
- Impatto UX della fix: nessuno.

### S-07 · [DA VERIFICARE] Compatibilità CSP con `iframe_api`, iframe e oEmbed
- Dove: `index.html:5`, `js/youtube-player.js`, `js/api.js:156-168`.
- Verifiche da fare nel browser (non eseguibili qui):
  1. Console senza messaggi "Refused to ..." durante il caricamento di `iframe_api`, la creazione dell'iframe e la riproduzione. Se `YT.Player` o lo script del widget scrivessero stili inline con `setAttribute('style')`, `style-src 'self'` li bloccherebbe (le proprietà via CSSOM sono ammesse). Se compare, la correzione è ammettere solo lo stile necessario, non `'unsafe-inline'` globale.
  2. Copertine `https://i.ytimg.com/vi/<id>/mqdefault.jpg` visibili (coperte da `img-src`).
  3. oEmbed: `https://www.youtube.com/oembed` deve rispondere con header CORS per l'origin del sito. In caso contrario `fetchOembedTitle` ritorna `null` e il brano resta con l'ID come titolo (degrado già gestito, `api.js:166`). Non va aggiunto un proxy.
  4. `yt.getIframe()` restituisce l'iframe subito dopo `new YT.Player` (`youtube-player.js:87`); se fosse `null` il `TypeError` manderebbe il player in "non disponibile". Per sicurezza spostare l'assegnazione del titolo dentro `onReady` oppure applicare S-04.
- Impatto UX: nessuno se tutto passa.

### S-08 · [INFO] File dell'app non tracciati da git
- Dove: root del repo.
- Problema: `git ls-files` mostra solo `README.md` e `index.html`. `js/`, `css/`, `icons/`, `manifest.webmanifest`, `tests/`, `package.json`, `docs/` non sono tracciati. Non è un problema di sicurezza, ma un commit incompleto pubblicherebbe una pagina senza script e un commit con `git add -A` aggiungerebbe tutto, compresa `.kiro/` (verificare se va pubblicata). Nessun `.gitignore`.
- Fix consigliata: prima del push controllare `git status`; aggiungere un `.gitignore` con `.env*`, `*.pem`, `*.key`, `node_modules/` e decidere se escludere `.kiro/`. Nessun segreto trovato nei file attuali.
- Stato: confermato.
- Impatto UX della fix: nessuno.

## Punti positivi verificati
- Nessun `innerHTML`, `eval`, `document.write`, `console.*` nel codice.
- Link esterno con `rel="noopener noreferrer"` (`settings-screen.js:44`).
- `decodeEntities` produce solo testo, usato sempre via `textContent` (`text.js:19`).
- Gestione errori della Data API senza URL, con classificazione `quota` / `invalid-key` / `forbidden` (`api.js:38-44`).
- Quota locale e cache con limiti di dimensione, e svuotamento se `localStorage` è pieno.
- Nessuna dipendenza npm, quindi nessuna superficie supply chain locale. Resta la fiducia in `https://www.youtube.com/iframe_api`, senza SRI possibile (script dinamico di terzi).

## Test di sicurezza consigliati da automatizzare
- `parseVideoLink`: casi `javascript:`, `http:`, `https://youtube.com.evil.com/watch?v=...`, `https://evil.com/?v=...`, `https://user:pw@youtube.com/watch?v=...`, ID di 10 o 12 caratteri, URL oltre `MAX_LINK_LENGTH`.
- `safeThumbnailUrl`: host diverso da `i.ytimg.com`, `http:`, `data:`, `javascript:`.
- `sanitizeEntries` e `isValidPage`: JSON con `__proto__`, titoli oltre `MAX_TITLE_LENGTH`, `kind` sconosciuto, `id` non valido.
- `classifyFailure` / `ApiError`: l'oggetto errore e `String(error)` non contengono mai `key=` o la chiave (test con una chiave finta).
- `getApiKey`/`setApiKey`: valori con spazi, caratteri non ammessi, lunghezza fuori limite.
- `normalizeQuota` con valori negativi, non interi, giorno diverso.
- Controllo statico in `npm test`: nessun `innerHTML`/`outerHTML`/`insertAdjacent*`/`console.` nei file sotto `js/`.
