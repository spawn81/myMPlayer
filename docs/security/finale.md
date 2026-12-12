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

---

# Import da Spotify e abbinamento a YouTube (modifiche non committate, `APP_VERSION` 1.2.0)

## Esito: APPROVATO CON RISERVE

Nessun finding Critico, Alto o Medio. Restano due Bassi (S-SP-01, S-SP-02) e tre Info. Nessuna origine nuova nella CSP, nessun sink DOM, nessun percorso che porti `id: null` o un id non valido a coda, iframe, miniatura o `loadPlaylist`, nessun percorso che porti la chiave in errori o log.

Scope esaminato: `git status` e `git diff` (modificati: `js/api.js`, `js/config.js`, `js/main.js`, `js/playlist-io.js`, `js/playlist-store.js`, `js/playlists.js`, `js/service.js`, `js/ui/library-screen.js`, `messages.js`, `playlist-detail.js`, `playlists-view.js`, `tabs.js`, `css/components.css`, `README.md`) e file non tracciati letti per intero: `js/spotify-import.js`, `js/spotify-match.js`, `js/playlist-match.js`, `js/match-batch.js`, `js/ui/spotify-import-view.js`, `js/ui/playlist-match-detail.js`, `js/ui/match-row.js`, `js/ui/match-messages.js`, `tests/helpers/fake-dom.js`. Letti anche `js/queue.js` (`addItems`, `insertManyAfterCurrent`, `cleanItem`), `js/url.js`, `js/api.js` (`apiUrl`, `getJson`, `parseSearchResponse`), `js/service.js` (`counted`), `index.html` (CSP).

Non verificato:
- `npm test`: non eseguito (shell limitata a lettura). Ho letto il codice, non i test nuovi (`tests/spotify-import.test.js`, `spotify-match.test.js`, `playlist-match.test.js`, `ui-match.test.js`, `match-messages.test.js`): non confermo che passino né cosa coprano, tranne un controllo con `grep` su chiavi.
- `js/ui/playlist-manage.js` (estratto da `playlist-detail.js`, spostamento di codice già rivisto) e le regole di `.kiro/steering/*.md` (`stack-web.md`, `team-agenti.md`): le ho viste solo per nome nella cartella. Ho applicato le versioni già in contesto, senza confrontarle riga per riga.
- Formato reale del file di Spotify: il lettore è scritto «a memoria» (lo dice il commento in testa a `spotify-import.js` e il README). Non ho un file vero. Non cambia la sicurezza, perché ogni campo è riletto con `own()` e ricostruito.
- Comportamento nel browser (focus, `visibilitychange` con schermo spento, memoria reale del telefono).

Comandi eseguiti (solo lettura): `git status --short`, `git diff` sui file modificati, `git ls-files`, `grep -rn` su `innerHTML|outerHTML|insertAdjacent|document.write|eval(|new Function|srcdoc|console.|https?://|fetch(|window.open|postMessage` in `js/` (nessun sink; gli URL sono solo le costanti già note in `config.js` e `youtube-player.js`), `grep` su `logEvent|.style|localStorage|setTimeout|setInterval` nei file nuovi (nessuna occorrenza: nessun log, nessun timer che riavvii un lotto), `grep` su `fake-dom|tests/` in `index.html`, `js/`, `manifest.webmanifest` (nessun riferimento). Nessun `npm audit`: nessuna dipendenza.

## Verifiche richieste

