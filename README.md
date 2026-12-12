# myMPlayer

Player personale di musica e podcast che usa YouTube, pensato per il telefono (testato su Brave per Android). È una pagina statica in HTML, CSS e JavaScript puro: nessun framework, build o server. La riproduzione usa il player ufficiale incorporato di YouTube. Versione 1.2.0.

## Funzioni

- **Cerca**, con due schede: **Musica** e **Podcast** (Episodi e Serie). Il tocco su un risultato lo riproduce subito; il pulsante **Azioni** (⋯) apre in linea sotto la riga **Aggiungi in coda**, **Aggiungi a playlist…** e, per i podcast, **Segna come ascoltato**. **Riproduci tutti** e **Aggiungi tutti a playlist** compaiono sopra gli elenchi con almeno due brani. Ogni serie ha il pulsante **Segui** / **Segui già** (anche nel dettaglio della serie).
- **Quota e cache.** In Impostazioni una stima locale della quota giornaliera di YouTube (100 ricerche, 10.000 altre unità; si azzera a mezzanotte del Pacifico, circa le 09:00 in Italia). I risultati si tengono in cache per 24 ore (al massimo 40 ricerche); gli elenchi di episodi dei podcast seguiti per 6 ore (al massimo 20 serie, conservati più a lungo solo per consultarli quando manca la rete o la quota). La cache non contiene coda, playlist, podcast seguiti o chiave e si svuota dal pulsante in Impostazioni: i podcast seguiti restano.
- **Link incollato.** Il blocco "Incolla un link YouTube" compare in Cerca quando manca la chiave o la quota di ricerca è esaurita. Link, coda, playlist e riproduzione funzionano anche senza chiave; solo ricerca e titoli arricchiti la richiedono.
- **Coda** (Libreria > Coda): fino a 200 brani, brano corrente evidenziato, **Rimuovi**, **Riordina** (Sposta su/giù), **Svuota** con conferma e **Annulla** per 8 secondi, **Salva coda come playlist**. Un video non incorporabile viene saltato. Alla fine dell'ultimo brano compare "Fine della coda". Coda e brano corrente si salvano e tornano all'avvio in stato "pronto": non parte nulla da solo.
- **Playlist** (Libreria > Playlist): fino a 50 playlist da 200 brani (500 per quelle importate da Spotify), nomi da 1 a 60 caratteri, senza duplicati. Rinomina, elimina (con Annulla), riordina, riproduci tutte, aggiungi tutto in coda.
  - **Esporta (JSON)** scarica `myMPlayer-playlist-AAAA-MM-GG.json`. Contiene solo playlist e brani: niente chiave, cache, quota o impostazioni. Dalla versione 1.2.0 il file ha `version: 2` e include anche i brani di Spotify non ancora abbinati (titolo, artista, album, stato) e, per quelli non ancora confermati, le alternative salvate. I file della versione 1 si importano ancora.
  - **Importa un backup di myMPlayer** (`.json`, fino a 5 MB). Il file non è fidato: si legge solo ciò che è previsto. Dopo la scelta compare un riepilogo con **Unisci**, **Salta i nomi già presenti**, **Sostituisci tutto…** (toglie tutte le playlist attuali, chiede conferma e offre Annulla per 8 secondi) e **Annulla**. Se scegli per sbaglio un file di Spotify, l'errore indica il campo giusto.
