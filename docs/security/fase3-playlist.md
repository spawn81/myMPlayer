# Revisione di sicurezza: fase 3 (playlist, import/export JSON)

## Esito: APPROVATO CON RISERVE

Nessun finding Critico o Alto. Restano un finding Basso, alcune note Info e una verifica da fare nel browser (download con CSP).

Scope esaminato: `js/playlist-io.js`, `js/playlists.js`, `js/playlist-store.js`, `js/config.js`, `js/queue.js` (percorso verso il player), `js/url.js`, `js/storage.js`, `js/main.js` (wiring store e `ctx`), `js/ui/download.js`, `js/ui/playlists-view.js`, `js/ui/playlist-detail.js`, `js/ui/playlist-picker.js`, `js/ui/playlist-forms.js`, `js/ui/library-screen.js`, `js/ui/messages.js`, `js/ui/dom.js`, `index.html` (CSP), `docs/security/fase1-ricerca.md`, titoli dei test in `tests/playlist-io.test.js` e `tests/playlists.test.js` (solo grep, non letti per intero).
Regole di progetto (`team-agenti`, `stack-web`): già in contesto, non riletti da `.kiro/steering/`.

Non verificato:
- Comportamento reale nel browser: download via Blob con la CSP attuale (Chrome, Firefox, Safari iOS), selettore file su iOS, violazioni CSP in console. Non avvio server né browser. Vedi S-02.
- `npm test`: non eseguito. Questo ruolo non lancia test; l'esito dei test non è confermato da me.
- `js/ui/mini-player.js`: riga 49 (`cover.src = url`) non riletta in questa fase; la fase 1 l'aveva verificata (URL da `thumbnailUrl`/`safeThumbnailUrl`).
- `git status` risulta vuoto: i file della fase 3 sono già tracciati o ignorati; non ho controllato la storia di git.

Comandi eseguiti (solo lettura): `grep -rnE` sui sink DOM (`innerHTML`, `outerHTML`, `insertAdjacent`, `document.write`, `eval(`, `new Function`, `srcdoc`, `console.`, assegnazioni a `.href`/`.src`/`location`) in `js/`: nessun sink con dati importati. Unici `.src`: `mini-player.js:49` (fase 1), `youtube-player.js:39` (costante) e `:94` (costante + parametri). `grep -n` per numeri di riga. `git status --short`: vuoto. Nessun `npm audit`: nessuna dipendenza né lockfile (`package.json` contiene solo lo script di test).

## Sintesi dei punti richiesti

| Area | Esito |
|---|---|
| Import: whitelist dei campi | Conforme. `sanitizePlaylist` e `parseStoredItem` (`playlists.js:57-108`) costruiscono oggetti nuovi con soli `id`, `title`, `channel` / `name`, `items`. Campi extra (`url`, `html`, `apiKey`, `kind`…) ignorati. Test: `playlist-io.test.js:136`. |
| Prototype pollution | Conforme. Ogni lettura da dato non fidato passa da `own()` (`Object.hasOwn`, `playlists.js:29-31`) e ogni oggetto restituito è un literal nuovo. Nessun `Object.assign`/merge/`for...in` sui dati importati. `__proto__` e `constructor` come nomi di playlist restano testo. Test: `playlist-io.test.js:143-167`, `playlists.test.js:258`. |
| Limiti | Conforme. File: `file.size > MAX_IMPORT_BYTES` prima della lettura (`playlists-view.js:264`) e di nuovo sui byte reali in `parseImport` (`playlist-io.js:71`), 1 MB. Playlist: 50 (`MAX_PLAYLISTS`). Brani: 200 per playlist. Nome: 60. Titolo/canale: 200. JSON troppo annidato: `JSON.parse` dentro `try/catch` (`playlist-io.js:73-77`). Cicli sul contenuto limitati dai byte del file (al massimo centinaia di migliaia di elementi banali). |
| Export senza chiave né cache | Conforme. `buildExport` (`playlist-io.js:41-52`) copia a mano solo `app`, `version`, `exportedAt`, `playlists[id, name, items[id, title, channel, kind]]`. Nessuna lettura di `storage.js`/`STORAGE_KEYS`. Test: `playlist-io.test.js:34`. |
| Id verso iframe e immagini | Conforme. Ogni brano importato ha `id` valido (`isValidVideoId`, `^[\w-]{11}$`, `playlists.js:62`, `:67`). Verso la coda, `addItems`/`insertManyAfterCurrent`/`playItem` ricontrollano l'id (`queue.js`), `restoreQueue` anche. Al player arrivano solo `queueOps.idsOf(queue)` (`main.js`). Copertine: `thumbnailUrl(item.id)` costruisce `https://i.ytimg.com/vi/<id>/mqdefault.jpg` solo se l'id è valido (`url.js:57`, `playlist-detail.js:35`). Un id come `constructor` (11 caratteri) è ammesso ma usato solo in `Set`, mai come chiave di oggetto. |
| Id delle playlist e hash | Conforme. Gli id del file non si usano (`planImport` ne genera di nuovi, `playlist-io.js:138`). Gli id letti da `localStorage` devono rispettare `^[\w-]{1,40}$` (`playlists.js:103`), altrimenti se ne genera uno. L'`href` `#/libreria/playlist/<id>` (`playlists-view.js`, riga `open`) contiene quindi solo caratteri sicuri; `parseLibraryPath` ricontrolla (`library-screen.js:19-20`). |
| Sink DOM | Conforme. Nessun `innerHTML`. Il testo importato entra con `textContent` (`dom.js:12`) o in attributi non eseguibili (`aria-label`, `data-id`, `data-focus`). `CSS.escape` nei selettori `data-focus`. `createNameForm` usa `input.value`, non HTML. |
| `localStorage` (`myMPlayer.playlists`) | Conforme. `restorePlaylists` (`playlists.js:240-262`) richiede `v === 1`, ricostruisce tutto con `sanitizePlaylist`, rende unici nomi e id, applica i limiti. Se il contenitore è anomalo, stato vuoto. `main.js` passa `isObject` come validatore, ma la validazione vera è nel restore. |
| Selettore file | Conforme. `accept` è solo un suggerimento; il contenuto si valida sempre come JSON dell'app. Il file si legge con `file.text()` (nessun `FileReader` con URL, nessun `eval`). Nessun salvataggio del file originale. |
| Blob e `createObjectURL` | Conforme con nota. `Blob` + `<a download>` con nome file generato (solo `[a-z0-9-]`, `playlist-io.js:25-33`). L'URL si revoca dopo 30 s e subito in caso di errore (`download.js:16-19`). Nota S-04 sul tipo MIME. |
| CSP e download | Nessuna modifica necessaria alla CSP. Vedi S-02. |