| Punto | Esito | Evidenza |
|---|---|---|
| Parser: dimensione | OK | `parseSpotifyFile` controlla `file.size` (`spotify-import-view.js:118`) e i byte reali (`TextEncoder`) prima di `JSON.parse`; tetto 5 MB (`config.js:80`), 20 file (`config.js:87`). Annidamento profondo: `JSON.parse` lancia, `catch` → `not-json`. |
| Parser: numero | OK con riserva | Tetti 200 playlist per file, 5.000 elementi per playlist, 500 brani e 50 playlist in `planSpotifyImport`. I tetti di lettura sono molto sopra quelli di salvataggio: S-SP-01. |
| Prototype pollution | OK | Solo `own()` (`Object.hasOwn`) sui dati del file; oggetti ricostruiti con letterali; nessun merge, `Object.assign` o `for...in` su dati del file. Una chiave `__proto__` nel JSON diventa proprietà propria e non viene letta. |
| Tipi e normalizzazione | OK | `textField` accetta solo stringhe; `cleanText` (NFC, caratteri invisibili e di controllo, spazi, troncamento senza spezzare le coppie surrogate) con tetti `MAX_SPOTIFY_TEXT`. Titolo vuoto → elemento scartato. `ignored.local/episodes` limitati da `parseIgnored` (intero sicuro 0..1.000.000). |
| Brani locali, episodi | OK | `isLocalUri` (`spotify:local:`) e `episode`/`localTrack` si contano e non entrano. `trackUri` non è mai usato né aperto. |
| Query e regex | OK | `buildQuery`/`cleanQuery` passano da `cleanText` e `MAX_QUERY_LENGTH` (100). `REMASTER_DASH`/`REMASTER_BRACKET`: ancorate a fine stringa, alternative disgiunte, gli spazi sono già ridotti a uno (`cleanText`) e il titolo è ≤ 200: costo al più quadratico su 200 caratteri, nessun backtracking esponenziale. `LIVE_WORD`: lookbehind/lookahead a larghezza fissa, lineare. Nessun ReDoS. |
| Lotto: quota, arresto, cicli | OK con riserva | Un solo `for...of` su `batch` (finito, ≤ 50). Dimensione = `min(scelta, mai cercati, ricerche rimaste)` (`effectiveBatchSize`). `shouldStop` si controlla prima di ogni ricerca (`match-batch.js:22`) ed è vero con Ferma, smontaggio o `document.hidden` (`playlist-match-detail.js:377`). Errori `quota`, `invalid-key`, `no-key`, `network`, `error`, `storage-full` terminano il lotto; nessun `setTimeout`/`setInterval`; "Riprova" è un pulsante (`bannerNode`), mai automatico. `searchForMatch` rifiuta senza richiesta con chiave assente o `exceeded`. Riserva: S-SP-02. |
| `searchParams`, chiave | OK | `apiUrl` usa `url.searchParams.set` per `q` e `key`; i parametri fissi del tipo `match` (`config.js` `SEARCH_KINDS.match`) seguono `q` e non possono sostituirlo da input. `getJson` ritorna solo `ApiError('network' \| …)` senza URL. `searchForMatch` e `runMatchBatch` non registrano nulla; `statusOf` mappa a un codice; la UI mostra `apiErrorMessage`/testi fissi. |
| Export v2, import, retrocompatibilità | OK | `buildExport` copia a mano i campi (`exportItem`, `spotifyMetaToPlain`); `parseImport` accetta versioni 1..2 e ricostruisce con `sanitizePlaylist` → `parseItems` → `parseStoredItem`/`parseSpotifyItem`/`parseSpotifyMeta` (whitelist, `own()`, `MATCH_STATES`, `SPOTIFY_UID_PATTERN`, tetto `MATCH_RESULTS` per le alternative, id con `isValidVideoId`, titoli con tetto). `planImport` e `appendPlaylists`/`revalidate` ripetono la pulizia. Una v1 con campi `spotify` è trattata come una v2: innocuo, stessa validazione. Id playlist del file ignorati (nuovi id con `PLAYLIST_ID_LOCAL_PATTERN`). Il file di Spotify nel campo backup dà `spotify-file`, un backup di myMPlayer nel campo Spotify dà `app-backup`. |
| Id `null` | OK | `parseSpotifyMeta` impone lo stato `da-abbinare` senza id valido e vieta `da-abbinare` con id valido; `parseSpotifyItem` e `update()` (`playlist-match.js`) riscrivono `id` di conseguenza. Verso la coda: ogni uso passa da `playableItems` (`hasVideo` = `isValidVideoId`) o dal menu dei brani non `da-abbinare`; in più `queue.js` (`addItems`, `insertManyAfterCurrent`, `playItem`, `uniqueValid`) scarta id non validi e `cleanItem` copia solo `id/title/channel/kind/unplayable` (il campo `spotify` con le alternative non entra mai nella coda). Miniature: `cover()` e le alternative usano `thumbnailUrl` solo con `hasVideo` o id validati; `reorderRow` la chiama senza `hasVideo` ma vi si arriva solo con tutti i brani abbinati (`allMatched`), e `thumbnailUrl` restituisce comunque `null` per un id non valido. Iframe/`loadPlaylist`: ricevono gli id dalla coda. `ctx.playNow` (alternativa "Ascolta") riceve id già validati da `parseAlternative`. |
| Sink DOM, link incollato | OK | Tutto il testo (titoli di Spotify, titoli YouTube, `query`, nome del file, messaggi) entra con `el(..., { text })`/`textContent`; attributi solo `aria-*`, `data-*`, `href` costanti o `#/...`. Il link incollato passa da `parseVideoLink` (`new URL`, solo `https:`, host consentiti, id a 11 caratteri) e ne esce solo l'id, validato di nuovo da `useVideoLink`. I selettori con valori dinamici: `CSS.escape` in `focusAfterPaint`; gli altri usano `rowKey`, ristretta a `[\w-]` da `SPOTIFY_UID_PATTERN` o da `isValidVideoId`. Nessun `.style`, `innerHTML`, `insertAdjacent`. |
| CSP | OK | `index.html:5` non è nel diff. Nuove richieste solo verso `www.googleapis.com` (`connect-src`) e `i.ytimg.com` (`img-src`). Il CSS nuovo non usa `url()`, `@import` né `style=`. Nessuna origine nuova e nessun `unsafe-*`. |
| `tests/helpers/fake-dom.js` | OK con nota | Non importato da `index.html`, `js/` o dal manifest; assegna i globali solo se qualcuno chiama `installFakeDom()`; non contiene segreti. `npm test` usa `tests/*.test.js`, quindi non lo esegue come test. È un file non ancora tracciato: se lo si committa finisce su Pages come `/tests/helpers/fake-dom.js`, insieme a tutti i test già pubblicati (RR-08). Nessun rischio concreto: S-SP-05. |

