# Brief di design: myMPlayer (player musica e podcast)

Stato: direzione B scelta dal committente. Nessuna alternativa A. Nessun mockup creato (vedi "Non verificato").
Destinatario: `frontend-web`. Stack: HTML/CSS/JS senza framework né build (vedi `.kiro/steering/stack-web.md`).

> Nota: i campi "Da compilare" dei file steering sono ancora vuoti. Tutto ciò che segue come "Assunzione" nasce dal mandato del PM; le voci che cambiano il design sono in "Domande aperte".

## 1. Obiettivo e utente

- **Utente:** una sola persona (il committente), Android, Brave, app aggiunta alla Home (standalone), una mano, spesso con schermo spento o in tasca.
- **Compito principale:** trovare musica o un episodio, metterlo in coda, ascoltare senza perdere il posto. Compiti secondari: playlist, episodi ascoltati, gestire chiave API e quota.
- **Vincolo di prodotto:** il player ufficiale YouTube (iframe) deve restare sempre visibile; l'app lo incornicia, non lo sostituisce.
- **Successo:** da app chiusa a brano in riproduzione in ≤ 3 tocchi (Cerca → Invio → tocco sul risultato); play/pausa/avanti sempre raggiungibili col pollice; nessuna ricerca consumata per errore.

## 2. Ricerca (fatti che cambiano il design)

| Fatto | Conseguenza nel design | Fonte |
|---|---|---|
| L'iframe richiede un viewport di almeno 200×200 px; consigliato 16:9 ≥ 480×270. | `min-height: 200px`; sotto 356 px di larghezza il riquadro non è più 16:9 (vedi §5.2). | [YouTube IFrame Player API, "Requirements"](https://developers.google.com/youtube/iframe_api_reference), consultata oggi |
| `onError`: 2 id non valido, 5 errore HTML5, 100 non trovato/privato, 101 e 150 embed vietato, 153 manca il Referer. | Toast "non riproducibile" per 100/101/150; messaggio dedicato per 153 (succede aprendo da `file://`, non da GitHub Pages). Mantenere il `<meta name="referrer">` del prototipo. | stessa pagina, sezione `onError` |
| Quota Data API: `search.list` ha un tetto proprio di 100 chiamate/giorno; tutti gli altri metodi condividono 10.000 unità/giorno; reset a mezzanotte Pacific (circa le 09:00 in Italia). `videos.list` e `playlistItems.list` costano 1. Anche le richieste non valide costano almeno 1. | La quota si mostra come **due contatori** (Ricerche n/100, Altre richieste n/10.000). Ogni ricerca è un'azione deliberata (solo Invio, nessuna ricerca al cambio scheda). | [Quota cost](https://developers.google.com/youtube/v3/determine_quota_cost), consultata oggi |
| Il client non può leggere la quota residua reale. | I contatori sono una **stima locale**; la quota esaurita vera si riconosce dalla risposta 403 `quotaExceeded`. Va detto nell'interfaccia. | stessa pagina |
| Brave/Chrome Android ricarica la pagina con il "tirare per aggiornare" anche in app Home. | `overscroll-behavior-y: contain` sull'area che scrolla, altrimenti un gesto sbagliato ricarica e ferma la musica. | Conoscenza consolidata, **non verificata su dispositivo** |

Contrasti: calcolati con la formula WCAG (tabella §8).

## 3. Direzione scelta: B ("radio notturna")

**Idea guida:** una radio da comodino. Grafite caldo, un solo accento ambra, e la barra di avanzamento come ago di sintonia (indice verticale sottile invece del pallino).

**Perché non è una copia di Spotify** (controllo anti-slop):
- accento ambra su grafite caldo, non verde su nero puro;
- pulsante play a quadrato arrotondato (raggio 14), non cerchio; pulsanti secondari rettangolari con raggio 10, non pillole;
- ago di sintonia (3×20 px) sulla barra, indicatore "in riproduzione" a tre barrette;
- gerarchia con la tipografia (peso e dimensione) e con i gradini di superficie, senza ombre e senza gradienti;
- nessuna illustrazione decorativa: gli unici elementi grafici sono le copertine reali di YouTube e icone SVG a tratto.

**Assunzioni sul layout B (dichiarate):**
1. Il mini-player sta nel **dock inferiore, sopra la barra** (pila: video in alto, contenuto, mini-player, barra). Il mandato dice sia "sotto il video" sia "il contenuto scrolla sotto il video e sopra mini-player+barra"; ho seguito la seconda frase perché i comandi sono raggiungibili col pollice. Se serve sotto il video basta invertire l'ordine delle righe della griglia (§5.1). Vedi Domande aperte 1.
2. **Coda** non ha voce nella barra (solo Cerca, Libreria, Impostazioni): si apre dal primo segmento di Libreria e toccando titolo/copertina del mini-player.
3. In orizzontale il video non è a larghezza piena (vedi §5.3).

## 4. Flussi