## Finding

### S-01 · [BASSA] Caratteri invisibili non rimossi da nomi e titoli importati  (CWE-451 / CWE-1007)
- Dove: `js/playlists.js:24` (`UNSAFE_CHARS`), `:33-42` (`cleanText`), `:154-160` (`validateName`).
- Problema: `UNSAFE_CHARS` elimina caratteri di controllo e di direzione (`U+200E/F`, `U+202A-E`, `U+2066-9`), ma non spazi a larghezza zero e simili: `U+200B-200D`, `U+2060`, `U+00AD`, `U+061C`, `U+180E`, `U+3164`, tag Unicode `U+E0000-E007F`. `\s` in JS non li copre. Un nome come `"\u200B"` supera il controllo "vuoto" (`playlists.js:98`, `:156`) e viene mostrato come riga vuota. Due nomi che differiscono solo per un carattere invisibile aggirano il controllo dei duplicati (`nameKey`).
- Scenario di attacco: un file di export manipolato (o condiviso da terzi) crea playlist con nome apparentemente vuoto o "duplicate" senza che l'utente lo veda. Nessuna esecuzione di codice, nessun XSS (il rendering è `textContent`). Impatto: confusione dell'interfaccia e difficoltà a riconoscere playlist da eliminare. Uso personale: improbabile.
- Fix consigliata: estendere la classe, per esempio
  ```js
  const UNSAFE_CHARS = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\u3164\ufeff\ufff9-\ufffb]|[\u{e0000}-\u{e007f}]/gu;
  ```
  (con flag `u`; verificare che `\s` e il resto del flusso restino invariati) e aggiungere un test: nome `"\u200B"` → `nothing-valid`/`empty`; `"A\u200BB"` uguale a `"AB"` o scartato.
- Stato: confermato (lettura del codice; non eseguito).
- Impatto UX della fix: nessuno.

### S-02 · [DA VERIFICARE] Download Blob con la CSP attuale
- Dove: `index.html:5`, `js/ui/download.js:10-14`.
- Valutazione: la CSP in `<meta>` non ha `navigate-to` (rimosso dallo standard) e un `<a download href="blob:...">` non è una richiesta di `script-src`, `img-src`, `connect-src` o `frame-src`. In Chrome e Firefox non dovrebbe servire alcuna direttiva per `blob:`. Aggiungere `blob:` a `default-src`, `script-src` o `connect-src` allargherebbe la CSP senza motivo e **non va fatto**.
- Da fare nel browser: esportare da Chrome desktop, Chrome Android, Firefox, Safari iOS e controllare che il file si scarichi e che la console non mostri "Refused to ...". Su Safari iOS il file può aprirsi in una scheda invece di scaricarsi (comportamento del browser, non CSP). Se un browser bloccasse il download, riferire il messaggio esatto prima di toccare la CSP.
- Altre direttive della CSP attuale: coerenti con la fase 3. `form-action 'none'` non interferisce col selettore file (nessun invio di form). `img-src` non ha `data:` (già tolto rispetto alla fase 1). Restano aperti i punti di fase 1 (S-02 di allora: `script-src` con host intero; S-03: `frame-ancestors` non applicabile in `<meta>`).
- Stato: da verificare.
- Impatto UX della fix: nessuno.