## Finding

### S-SP-01 · [BASSA] Il lettore tiene in memoria molti più brani di quanti ne importi  (CWE-770 / OWASP API4)
- Dove: `js/spotify-import.js:95-110` (`readPlaylist`: `scanned = min(items, 5000)`, ogni brano valido va in `tracks`), `js/spotify-import.js:165-185` (`combineSpotifyFiles`), `js/spotify-import.js:236` (`slice(0, maxItems)` solo alla fine); `js/config.js:87-89` (20 file × 200 playlist × 5.000 elementi), `js/config.js:80` (5 MB per file).
- Problema: il file è limitato a 5 MB, ma un brano minimo (`{"trackName":"a"}`) occupa meno di 20 byte: un file contiene fino a circa 250.000 brani validi, e 20 file arrivano a oltre 5 milioni di oggetti `{ title, artist, album }` tenuti in `combined` finché l'utente non conferma o annulla. Poi `planSpotifyImport` ne conserva al massimo 50 × 500 = 25.000.
- Scenario di attacco: l'utente sceglie file ricevuti da altri (per esempio un finto "Playlist1.json"). Un telefono con poca memoria chiude la scheda o rallenta. Nessun dato viene scritto e nessuna chiave esce; l'effetto è un blocco locale che si risolve ricaricando la pagina. Per questo la gravità è Bassa.
- Fix consigliata: in `readPlaylist` smettere di accumulare a `MAX_IMPORTED_PLAYLIST_ITEMS` brani per playlist e contare gli altri in `overLimit` (esiste già `overLimit` in `planSpotifyImport`, si può spostare lì il calcolo); in `combineSpotifyFiles` smettere di aggiungere playlist oltre `MAX_PLAYLISTS`. Il riepilogo continua a dire quanti brani sono oltre i limiti. Test: un file con 100.000 brani in una playlist produce `tracks.length === 500` e `dropped === 99.500`.
- Stato: confermato (lettura del codice; consumo reale di memoria non misurato).
- Impatto UX della fix: nessuno (il riepilogo mostra gli stessi numeri).