```mermaid
flowchart TD
  A[Apro l'app] --> B{Chiave API?}
  B -- no --> C[Cerca: stato 'Serve una chiave'] --> D[Impostazioni: incolla chiave]
  B -- sì --> E[Cerca: scrivo, premo Invio]
  E --> F{Esito}
  F -- risultati --> G[Tocco riga = riproduci ora; Azioni = in coda / playlist]
  F -- 403 quota --> H[Banner quota esaurita: link e coda funzionano ancora]
  F -- errore rete/chiave --> I[Errore con Riprova / vai a Impostazioni]
  G --> J[Mini-player e Coda aggiornati]
  J --> K{Errore player 100/101/150}
  K --> L[Toast 'non riproducibile', salto al successivo]
  A --> M[Incollo link YouTube: funziona anche senza chiave]
```

Flusso senza chiave: incollare un link e usare coda, playlist e riproduzione **funziona**; solo ricerca e titoli/copertine arricchiti richiedono la chiave. Il titolo di un link aggiunto senza chiave si completa quando il video parte (`getVideoData()`, come nel prototipo).

## 5. Struttura e layout

### 5.1 Pila verticale (portrait): griglia, niente `position: fixed`

`body` è una griglia a 4 righe alta `100dvh` (fallback `100vh`), con `overflow: hidden`. **Scrolla solo `.screen`** (la riga centrale). Le altre tre righe non scrollano e non si sovrappongono mai: l'iframe non può essere coperto perché nessun elemento è posizionato sopra di lui.

```
┌───────────────────────────┐  safe-area-inset-top (sfondo #000)
│ .player  iframe 16:9      │  --video-h = max(56.25vw, 200px)      riga auto, non scrolla
├───────────────────────────┤
│ .screen  (main)           │  1fr, overflow-y:auto, overscroll-behavior:contain
│  └ .toast-host (absolute, │  il toast vive DENTRO .screen, in basso
│    dentro .screen)        │
├───────────────────────────┤
│ .mini   mini-player       │  --mini-h (musica 100 / podcast 152)   riga auto, non scrolla
├───────────────────────────┤
│ .nav    Cerca·Libreria·Imp│  --nav-h 56 + safe-area-inset-bottom   riga auto, non scrolla
└───────────────────────────┘
```

Ordine DOM = ordine visivo = ordine di tabulazione: skip link → `.player` → `main` → `.mini` → `nav`.
Landmark: `<header class="player" aria-label="Video">`, `<main>`, `<section class="mini" aria-label="Player">`, `<nav aria-label="Principale">`.

Altezze (CSS px) e spazio che resta a `.screen`:

| Viewport (portrait) | Video | Mini musica / podcast | Barra | Safe area (ipotesi) | `.screen` musica / podcast |
|---|---|---|---|---|---|
| 360×640 (disp. ≈ 600 utili) | 202,5 | 100 / 152 | 56 | 0 | ≈ 241 / ≈ 189 |
| 393×852 (≈ 800 utili) | 221 | 100 / 152 | 56 | 0 | ≈ 423 / ≈ 371 |
| 412×915 (≈ 860 utili) | 231,75 | 100 / 152 | 56 | 0 | ≈ 472 / ≈ 420 |
| 320×568 (≈ 530 utili) | 200 (min) | 100 / 152 | 56 | 0 | ≈ 174 / ≈ 122 |

Il caso 320×568 podcast (122 px = circa due righe) è il peggiore: accettato perché lo schermo è comunque scrollabile, ma da verificare su dispositivo (Domande aperte, Non verificato).

Altezze reali: `--mini-h-*` e `--nav-h` sono **minimi** (`min-height`), perché con la dimensione testo di Android al 200% crescono. Nessun valore fisso viene usato per calcolare il padding del contenuto (la griglia lo rende inutile).

### 5.2 Il video sotto i 356 px di larghezza

`--video-h: max(56.25vw, 200px)`. A 356 px 16:9 vale 200,25 px: sotto questa soglia vince il minimo.
- Larghezza sempre 100% (≥ 200 px, soglia rispettata anche a 320 px).
- A 320 px il riquadro è 320×200 (1,6:1, non 16:9): YouTube lascia due fasce nere di circa 10 px sopra e sotto il video; lo sfondo del contenitore è `#000`. Non si scala, non si ritaglia, non si nasconde.
- Il contenitore ha l'altezza dichiarata prima che l'API carichi: nessun layout shift.

Safe area: `.player` ha `padding-top: env(safe-area-inset-top)` (sfondo nero) e `padding-inline` con le inset sinistra e destra. L'iframe usa solo l'area interna. Serve `viewport-fit=cover` nel `<meta name="viewport">` (il prototipo non lo ha) e `display: standalone` nel manifest.

### 5.3 Orizzontale (`@media (orientation: landscape) and (max-height: 500px)`)

A 800×360 un video a larghezza piena sarebbe alto 450 px: più dello schermo. Layout a due colonne, ancora senza elementi fissi:

```
┌──────────────┬────────────────────────────┐
│ .player      │ .screen (scrolla)          │
│ W × W·9/16   │                            │
├──────────────┤                            │
│ .mini        ├────────────────────────────┤
│ compatto 120 │ .nav                        │
└──────────────┴────────────────────────────┘
```

