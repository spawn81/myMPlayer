# myMPlayer

Player personale di musica e podcast che usa YouTube, pensato per il telefono. È una pagina statica in HTML, CSS e JavaScript puro, senza framework, build o server. La riproduzione usa il player ufficiale incorporato di YouTube.

Stato: fasi 0, 1 e 2 (player, mini-player, ricerca musica e podcast, link incollati, impostazioni, coda). Playlist e podcast con posizione salvata arrivano nelle fasi successive.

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