### S-SP-02 · [BASSA] Se la playlist sparisce durante un lotto, le ricerche rimaste partono lo stesso e consumano quota  (CWE-754 / OWASP API4)
- Dove: `js/match-batch.js:30-32` (`save` ritorna `not-found` e il ciclo fa `continue` senza fermarsi), `js/ui/playlist-match-detail.js:377` (`shouldStop` non controlla se la playlist esiste), `js/playlists.js` `getPlaylist`/`js/playlist-match.js:77-80` (`update` usa lo stesso `not-found` per "playlist assente" e "brano assente").
- Problema: `not-found` vale sia per un brano tolto (caso previsto: salta) sia per una playlist eliminata. Nel secondo caso ogni brano successivo costa comunque una ricerca da 100 unità, poi il risultato è scartato.
- Scenario di attacco: nessun attaccante. Percorso plausibile: l'utente importa, apre la playlist, avvia un lotto da 50 e, mentre la prima richiesta è in corso, tocca "Annulla" nel toast dell'importazione (`offerUndo`, valido finché lo stato non cambia: la prima ricerca salvata lo invalida, quella in corso no). `undo()` toglie la playlist, la pagina resta montata (`store.subscribe` ridisegna "non trovata") e il lotto fa fino a 49 ricerche inutili: fino a 4.900 unità su 10.000 della quota giornaliera, che serve anche a Cerca.
- Fix consigliata: in `mountMatchDetail`, `shouldStop: () => state.stop || destroyed || document.hidden || store.find(id) === null`. In alternativa in `runMatchBatch` distinguere `reason: 'playlist-missing'` e terminare. Test: lotto di 3 brani in cui la playlist viene rimossa durante la prima ricerca: una sola chiamata a `search`.
- Stato: probabile (il percorso del toast Annulla dipende dalla durata del toast e dal tempo di una richiesta; il codice non lo impedisce).
- Impatto UX della fix: nessuno.

### S-SP-03 · [INFO] `rowKey` di un brano normale può coincidere con l'`uid` di un brano di Spotify  (CWE-1288)
- Dove: `js/ui/match-row.js:16` (`item.spotify?.uid ?? \`v-${item.id}\``), `js/config.js` `SPOTIFY_UID_PATTERN = /^[\w-]{1,24}$/`.
- Problema: un `uid` letto da un file di backup può essere `v-` più 11 caratteri, cioè lo stesso testo del `rowKey` di un brano normale della stessa playlist. `ensureUids` rende unici solo gli `uid` tra loro. Due righe avrebbero lo stesso `data-id`/`data-focus` e il focus o il menu aperto andrebbero sull'altra.
- Scenario di attacco: file di backup costruito apposta. Effetto solo estetico (focus e menu), nessuna escalation.
- Fix consigliata: dare alle chiavi prefissi diversi (`s-${uid}` e `v-${id}`) oppure far rifiutare a `SPOTIFY_UID_PATTERN` gli `uid` che iniziano con `v-`.
- Stato: confermato (lettura del codice). Impatto UX: nessuno.

### S-SP-04 · [INFO] Il nome del file scelto non passa da `cleanText` prima di comparire nei messaggi  (CWE-451)
- Dove: `js/ui/spotify-import-view.js:117` (solo troncamento a 60 caratteri), `js/ui/match-messages.js` `spotifyFileError` (`«${name}»`).
- Problema: il nome resta com'è, con eventuali caratteri di direzione (U+202E) o invisibili. Va in `textContent`, quindi non c'è XSS: un nome come `Playlist1\u202Etxt.json` può apparire con l'ordine invertito nel messaggio d'errore.
- Scenario di attacco: file ricevuto da terzi con un nome costruito per sembrare diverso. Danno solo visivo.
- Fix consigliata: `cleanText(file.name, 60)` (già esportata da `playlists.js`) al posto del troncamento manuale.
- Stato: confermato. Impatto UX: nessuno.