- **Importa da Spotify** (Libreria > Playlist, gruppo sopra "Backup"). Porta le tue playlist di Spotify come playlist dell'app, con i brani "da abbinare" (titolo, artista, album, nessun video).
  - **Come scaricare i dati da Spotify:** spotify.com > Account > Privacy > **Scarica i tuoi dati**. Chiedi i "Dati dell'account": Spotify li manda per email, di solito in pochi giorni (può servire più tempo). Nello zip cerca i file che iniziano con `Playlist` (`Playlist1.json`, `Playlist2.json`…), poi sceglili tutti insieme nel campo "File delle playlist" (fino a 20 file, 5 MB l'uno). **Il formato del file non è stato verificato su un file reale**: il lettore segue la descrizione ufficiale e tollera piccole varianti; se un file non viene riconosciuto, l'errore lo dice.
  - Prima di importare compare un riepilogo (nessuna richiesta di rete): playlist e brani, brani locali ed episodi di podcast ignorati, playlist vuote non importate, nomi che diventano "Nome (2)", brani oltre i limiti. Le playlist importate hanno **Annulla** per 8 secondi. I brani ripetuti si importano entrambi; il file resta sul telefono.
  - **Limiti:** 500 brani per playlist importata (le altre restano a 200), 50 playlist in tutto. La coda resta a 200: "Riproduci tutti" ne mette quanti ne entrano e lo dice. Il salvataggio è in `localStorage` (circa 5 MB per l'intero sito): se lo spazio finisce compare un messaggio e nulla di quanto già salvato va perso.
  - **Abbinamento ai video** (nel dettaglio della playlist). "Abbina i prossimi 10, 25 o 50 brani" cerca su YouTube `artista titolo` (senza il suffisso "Remaster/Remastered") una ricerca alla volta, solo musica incorporabile, e salva fino a 5 risultati per brano. Parte solo dal pulsante, solo mentre la pagina è aperta e in primo piano; **Ferma** termina dopo la richiesta in corso, uscire dalla pagina o mettere l'app in background ferma il lotto, e dopo ogni brano il risultato è salvato. A quota esaurita il lotto si ferma e non riparte da solo.
  - **Quota:** ogni brano usa **1 ricerca (100 unità)** del limite giornaliero, in comune con Cerca (circa 100 ricerche al giorno; si azzera a mezzanotte del Pacifico, verso le 09:00 in Italia). Per 500 brani servono quindi circa 5 giorni. L'abbinamento non usa la cache di Cerca; "Cerca di nuovo" e "Cerca ora" usano 1 ricerca, "Usa questo", "Incolla un link" e "Conferma" nessuna.
  - **Filtro "live":** si scartano i risultati con "live" come parola intera nel titolo (Live, LIVE, "Live at…", "- Live"; non Olive, Alive, Deliver, Lively), a meno che anche il titolo di Spotify lo contenga. Se restano solo video live il brano rimane "Da abbinare" ("Trovati solo video live") e puoi sceglierne uno a mano dal pannello Azioni ⋯.
  - **Stati:** "Da abbinare" (nessun video), "Da confermare" (video scelto dall'app: si riproduce, **Conferma** in riga) e "Abbinato". I brani senza video non entrano in coda. Dal pannello Azioni ⋯: altre versioni dalla stessa ricerca (senza nuove ricerche), cerca di nuovo con testo modificabile, incolla un link, aggiungi in coda o a una playlist, rimuovi.
- **Podcast.** Un brano è un episodio se arriva dalla scheda Podcast o se lo segni tu (Libreria > Coda > Azioni > **Segna come podcast**).
  - **Riprendi dal punto:** la posizione degli episodi si salva (alla pausa, al cambio brano, a fine episodio, in background e ogni 10 secondi mentre suona). Riavviando un episodio compare "Riprendi da 12:34" con **Dall'inizio**.
  - **Velocità:** un pulsante nel mini-player passa tra 0,75 · 1 · 1,25 · 1,5 · 1,75 · 2×. La scelta si ricorda; la musica va sempre a 1×.
  - **−15 s / +30 s** nel mini-player e nella notifica del telefono (Media Session).
  - **Ascoltati:** un episodio è ascoltato oltre il 95 % o a fine episodio. Compare "Ascoltato" nelle liste e in Libreria > Podcast ("In corso" e "Finiti").
  - **Podcast seguiti** (Libreria > Podcast). In Cerca > Podcast > Serie tocca **Segui** su una serie (nessuna richiesta, si salva solo sul telefono; **Non seguire più** ha Annulla per 8 secondi, massimo 100 seguiti). In Libreria > Podcast il gruppo **Seguiti** li elenca in ordine alfabetico con "N da ascoltare" (calcolato in locale da cache e ascolti: l'elenco non fa mai richieste) e "Aggiornato 2 ore fa". Il tocco apre il dettaglio (`#/libreria/podcast/<id>`; Indietro di Android torna all'elenco): gruppi **In corso** e **Da ascoltare**, dal più recente per data di pubblicazione, **Riproduci tutti** e **Aggiungi tutti in coda** (solo In corso e Da ascoltare) e **Mostra anche ascoltati**.
  - **Costo in quota.** Il dettaglio scarica gli episodi solo se la cache ha più di 6 ore o manca, oppure con **Aggiorna**. Ogni pagina da 50 episodi costa 1 unità (non una ricerca): fino a 10 richieste per 500 episodi, il massimo scaricato; oltre, una nota avvisa che i più recenti potrebbero mancare. Se la quota è esaurita o manca la chiave resta l'elenco in cache.
- **Riprendi sul passaggio automatico.** Quando YouTube passa da solo a un episodio che avevi già iniziato, l'episodio parte da 0 e compare il toast "Riprendi da 12:34" con il pulsante **Vai**.
- **Libreria** con tre segmenti: **Coda**, **Playlist**, **Podcast** (`#/libreria/ascoltati` porta ancora qui).
- Orizzontale: video e barra di navigazione a sinistra, schermata e mini-player a destra.

## Creare la chiave API di YouTube

La ricerca usa la YouTube Data API v3.

1. Apri la [Google Cloud Console](https://console.cloud.google.com/) e crea un progetto.
2. In "API e servizi > Libreria" abilita **YouTube Data API v3**.
3. In "API e servizi > Credenziali" scegli "Crea credenziali > Chiave API".
4. Modifica la chiave e imposta le restrizioni:
   - **Restrizioni delle applicazioni: Referrer HTTP**, con `https://<utente>.github.io/<repo>/*`. Esempio: `https://spawn81.github.io/myMPlayer/*`.
   - **Restrizioni delle API: solo YouTube Data API v3.**
5. Non attivare la fatturazione: al massimo si esaurisce la quota giornaliera.
6. In myMPlayer apri **Impostazioni**, incolla la chiave e tocca **Salva**.

La chiave resta solo in `localStorage` di questo browser. Non scriverla nel codice, nel README o in un commit: il repository è pubblico.

**Origine condivisa.** Tutti i repository Pages dello stesso account stanno sulla stessa origine (`https://<utente>.github.io`) e condividono `localStorage`. Il referrer limita la chiave a quell'indirizzo, ma una pagina qualsiasi dello stesso account potrebbe leggerla. Pubblica sotto lo stesso account solo repository di cui ti fidi.

## Pubblicare su GitHub Pages

1. Crea un repository **pubblico** e carica i file del progetto.
2. In **Settings > Pages** scegli "Deploy from a branch", branch `main`, cartella `/ (root)`.
3. Dopo qualche minuto il sito è su `https://<utente>.github.io/<repo>/`.

I percorsi sono relativi, quindi funziona sotto il nome del repository. Non aprire `index.html` come file: YouTube rifiuta il player senza un indirizzo web (errore 153).

## Installare sulla Home in Brave (Android)

1. Apri l'indirizzo del sito in Brave.
2. Menu (tre puntini) > **Aggiungi a schermata Home** (o "Installa app").
3. Apri l'app dall'icona.

## Riproduzione a schermo spento

**Su Android togli le restrizioni batteria a Brave.** Senza questo passaggio, dopo alcuni minuti a schermo spento il sistema sospende il browser e il brano successivo resta in caricamento.

- Percorso tipico: **Impostazioni > App > Brave > Batteria > Senza restrizioni**.
- I nomi cambiano con il produttore: "Nessuna restrizione" / "Illimitato" (Pixel, Samsung: Batteria > "Non ottimizzata" o "Non mettere in stop"), "Avvio automatico" e "Attività in background" (Xiaomi, Huawei, Oppo), "Ottimizzazione batteria" > Brave > "Non ottimizzare".
- Avvia la riproduzione prima di bloccare il telefono.

## Limiti noti

- **Passaggio automatico:** quando YouTube passa da solo a un episodio già iniziato, questo parte da 0. Il cambio brano lo decide il player di YouTube: farlo decidere alla pagina romperebbe la riproduzione a schermo spento. Per questo c'è il toast "Riprendi da…". Toccando l'episodio in coda o in Podcast si riprende dal punto salvato.
- **Modifiche alla coda mentre suona** (aggiungere, rimuovere, riordinare) causano un breve stacco di circa un secondo, perché la playlist del player viene ricaricata.
- **Cache del browser:** dopo ogni pubblicazione, GitHub Pages fa tenere i file al browser per circa 10 minuti. Se non vedi le novità, aspetta e controlla la versione in **Impostazioni > Informazioni**.
- **Serie lunghe:** si scaricano al massimo 500 episodi per serie. Oltre, YouTube non garantisce l'ordine della playlist e i più recenti potrebbero mancare.
- **Import da Spotify:** il formato del file non è verificato su un file reale; la durata dei video non è nota (la ricerca non la restituisce), quindi la durata totale di una playlist importata non si mostra; con la schermata spenta il lotto può rallentare o fermarsi (tieni lo schermo acceso).
- Una posizione sotto i 10 secondi non si salva. Un episodio ascoltato non cambia da solo, solo a mano.

## Registro eventi (diagnostica temporanea)

In **Impostazioni > Registro eventi** l'app conserva gli ultimi 200 eventi di riproduzione: stato del player, errori, cambi brano, comandi inviati al player, azioni dalla notifica, visibilità della pagina, ciascuno con ora e stato dello schermo. Serve a capire cosa succede a schermo spento ed è pensato per essere rimosso a diagnosi finita.

- **Contiene** gli id dei video riprodotti (una cronologia di ascolto): non pubblicarlo. **Non contiene** la chiave API: i testi `key=...` e `AIza...` vengono oscurati prima del salvataggio.
- Si salva in `localStorage` (`myMPlayer.eventLog`).
- **Copia** mette il testo negli appunti (poi incollalo dove serve); **Svuota** lo cancella.
- Per rimuoverlo: `js/event-log.js`, `js/diagnostics.js`, `js/ui/event-log-view.js`, `css/diagnostics.css`, `tests/event-log.test.js`, le chiamate `logEvent` e il gruppo in `js/ui/settings-screen.js`. Prima svuotalo, perché il valore resta nel browser.

## Sviluppo

Serve Node 20 o superiore, nessuna dipendenza. `npm test` esegue `node --test tests/*.test.js` sui moduli puri, sulle schermate dell'import e dell'abbinamento (con un piccolo DOM finto in `tests/helpers/fake-dom.js`, non un browser) e su controlli statici del sorgente (nessun `innerHTML`, `eval` o `console.`, import ed export coerenti, metodi di `ctx` esistenti).

```
index.html            pagina, CSP in <meta>, mini-player e barra
manifest.webmanifest  app installabile
css/                  tokens, base, components, screens, diagnostics
icons/                icone 192, 512 e maskable (PNG opachi)
js/main.js            player, coda, ctx per le schermate
js/*.js               moduli puri: coda, playlist, progressi, seguiti, episodi delle serie, api, cache, quota, url, import da Spotify e abbinamento (spotify-import, spotify-match, playlist-match, match-batch)
js/ui/                schermate e componenti (solo DOM, testo con textContent)
tests/                test Node (helpers/ contiene il DOM finto)
docs/                 brief di design e relazioni di sicurezza
```

Il codice è in italiano per i testi dell'interfaccia e in inglese per gli identificatori.

## Sicurezza

- La chiave API sta solo in `localStorage`, validata in lettura e scrittura; in Impostazioni se ne vedono solo le ultime 4 cifre. Non entra in export, cache, registro o messaggi d'errore.
- Content Security Policy in `index.html`: niente script o stili inline, niente `unsafe-eval`, script solo da `'self'` e `https://www.youtube.com`, connessioni solo a `googleapis.com` e `youtube.com`.
- Nessun dato viene inviato ad altri che a Google/YouTube (ricerche e player). Dell'import da Spotify arrivano a YouTube solo titolo e artista di ogni brano, quando lo abbini; il file resta sul telefono. Nessuna analisi, nessun server proprio.
- Tutto il testo esterno (API, player, file importati, `localStorage`) entra nella pagina con `textContent`. I link incollati si validano con `new URL()` e un elenco di host ammessi, e si usa solo l'id del video.
- Le relazioni di sicurezza sono in `docs/security/`.