- Larghezza colonna sinistra: `--land-video-w: max(356px, min(46vw, (100dvh - var(--mini-h-land) - safe-top - safe-bottom) * 16 / 9))`, più `safe-area-inset-left` come padding. Min 356 garantisce ≥ 200 px d'altezza.
- Esempi: 800×360 → W 368, video 207, mini 120, totale 327 ≤ 360. 640×360 → W 356, video 200, totale 320. 915×412 → W 421, video 237.
- `.screen` occupa la colonna destra (larghezza 284–494 px) con `padding-right: safe-area-inset-right`; la barra sta in fondo alla colonna destra, tre voci da ≥ 88 px.
- **Mini-player compatto** (`--mini-h-land: 120px`): senza copertina. Riga A titolo (una riga), riga B comandi (musica: 3 pulsanti centrati; podcast: −15, indietro, play, avanti, +30, velocità = 6 × 48 + 5 × 8 = 328 px, entra in 332 px utili a 356), riga C avanzamento.
- Rischio: a 640×360 con barra di stato visibile restano circa 336 px, contro 320 usati. Margine di 16 px da confermare su dispositivo.

### 5.4 Mini-player (portrait)

Contenitore `container-type: inline-size`, sfondo `--color-surface-2`, bordo superiore 1 px `--color-border`.

| Riga | Contenuto | Altezza |
|---|---|---|
| 1 | Pulsante info (copertina 48×48 raggio 6 + titolo 1 riga + canale 1 riga; tocco = apre Coda) + Indietro, **Play/Pausa**, Avanti (48×48, gap 4) | 48 |
| 2 | Tempo trascorso · barra (ago di sintonia) · tempo totale | 32 |
| 3 (solo podcast) | Indietro 15 s · Avanti 30 s · Velocità (testo "1,25×") | 48 |

Padding 8 px; gap tra righe 4 px → musica 100, podcast 152.
- Container query: sotto 340 px di larghezza del mini-player la copertina sparisce, così a 320 px il titolo ha circa 136 px invece di 96.
- Titolo con `text-overflow: ellipsis`, titolo completo in `aria-label` del pulsante info.
- Play/Pausa: accento pieno `--color-accent`, icona `--color-on-accent`, raggio 14. Gli altri: sfondo trasparente, icona `--color-text`.
- Velocità: un solo pulsante che passa in ciclo tra le velocità di `getAvailablePlaybackRates()` limitate a 0,75 · 1 · 1,25 · 1,5 · 1,75 · 2 (nessun menu popup che potrebbe coprire il video). Etichetta accessibile: "Velocità 1,25×. Tocca per cambiare."
- Barra: `<input type="range">` con etichetta "Posizione", `aria-valuetext` "12:30 di 45:10", step 1 s, area attiva alta 32 px, traccia 4 px, ago 3×20 px accento. Su un podcast la posizione si salva (necessario per "In corso", vedi Libreria).
- Stato "caricamento brano": barra indeterminata assente, sostituita da "—:—" e Play disabilitato con `aria-busy`.
- Indietro: se il brano è oltre 3 s lo riporta all'inizio, altrimenti va al precedente (convenzione dei player; da confermare con il committente, vedi Domande aperte 4).
- `mediaSession`: mantenere come nel prototipo e aggiungere `seekbackward` (15 s), `seekforward` (30 s) e artwork.

### 5.5 Barra inferiore

`<nav aria-label="Principale">` con tre link `#/cerca`, `#/libreria`, `#/impostazioni`, ciascuno a larghezza 1/3, `min-height: 56px` (≥ 48), icona SVG 24 px sopra, etichetta `0.8125rem` sotto. Attivo: `aria-current="page"`, colore accento, icona piena e **barra superiore 3 px** (non solo colore). Inattivo: `--color-text-secondary`.

## 6. Schermate

Instradamento a hash (`#/cerca`, `#/libreria/coda`, `#/libreria/playlist`, `#/libreria/ascoltati`, `#/impostazioni`). A ogni cambio schermata: il focus va all'`<h1 tabindex="-1">` della schermata, `document.title` si aggiorna, `.screen` torna in cima (tranne tornando indietro). Il tasto Indietro di Android usa la cronologia degli hash; dalla schermata iniziale chiude l'app (comportamento normale, da non intercettare).

### 6.1 Cerca (`#/cerca`)