### S-SP-05 · [INFO] `tests/helpers/fake-dom.js` e gli altri test saranno pubblicati con l'app  (CWE-540)
- Dove: `tests/helpers/fake-dom.js` (non tracciato); `tests/*.test.js` (già tracciati). Nessun riferimento da `index.html` o `js/`.
- Problema: Pages pubblica tutto il repository. Il file è un DOM finto in Node, senza segreti e senza effetti se non viene importato. La CSP (`script-src 'self'`) permetterebbe di caricarlo solo da una pagina che lo includa, e non ne esiste una. Lo stesso vale per `docs/` e `prototipo/` (RR-08, S-F3).
- Scenario di attacco: nessuno oggi. Un futuro `<script>` o `import` verso un file di test lo renderebbe attivo con globali finti.
- Fix consigliata: nessuna obbligatoria. Opzionale: un test statico che vieti riferimenti a `tests/` da `index.html` e da `js/`, e che `fake-dom.js` non contenga stringhe tipo `AIza`.
- Stato: confermato. Impatto UX: nessuno.

## Note positive verificate
- Il campo `spotify` ha un solo punto di ricostruzione (`parseSpotifyMeta`), usato da `localStorage`, import di backup e `update()` dopo ogni modifica: stato e id restano coerenti (`da-abbinare` ⇔ `id` nullo).
- `useAlternative` accetta solo un id già presente nelle alternative salvate; `useVideoLink` richiede un id valido; `confirmItem` cambia solo `da-confermare`.
- Un risultato di ricerca copia in `trimAlt` solo `id`, `title`, `channel`, `live` (nessun campo di Google passa oltre) e gli id si deduplicano.
- Il tetto di 500 brani vale solo per `source: 'spotify'`; la coda resta a 200 (`MAX_QUEUE_LENGTH`) e `addToQueue`/`playAll` dichiarano nel toast i brani saltati.
- Salvataggio pieno (`storage-full`): `append` e `update` non cambiano lo stato; il lotto si ferma con un banner senza perdere quanto già salvato.
- Il README (sezione Privacy) dice che a Google/YouTube arrivano titolo e artista: coincide con il codice (`album` non è mai nella query). La query può essere modificata dall'utente prima dell'invio.

## Test di sicurezza consigliati da automatizzare
- `readPlaylist`: 100.000 elementi validi → al più 500 brani conservati e il resto contato (S-SP-01).
- `runMatchBatch` con `save` che restituisce `not-found` perché la playlist non esiste (`shouldStop` vero): una sola chiamata a `search` (S-SP-02).
- `parseImport`/`restorePlaylists` con `uid` `v-AAAAAAAAAAA` e `__proto__`, `constructor` come chiavi di `spotify`: nessun errore, `rowKey` uniche (S-SP-03).
- `parseSpotifyFile` con `__proto__` come chiave di playlist, di elemento e di `track`; con `trackName` numerico, array o oggetto; con 5 MB + 1 byte: scartati senza eccezioni.
- `queryTitle`/`isLiveTitle` con 200 ripetizioni di `" - 2011 "`, `" remaster "` e `"live"`: terminano in meno di 50 ms.
- `searchForMatch` con `fetch` che rifiuta con un `Error` il cui messaggio contiene `key=AIza…`: `ApiError('network')`, e `String(error)` senza `key=`.
- Controllo statico: `index.html` e `js/` non fanno riferimento a `tests/`; la CSP resta senza origini oltre a `www.youtube.com`, `www.googleapis.com`, `i.ytimg.com`.
- Nessun percorso passa `id: null` o un id non valido a `ctx.playAll`, `ctx.addToQueue`, `ctx.playNow`, `thumbnailUrl` (test con una playlist importata solo di brani `da-abbinare`: "Riproduci tutti" non chiama il player).
