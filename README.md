# myMPlayer

Player personale di musica e podcast che usa YouTube, pensato per il telefono. È una pagina statica in HTML, CSS e JavaScript puro, senza framework, build o server. La riproduzione usa il player ufficiale incorporato di YouTube.

Stato: fasi 0 e 1 (player, mini-player, ricerca musica e podcast, link incollati, impostazioni). Coda completa, playlist e podcast con posizione salvata arrivano nelle fasi successive.

## Creare la chiave API di YouTube

La ricerca usa la YouTube Data API v3. Incollare un link e riprodurre funziona anche senza chiave.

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