1. `<h1>` "Cerca".
2. `<form role="search">`: `<label>` visibile "Cerca su YouTube", `<input type="search" enterkeyhint="search">`, pulsante "Cerca" (48 px). Testo di aiuto sotto: "Premi Invio per cercare. Oggi: 12 ricerche su 100 (stima)." Nessuna ricerca mentre si digita.
3. Schede `Musica | Podcast` (`role="tablist"`, **attivazione manuale** come da APG: frecce spostano il focus, Invio/Spazio attivano). Nella scheda Podcast compaiono le sotto-schede `Episodi | Serie`.
4. **Il cambio scheda non lancia mai una ricerca.** Se per quella scheda esiste un risultato in cache lo mostra; altrimenti mostra lo stato "Pronta per cercare": "Cerca «jazz» in Podcast. Usa 1 ricerca." con pulsante "Cerca". Questo evita di consumare quota a ogni tocco.
5. Risultati (`<ul>`): riga min 64 px: copertina 80×45 (raggio 6, dimensioni dichiarate), titolo (max 2 righe), canale · durata. Tocco sulla riga = **Riproduci ora**. Pulsante "Azioni" (⋯, 48×48, `aria-expanded`) apre **in linea sotto la riga**: "Riproduci dopo", "Aggiungi in coda", "Aggiungi a playlist…" (elenco in linea delle playlist), per i podcast anche "Segna come ascoltato". Nessun menu a comparsa che possa coprire il video.
6. Serie: la riga apre gli episodi (`playlistItems.list`, 1 unità) nello stesso pannello, con pulsante "‹ Serie" in cima e "Aggiungi tutto in coda".
7. Paginazione: pulsante "Altri risultati" in fondo (costa 1 ricerca, lo dice l'etichetta). Niente scroll infinito.
8. Sezione separata sotto un filtro `<hr>`: `<form>` "Incolla un link YouTube": `<input type="url" inputmode="url">` + pulsante "Aggiungi in coda". Validazione con `new URL()` e allowlist host (`youtube.com`, `www.youtube.com`, `m.youtube.com`, `music.youtube.com`, `youtu.be`), poi ID di 11 caratteri `[\w-]{11}`. Solo video (i link a playlist/canale mostrano "Per ora accetto solo link a un video"). Funziona senza chiave.

Posizione: il modulo del link sta **in alto sotto il campo di ricerca** se la scheda non ha risultati, altrimenti in fondo (ordine DOM = ordine visivo).

### 6.2 Coda (`#/libreria/coda`, primo segmento di Libreria)

- Intestazione: `<h2>` "Coda" + "12 brani"; pulsanti "Riordina" (`aria-pressed`) e "Svuota".
- `<ol>`: il brano in riproduzione è sempre evidenziato (`aria-current="true"`, sfondo `--color-surface-3`, tre barrette accento, testo "In riproduzione" nascosto visivamente). Tocco su una riga = riproduci da lì.
- **Fuori dalla modalità Riordina:** riga = [area tocco] + "Rimuovi" (✕, 48×48, etichetta "Rimuovi «titolo» dalla coda").
- **Modalità Riordina** (nessun trascinamento obbligatorio, WCAG 2.5.7): ogni riga mostra "Sposta su" e "Sposta giù" (48×48). Il primo ha "su" in `aria-disabled`, l'ultimo "giù". Dopo lo spostamento il focus resta sul pulsante premuto (segue la riga) e un `aria-live="polite"` dice: "«Titolo» spostato in posizione 3 di 12". Il trascinamento con maniglia può essere aggiunto come scorciatoia, non è richiesto.
- Rimuovi: immediato con toast "Rimosso «titolo». [Annulla]" (8 s, in pausa mentre ha il focus). Il focus passa alla riga successiva (o all'`<h2>` se non c'è). Rimuovere il brano in riproduzione passa al successivo.
- Svuota: richiede conferma in linea ("Svuotare la coda? [Svuota] [Annulla]"), poi toast con Annulla.
- Brano non riproducibile: resta in coda con etichetta "Non riproducibile" (icona + testo) e viene saltato.
- Vuoto: "La coda è vuota." + "Cerca qualcosa da ascoltare" (link a Cerca).

### 6.3 Libreria (`#/libreria`)

`<h1>` "Libreria" e tre segmenti (stesso componente tablist delle schede, attivazione automatica perché non costa nulla): **Coda · Playlist · Ascoltati**.

**Playlist**
- "Nuova playlist" apre un modulo in linea: label "Nome", max 60 caratteri, "Crea" / "Annulla". Errori: vuoto, già esistente.
- Elenco: nome, "N brani", pulsante "Azioni" (in linea): **Rinomina** (la riga diventa un campo con "Salva" / "Annulla", focus nel campo), **Elimina** (la riga diventa "Eliminare «Nome»? [Elimina] [Annulla]", focus su "Annulla"; dopo l'eliminazione toast con Annulla per 8 s).
- Dettaglio (`#/libreria/playlist/<id>`): "‹ Playlist", titolo, "Riproduci" (accento), "Aggiungi tutto in coda", elenco brani con "Rimuovi" e riordino con lo stesso componente della Coda.
- **Esporta / Importa** in fondo: "Esporta (JSON)" scarica `myMPlayer-playlist-AAAA-MM-GG.json` (`Blob` + `a[download]`); "Importa da file" con `<input type="file" accept="application/json,.json">` con etichetta visibile. Dopo la scelta del file, riepilogo in linea ("3 playlist, 41 brani. [Unisci] [Annulla]"). Assunzione: **solo Unisci** (nomi uguali diventano "Nome (2)"); niente "Sostituisci tutto" nella v1. Validazione del file lato client (dimensione max 1 MB, schema, ID da 11 caratteri, nessun HTML interpretato).
- Vuoto: "Non hai ancora playlist." + "Crea la prima".

**Ascoltati**
- Elenco di episodi podcast con stato testuale: "Ascoltato" o "In corso: 12:30 di 45:10" (con barretta sottile 3 px che non è l'unico indicatore). Azioni in linea: "Riprendi", "Segna come non ascoltato".
- Vuoto: "Qui compaiono gli episodi che ascolti."

### 6.4 Impostazioni (`#/impostazioni`)

Sezioni con `<h2>`:

1. **Chiave API YouTube** (Data API v3): `<input type="password" autocomplete="off" spellcheck="false">` con pulsante "Mostra/Nascondi" (`aria-pressed`), "Salva", "Verifica" (costa 1 unità, lo dice l'etichetta), "Rimuovi chiave". Dopo il salvataggio si mostra solo "Chiave impostata: …A1b2" (ultimi 4 caratteri). Testo di aiuto: "La chiave resta su questo telefono (localStorage). Limitala al dominio di questo sito dalla Google Cloud Console." con link a istruzioni (`rel="noopener noreferrer"`). Nessun valore della chiave in log o URL visibili.
2. **Quota (stima)**: due righe con etichetta, `n / tetto`, barra 6 px (`<meter>` o `role="progressbar"` con testo equivalente) e testo di stato ("Disponibile", "Quasi esaurita" ≥ 90%, "Esaurita"). Nota: "Stima locale. Si azzera a mezzanotte del Pacifico, circa le 09:00 in Italia." Se è arrivato un 403 `quotaExceeded`, mostra "Esaurita (segnalata da YouTube)" anche se la stima è più bassa.
3. **Cache**: "N risultati salvati (≈ X KB)" + "Svuota cache" (azione reversibile: nessuna conferma, toast "Cache svuotata"). La cache non contiene playlist, coda né chiave.
4. **Informazioni**: versione e nota "Per ascoltare a schermo spento tieni il player in riproduzione prima di bloccare il telefono."

## 7. Stati completi

| Stato | Dove | Presentazione | Testo (microcopy) |
|---|---|---|---|
| Vuoto | Coda, Playlist, Ascoltati, Cerca prima del primo uso, nessun risultato | Blocco centrato con titolo, riga di spiegazione, **un** pulsante primario; nessuna illustrazione | "La coda è vuota." / "Nessun risultato per «jazz»." |
| Caricamento ricerca | Cerca | 5 righe scheletro con le stesse dimensioni delle righe reali, `aria-busy="true"` su `<ul>`, annuncio "Ricerca in corso" nel live region; con `prefers-reduced-motion` nessuno shimmer | "Ricerca in corso…" |
| Caricamento player | `.player` | Contenitore nero alto `--video-h` con testo "Caricamento del player…"; **non** è un overlay sull'iframe: sparisce quando l'iframe esiste | "Caricamento del player…" |
| Player non carica | `.player` | Stessa area, testo + "Riprova" | "Il player di YouTube non si carica. Controlla la connessione." |
| Errore rete | Cerca, Impostazioni (verifica) | Riquadro in linea, `role="alert"`, con "Riprova" | "Non riesco a collegarmi. Controlla la connessione e riprova." |
| Chiave non valida o non autorizzata (400/403 non quota) | Cerca | Riquadro in linea + link a Impostazioni | "La chiave non è valida o non è abilitata per questo sito." |
| **Nessuna chiave** | Cerca | Riquadro al posto dei risultati; il modulo "Incolla link" resta attivo | "Per cercare serve una chiave API. Puoi comunque incollare un link YouTube." + [Vai a Impostazioni] |
| **Quota esaurita** | Cerca, Impostazioni | Banner persistente (`role="status"`) sopra i risultati; campo di ricerca con pulsante "Cerca" in `aria-disabled` e motivo associato con `aria-describedby`; coda, playlist e link restano usabili | "Le ricerche di oggi sono esaurite. Tornano disponibili intorno alle 09:00. Coda, playlist e link funzionano ancora." |
| **Video non incorporabile** (100, 101, 150) | Player + toast | Toast `role="alert"` 6 s nella zona `.toast-host`; la voce in coda riceve "Non riproducibile"; il player passa al successivo. Se tutti gli elementi della coda falliscono di fila, si ferma | "«Titolo» non si può riprodurre qui. Passo al successivo." / "Nessun brano riproducibile in coda." |
| Referer mancante (153) | Player | Messaggio in `.player` | "Apri l'app dall'indirizzo del sito, non dal file." |
| Offline | Cerca | Come errore rete; coda e playlist funzionano, il video no | "Sei offline. Puoi consultare coda e playlist." |
| File JSON non valido | Importa | Errore in linea sotto il campo file, `aria-describedby` | "File non valido: non è un export di myMPlayer." |
| Link non valido | Cerca | Errore sotto il campo, `aria-invalid` | "Questo non sembra un link a un video YouTube." |
| Testi estremi | Tutte | Titoli a 2 righe con ellipsis e `overflow-wrap: anywhere`; nomi playlist 60 car.; liste lunghe scrollano | n/d |
| Disabilitato | Pulsanti | `aria-disabled`/`disabled`, testo `--color-text-disabled` | n/d |

**Toast:** un solo toast per volta (gli altri in fila), `.toast-host` posizionato `absolute` in basso dentro `.screen`, quindi mai sopra video, mini-player o barra. Non contiene azioni essenziali oltre "Annulla". Pausa dell'autochiusura con focus o tocco. `role="status"` per l'informativo, `role="alert"` per gli errori.

**Finestre modali:** **non si usa `<dialog>.showModal()`** né sheet a tutto schermo, perché il `::backdrop` coprirebbe l'iframe. Conferme e moduli sono in linea, nello scroll di `.screen`.

## 8. Token e stile (pronti per `css/tokens.css`)

Un solo tema (scuro). Contrasti calcolati con la formula WCAG (script ripetibile: stesse coppie qui sotto).

```css
:root {
  color-scheme: dark;

  /* Superfici (grafite caldo, a gradini; nessuna ombra per l'elevazione) */
  --color-bg:        #0E0F11;
  --color-surface-1: #17191C;   /* card, righe */
  --color-surface-2: #1F2226;   /* mini-player, barra, campi */
  --color-surface-3: #2A2E33;   /* riga attiva, pulsante premuto */
  --color-video-bg:  #000000;

  /* Testo */
  --color-text:           #F2EFEA;
  --color-text-secondary: #A9AEB5;
  --color-text-disabled:  #7A8088;   /* esente da 1.4.3 */

  /* Accento (ambra) */
  --color-accent:    #F5A524;
  --color-accent-hi: #FFB84D;        /* hover/pressed del pulsante pieno */
  --color-on-accent: #14110B;

  /* Stato */
  --color-danger:  #FF8A80;
  --color-success: #6FD8A0;
  --color-warning: #F2D064;

  /* Contorni e focus */
  --color-border:    #3A3F45;        /* decorativo (separatori) */
  --color-border-ui: #6C737B;        /* contorno di campi e pulsanti: 3:1 */
  --color-focus:     #A9D4FF;
  --color-toast-bg:  #2F343A;

  /* Tipografia */
  --font-sans: "Atkinson Hyperlegible Next", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  --text-xs: 0.8125rem;  /* 13: etichette barra, meta */
  --text-sm: 0.875rem;   /* 14: secondario */
  --text-md: 1rem;       /* 16: base */
  --text-lg: 1.125rem;   /* 18: titolo riga, pulsanti */
  --text-xl: 1.375rem;   /* 22: h1 schermata */
  --weight-regular: 400; --weight-semibold: 600; --weight-bold: 700;
  --leading-tight: 1.25; --leading-body: 1.5;

  /* Spaziature (scala 4) */
  --space-1: 4px;  --space-2: 8px;  --space-3: 12px; --space-4: 16px;
  --space-5: 24px; --space-6: 32px; --space-7: 48px;

  /* Raggi */
  --radius-sm: 6px;    /* copertine */
  --radius-md: 10px;   /* pulsanti, campi, card */
  --radius-lg: 14px;   /* pulsante play */
  --radius-pill: 999px;/* solo meter/barre di stato */

  /* Layout */
  --safe-top:    env(safe-area-inset-top, 0px);
  --safe-right:  env(safe-area-inset-right, 0px);
  --safe-bottom: env(safe-area-inset-bottom, 0px);
  --safe-left:   env(safe-area-inset-left, 0px);
  --video-min-h: 200px;
  --video-h:     max(56.25vw, var(--video-min-h));
  --mini-h-music:   100px;
  --mini-h-podcast: 152px;
  --mini-h-land:    120px;
  --nav-h:       56px;
  --target:      48px;           /* tocco minimo operativo */
  --land-video-w: max(356px, min(46vw,
      calc((100dvh - var(--mini-h-land) - var(--safe-top) - var(--safe-bottom)) * 16 / 9)));

  /* Movimento */
  --dur-fast: 120ms; --dur-base: 200ms;
  --ease: cubic-bezier(.2, 0, 0, 1);
}
@media (prefers-reduced-motion: reduce) { :root { --dur-fast: 0ms; --dur-base: 0ms; } }
@media (prefers-contrast: more) {
  :root { --color-text-secondary: #D0D4D9; --color-border: #6C737B; --color-border-ui: #9AA1A9; }
}
```

Tipografia: **Atkinson Hyperlegible Next** (variabile, solo sottoinsieme latino, `font-display: swap`, file in `fonts/` self-hosted), scelto per la leggibilità di titoli lunghi in schermo piccolo. Stack di sistema come fallback. Licenza: da verificare (la famiglia risulta con licenza OFL, ma non l'ho controllata). Nessun font da CDN. Vedi Domande aperte 3.

Contrasti calcolati (soglia 4,5 testo, 3 componenti):

| Coppia | Rapporto |
|---|---|
| `--color-text` su bg / surface-1 / surface-2 / surface-3 | 16,72 / 15,36 / 13,92 / 11,91 |
| `--color-text-secondary` su bg / surface-1 / surface-2 / surface-3 | 8,59 / 7,89 / 7,15 / 6,12 |
| `--color-accent` (testo/icone) su bg / surface-1 / surface-2 / surface-3 | 9,40 / 8,63 / 7,82 / 6,69 |
| `--color-on-accent` su `--color-accent` / `--color-accent-hi` | 9,23 / 10,96 |
| `--color-danger` su surface-1 / surface-2 | 7,72 / 7,00 |
| `--color-success` su surface-1; `--color-warning` su surface-2 | 10,07; 10,63 |
| `--color-focus` su bg / surface-1 / surface-3 | 12,37 / 11,36 / 8,81 |
| `--color-border-ui` su bg / surface-1 / surface-2 (componenti, min 3) | 4,00 / 3,67 / 3,33 |
| Traccia barra `--color-border-ui` su surface-2 | 3,33 |
| Testo toast su `--color-toast-bg`; accento su toast | 10,94; 6,15 |

Nota focus: l'anello (3 px `--color-focus`, offset 2 px che lascia vedere lo sfondo) ha contrasto 1,32 se appoggiato direttamente sull'accento pieno. Per questo l'anello **non** tocca mai il riempimento accento: va sempre all'esterno con l'offset. `:focus-visible` su tutti gli elementi, mai `outline: none` senza sostituto.

Forced colors: i pulsanti hanno `border: 1px solid transparent` così il bordo compare in High Contrast.

## 9. Accessibilità (WCAG 2.2 AA)

- Target: tutti i comandi ≥ 48×48 (minimo richiesto 24×24, 2.5.8); barra 56 px di altezza; distanza tra target ≥ 4 px.
- Tastiera/TalkBack: ordine DOM = visivo; skip link "Vai al contenuto"; landmark `header/main/region/nav`; tablist con frecce (APG), Home/End; ogni azione ha un'alternativa ai gesti (2.5.1) e al trascinamento (2.5.7).
- Focus non oscurato (2.4.11): non c'è nulla di fisso sopra `.screen`; `scroll-padding` su `.screen` pari a `--space-4` per le righe.
- Focus dopo le azioni: apertura "Azioni" → primo pulsante; conferma di eliminazione → "Annulla"; rimozione → riga successiva; cambio schermata → `<h1>`.
- Nome accessibile con il contesto: "Rimuovi «titolo» dalla coda", "Azioni per «titolo»". Icone con `aria-hidden="true"`.
- Aggiornamenti dinamici: un solo `aria-live="polite"` (`.sr-live`, fuori dall'iframe) per risultati ("8 risultati"), spostamenti e cambio brano; toast di errore `role="alert"`.
- Colore non unico: stato attivo anche con barra e icona piena; "Non riproducibile" con testo e icona; quota con testo.
- Zoom/testo al 200%: unità `rem`, altezze come minimo, nessun troncamento senza ellipsis+nome completo accessibile. Riflusso a 320 px senza scroll orizzontale (il video è 100% di larghezza).
- Autenticazione: nessun test cognitivo (3.3.8); la chiave si incolla (nessun obbligo di digitarla, `autocomplete="off"` ma incolla consentito).
- Movimento: nessuna animazione essenziale; barrette "in riproduzione" statiche con `prefers-reduced-motion`.
- Titoli: un `<h1>` per schermata, `<h2>` per sezioni; `lang="it"`.
- European Accessibility Act: app personale non commerciale, probabilmente fuori campo; la verifica di applicabilità spetta al committente.

## 10. Performance e sicurezza (aspetti di design)

- Nessuna richiesta bloccante: CSS in 4 file piccoli, JS a moduli `type="module"`, API YouTube caricata in modo asincrono dopo il primo paint. Icone SVG inline come `<symbol>` in `index.html`.
- CLS: `.player` ha l'altezza finale prima del caricamento; le copertine hanno `width`/`height` e `loading="lazy"`, `decoding="async"`, `alt=""` (decorative: il titolo è già testo). Copertine da `i.ytimg.com` (`referrerpolicy="no-referrer"`).
- Mai `innerHTML` con dati di terzi o dell'utente (titoli, nomi playlist, JSON importato): `textContent` e `createElement`.
- Iframe: `title="Video: player YouTube"`, `referrerpolicy="strict-origin-when-cross-origin"`, `allow` minimo (`autoplay; encrypted-media`). Se la creazione con `YT.Player('div')` non permette di impostarli prima del caricamento, il frontend può creare lui l'`<iframe>` con `enablejsapi=1` e passarlo a `YT.Player`. Da verificare dal frontend.
- CSP (via `<meta http-equiv>` su GitHub Pages): `default-src 'self'`; `script-src 'self' https://www.youtube.com https://s.ytimg.com`; `frame-src https://www.youtube.com`; `connect-src https://www.googleapis.com`; `img-src 'self' https://i.ytimg.com data:`; `style-src 'self'`. **Elenco non verificato**: il frontend e il `security-reviewer` lo provano sul sito reale. Attenzione: una CSP troppo stretta rompe il player.
- Segreto: la chiave API vive in `localStorage` (inevitabile senza backend); mitigazione = restrizione per referrer nella Cloud Console. Questa parte passa dal `security-reviewer`.
- Manifest: `manifest.webmanifest` con `display: standalone`, `theme_color` e `background_color` = `#0E0F11`, icone 192 e 512 (da produrre). Necessario perché l'app "Aggiunta alla Home" si apra in standalone.
- `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`. Non usare `interactive-widget=resizes-content`: con la tastiera aperta il video e il dock riempirebbero lo schermo. Il campo di ricerca sta in alto in `.screen`, quindi resta visibile.

## 11. Note di handoff

**Mappa schermate → file**

| Blocco | File CSS | Modulo JS suggerito |
|---|---|---|
| Token | `css/tokens.css` (§8) | – |
| Reset, tipografia, focus, `.sr-only`, skip link | `css/base.css` | – |
| Griglia del guscio, `.player`, `.screen`, `.nav`, orizzontale | `css/screens.css` (sezione "shell") | `js/router.js`, `js/app.js` |
| Pulsante, campo, tab, riga, toast, scheletro, meter, mini-player | `css/components.css` | `js/ui/*.js`, `js/player.js`, `js/toast.js` |
| Schermate Cerca, Libreria (Coda/Playlist/Ascoltati), Impostazioni | `css/screens.css` | `js/screens/*.js`, `js/store.js`, `js/api.js` |

**Fedele al pixel:** altezze di mini-player e barra (minimi), `--video-h`, regole di non sovrapposizione, dimensioni dei target, ordine DOM.
**Flessibile:** raggi, gap interni, icone, microcopy purché mantenga il senso, durata dei toast (≥ 5 s).
**Fallback:** `100dvh` → `100vh` con `@supports`; container query (Chrome ≥ 105, Brave segue Chromium): senza di essa la copertina resta e il titolo si accorcia; `min()/max()/clamp()` sono ampiamente supportate. Supporto browser **non verificato su caniuse in questa sessione**.

**Piano di validazione (committente):**
1. Su telefono reale a 360 px e, se possibile, a 320 px (zoom Android o schermo piccolo): l'iframe misura ≥ 200×200 e nulla lo copre in nessuna schermata, nemmeno con toast e tastiera aperta.
2. Ruotare in orizzontale durante la riproduzione: nessun salto di brano, mini-player completo.
3. Dimensione testo Android 100% e 200%.
4. Con TalkBack: percorrere Cerca → riproduci → Coda → riordina senza trascinare.
5. 10 minuti di uso con schermo spento: verificare che la riproduzione continui e il passaggio al brano successivo avvenga (come nel prototipo).
6. Quota: dopo un 403 `quotaExceeded` il banner compare e coda/playlist/link funzionano.

## 12. Domande aperte

1. **Posizione del mini-player.** Il mandato dice "sotto il video" ma anche "contenuto che scrolla sopra mini-player+barra". Ho scelto il dock in basso (comandi raggiungibili col pollice). Alternativa: subito sotto il video (ordine righe diverso, un solo gruppo fisso in alto di circa 350 px che riduce molto l'area scorrevole su 360×640). **Consiglio il dock in basso.**
2. **Come si raggiunge la Coda.** La barra ha solo 3 voci. Ho messo Coda come primo segmento di Libreria e come scorciatoia dal tocco sul mini-player. Alternativa: quarta voce in barra. **Consiglio la soluzione attuale.**
3. **Font.** Posso proporre di aggiungere in `fonts/` un file woff2 (Atkinson Hyperlegible Next, sottoinsieme latino ~40 KB). Non è una dipendenza di codice ma è un asset nuovo. Senza approvazione resta lo stack di sistema.
4. **Orizzontale e comportamenti.** (a) In orizzontale il video non è a larghezza piena (necessario per stare nello schermo). (b) Vuoi il pulsante a schermo intero di YouTube (fs=1, copre tutto per scelta dell'utente) o disattivato (fs=0)? Consiglio fs=0, perché rispetta "iframe sempre nell'interfaccia". (c) Il tasto Indietro: ricomincia il brano se oltre 3 s, altrimenti brano precedente. Va bene?

Cosa posso fare già senza risposte: tutto, con i default sopra dichiarati.

## 13. Non verificato

- **Aspetto visivo:** nessun mockup HTML né screenshot Playwright creati in questa sessione. Numeri di layout calcolati a mano. Va controllato su dispositivo.
- Altezze utili reali di Brave standalone su Android (barra di stato, barra di navigazione) e safe-area: ipotesi.
- Comportamento di `overscroll-behavior` contro il "tira per aggiornare" in Brave standalone.
- Supporto browser di container query e `dvh` su Brave Android (Chromium): atteso, non consultato su caniuse.
- Licenza di Atkinson Hyperlegible Next e disponibilità del file woff2.
- Elenco CSP e attributi `title`/`allow` sull'iframe creato da `YT.Player`.
- Contatori di quota: stima locale; la regola "100 ricerche al giorno" dipende dalla pagina di quota consultata oggi e può cambiare.

## 14. Fonti

- YouTube IFrame Player API, requisiti ed errori: https://developers.google.com/youtube/iframe_api_reference (consultata oggi).
- YouTube Data API, costo delle quote: https://developers.google.com/youtube/v3/determine_quota_cost (consultata oggi).
- WCAG 2.2 (2.4.11, 2.5.7, 2.5.8, 3.3.8) e WAI-ARIA APG (tabs): note da conoscenza consolidata, non riletti in questa sessione.
