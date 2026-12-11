# Revisione di sicurezza finale (versione 0.5.6)

## Esito: APPROVATO CON RISERVE

Nessun finding Critico, Alto o Medio. Restano due finding Bassi e alcune note Info, tutti senza un percorso di exploit oggi. I finding delle fasi 1 e 3 sono chiusi o accettati con motivazione (tabella sotto).

Scope esaminato: `index.html`, `manifest.webmanifest`, `README.md`, `.gitignore`, `package.json`, tutto `js/` e `js/ui/` (letti per intero i moduli con dati non fidati o rete: `api.js`, `service.js`, `storage.js`, `cache.js`, `url.js`, `playlists.js`, `playlist-io.js`, `progress.js`, `progress-store.js`, `queue.js`, `kind.js`, `auto-resume.js`, `quota.js`, `youtube-player.js`, `media-session.js`, `main.js`, `event-log.js`, `diagnostics.js`, `ui/event-log-view.js`, `ui/settings-screen.js`, `ui/playlists-view.js`, `ui/download.js`, `ui/search-screen.js`, `ui/track-list.js`, `ui/mini-player.js`, `ui/listened-view.js`, `ui/library-screen.js`, `ui/router.js`, `ui/toast.js`, `ui/dom.js`), `css/diagnostics.css`, `prototipo/index.html`, `tests/wiring.test.js`, `tests/event-log.test.js`, titoli e grep sugli altri test, `docs/security/fase1-ricerca.md`, `docs/security/fase3-playlist.md`, storia git (tutti i ref).
Regole di progetto (`team-agenti`, `stack-web`): già in contesto; non ho riletto `.kiro/steering/`.

Non verificato:
- Comportamento nel browser (CSP, download Blob, oEmbed CORS, iframe): nessun browser né server. Vedi R-01.
- Restrizioni della chiave nella Google Cloud Console (referrer, API, fatturazione): non accessibile. Vedi S-F5.
- Altri repo Pages dell'account `spawn81`: non visibili. Vedi S-F5.
- `npm test`: non eseguito (comando non permesso a questo ruolo). Ho letto i test ma non confermo che passino.
- `git log` non vede oggetti non raggiungibili (reflog scaduto, dangling): una chiave committata e poi rimossa da un riscrittura di storia non apparirebbe. Nessun segno di riscritture nel reflog (solo `clone` e `commit`).

Comandi eseguiti (solo lettura): `git log --all --oneline -G'AIza[0-9A-Za-z_-]{30}'` (nessun risultato: nessuna chiave Google in nessun commit di nessun ref), `git log --all --diff-filter=A --name-only` (nessun `.env`, chiave, keystore, `.npmrc` mai aggiunto), `git ls-files`, `git status --short --ignored` (albero pulito; ignorato solo `.kiro/`), `grep -rnE` su `AIza`, `key=`, `apiKey`, sink DOM (`innerHTML`, `outerHTML`, `insertAdjacent`, `document.write`, `eval(`, `new Function`, `srcdoc`, `console.`), `href`/`src` dinamici, `postMessage`/listener `message`, `window.open`, `createObjectURL`, `url(`/`@import` nei CSS, `localStorage`, `.style`. Esito: nessun sink con dati esterni; nessuna chiave nel codice, nei test (solo la stringa finta `AIza-secret` in `tests/playlist-io.test.js:136,140`, usata per provare che l'import la scarta), nei docs o nel README. Nessun `npm audit`: nessuna dipendenza né lockfile (`package.json` ha solo lo script `test`).

## Stato dei finding precedenti

| ID | Titolo | Stato | Evidenza |
|---|---|---|---|
| F1-S-01 | Origine `*.github.io` condivisa | **Accettato** (rischio residuo RR-01) | `storage.js:60-63` invariato; README non cita il limite. Vedi S-F5. |
| F1-S-02 | CSP `script-src` ampio, `data:` in `img-src` | **Parziale**: `data:` tolto (`index.html:5`); restrizione di path **non applicata**, consigliato non farla alla cieca | Sezione CSP sotto. RR-02. |
| F1-S-03 | `frame-ancestors` non applicabile in `<meta>` | **Accettato** (RR-03) | GitHub Pages non permette header. |
| F1-S-04 | Iframe: `referrerpolicy` e `allow` | **Chiuso** per `title` e `referrerpolicy` (`youtube-player.js:8-10,129-137`); `allow` largo **accettato** con motivo (RR-04) | Iframe creato a mano, poi passato a `YT.Player`. |
| F1-S-05 | Chiave in query string | **Accettato** (RR-05) | `api.js:72`. |
| F1-S-06 | Cache: `__proto__`, lunghezze | **Chiuso** | `cache.js:35-40` (`Object.create(null)`, chiavi senza `|` scartate); `api.js` `isValidItem` limita `title`/`channel`, `isValidPage` limita `nextPageToken`. |
| F1-S-07 | Compatibilità CSP nel browser | **Non verificabile da me**; prova indiretta: la storia (commit su riproduzione a schermo spento) mostra uso reale su telefono con questa CSP. Resta da confermare l'oEmbed (degrado già gestito). R-01 | |
| F1-S-08 | File non tracciati, `.gitignore` | **Chiuso** | `git ls-files` completo; `.gitignore` con `.env*`. |
| F3-S-01 | Caratteri invisibili | **Chiuso** (residui in S-F4) | `playlists.js:27` (`INVISIBLE_CHARS`), test in `tests/phase3-refinements.test.js:22-54,94`. |
| F3-S-02 | Download Blob con la CSP | **Da verificare sul telefono**, rischio basso (nessuna direttiva CSP governa `<a download href=blob:>`) | `ui/download.js`. |
| F3-S-03 | Lettura file asincrona fuori ordine | **Chiuso** | `createLatest` (`js/latest.js`), `playlists-view.js` gestore `change`: `selection.next()` prima, `isCurrent(token)` dopo ogni `await`, `cancel()` su reset e smontaggio. |
| F3-S-04 | Hardening export/import | **Chiuso** per Blob con `charset` (`config.js` `EXPORT_BLOB_TYPE`) e controllo id in `planImport` (`newId`, `playlist-io.js:151-158`); `id` locali ancora nell'export: **accettato** (innocuo, ignorati all'import) | |
| F3-S-05 | Spazio `localStorage`, più schede | **Accettato** (perdita dati, non sicurezza) | |

