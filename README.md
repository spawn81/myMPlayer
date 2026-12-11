# myMPlayer

Player personale di musica e podcast che usa YouTube, pensato per il telefono. È una pagina statica in HTML, CSS e JavaScript puro, senza framework, build o server. La riproduzione usa il player ufficiale incorporato di YouTube.

Stato: fasi 0, 1, 2, 3 e 4 (player, mini-player, ricerca musica e podcast, link incollati, impostazioni, coda, playlist con esporta e importa JSON, podcast con ripresa dal punto, ascoltati, velocità e salti).

## Coda (fase 2)
- Ogni risultato (musica, episodi, episodi di una serie) e il link incollato hanno **Riproduci** e **Aggiungi in coda**. Il tocco su copertina e titolo equivale a Riproduci.
- **Riproduci** mette il brano subito dopo quello corrente e lo avvia (se è già in coda ci passa). La coda esistente non viene sostituita.
- **Aggiungi in coda** accoda in fondo. Un brano già presente non si aggiunge due volte; la coda contiene al massimo 200 brani (`MAX_QUEUE_LENGTH` in `js/config.js`). Se la coda era vuota, il brano aggiunto resta pronto e parte con Play.
- La schermata **Libreria > Coda** mostra l'elenco con il brano corrente evidenziato. Toccando una riga si riproduce da lì. **Rimuovi** toglie un brano (se è quello corrente passa al successivo; se era l'ultimo la riproduzione si ferma). **Riordina** mostra "Sposta su" e "Sposta giù" per ogni riga. **Svuota** chiede conferma sulla pagina.
- **Riproduci tutti** compare sopra gli episodi di una serie (quelli caricati finora) e sopra i risultati di Musica ed Episodi quando i brani sono almeno due. Mette tutti i brani subito dopo quello corrente, nell'ordine dell'elenco, salta quelli già in coda e si ferma a 200 (messaggio "Aggiunti N di M: coda piena"). Parte il primo brano dell'elenco; la coda esistente non viene sostituita. Se il primo brano dell'elenco è già quello in riproduzione non si riavvia: gli altri si accodano dopo di lui e la playlist del player riparte dallo stesso secondo, con lo stesso stato (play o pausa). La playlist del player si ricarica una sola volta.
- **Svuota** chiede conferma e poi mostra un avviso con **Annulla** (`UNDO_CLEAR_MS` in `js/config.js`, 8 s; il tempo si ferma con puntatore o focus sull'avviso). Annulla ripristina coda e brano corrente; il brano torna "pronto" in pausa, dall'inizio. Qualsiasi altra modifica alla coda toglie l'Annulla.
- La coda e il brano corrente si salvano in `localStorage` e si ritrovano all'avvio in stato "pronto": non parte nulla da solo.
- Un video non incorporabile (errori 100, 101, 150) resta in coda con l'etichetta "Non riproducibile" e viene saltato. Dopo l'ultimo compare "Fine della coda".
- Il cambio brano lo fa sempre il player di YouTube: ogni modifica alla coda ricarica la sua playlist una volta sola, conservando brano, secondo e stato (pausa o riproduzione). Mentre un brano suona, aggiungere, rimuovere o riordinare può causare un breve stacco audio (circa un secondo) perché il brano viene ricaricato.

## Playlist (fase 3)
Una playlist è solo un elenco di brani salvato in `localStorage` (chiave `myMPlayer.playlists`, dati con versione). Riprodurla significa mettere i suoi brani nella coda del player: il cambio brano resta sempre affidato a YouTube.
- **Libreria** ha due segmenti, **Coda** e **Playlist**. In Playlist: **Nuova playlist**, elenco con il numero di brani e, per ogni riga, **Azioni** (Rinomina, Elimina). Toccando la riga si apre il dettaglio (`#/libreria/playlist/<id>`).
- **Nomi:** da 1 a 60 caratteri (spazi in testa, in coda e doppi vengono tolti). Due playlist non possono avere lo stesso nome, senza distinguere maiuscole e minuscole: il modulo mostra l'errore.
- **Elimina** chiede conferma sulla pagina (il focus parte su Annulla) e poi mostra un avviso con **Annulla** per 8 secondi. L'annullamento vale finché le playlist non cambiano.
- **Salva coda come playlist:** pulsante in Libreria > Coda.
- **Aggiungi a playlist:** in Cerca (risultati ed episodi di una serie) e in ogni riga della Coda. La scelta della playlist, o la creazione di una nuova, si apre sotto la riga, mai sopra il video. Un brano già presente non si aggiunge due volte.
- **Aggiungi tutti a playlist:** in Cerca, accanto a **Riproduci tutti** (stessi casi: almeno due brani riproducibili in Musica, Episodi o nel dettaglio di una serie, anche da cache). Apre in linea sotto i pulsanti lo stesso selettore delle playlist (con **Nuova playlist…**, o il modulo di creazione se non ne hai), mai una finestra sopra il video. Aggiunge in una sola scrittura tutti i brani mostrati, nell'ordine dell'elenco, saltando quelli già presenti e fermandosi a 200 per playlist; dalla scheda Podcast i brani restano episodi. Esito nell'avviso (e annunciato): "Aggiunti N brani a «Nome» (K già presenti)" oppure "Aggiunti N di M brani a «Nome»: playlist piena". Chiudendo il selettore il focus torna al pulsante.
- **Dettaglio playlist:** **Riproduci tutti** (come nei risultati: i brani vanno subito dopo quello corrente e parte il primo; se è già quello in corso non si riavvia), **Aggiungi tutto in coda**, toccando un brano si riproduce da lì in avanti, **Rimuovi** (con avviso e **Annulla**, come per l'eliminazione di una playlist), **Riordina** (Sposta su e giù, senza trascinamento), **Rinomina**, **Esporta (JSON)** ed **Elimina**.
- **Limiti** (in `js/config.js`): 50 playlist, 200 brani per playlist (come la coda), 60 caratteri per il nome. Se lo spazio del browser si esaurisce la modifica non viene applicata e compare un messaggio.
### Esporta e importa
- **Esporta (JSON)** (in fondo a Playlist per tutte, nel dettaglio per una sola) scarica `myMPlayer-playlist-AAAA-MM-GG.json` (con una sola playlist, anche il suo nome nel file). Contiene `{ app, version, exportedAt, playlists: [{ id, name, items: [{ id, title, channel, kind }] }] }` e nient'altro: niente chiave API, cache, quota o impostazioni.
- **Importa da file** accetta un file `.json` fino a 1 MB. Il file non è fidato: si legge solo ciò che è previsto (id video di 11 caratteri, testi troncati a 200 caratteri, nomi a 60, al massimo 50 playlist e 200 brani per playlist) e il resto si ignora o si scarta. Dopo la scelta compare un riepilogo ("3 playlist, 41 brani") con questi pulsanti:
  - **Unisci:** aggiunge le playlist del file a quelle esistenti, che non cambiano. Un nome già presente diventa «Nome (2)», «Nome (3)»…;
  - **Salta i nomi già presenti:** importa solo le playlist con un nome nuovo;
  - **Sostituisci tutto…** (compare solo se hai già playlist): **toglie tutte le playlist attuali** e mette quelle del file. Prima chiede conferma sulla pagina ("Sostituire le N playlist attuali con quelle del file?", il focus parte su Annulla) e poi mostra un avviso con **Annulla** che ripristina lo stato precedente (8 secondi, finché le playlist non cambiano);
  - **Annulla.**
  Alla fine un avviso riassume: "Importate N playlist, M brani; K scartati". Gli id del file non si riusano: ogni playlist importata ne riceve uno nuovo. Se scegli un altro file mentre il primo si sta ancora leggendo, vale solo l'ultimo. Nomi e titoli perdono i caratteri invisibili (spazi a larghezza zero, riempitivi, tag Unicode): «A(U+200B)B» e «AB» sono lo stesso nome. Il campo `kind` di un brano accetta solo `video` o `episode`; qualsiasi altro valore diventa `video`. Il nome del file scaricato contiene solo lettere, cifre, punto, trattino e sottolineatura.
- Errori mostrati sotto il campo: "File non valido: non è un export di myMPlayer.", "Il file supera 1 MB.", file di una versione più recente, file senza playlist valide.
## Podcast (fase 4)
Un brano è un **episodio** se arriva dalla scheda Podcast di Cerca (Episodi o dettaglio di una Serie) o se lo segni tu; Musica e link incollati sono **video**. Il tipo si salva nel brano (campo `kind`: `video` o `episode`) in coda, playlist e file esportati. Per cambiarlo: in Libreria > Coda, **Azioni** sulla riga > **Segna come podcast** / **Segna come musica**. Nel dettaglio di una playlist non c'è un comando per cambiarlo (resta quello con cui il brano è stato aggiunto).
- **Riprendi dal punto.** Per gli episodi si salvano posizione e durata in `localStorage` (chiave `myMPlayer.progress`, dati con versione, al massimo 500 episodi: i meno recenti si eliminano; se lo spazio finisce se ne eliminano metà e si riprova). Si salva alla pausa, al cambio brano, a fine episodio, quando la pagina passa in secondo piano o si chiude, e ogni 10 secondi mentre suona (`PROGRESS_SAVE_MS`). Il timer serve solo a salvare: il cambio brano lo decide sempre il player.
  Quando avvii un episodio (Riproduci, tocco in coda, Riproduci tutti, **Avanti** o **Indietro** verso un episodio, ripristino all'avvio) con una posizione salvata oltre 10 secondi, riparte da lì (`loadPlaylist(ids, indice, secondi)`) e compare "Riprendi da 12:34" con il pulsante **Dall'inizio**. All'avvio dell'app l'episodio è "pronto" già alla posizione salvata e la barra la mostra.
- **Ascoltati.** Un episodio è ascoltato quando la posizione supera il 95 % della durata (o gli ultimi 30 secondi, per episodi da almeno 2 minuti) o quando finisce; la posizione salvata si azzera. Le soglie sono in `js/config.js`. Nelle liste di episodi e nelle serie compare "Ascoltato" (icona e testo) e il pulsante **Segna come ascoltato** / **Segna come da ascoltare**. **Libreria > Ascoltati** ha i gruppi "In corso" (con "In corso · 12:30 di 45:10") e "Finiti", con **Riprendi** o **Riproduci**, **Segna come ascoltato** e **Rimuovi dallo storico**.
- **Velocità.** Nel mini-player, per gli episodi, un pulsante passa in ciclo tra le velocità offerte dal player (`getAvailablePlaybackRates`, limitate a 0,75 · 1 · 1,25 · 1,5 · 1,75 · 2). La scelta si salva (`myMPlayer.rate`) e si riapplica a ogni episodio avviato e dopo ogni ricarica della playlist, controllando la velocità che il player dichiara davvero (al massimo 3 tentativi). La musica va sempre a 1×.
- **Salti.** **−15 s** e **+30 s** nel mini-player (solo episodi), limitati tra 0 e la durata. Anche la notifica del telefono (Media Session: `seekbackward`, `seekforward`, `seekto`) li usa, solo per gli episodi; Avanti e Indietro restano.
- **Passaggio automatico al brano successivo: parte da 0, con un toast per riprendere.** Lo gestisce il player di YouTube dalla sua playlist, e impostare la posizione salvata vorrebbe dire far decidere il cambio brano alla pagina, cosa che l'app evita per non rompere la riproduzione a schermo spento. Se l'episodio che parte da solo aveva una posizione salvata (oltre i 10 secondi, non finito), compare il toast «Riprendi da 12:34» con il pulsante «Vai», che fa solo un salto di posizione sullo stesso video. Il toast sparisce dopo qualche secondo o se l'episodio cambia, e non compare per la musica né se la ripresa è già avvenuta. La posizione salvata resta (una posizione sotto i 10 secondi non la sovrascrive); si può riprendere anche toccando l'episodio in coda o in Ascoltati.
- Altri limiti: una posizione sotto i 10 secondi non si salva; un episodio ascoltato non cambia da solo (anche se lo riascolti) ma solo a mano; un salto con l'episodio in stato "pronto" fa partire il video (comportamento di `seekTo`).
## Creare la chiave API di YouTube

La ricerca usa la YouTube Data API v3. Incollare un link e riprodurre funziona anche senza chiave: in Cerca il blocco "Incolla un link YouTube" compare solo quando manca la chiave o la quota di ricerca del giorno è esaurita, altrimenti è nascosto.

1. Apri la [Google Cloud Console](https://console.cloud.google.com/) e crea un progetto.
2. In "API e servizi > Libreria" cerca **YouTube Data API v3** e abilitala.
3. In "API e servizi > Credenziali" scegli "Crea credenziali > Chiave API".
4. Modifica la chiave e imposta le restrizioni:
   - "Restrizioni delle applicazioni": **Referrer HTTP**, con `https://TUO-UTENTE.github.io/*`;
   - "Restrizioni delle API": **solo YouTube Data API v3**.

## Inserire la chiave

Apri l'app, vai in **Impostazioni**, incolla la chiave e tocca **Salva**. La chiave resta in `localStorage` di questo browser. Non va scritta nel codice, nel README o in un commit: il repository è pubblico e chiunque potrebbe usarla.

## Pubblicare su GitHub Pages

1. Crea un repository **pubblico** e carica i file del progetto.
2. Vai in **Settings > Pages**.
3. In "Build and deployment" scegli "Deploy from a branch", branch `main`, cartella `/ (root)`.
4. Dopo qualche minuto il sito è su `https://TUO-UTENTE.github.io/NOME-REPO/`.

I percorsi sono relativi, quindi funziona sotto il nome del repository.

## Aggiungere alla Home in Brave (Android)

1. Apri l'indirizzo del sito in Brave.
2. Menu (tre puntini) > **Aggiungi a schermata Home** (o "Installa app").
3. Apri l'app dall'icona.

## Provare

- Dal telefono: apri l'indirizzo del sito. Non aprire `index.html` come file: YouTube rifiuta il player senza un indirizzo web (errore 153).
- Test automatici dei moduli puri (serve Node 20 o superiore): `npm test`, oppure `node --test tests/*.test.js`.