### S-03 · [INFO] Lettura asincrona del file: un file vecchio può sostituire quello nuovo  (CWE-362)
- Dove: `js/ui/playlists-view.js:260-282`.
- Problema: dopo `await file.text()` (`:271`) il gestore non controlla che il file selezionato sia ancora lo stesso. Se l'utente sceglie il file A e subito il file B, la lettura di A (più lenta) può finire dopo B e impostare `pending` con il riepilogo di A (`:281`). Il pulsante "Unisci" importerebbe A mentre il campo mostra B.
- Scenario di attacco: nessuno; errore di coerenza. Entrambi i file sono scelti dall'utente e validati allo stesso modo.
- Fix consigliata: tenere un contatore o confrontare `fileInput.files?.[0] === file` dopo l'`await`; se diverso, uscire senza toccare `pending`.
- Stato: confermato (lettura del codice).
- Impatto UX della fix: nessuno.

### S-04 · [INFO] Hardening minore di download ed export
- Dove: `js/ui/download.js:7-14`, `js/playlist-io.js:41-52`, `js/playlist-io.js:116-143`, `js/playlists.js:193-198`.
- Punti:
  1. Il Blob usa `type: 'application/json'` senza `charset`. Il JSON è UTF-8 per specifica, quindi accettabile; `application/json;charset=utf-8` rende il tipo esplicito.
  2. `downloadText` accetta qualsiasi `filename`. Oggi i chiamanti passano solo `exportFileName` (nome ASCII da `slug`), quindi non c'è rischio. Se in futuro il nome venisse da altro input, i browser sanificano comunque il nome, ma conviene tenere la funzione chiamata solo con nomi generati.
  3. L'export contiene gli id locali delle playlist (`playlist-io.js:46`), che l'import ignora. Innocui; si possono togliere per non esporre dettagli interni.
  4. `planImport` (`:138`) non controlla che l'id prodotto da `makeId` rispetti `PLAYLIST_ID_LOCAL_PATTERN` (lo fa invece `freshId`, `playlists.js:115`), e `appendPlaylists` non ricontrolla id e nomi. Oggi `makeId` è `generateId` e produce id validi; è solo difesa in profondità. Se la rotta `#/libreria/playlist/<id>` dovesse mai ricevere un id fuori pattern, `parseLibraryPath` lo scarterebbe comunque.
- Stato: confermato (osservazioni, nessun percorso di exploit).
- Impatto UX della fix: nessuno.

### S-05 · [INFO] Spazio di `localStorage` e più schede
- Dove: `js/playlist-store.js:14-22`, `js/storage.js:30-40`.
- Problema: 1) il caso peggiore consentito dai limiti (50 playlist × 200 brani × circa 400 caratteri) supera la quota di `localStorage` (circa 5 milioni di caratteri) insieme a coda e cache. La condizione è gestita: `write` ritorna `'full'`, la modifica si annulla e l'utente riceve `storageFull` (`playlist-store.js:15-16`, `messages.js`). 2) Lo stato è in memoria e non c'è un listener `storage`: due schede aperte si sovrascrivono a vicenda in silenzio (perdita di dati, non di sicurezza).
- Fix consigliata: opzionale. Ascoltare l'evento `storage` per `myMPlayer.playlists` e rileggere lo stato, oppure documentare il limite.
- Stato: confermato.
- Impatto UX della fix: nessuno.

## Punti positivi verificati
- Nessun sink DOM con dati importati o letti da `localStorage`.
- Il file importato non viene mai copiato così com'è: si ricostruiscono oggetti nuovi e si scartano i campi sconosciuti.
- Gli id di playlist del file non entrano nello stato (se ne creano di nuovi).
- Il flusso `import → store → coda → player` ricontrolla l'id ad ogni passaggio.
- `Blob` URL revocato in tutti i percorsi, incluso l'errore.
- `file.size` e byte reali controllati due volte; `file.text()` solo dopo il primo controllo.
- Nessuna dipendenza esterna aggiunta, nessuna nuova origine nella CSP.

## Test di sicurezza consigliati da automatizzare
- `cleanText`/`validateName`: nomi con `U+200B`, `U+2060`, `U+00AD`, `U+3164`, tag Unicode (S-01).
- `parseImport`: file con `items` di 100.000 elementi (entro 1 MB) e con 50.000 playlist vuote: tempo ragionevole, `discardedItems` corretto.
- `parseImport`: `playlists` con più di `MAX_PLAYLISTS` elementi validi, `version` non intero (`1.5`, `"1"`, `true`), `app` di tipo diverso.
- `restorePlaylists`: contenitore con `v` errato, `playlists` non array, id di playlist non conformi (`"../x"`, `"a b"`, 41 caratteri), nomi duplicati, più di 50 playlist.
- Controllo statico in `npm test`: nessun `innerHTML`/`outerHTML`/`insertAdjacent*`/`console.` sotto `js/` (già consigliato in fase 1).
- Test DOM (se si introduce un ambiente DOM) sul gestore `change` di `playlists-view.js`: due file in sequenza, il secondo vince (S-03).
- `exportFileName`: nomi con `../`, caratteri RTL, emoji, nome vuoto → solo `[a-z0-9-]`.