## Verifiche richieste

### Chiave API
- **Codice, test, docs, README, storia git:** nessuna chiave. La chiave esiste solo in `localStorage` (`storage.js:60-75`, validata con `API_KEY_PATTERN` in lettura e scrittura). Non serve ruotarla.
- **Log, errori, UI:** `ApiError` porta solo `kind` e `status` (`api.js:22-30`); `fetch` fallito diventa `ApiError('network')` (`api.js:52-55`), quindi `String(error)` non contiene mai l'URL con `key=`. In Impostazioni si vedono solo le ultime 4 cifre (`settings-screen.js:71`).
- **Export JSON:** `buildExport` (`playlist-io.js:41-52`) copia a mano i soli campi noti; non legge `storage.js`. Test `playlist-io.test.js:34`.
- **Cache e quota:** non contengono la chiave (la cache salva solo risultati validati).
- **Tutte le richieste:** `credentials: 'omit'`, `referrerPolicy: strict-origin-when-cross-origin` (arriva solo l'origin a Google).

### Registro eventi (`js/event-log.js`, `js/diagnostics.js`, `js/ui/event-log-view.js`)
Cosa registra: nome evento (max 32 caratteri), dettaglio (max 80), contesto schermo (max 24), ora. Sorgenti (`grep logEvent`): stato del player, codici di errore del player, comandi inviati (solo conteggi, indici, secondi, velocità), azioni Media Session, visibilità pagina, `link campo svuotato`, `track id=<id video> idx=<n>` (`main.js:351`), errori JS non gestiti (`diagnostics.js:19-26`), errori di schermata e di avvio del player (`main.js:234,574`).
- **Chiave:** nessun percorso trovato in cui entri. Non si registrano URL di fetch, query di ricerca né il link incollato. I messaggi d'errore registrati sono `error.message` di errori JS e di `ApiError` (che vale `kind`). Un `TypeError` di `fetch` non include l'URL in Chrome/Brave ("Failed to fetch"). Vedi S-F1 per la mancanza di una redazione difensiva.
- **Limiti:** 200 voci, 40.000 caratteri serializzati (`event-log.js:13-14`, `appendEntry`), scarto delle più vecchie; ogni campo troncato, caratteri di controllo sostituiti. Lettura da `localStorage` ricostruita voce per voce (`parseLog`): dati corrotti o manomessi vengono scartati. Errori di storage non interrompono la riproduzione. Test: `tests/event-log.test.js`.
- **Rendering:** `textContent` (`event-log-view.js:25`), nessun HTML.
- **Copia negli appunti:** solo su click dell'utente (`event-log-view.js:33`), contiene ore, nomi evento e id dei video ascoltati. Nessuna chiave. Gli appunti Android sono leggibili da altre app in primo piano: contenuto non sensibile. Vedi S-F2.
- **Dato personale:** gli id dei video ascoltati sono una cronologia di ascolto. Il testo dell'interfaccia dice "Nessuna chiave né dato personale" (`event-log-view.js:7`): impreciso. Vedi S-F2.
- Il log resta attivo: accettabile con le correzioni minime di S-F1 e S-F2. Rimozione: `js/event-log.js`, `js/diagnostics.js`, `js/ui/event-log-view.js`, `css/diagnostics.css`, `tests/event-log.test.js`, `STORAGE_KEYS.eventLog`, le chiamate `logEvent` e il gruppo in `settings-screen.js:67`. Il valore `myMPlayer.eventLog` resta in `localStorage`: va rimosso con `localStorage.removeItem` o dal pulsante Svuota prima di togliere il codice.

### CSP in `<meta>` (`index.html:5`)
Attuale: `default-src 'self'; script-src 'self' https://www.youtube.com; frame-src https://www.youtube.com; img-src 'self' https://i.ytimg.com; connect-src 'self' https://www.googleapis.com https://www.youtube.com; style-src 'self'; manifest-src 'self'; base-uri 'self'; object-src 'none'; form-action 'none'`.
- Buona: niente `unsafe-inline`/`unsafe-eval`, niente `data:`, `object-src 'none'`, `base-uri`, `form-action`. Nel codice non ci sono script o stili inline né attributi `style`; `listened-view.js:36` usa CSSOM (`bar.style.width`), ammesso da `style-src 'self'`.
- **Restringere `script-src` a `https://www.youtube.com/iframe_api https://www.youtube.com/s/player/`: sconsigliato farlo senza prova su telefono.**
  - Beneficio: piccolo. Servirebbe già un'iniezione di `<script>`, e non c'è alcun sink.
  - Rischio di rottura: il widget che `iframe_api` carica vive oggi sotto `/s/player/<hash>/...`, ma YouTube ha già cambiato host e percorso in passato (`s.ytimg.com`). Se cambia di nuovo, o se `iframe_api` fa un redirect (con il redirect il path non viene controllato sul secondo salto, ma quello che viene dopo deve comunque rientrare nei percorsi indicati), il player non si carica: dopo 15 s compare "Riprova" e la riproduzione non funziona. Nessun test in Node lo rivela.
  - Il guasto è visibile e si annulla ripristinando la riga, ma poi si scopre solo in uso. Meglio lasciare l'host intero (RR-02). Se lo si vuole fare comunque: un solo commit con solo questa modifica, aprire l'app in Brave su Android (cache svuotata), controllare che il player si carichi e che parta un brano, controllare la console (`chrome://inspect`) senza "Refused to load", e tenere pronto il revert.
- **Opzionale, rischio basso:** `connect-src` può ristringersi a `https://www.googleapis.com/youtube/v3/ https://www.youtube.com/oembed`. Se il percorso fosse sbagliato si perdono solo i titoli oEmbed (degrado già gestito, `api.js:158-169`). Beneficio minimo.
- Non aggiungere `blob:` per il download (non serve). `frame-ancestors` e `sandbox` non funzionano in `<meta>`.
- `<meta name="referrer" content="strict-origin-when-cross-origin">` (`index.html:6`) serve all'embed (errore 153): da mantenere.

### Attributi dell'iframe (`youtube-player.js:8-10, 129-137`)
`title`, `referrerPolicy: strict-origin-when-cross-origin`, `allow: accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share`, `src` costruito da costanti e `URLSearchParams` con `origin=location.origin`. Nessun dato dell'utente nell'URL.
**Accettabile.** `allow` delega queste funzioni solo all'origine `www.youtube.com`, che già controlla tutto il player; l'unica minaccia è YouTube compromesso, e allora il danno maggiore è già il codice che YouTube serve a `iframe_api`. Servono `autoplay` ed `encrypted-media`; gli altri sono il default di YouTube e il codice dice di averli tenuti per eliminare differenze dal prototipo mentre si cercava il problema della riproduzione a schermo spento. Quando la riproduzione a schermo spento è stabile, si possono togliere `accelerometer`, `gyroscope`, `clipboard-write` e `web-share` (servono a video a 360° e al pulsante Condividi). Non farlo ora: cambiare l'iframe mentre si sta diagnosticando la riproduzione in background aggiunge una variabile. Nessun `sandbox`: con `allow-scripts` e `allow-same-origin`, necessari al player, non isolerebbe nulla.

### Sink DOM
Nessuno. Tutto il testo esterno (titoli e canali da API, player, file importati, `localStorage`, log) entra con `textContent` (`ui/dom.js:12`) o in attributi non eseguibili (`aria-label`, `data-*`). `href` solo costanti o `#/...` con id validati (`^[\w-]{1,40}$`); `img.src` solo da `thumbnailUrl(id valido)` o `safeThumbnailUrl` (https, host `i.ytimg.com`); l'unico `target=_blank` ha `rel="noopener noreferrer"`. Nessun listener `message`; nessun `window.open`. I dati che arrivano dal player (`getVideoData().title`/`author`, codice di errore) passano da `queue.js` `clean` (200 caratteri) e finiscono in `textContent` e `MediaMetadata`. Tre test statici vietano `innerHTML`, `eval`, `console.` ecc. (`queue.test.js:286`, `phase3-refinements.test.js:213`).

### Import JSON
Conforme (rivisto, invariato rispetto alla fase 3): 1 MB controllato su `file.size` e sui byte reali; `JSON.parse` in `try/catch`; solo proprietà proprie (`own`); oggetti nuovi con soli `id`/`title`/`channel`/`kind`/`name`; 50 playlist, 200 brani, nome 60, titolo 200; id video `^[\w-]{11}$`; id playlist rigenerati; `kind` ridotto a `video`/`episode`; nomi senza invisibili; lettura "vince l'ultimo file". Lo stesso vale per `localStorage` di playlist, coda e progressi (`restorePlaylists`, `restoreQueue`, `restoreProgress`: `own()`, tipi e numeri controllati, id validati, tetti). Nessuna prototype pollution (nessun merge, nessun `for...in`; le chiavi di `progress` passano da `isValidVideoId` e `Object.keys`).

### Manifest
`start_url` e `scope` relativi (`./`), icone locali, nessun dato sensibile, nessun `related_applications`, coerente con `manifest-src 'self'`. Nessun finding.

## Finding

### S-F1 · [BASSA] Il registro eventi non rimuove chiavi o URL con `key=` dai dettagli  (CWE-532 / OWASP A09)
- Dove: `js/event-log.js:19-21` (`clean`), `js/diagnostics.js:19-26`, `js/main.js:234,574`.
- Problema: `clean()` toglie solo caratteri di controllo e tronca a 80. I messaggi di errore entrano così come sono. Oggi nessun percorso porta la chiave nei messaggi (vedi sopra), ma basta un futuro `throw new Error(url)`, un `fetch` che include l'URL nel messaggio in un altro browser o un `console`-like per scriverla nel registro, che poi si salva in `localStorage` e si copia negli appunti. Un `AIza…` di 39 caratteri sta tutto nei primi 80.
- Scenario di attacco: nessuno diretto; è difesa in profondità. Impatto se accadesse: chiave negli appunti, incollata in una chat o in una issue pubblica.
- Fix consigliata: in `clean()` aggiungere, prima del troncamento, `.replace(/([?&]key=)[^&\s]+/gi, '$1…').replace(/AIza[\w-]{20,}/g, '[chiave]')`, e un test: `makeEntry(1,'c','errore','GET https://x/y?key=AIzaSyFAKE0123456789012345678901234567&a=1')` non contiene `AIza`.
- Stato: confermato (assenza di redazione). Nessuna perdita effettiva trovata.
- Impatto UX della fix: nessuno.

### S-F2 · [BASSA] Il registro contiene gli id dei video ascoltati e l'interfaccia dice che non ci sono dati personali  (CWE-359)
- Dove: `js/main.js:351` (`track id=…`), `js/ui/event-log-view.js:7`, nota in `js/event-log.js:7`.
- Problema: ogni cambio brano scrive l'id del video con data e ora in `localStorage` (fino a 200 voci) e il pulsante Copia lo mette negli appunti. È una cronologia di ascolto. Il testo "Nessuna chiave né dato personale" è inesatto. La coda e i progressi contengono già titoli e id nello stesso `localStorage`, quindi il rischio locale non cambia; cambia solo la copia negli appunti.
- Scenario di attacco: l'utente incolla il log in un canale pubblico pensando che sia anonimo, oppure un'altra app Android legge gli appunti.
- Fix consigliata: cambiare il testo in "Contiene gli id dei video ascoltati: non pubblicarlo". Opzionale: registrare solo `idx=` (se serve l'id per la diagnosi, tenerlo).
- Stato: confermato.
- Impatto UX della fix: nessuno (solo il testo).

### S-F3 · [BASSA] `prototipo/index.html` è pubblicata sulla stessa origine dell'app, senza CSP  (CWE-1021 / OWASP A05)
- Dove: `prototipo/index.html` (script inline, `iframe_api` senza restrizioni); tracciato in git (`git ls-files`).
- Problema: sta in `https://spawn81.github.io/myMPlayer/prototipo/`, stessa origine e stesso `localStorage` dell'app (quindi della chiave). Non ha CSP. Il commit lo descrive come copia temporanea per il confronto. Letto per intero: nessun sink con dati esterni (titolo dal player via `textContent`, link con regex a 11 caratteri, nessun parametro d'indirizzo letto); quindi oggi non c'è exploit.
- Scenario di attacco: un futuro difetto in quella pagina, o una modifica con un sink, darebbe accesso alla chiave senza la protezione della CSP dell'app.
- Fix consigliata: eliminare la cartella (o non pubblicarla) quando il confronto sulla riproduzione a schermo spento è finito.
- Stato: confermato (esposizione); nessun exploit.
- Impatto UX della fix: nessuno.

### S-F4 · [INFO] Alcuni caratteri invisibili o vuoti restano nei nomi  (CWE-451)
- Dove: `js/playlists.js:25-27`.
- Problema: `INVISIBLE_CHARS`/`UNSAFE_CHARS` non coprono `U+034F`, `U+115F`, `U+1160`, `U+17B4-17B5`, `U+FE00-FE0F`, `U+FFA0`, `U+2800` (braille vuoto). Un nome fatto solo di uno di questi supera il controllo "vuoto" e appare come riga bianca.
- Scenario di attacco: file importato costruito apposta. Effetto solo estetico (nessun XSS, `textContent`). Uso personale: improbabile.
- Fix consigliata: aggiungere gli intervalli a `INVISIBLE_CHARS` e un test (`parseImport` con `'\u2800'` → `nothing-valid`).
- Stato: confermato (lettura del codice).
- Impatto UX della fix: nessuno.

### S-F5 · [INFO] Il README non spiega il limite dell'origine condivisa né il registro eventi
- Dove: `README.md` (sezione "Creare la chiave API"; nessuna sezione sul registro). Nota richiesta dal codice in `js/event-log.js:3-9`.
- Problema: la restrizione `https://TUO-UTENTE.github.io/*` copre tutti i repo Pages dello stesso account (F1-S-01), e non è scritto. Il registro non è documentato.
- Fix consigliata: aggiungere due righe al README. Per la chiave: referrer `https://spawn81.github.io/*`, solo YouTube Data API v3, fatturazione non attivata, pubblicare sotto questo account solo repo fidati. Per il registro: ciò che registra (inclusi gli id dei video) e come si toglie.
- Stato: confermato. Le restrizioni nella Cloud Console sono da verificare dall'utente.
- Impatto UX della fix: nessuno.

### S-F6 · [INFO] Test di sicurezza mancanti
- Il controllo statico copre i sink DOM, ma non: redazione della chiave nel registro (S-F1); assenza di `unsafe-inline`, `unsafe-eval`, `data:` e `blob:` nella CSP di `index.html`; assenza della stringa `key=` fuori da `js/api.js`.
- Fix consigliata: vedi elenco finale.
- Stato: confermato. Impatto UX: nessuno.

## Rischi residui accettati

| ID | Rischio | Perché si accetta |
|---|---|---|
| RR-01 | La chiave in `localStorage` è leggibile da qualsiasi pagina JS sulla stessa origine `spawn81.github.io` (F1-S-01, S-F3). | Uso personale; nessun altro repo Pages noto; chiave limitata al referrer e alla sola Data API, senza fatturazione: il danno massimo è consumare la quota giornaliera (10.000 unità). Da confermare nella Cloud Console. |
| RR-02 | `script-src` ammette l'intero host `www.youtube.com` (F1-S-02). | Serve un'iniezione di script, e non c'è alcun sink. La restrizione di path può rompere il player senza che un test lo mostri. |
| RR-03 | La pagina può essere incorniciata da un sito terzo (F1-S-03). | `frame-ancestors` non funziona in `<meta>`; le uniche azioni distruttive sono "Rimuovi chiave" e "Svuota cache", senza dati di terzi. |
| RR-04 | `allow` dell'iframe delega sensori, `clipboard-write` e `web-share` a YouTube. | YouTube è già il terzo fidato per tutto il player. Da ridurre quando la riproduzione a schermo spento è stabile. |
| RR-05 | La chiave viaggia in query string verso `googleapis.com` (F1-S-05). | Non esce verso terzi; stessa chiave già in `localStorage`; l'header alternativo costa un preflight e va provato. |
| RR-06 | Nessuna SRI per `iframe_api`. | Script dinamico di terzi, la SRI non è applicabile; la fiducia in YouTube è inevitabile per usare il player. |
| RR-07 | Due schede aperte si sovrascrivono (F3-S-05); l'export contiene gli id locali delle playlist (F3-S-04). | Perdita di dati o dettagli innocui, non un problema di sicurezza. |
| RR-08 | `docs/` (incluse queste relazioni di sicurezza) è pubblico nel repo. | Non contiene segreti; descrive l'architettura, che il codice pubblico già mostra. |
| RR-09 | Il registro eventi resta attivo (S-F1, S-F2). | Strumento di diagnostica locale, con limiti di dimensione e senza chiave; da rimuovere a diagnosi finita. |

## Ordine di intervento consigliato
1. S-F1 e S-F2 (redazione e testo del registro): poche righe, nessun rischio per la riproduzione.
2. S-F5 (README) e, quando il confronto è chiuso, S-F3 (togliere `prototipo/`).
3. S-F4 e S-F6 (invisibili e test).
4. Non applicare la restrizione di path di `script-src` senza provarla su Brave Android (RR-02).

## Test di sicurezza consigliati da automatizzare
- `makeEntry`/`createEventLog`: un dettaglio con `?key=AIza…` o con un `AIza…` isolato non compare in `entries()`, in `text()` né nel testo salvato (S-F1).
- `index.html`: la `<meta http-equiv="Content-Security-Policy">` non contiene `unsafe-inline`, `unsafe-eval`, `data:`, `blob:`, `*`; contiene `object-src 'none'`, `base-uri 'self'`, `form-action 'none'`.
- Controllo statico: la stringa `key=` e `searchParams.set('key'` compaiono solo in `js/api.js`; `localStorage` solo in `js/storage.js`.
- `parseImport`: nome `'\u2800'`, `'\u115F'`, `'\uFE0F'` dà `nothing-valid` (S-F4).
- `ApiError`/`classifyFailure`: `String(error)` e `error.message` non contengono mai `key=` né la chiave (se non esiste ancora, come in F1).
- `restoreQueue`/`restoreProgress`/`restorePlaylists`: contenitori con `__proto__`, `constructor` come id, numeri negativi o `NaN`, tipi sbagliati: stato vuoto o voce scartata, nessun errore.
- `tests/event-log.test.js`: `parseLog` con 10.000 voci o voci da 1 MB non supera `MAX_BYTES` dopo il primo `record`.

---

# Podcast seguiti (modifiche non committate, `APP_VERSION` 1.1.0)

## Esito: APPROVATO CON RISERVE

Nessun finding Critico, Alto o Medio. Restano un finding Basso (S-P1) e tre Info. Nessuna nuova origine nella CSP, nessun sink DOM, nessun percorso che porti la chiave in messaggi, log o cache.

Scope esaminato: `git status` e `git diff` (modificati: `js/api.js`, `js/config.js`, `js/main.js`, `js/service.js`, `js/ui/library-screen.js`, `js/ui/listened-view.js`, `js/ui/messages.js`, `js/ui/search-screen.js`, `js/ui/settings-screen.js`, `js/ui/track-list.js`, CSS, README) e file non tracciati letti per intero: `js/followed.js`, `js/followed-store.js`, `js/series.js`, `js/ui/follow-button.js`, `js/ui/followed-view.js`, `js/ui/podcast-detail.js`, `js/ui/podcast-nav.js`. Letti anche `js/cache.js`, `js/ui/router.js`, `js/ui/dom.js`, `js/playlists.js` (`own`, `cleanText`), `index.html` (CSP). Il comando sulla directory `.kiro/steering/` non è stato eseguito: le regole di progetto sono quelle già in contesto (`team-agenti`, `stack-web`).

Non verificato:
- `npm test`: non eseguito (comando non permesso a questo ruolo). Ho letto la logica, non i nuovi test (`tests/followed.test.js`, `series.test.js`, `series-service.test.js`, `layout.test.js`): non confermo che passino né cosa coprano.
- Comportamento nel browser (focus, `location.replace`, back di Android, quota `localStorage` reale): nessun browser.
- Risposte reali di `playlistItems.list` per playlist private/rimosse (se Google risponde 404 `playlistNotFound` o 403 `playlistItemsNotAccessible`): ipotesi di `GONE_REASONS`, da provare con una chiave vera.

Comandi eseguiti (solo lettura): `git status --short`, `git diff` sui file indicati, `grep -rnE` su `key=`, `innerHTML`, `console.`, `localStorage`, `insertAdjacent`, `.href =`, `location.(hash|replace|assign)`, `pattern:`. Esito: nessun sink con dati esterni; `key=` solo in `js/event-log.js` (redazione) e `js/api.js` (`searchParams.set('key', …)`); `location.replace` solo in `js/ui/podcast-detail.js:125` con costante `LIST_HASH`.

## Verifiche richieste

| Punto | Esito | Evidenza |
|---|---|---|
| Id playlist da hash | OK | `library-screen.js:27-29` `parseLibraryPath` valida con `isValidPlaylistId` (`^[\w-]{10,64}$`, `followed.js:11`); id non valido → `seriesId: null` → elenco. In più `library-screen.js:60` monta il dettaglio solo se `ctx.followed.find(seriesId) !== null`: un id valido ma non seguito non genera richieste né UI. Il router (`router.js:16`) confronta solo con `^\/libreria`; l'id non arriva a nessun altro sink. Parti extra dopo l'id sono ignorate. |
| Id playlist da API | OK | `api.js:90-95` `isValidItem` (playlist: `PLAYLIST_ID_PATTERN` + `thumb` null o `safeThumbnailUrl`) prima di cache e UI; `followed.js:14-24` `cleanItem` ricontrolla id, tronca titolo/canale (200), `safeThumbnailUrl` per `thumb`. |
| Id video da API | OK | `api.js:163-166` `isValidVideoId` su `snippet.resourceId.videoId`, scarta titoli vuoti e `Private video`/`Deleted video`; titolo e canale passano da `cleanText` (decodifica, trim, 200). |
| Id da `localStorage` | OK | `followed.js:79-95` `restoreFollowed`: `isRecord`, `own()`, versione `v`, voce per voce, doppioni scartati, tetto 100. `series.js:19-41` `isValidEpisode`/`isValidSeriesData`: id video, tipi, lunghezze, `publishedAt` intero sicuro nell'intervallo 2005-2100, massimo 500 episodi. `service.js:127-130` `loadSeriesCache` usa `cache.sanitizeEntries` con questo controllo. |
| URL con `searchParams` | OK | `api.js:75-79` `apiUrl` usa `new URL` e `searchParams.set` (codifica); `listSeriesPage` (`api.js:183-187`) passa `playlistId` e `pageToken` come valori, mai concatenati. `loadSeries` rifiuta id non validi prima di ogni richiesta (`service.js:152`). `pageToken` ≤ 256 caratteri (`api.js:174`). Nota: `listSeriesPage` non ricontrolla l'id da sola (S-P3). |
| Chiave in messaggi/log/cache | OK | `ApiError` porta solo `kind`/`status`; `classifyFailure` non include l'URL; `loadSeries` ritorna `ApiError` (non i messaggi di `fetch`); nessuna chiamata `logEvent` nei file nuovi; la cache serie salva solo episodi validati. La nuova `not-found` è mostrata con `SERIES_MESSAGES.gone` (testo fisso). Le altre schermate mostrano `apiErrorMessage`, che per `not-found` ricade nel messaggio generico con il solo codice di stato (`messages.js:63`). |
| Sink DOM | OK | Tutto il testo esterno passa da `el(..., { text })` (`textContent`) o da attributi non eseguibili (`aria-label`, `datetime`, `data-focus`). `img.src` solo da `safeThumbnailUrl` (`followed-view.js:11`). `bar.style.width` (`podcast-detail.js:~189`) è CSSOM con un numero 0-100 calcolato da posizione/durata validate dallo store dei progressi: ammesso da `style-src 'self'`. I selettori con valori dinamici usano `CSS.escape` (`podcast-detail.js:40`, `search-screen.js` diff). Nessun `innerHTML`/`insertAdjacent`. |
| Prototype pollution | OK | `cache.js:36-42` `sanitizeEntries` usa `Object.create(null)` e scarta chiavi senza `|` (`__proto__`); `store()`/`prune()` usano chiavi `series|<id valido>`. `followed.js`/`series.js` leggono con `own()`; nessun merge né `for...in`. |
| Limiti di dimensione | OK con riserva | 100 seguiti (`MAX_FOLLOWED`), 500 episodi per serie, 20 serie e 1,2 MB per la cache (`config.js` `SERIES_CACHE_LIMITS`), TTL 30 giorni; `persistEntries` dimezza i limiti se lo spazio finisce e poi rimuove la chiave (`service.js:62-71`). I seguiti stanno in una chiave separata, non toccata da "Svuota cache". Riserva: S-P1 (numero di pagine non limitato). |
| `location.replace` | OK | `podcast-detail.js:125` usa `LIST_HASH` costante; `followed-view.js:47` assegna `location.hash = detailHash(item.id)` con id già validato dallo store. |
| CSP | OK | `index.html:5` non è nel diff. Nuove richieste: stesso host `www.googleapis.com` (già in `connect-src`); copertine `i.ytimg.com` (già in `img-src`). Nessuna origine nuova, nessun `unsafe-*`. |

## Finding

### S-P1 · [BASSA] Il ciclo di paginazione non ha un tetto di richieste: pagine vuote con `nextPageToken` consumano quota  (CWE-835 / OWASP API4)
- Dove: `js/service.js:187-200` (ciclo `for (;;)`), `js/series.js:76-79` (`nextStep`), `js/api.js:157-170` (`rawCount`).
- Problema: il ciclo si ferma solo se manca `nextPageToken` o se `received >= 500`, dove `received` somma le voci ricevute. Una risposta con `items: []` (o ripetuta con lo stesso token) e un `nextPageToken` non fa avanzare `received`. Ogni giro costa 1 unità, ed è già contata da `counted`, ma la quota viene controllata solo prima del ciclo (`service.js:180`), non a ogni pagina. Il ciclo termina solo quando Google risponde `quotaExceeded` (fino a 10.000 unità). La UI promette "fino a 10 richieste" (`requestsFor`, `series.js:88-92`), ma il codice non lo impone.
- Scenario di attacco: nessun attore esterno oggi (la risposta viene da `googleapis.com` su HTTPS, host fidato). Succede con un difetto o un comportamento anomalo dell'API (pagine vuote per video privati filtrati, token ripetuto). Impatto: quota giornaliera esaurita per tutte le funzioni (ricerca inclusa) fino alle 09:00.
- Fix consigliata: contare le pagine, non solo le voci. In `downloadSeries`: `const MAX_PAGES = Math.ceil(SERIES_MAX_EPISODES / PLAYLIST_ITEMS_PAGE_SIZE) + 2;` e, a ogni giro, `if (pageCount >= MAX_PAGES) { truncated = true; break; }`. In più interrompere se `page.nextPageToken === token` (token ripetuto). Test: un `fetch` simulato che risponde sempre `{ items: [], nextPageToken: 'x' }` produce al massimo `MAX_PAGES` richieste.
- Stato: confermato (lettura del codice; nessuna prova con l'API reale).
- Impatto UX della fix: nessuno (al massimo una serie anomala risulta "troncata").

### S-P2 · [INFO] Ogni disegno di Libreria > Podcast rilegge e rivalida tutta la cache delle serie  (CWE-400, prestazioni)
- Dove: `js/ui/followed-view.js:26-30` (`followedSummaries`), `js/service.js:144-148` (`peekAllSeries` → `loadSeriesCache` → `JSON.parse` + `sanitizeEntries` su fino a 1,2 MB, ogni episodio controllato), chiamata a ogni `paint()` di `js/ui/listened-view.js:85`.
- Problema: `paint` parte a ogni notifica dello store dei progressi, della coda e dei seguiti. Mentre un episodio è in riproduzione e la schermata Podcast è aperta, i progressi aggiornano di continuo la posizione: ogni notifica rilegge e valida la cache. La signature evita il ridisegno del DOM ma non la lettura. Nessun effetto sulla sicurezza; può rallentare un telefono lento. Non misurato.
- Fix consigliata: tenere la cache letta in memoria e invalidarla alla scrittura (`persistEntries`/`clearCache`), oppure leggere una volta in `mountListened` e aggiornare solo al cambio dei seguiti.
- Stato: probabile (frequenza delle notifiche dei progressi non verificata).
- Impatto UX della fix: nessuno.

### S-P3 · [INFO] `listSeriesPage` e `peekAllSeries` non ricontrollano i propri input  (CWE-20, difesa in profondità)
- Dove: `js/api.js:183-187` (nessun controllo di `playlistId`), `js/service.js:146` (`key.slice('series|'.length)` senza controllare il prefisso né l'id).
- Problema: oggi l'unico chiamante (`downloadSeries`) valida l'id e il valore va comunque in `searchParams` (codificato), quindi non c'è injection. Una futura chiamata diretta a `listSeriesPage` con un id non validato manderebbe a Google un valore qualsiasi. In `peekAllSeries` una chiave `x|y` in `localStorage` finisce nella mappa con un id sbagliato: innocuo, `followedSummaries` cerca solo id seguiti.
- Fix consigliata: in `listSeriesPage` `if (!PLAYLIST_ID_PATTERN.test(playlistId)) throw new ApiError('http');` e in `peekAllSeries` saltare le chiavi che non iniziano con `series|`.
- Stato: confermato. Impatto UX: nessuno.

### S-P4 · [INFO] `savedAt` nel futuro tiene "fresca" una serie per sempre  (CWE-754)
- Dove: `js/service.js:135` (`Date.now() - entry.savedAt <= SERIES_CACHE_TTL_MS`), `js/cache.js:24-25` (`Number.isFinite` senza limite superiore), `cache.prune` (`now - savedAt <= ttlMs`).
- Problema: una voce con `savedAt` maggiore dell'ora attuale (orologio del telefono tornato indietro, o `localStorage` modificato) risulta fresca e non scade: l'elenco non si aggiorna da solo e "Aggiornato ora" è falso. Solo chi controlla `localStorage` può farlo, e a quel punto ha già la chiave (RR-01): nessun escalation. Il rischio reale è l'orologio sbagliato.
- Fix consigliata: trattare `savedAt > Date.now() + 60_000` come non fresco, o scartarlo in `describeSeries`.
- Stato: confermato. Impatto UX: nessuno.

## Note positive verificate
- `classifyFailure` (`api.js:41-49`): `playlistNotFound`/`playlistItemsNotAccessible` e 404 diventano `not-found` solo dopo quota e chiave non valida; 403 con altri motivi resta `forbidden`. `setGone` rende persistente solo un booleano (`podcast-detail.js:92-93`); la voce si riprende da sola al prossimo esito riuscito.
- Condivisione dei download (`service.js:150-165`): due richieste sulla stessa serie fanno una sola serie di richieste; l'esito arriva a chi si è smontato solo come dato (`latest.isCurrent`).
- Esito `storage-full` di `follow`/`restore`: la modifica non vale, nessuno stato in memoria diverso da quello salvato (`followed-store.js:15-22`).
- L'annulla di "Non seguire più" ricostruisce la voce da `cleanItem` (`followed.js:61-66`), non da dati grezzi.

## Test di sicurezza consigliati da automatizzare
- `loadSeries` con `fetch` che risponde sempre `{ items: [], nextPageToken: 'x' }`: al massimo `MAX_PAGES` richieste (S-P1).
- `parseLibraryPath('#/libreria/podcast/<script>')`, `.../../x`, id da 9 e 65 caratteri: `seriesId` nullo; id valido ma non seguito mostra l'elenco.
- `restoreFollowed` e `loadSeriesCache` con `__proto__`, `constructor`, `items` oltre 100/500, `thumb` `https://evil.example/x.jpg`, `publishedAt` negativo o `NaN`: voci scartate, nessun errore.
- `listSeriesPage` con id `a&key=b` e `pageToken` con `&`/`#`: l'URL ha un solo `key` e i valori codificati.
- Un `ApiError` di `loadSeries` (rete, 404, quota) non contiene `key=` né `AIza` in `message`, `String(error)` o nei testi di `podcast-detail`.
- Controllo statico: nessun `innerHTML` né `insertAdjacent` nei nuovi file `js/ui/*`; `localStorage` solo in `js/storage.js`.
- `index.html`: la CSP non contiene origini diverse da quelle elencate in questa relazione.
