# myMPlayer

Player personale di musica e podcast che usa YouTube, pensato per il telefono. È una pagina statica in HTML, CSS e JavaScript puro, senza framework, build o server. La riproduzione usa il player ufficiale incorporato di YouTube.

Stato: fasi 0, 1, 2 e 3 (player, mini-player, ricerca musica e podcast, link incollati, impostazioni, coda, playlist con esporta e importa JSON). I podcast con posizione salvata arrivano nella fase successiva.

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
- **Dettaglio playlist:** **Riproduci tutti** (come nei risultati: i brani vanno subito dopo quello corrente e parte il primo; se è già quello in corso non si riavvia), **Aggiungi tutto in coda**, toccando un brano si riproduce da lì in avanti, **Rimuovi**, **Riordina** (Sposta su e giù, senza trascinamento), **Rinomina**, **Esporta (JSON)** ed **Elimina**.
- **Limiti** (in `js/config.js`): 50 playlist, 200 brani per playlist (come la coda), 60 caratteri per il nome. Se lo spazio del browser si esaurisce la modifica non viene applicata e compare un messaggio.
### Esporta e importa
- **Esporta (JSON)** (in fondo a Playlist per tutte, nel dettaglio per una sola) scarica `myMPlayer-playlist-AAAA-MM-GG.json` (con una sola playlist, anche il suo nome nel file). Contiene `{ app, version, exportedAt, playlists: [{ id, name, items: [{ id, title, channel, kind }] }] }` e nient'altro: niente chiave API, cache, quota o impostazioni.
- **Importa da file** accetta un file `.json` fino a 1 MB. Il file non è fidato: si legge solo ciò che è previsto (id video di 11 caratteri, testi troncati a 200 caratteri, nomi a 60, al massimo 50 playlist e 200 brani per playlist) e il resto si ignora o si scarta. Dopo la scelta compare un riepilogo ("3 playlist, 41 brani") con tre pulsanti:
  - **Unisci:** aggiunge le playlist del file a quelle esistenti, che non cambiano. Un nome già presente diventa «Nome (2)», «Nome (3)»…;
  - **Salta i nomi già presenti:** importa solo le playlist con un nome nuovo;
  - **Annulla.**
  Alla fine un avviso riassume: "Importate N playlist, M brani; K scartati". Gli id del file non si riusano: ogni playlist importata ne riceve uno nuovo.
- Errori mostrati sotto il campo: "File non valido: non è un export di myMPlayer.", "Il file supera 1 MB.", file di una versione più recente, file senza playlist valide.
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
