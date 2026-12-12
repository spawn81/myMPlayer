# Brief di design: myMPlayer (player musica e podcast)

Stato: decisione finale del committente: **struttura a livelli** (card, superfici a toni diversi, mini-player come foglio rialzato) con **tavolozza fredda-neutra e accento lilla**. Le direzioni A (ciano) e B (registro a linee), l'ambra e i mockup sono scartati e rimossi.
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

## 3. Direzione scelta: "Livelli" in lilla

**Idea guida:** una radio da comodino a piani. Ogni livello è una superficie più chiara della precedente (fondo, card, mini-player, selezionato), senza contorni decorativi; un solo accento lilla; la barra di avanzamento è un ago di sintonia (indice verticale sottile invece del pallino).

**Perché non è una copia di Spotify** (controllo anti-slop):
- accento lilla su grigio freddo, non verde su nero puro;
- play a quadrato arrotondato (raggio 14), non cerchio; pulsanti secondari rettangolari con raggio 12, non pillole (la pillola è solo la voce attiva della barra);
- ago di sintonia (3×20 px) sulla barra, riga corrente con barra laterale e tre barrette "in riproduzione";
- gerarchia con tono delle superfici, peso e dimensione del testo, senza ombre né gradienti;
- nessuna illustrazione decorativa: gli unici elementi grafici sono le copertine reali di YouTube e icone SVG a tratto.

**Decisioni dell'utente:** struttura di A (card su fondo scuro, titoli di gruppo fuori dalla card, righe con filo sottile dentro la card, mini-player come foglio rialzato con angoli superiori arrotondati, schede segmentate, barra con voce attiva in pillola tinta); colori di B (lilla `#B8A2FF`, focus giallo `#FFD978`, stati e testo di B, fondo `#0E0F11`). Assunzioni confermate: "In riproduzione" visibile, barra a tre voci, play a quadrato arrotondato, target ≥ 48 px anche nelle schede.

**Assunzioni sul layout (dichiarate):**
1. Il mini-player sta nel **dock inferiore, sopra la barra** (pila: video in alto, contenuto, mini-player, barra), per i comandi raggiungibili col pollice. Per portarlo sotto il video basta invertire l'ordine delle righe della griglia (§5.1). Vedi Domande aperte 1.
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
│ .nav    Cerca·Libreria·Imp│  --nav-h 60 + safe-area-inset-bottom   riga auto, non scrolla
└───────────────────────────┘
```

Ordine DOM = ordine visivo = ordine di tabulazione: skip link → `.player` → `main` → `.mini` → `nav`.
Landmark: `<header class="player" aria-label="Video">`, `<main>`, `<section class="mini" aria-label="Player">`, `<nav aria-label="Principale">`.

Altezze (CSS px) e spazio che resta a `.screen`:

| Viewport (portrait) | Video | Mini musica / podcast | Barra | Safe area (ipotesi) | `.screen` musica / podcast |
|---|---|---|---|---|---|
| 360×640 (disp. ≈ 600 utili) | 202,5 | 100 / 152 | 60 | 0 | ≈ 237 / ≈ 185 |
| 393×852 (≈ 800 utili) | 221 | 100 / 152 | 60 | 0 | ≈ 419 / ≈ 367 |
| 412×915 (≈ 860 utili) | 231,75 | 100 / 152 | 60 | 0 | ≈ 468 / ≈ 416 |
| 320×568 (≈ 530 utili) | 200 (min) | 100 / 152 | 60 | 0 | ≈ 170 / ≈ 118 |

Il caso 320×568 podcast (118 px = circa due righe) è il peggiore: accettato perché lo schermo è comunque scrollabile, ma da verificare su dispositivo (Domande aperte, Non verificato).

Altezze reali: `--mini-h-*` e `--nav-h` sono **minimi** (`min-height`), perché con la dimensione testo di Android al 200% crescono. Nessun valore fisso viene usato per calcolare il padding del contenuto (la griglia lo rende inutile).

### 5.2 Il video sotto i 356 px di larghezza

`--video-h: max(56.25vw, 200px)`. A 356 px 16:9 vale 200,25 px: sotto questa soglia vince il minimo.
- Larghezza sempre 100% (≥ 200 px, soglia rispettata anche a 320 px).
- A 320 px il riquadro è 320×200 (1,6:1, non 16:9): YouTube lascia due fasce nere di circa 10 px sopra e sotto il video; lo sfondo del contenitore è `#000`. Non si scala, non si ritaglia, non si nasconde.
- Il contenitore ha l'altezza dichiarata prima che l'API carichi: nessun layout shift.

Safe area: `.player` ha `padding-top: env(safe-area-inset-top)` (sfondo nero) e `padding-inline` con le inset sinistra e destra. L'iframe usa solo l'area interna. Serve `viewport-fit=cover` nel `<meta name="viewport">` (il prototipo non lo ha) e `display: standalone` nel manifest.

### 5.3 Orizzontale (`@media (orientation: landscape) and (max-height: 500px)`)

**Decisione aggiornata dopo la Design QA** (la versione precedente metteva il mini-player sotto il video e la barra in basso a destra). Nella prova a 740×360 e 800×360 la riga podcast (−15/+30/velocità) veniva tagliata da `body { overflow: hidden }`: sotto un video da 200 px restano 160 px, e il mini-player podcast ne chiedeva circa 200. Nuovo layout, sempre senza elementi fissi:

```
┌──────────────┬────────────────────────────┐
│ .player      │ .screen (scrolla)          │
│ W × W·9/16   │                            │
├──────────────┤                            │
│ .nav (W)     ├────────────────────────────┤
│ (spazio vuoto)│ .mini  una riga + barra    │
└──────────────┴────────────────────────────┘
```

- Colonna sinistra: video (≥ 200 px di altezza) e sotto la barra a tre voci. Colonna destra: `.screen` e, in basso, il mini-player a larghezza piena della colonna.
- `--land-video-w: max(356px, min(46vw, (100dvh - var(--nav-h) - safe-top - safe-bottom) * 16 / 9))`. Esempi: 740×360 → 356 (video 200); 800×360 → 368 (207); 915×412 → 421 (237).
- Mini-player in orizzontale: senza copertina; riga 1 = titolo/canale + Indietro/Play/Avanti; riga 2 = barra; riga 3 (podcast) = −15, +30, velocità (48 px). Altezza 96 (musica) / 148 (podcast), nessuna altezza minima fissa. `.screen` resta con 264 / 212 px a 360 di altezza.
- Verificato con Chrome headless a 740×360 e 640×360: nessun taglio, iframe e mini-player non si sovrappongono.
- Rischio: la colonna sinistra sotto la barra è vuota (circa 100 px). Accettato per tenere l'iframe sempre libero.

### 5.4 Mini-player (portrait)

Contenitore `container-type: inline-size`, foglio rialzato `--color-surface-mini`, angoli superiori arrotondati (`--radius-lg`), nessun bordo (regole in §8.4).

| Riga | Contenuto | Altezza |
|---|---|---|
| 1 | Pulsante info (copertina 48×48 raggio 6 + titolo 1 riga + canale 1 riga; tocco = apre Coda) + Indietro, **Play/Pausa**, Avanti (48×48, gap 4) | 48 |
| 2 | Tempo trascorso · barra (ago di sintonia) · tempo totale | 32 |
| 3 (solo podcast) | Indietro 15 s · Avanti 30 s · Velocità (testo "1,25×") | 48 |

Padding 8 px; gap tra righe 4 px → musica 100, podcast 152.
- Container query: sotto 340 px di larghezza del mini-player la copertina sparisce, così a 320 px il titolo ha circa 136 px invece di 96.
- Titolo con `text-overflow: ellipsis`, titolo completo in `aria-label` del pulsante info.
- Play/Pausa: accento pieno `--color-accent`, icona `--color-on-accent`, raggio `--radius-play` (14). Gli altri: sfondo trasparente, icona `--color-text`.
- Velocità: un solo pulsante che passa in ciclo tra le velocità di `getAvailablePlaybackRates()` limitate a 0,75 · 1 · 1,25 · 1,5 · 1,75 · 2 (nessun menu popup che potrebbe coprire il video). Etichetta accessibile: "Velocità 1,25×. Tocca per cambiare."
- Barra: `<input type="range">` con etichetta "Posizione", `aria-valuetext` "12:30 di 45:10", step 1 s, area attiva alta 32 px, traccia 4 px, ago 3×20 px accento. Su un podcast la posizione si salva (necessario per "In corso", vedi Libreria).
- Stato "caricamento brano": barra indeterminata assente, sostituita da "—:—" e Play disabilitato con `aria-busy`.
- Indietro: se il brano è oltre 3 s lo riporta all'inizio, altrimenti va al precedente (convenzione dei player; da confermare con il committente, vedi Domande aperte 4).
- `mediaSession`: mantenere come nel prototipo e aggiungere `seekbackward` (15 s), `seekforward` (30 s) e artwork.

### 5.5 Barra inferiore

`<nav aria-label="Principale">` con tre link `#/cerca`, `#/libreria`, `#/impostazioni`, ciascuno a larghezza 1/3, `min-height: var(--nav-h)` (60, ≥ 48), icona SVG 24 px sopra, etichetta `0.8125rem` sotto. Attivo: `aria-current="page"`, icona e etichetta in accento dentro una pillola tinta con contorno 1 px accento (non solo colore). Inattivo: `--color-text-secondary`. Dettagli in §8.4.

## 6. Schermate

Instradamento a hash (`#/cerca`, `#/libreria/coda`, `#/libreria/playlist`, `#/libreria/podcast`, `#/libreria/podcast/<id>`, `#/impostazioni`; `#/libreria/ascoltati` resta come alias di `#/libreria/podcast`). A ogni cambio schermata: il focus va all'`<h1 tabindex="-1">` della schermata, `document.title` si aggiorna, `.screen` torna in cima (tranne tornando indietro). Il tasto Indietro di Android usa la cronologia degli hash; dalla schermata iniziale chiude l'app (comportamento normale, da non intercettare).

### 6.1 Cerca (`#/cerca`)

1. `<h1>` "Cerca".
2. `<form role="search">`: `<label>` visibile "Cerca su YouTube", `<input type="search" enterkeyhint="search">`, pulsante "Cerca" (48 px). Testo di aiuto sotto: "Premi Invio per cercare. Oggi: 12 ricerche su 100 (stima)." Nessuna ricerca mentre si digita.
3. Schede `Musica | Podcast` (`role="tablist"`, **attivazione manuale** come da APG: frecce spostano il focus, Invio/Spazio attivano). Nella scheda Podcast compaiono le sotto-schede `Episodi | Serie`.
4. **Il cambio scheda non lancia mai una ricerca.** Se per quella scheda esiste un risultato in cache lo mostra; altrimenti mostra lo stato "Pronta per cercare": "Cerca «jazz» in Podcast. Usa 1 ricerca." con pulsante "Cerca". Questo evita di consumare quota a ogni tocco.
5. Risultati (`<ul>`): riga min 64 px: copertina 80×45 (raggio 6, dimensioni dichiarate), titolo (max 2 righe), canale · durata. Tocco sulla riga = **Riproduci ora**. Pulsante "Azioni" (⋯, 48×48, `aria-expanded`) apre **in linea sotto la riga**: "Riproduci dopo", "Aggiungi in coda", "Aggiungi a playlist…" (elenco in linea delle playlist), per i podcast anche "Segna come ascoltato". Nessun menu a comparsa che possa coprire il video.
6. Serie: la riga apre gli episodi (`playlistItems.list`, 1 unità) nello stesso pannello, con pulsante "‹ Serie" in cima e "Aggiungi tutto in coda". Ogni riga serie ha il pulsante **"Segui" / "Segui già"** (`aria-pressed`) in una seconda riga sotto il titolo; lo stesso pulsante sta nella riga dei pulsanti del dettaglio serie, accanto a "Riproduci tutti". Dettagli, stati e feedback in §6.4.
7. Paginazione: pulsante "Altri risultati" in fondo (costa 1 ricerca, lo dice l'etichetta). Niente scroll infinito.
8. Sezione separata sotto un filtro `<hr>`: `<form>` "Incolla un link YouTube": `<input type="url" inputmode="url">` + pulsante "Aggiungi in coda". Validazione con `new URL()` e allowlist host (`youtube.com`, `www.youtube.com`, `m.youtube.com`, `music.youtube.com`, `youtu.be`), poi ID di 11 caratteri `[\w-]{11}`. Solo video (i link a playlist/canale mostrano "Per ora accetto solo link a un video"). Funziona senza chiave.

Posizione: il modulo del link sta **in alto sotto il campo di ricerca** se la scheda non ha risultati, altrimenti in fondo (ordine DOM = ordine visivo).

### 6.2 Coda (`#/libreria/coda`, primo segmento di Libreria)

- Intestazione: `<h2>` "Coda" + "12 brani"; pulsanti "Riordina" (`aria-pressed`) e "Svuota".
- `<ol>`: il brano in riproduzione è sempre evidenziato (`aria-current="true"`, stile "riga corrente" di §8.4: tinta accento, barra laterale, tre barrette e testo "In riproduzione" visibile). Tocco su una riga = riproduci da lì.
- **Fuori dalla modalità Riordina:** riga = [area tocco] + "Rimuovi" (✕, 48×48, etichetta "Rimuovi «titolo» dalla coda").
- **Modalità Riordina** (nessun trascinamento obbligatorio, WCAG 2.5.7): ogni riga mostra "Sposta su" e "Sposta giù" (48×48). Il primo ha "su" in `aria-disabled`, l'ultimo "giù". Dopo lo spostamento il focus resta sul pulsante premuto (segue la riga) e un `aria-live="polite"` dice: "«Titolo» spostato in posizione 3 di 12". Il trascinamento con maniglia può essere aggiunto come scorciatoia, non è richiesto.
- Rimuovi: immediato con toast "Rimosso «titolo». [Annulla]" (8 s, in pausa mentre ha il focus). Il focus passa alla riga successiva (o all'`<h2>` se non c'è). Rimuovere il brano in riproduzione passa al successivo.
- Svuota: richiede conferma in linea ("Svuotare la coda? [Svuota] [Annulla]"), poi toast con Annulla.
- Brano non riproducibile: resta in coda con etichetta "Non riproducibile" (icona + testo) e viene saltato.
- Vuoto: "La coda è vuota." + "Cerca qualcosa da ascoltare" (link a Cerca).

### 6.3 Libreria (`#/libreria`)

`<h1>` "Libreria" e tre segmenti (stesso componente tablist delle schede, attivazione automatica perché non costa nulla): **Coda · Playlist · Podcast**.

**Playlist**
- "Nuova playlist" apre un modulo in linea: label "Nome", max 60 caratteri, "Crea" / "Annulla". Errori: vuoto, già esistente.
- Elenco: nome, "N brani", pulsante "Azioni" (in linea): **Rinomina** (la riga diventa un campo con "Salva" / "Annulla", focus nel campo), **Elimina** (la riga diventa "Eliminare «Nome»? [Elimina] [Annulla]", focus su "Annulla"; dopo l'eliminazione toast con Annulla per 8 s).
- Dettaglio (`#/libreria/playlist/<id>`; per le playlist importate da Spotify con brani non abbinati vale anche §6.6.B): "‹ Playlist", titolo, "Riproduci" (accento), "Aggiungi tutto in coda", elenco brani con "Rimuovi" e riordino con lo stesso componente della Coda.
- **Esporta / Importa** in fondo: "Esporta (JSON)" scarica `myMPlayer-playlist-AAAA-MM-GG.json` (`Blob` + `a[download]`); "Importa da file" con `<input type="file" accept="application/json,.json">` con etichetta visibile. Dopo la scelta del file, riepilogo in linea ("3 playlist, 41 brani. [Unisci] [Annulla]"). Assunzione: **solo Unisci** (nomi uguali diventano "Nome (2)"); niente "Sostituisci tutto" nella v1. Validazione del file lato client (dimensione max 1 MB, schema, ID da 11 caratteri, nessun HTML interpretato).
- Vuoto: "Non hai ancora playlist." + "Crea la prima".
- **Importa da Spotify** (gruppo tra l'elenco e Backup), stato dei brani "da abbinare / da confermare / abbinati", abbinamento a lotti e dettaglio di una playlist importata: vedi §6.6. Il campo "Importa da file" di Backup si rinomina "Importa un backup di myMPlayer".

**Podcast** (ex "Ascoltati", `#/libreria/podcast`)
- Tre gruppi: **Seguiti**, **In corso**, **Finiti**. In corso e Finiti sono quelli di prima: episodi con stato testuale "Ascoltato" o "In corso · 12:30 di 45:10" (con barretta sottile 3 px che non è l'unico indicatore) e azioni in linea "Riprendi", "Segna come non ascoltato".
- Seguiti e dettaglio in linea di un podcast: vedi §6.4.
- Vuoto: gruppo Seguiti con "Non segui ancora nessun podcast." e "Cerca un podcast"; In corso e Finiti nascosti se vuoti.

### 6.4 Podcast seguiti (Segui, elenco Seguiti, dettaglio in linea)

Direzione approvata dall'utente (mockup eliminato). Nessun token nuovo: solo classi nuove con i token esistenti (§8.6).

**Decisioni dell'utente (non in discussione):** "Segui" vale per le **serie** (playlist YouTube di episodi); in Libreria il segmento "Ascoltati" diventa "Podcast" con Seguiti, In corso, Finiti; il dettaglio di un seguito si apre **in linea nella Libreria**; l'elenco episodi si scarica solo all'apertura (o con "Aggiorna") con `playlistItems.list` (1 unità ogni 50 episodi), cache di 6 ore; il conteggio nell'elenco viene solo dalla cache, mai da scaricamenti automatici.

**Dove sta "Segui" (scelta del designer).** Pulsante dedicato, **non** dentro "Azioni ⋯".
- Motivo: l'azione è la ragione per cui si guarda una serie, e lo stato "Segui già" deve leggersi a colpo d'occhio scorrendo i risultati. Dentro il ⋯ costerebbe due tocchi e nasconderebbe lo stato. Oggi la riga serie ha un solo pulsante ("Apri la serie"), quindi non c'è un ⋯ da riusare.
- Riga serie in Cerca: seconda riga dentro l'`<li class="row row--series">`, sotto il pulsante `.row__main`, allineata alla colonna del titolo (padding-left 104 px = 12 + 80 + 12). Il pulsante è un `.btn` da 48 px, larghezza minima 8,5 rem. Costo: la riga serie passa da 64 a circa 124 px; accettato.
- Dettaglio serie in Cerca (`seriesView`): nella `.button-row` sotto il titolo, accanto a "Riproduci tutti". Il primario resta uno solo; "Segui" è secondario.
- Stati: `Segui` (testo) · `Segui già` (icona spunta 20 px + testo; il pulsante prende lo stile `aria-pressed="true"` esistente: `--color-surface-3` e contorno accento). Lo stato non dipende dal colore: cambiano testo e icona.

**Accessibilità del toggle.** `aria-pressed` riflette lo stato. Nome accessibile = testo visibile + contesto (WCAG 2.5.3): `Segui «Titolo»` / `Segui già «Titolo»`. Il testo visibile cambia insieme a `aria-pressed`: alcuni screen reader annunciano "Segui già, Titolo, attivato", ridondante ma corretto. Alternativa scartata (testo fisso "Segui" e solo spunta + `aria-pressed`): l'utente ha confermato il testo che cambia.

**Feedback di Segui / Non seguire più in Cerca.** Il focus resta sul pulsante. Un solo canale per volta: toast `role="status"` dentro `.toast-host` (mai sopra il video).
- Segui: toast "Ora segui «Titolo». La trovi in Libreria, Podcast." (nessuna azione).
- Togli "Segui già": toast "Non segui più «Titolo». [Annulla]" (8 s, in pausa col focus). Annulla rimette lo stato e il focus resta sul pulsante.
- `.sr-live` non si usa in aggiunta (il toast è già `role="status"`).

#### Libreria > Podcast (`#/libreria/podcast`)

Segmenti: **Coda · Playlist · Podcast** (`#/libreria/ascoltati` resta come alias di `#/libreria/podcast`). `<h2 class="section-title" tabindex="-1">Podcast</h2>` (fallback del focus), poi tre gruppi nello stile di §8.4 (titolo `.group__title` fuori, card sotto):

| Gruppo | Contenuto | Se vuoto |
|---|---|---|
| **Seguiti (n)** | Serie seguite, **ordine alfabetico** (confermato dall'utente). Riga `.row` con un solo `.row__main`: copertina della serie 80×45, titolo (2 righe), riga conteggio, riga "Aggiornato …". Tocco = apre il dettaglio. | Sempre visibile: card `.block` "Non segui ancora nessun podcast." + aiuto "In Cerca, scheda Podcast, Serie, tocca Segui." + primario "Cerca un podcast" |
| **In corso (n)** | Invariato (episodi di qualsiasi podcast con posizione, "In corso · 12:34 di 45:10", barretta 3 px, Riprendi / Segna come ascoltato / Rimuovi dallo storico) | Gruppo nascosto |
| **Finiti (n)** | Invariato | Gruppo nascosto |

Riga di un seguito, riga conteggio (`.row__count`, 14 px, `--color-text`) e riga età (`.row__meta`, secondaria):

| Situazione | Conteggio | Età |
|---|---|---|
| Aperto, cache con episodi non ascoltati | "5 da ascoltare" | "Aggiornato 2 ore fa" |
| Aperto, nessun episodio da ascoltare | `.row__flag--ok` spunta + "Tutto ascoltato" | idem |
| Mai aperto | nessun numero; `.row__meta` "Tocca per vedere gli episodi" | nessuna |
| Ultimo tentativo: serie rimossa | `.row__flag` (warning, icona alert) "Non più disponibile" | idem |

- Il conteggio si **ricalcola localmente** (episodi in cache meno ascoltati nello store) a ogni ridisegno: segnare un episodio come ascoltato lo aggiorna senza rete. Non parte mai nessuna richiesta dall'elenco.
- Età: "Aggiornato ora" (< 1 min), "N min fa", "N ore fa", "ieri", "N giorni fa". Si calcola al ridisegno; non si aggiorna da sola mentre la schermata è aperta.
- `aria-label` del pulsante riga: "Apri «Titolo». 5 da ascoltare. Aggiornato 2 ore fa" (o "Mai aperto: tocca per vedere gli episodi").
- Se tutti i gruppi sono vuoti: solo il blocco "Seguiti" vuoto (non si ripete il vecchio vuoto "Qui compaiono gli episodi che ascolti.").

#### Dettaglio di un seguito (`#/libreria/podcast/<id playlist>`)

Si apre **in linea** nello stesso pannello della Libreria (nessun cambio di schermata di Cerca). Il tasto Indietro di Android torna all'elenco (hash). `<id>` si valida con il pattern degli ID playlist YouTube (il frontend riusa quello esistente; un id non seguito mostra l'elenco Seguiti).

Ordine DOM = visivo:
1. `‹ Podcast` (`.btn.btn--ghost`, 48 px).
2. `<h2 class="detail-title" tabindex="-1">` titolo della serie (il focus arriva qui all'apertura).
3. `.hint` "Canale · 5 da ascoltare · aggiornato 2 ore fa" (durante il caricamento: "Carico gli episodi… 150", vedi Stati). Se la serie supera il limite: riga `.hint` "Mostro i 500 episodi più recenti tra quelli scaricati. La serie è più lunga: i più recenti potrebbero mancare."
4. `.button-row` (regola di spaziatura in §8.6): **"Riproduci tutti"** (primario, icona play), **"Aggiungi tutti in coda"** (secondario, icona list-plus) e **"Aggiorna (fino a N richieste)"** (secondario, solo testo). Riproduci tutti e Aggiungi tutti agiscono **solo su In corso e Da ascoltare, mai sugli ascoltati**, anche se "Mostra anche ascoltati" è attivo; ordine: In corso, poi Da ascoltare. Etichette accessibili: "Riproduci tutti i 6 episodi di «Titolo»" / "Aggiungi tutti i 6 episodi di «Titolo» in coda" (N = episodi in In corso + Da ascoltare). Con 0 episodi: `aria-disabled` e testo disabilitato.
   - **Aggiorna**: riscarica l'intera serie ignorando la cache. N = pagine da scaricare = ceil(episodi noti o 500 / 50), minimo 1, massimo 10 (500 episodi). Etichetta "Aggiorna (fino a 10 richieste)"; se la serie è nota più corta, il numero reale ("Aggiorna (3 richieste)"). `.hint` sotto la riga: "Ogni richiesta usa 1 unità della quota giornaliera." Durante l'aggiornamento: `aria-disabled`, testo "Aggiorno… 150" (episodi già caricati). Senza chiave API: `aria-disabled` con motivo.
5. Gruppo **In corso (n)**: card di righe episodio. Meta "In corso · 12:34 di 45:10" + barretta 3 px. Tocco sulla riga = Riprendi dalla posizione (`aria-label` "Riprendi «Titolo» da 12:34"). Appare solo se n > 0.
6. Gruppo **Da ascoltare (n)**: righe episodio standard (copertina, titolo, durata), tocco = Riproduci ora. Ogni riga mostra la data di pubblicazione (es. "12 mar 2026", `<time datetime>`) nella riga meta, se disponibile, e ha "Azioni ⋯" già esistente (Aggiungi in coda, Aggiungi a playlist…, Segna come ascoltato), cioè lo stesso `renderTrackList`.
7. **Nessun "Altri episodi"**: all'apertura (cache assente o scaduta) e con "Aggiorna" si scaricano tutte le pagine della serie, fino a **500 episodi**, poi si ordinano **dal più recente per data di pubblicazione** (`publishedAt`; senza data, in fondo, a parità l'ordine della playlist). L'ordine vale dentro ogni gruppo. Se la serie ha più di 500 episodi, YouTube non garantisce l'ordine della playlist, quindi i 500 scaricati potrebbero non essere i più recenti: lo dice la nota del punto 3.
8. Interruttore **"Mostra anche ascoltati"**: `.btn` con `aria-pressed`; attivo = stile pressed esistente + icona spunta (così non è solo colore). Attivarlo aggiunge in fondo il gruppo **Ascoltati (n)** (righe con segno "Ascoltato"); non scarica nulla. Default: spento a ogni apertura (non si ricorda). Il focus resta sul pulsante; annuncio "Ascoltati mostrati, 12 episodi" / "Ascoltati nascosti".
9. Gruppo **Gestisci** (`.group__title` "Gestisci"): `.btn.btn--danger` **"Non seguire più"**, `aria-label` "Non seguire più «Titolo»". Nessuna conferma modale né in linea: azione reversibile, toast "Non segui più «Titolo». [Annulla]" (8 s). Si torna all'elenco Seguiti; il focus va sulla riga successiva (o precedente, o sul pulsante "Cerca un podcast" se non resta nulla). Annulla ripristina la serie nello stesso punto e porta il focus sulla sua riga.

Se l'episodio in riproduzione appartiene all'elenco, vale lo stile "riga corrente" (§8.4). Gli episodi non riproducibili/eliminati/privati che YouTube restituisce nella playlist si **omettono** dall'elenco e dal conteggio.

#### Dati e cache (indicazioni per il frontend, non vincolanti per il design)

- Alla pressione del toggle si salva: id playlist, titolo, canale, miniatura, data di quando si è iniziato a seguire. Nessuna richiesta di rete.
- All'apertura del dettaglio: cache fresca (≤ 6 ore) → nessuna richiesta; cache scaduta o assente → `playlistItems.list` su tutte le pagine (1 unità per pagina da 50, massimo 10 pagine = 500 episodi), poi ordinamento per data di pubblicazione. La cache salva gli episodi (con data), l'indicazione "serie oltre il limite" e l'istante dell'ultimo aggiornamento. "Aggiorna" ignora la cache. Non è la cache ricerche di §6.5: **"Svuota cache" cancella gli elenchi di episodi in cache ma non i podcast seguiti**; dopo lo svuotamento i conteggi tornano a "Tocca per vedere gli episodi".
- I conteggi dell'elenco leggono solo questa cache.

#### Stati del dettaglio

Tutti dentro il pannello della Libreria, nessun overlay. Dove c'è una cache si **mostra sempre l'elenco in cache**, con l'avviso sopra.

| Stato | Presentazione | Microcopy |
|---|---|---|
| Primo caricamento (nessuna cache) | Intestazione già visibile (titolo salvato), 3–5 righe scheletro `aria-busy="true"` (§7), nessun pulsante "Riproduci tutti" | `.hint` con avanzamento: "Carico gli episodi… 150" (numero aggiornato a ogni pagina); live solo all'inizio ("Carico gli episodi") e alla fine, non a ogni pagina |
| Cache scaduta o "Aggiorna", in corso | Elenco in cache visibile; `.hint` indica l'avanzamento; a fine caricamento l'elenco si sostituisce **senza spostare il focus** | "Aggiorno l'elenco… 150" → live "Elenco aggiornato, 5 da ascoltare" |
| Serie oltre 500 episodi | Elenco normale + riga `.hint` | "Mostro i 500 episodi più recenti tra quelli scaricati. La serie è più lunga: i più recenti potrebbero mancare." |
| Errore a metà scaricamento | Si tiene l'elenco precedente (cache) se esiste; altrimenti gli episodi già scaricati con `.banner` | "Non sono riuscito a caricare tutta la serie. Vedi gli episodi caricati finora." + "Riprova" |
| Nessuna chiave API (senza cache) | `.block`, primario "Vai a Impostazioni"; il pulsante "Non seguire più" resta | "Per vedere gli episodi serve una chiave API." / aiuto "I podcast che segui restano qui. Puoi sempre incollare un link YouTube." |
| Nessuna chiave, con cache | Elenco in cache + `.banner` | "Per aggiornare l'elenco serve una chiave API. Vedi l'elenco di 9 ore fa." |
| Quota esaurita (403 `quotaExceeded`) | Con cache: elenco + `.banner` (`role="status"`); senza: `.block`. "Aggiorna" in `aria-disabled` con motivo | "Le richieste di oggi sono esaurite. Tornano disponibili intorno alle 09:00." (con cache aggiungere "Vedi l'elenco di 5 ore fa.") |
| Errore di rete / 5xx | Senza cache: `.block[role="alert"]` + primario "Riprova". Con cache: elenco + `.banner` con "Riprova" testuale (`btn--ghost`, 48 px) | "Non riesco a collegarmi." / aiuto "Controlla la connessione e riprova." / banner "Non riesco ad aggiornare. Questo è l'elenco di 9 ore fa." |
| Chiave non valida (400/403 non quota) | Come errore, con link a Impostazioni | "La chiave non è valida o non è abilitata per questo sito." |
| Serie vuota | `.block` + "Non seguire più" (danger) | "Questa serie non ha episodi riproducibili." |
| Serie rimossa o privata (404 / `playlistNotFound`) | `.block[role="alert"]` + "Non seguire più" (danger); nell'elenco Seguiti la riga mostra "Non più disponibile". Si mantiene l'ultima cache e non si cancella nulla da soli | "Questa serie non è più disponibile su YouTube." / aiuto "Puoi smettere di seguirla." |
| Tutto ascoltato | Gruppo "Da ascoltare (0)" con `.block` e pulsante "Mostra anche ascoltati" | "Hai ascoltato tutti gli episodi." |
| Offline | Come errore di rete; se c'è cache si vede l'elenco | "Sei offline. Vedi l'elenco di 2 ore fa." |

#### Focus e annunci (riepilogo)

| Evento | Focus | Annuncio (`.sr-live`, polite) |
|---|---|---|
| Apro un seguito | `<h2>` del dettaglio | (la scheda è nuova: nessun annuncio extra; "Carico…" solo se serve richiesta) |
| `‹ Podcast` o tasto Indietro | Pulsante riga del podcast appena chiuso | – |
| Caricamento finito | invariato | "5 da ascoltare" o "Nessun episodio" |
| Errore | `<h2>` (resta) | `role="alert"` del blocco |
| "Aggiorna" | resta sul pulsante | "Elenco aggiornato, 5 da ascoltare" |
| Mostra anche ascoltati | resta sul pulsante | "Ascoltati mostrati, 12 episodi" / "Ascoltati nascosti" |
| Riproduci tutti | resta sul pulsante | "In riproduzione «Titolo». 5 episodi in coda" (solo In corso e Da ascoltare) |
| Aggiungi tutti in coda | resta sul pulsante | "5 episodi aggiunti in coda" (più toast `role="status"`; uno dei due annunci, non entrambi) |
| Segna come ascoltato (⋯) | segue la regola esistente | "«Titolo»: ascoltato"; l'episodio passa da gruppo e il conteggio si aggiorna |
| Non seguire più | riga vicina nell'elenco Seguiti | toast con Annulla |
| Annulla | riga ripristinata | – |

Iframe: nulla è `position: fixed` o modale; toast e banner stanno dentro `.screen`. Target tutti ≥ 48 px (righe 64, pulsanti 48, "Azioni ⋯" 48×48).

### 6.5 Impostazioni (`#/impostazioni`)

Sezioni con `<h2>`:

1. **Chiave API YouTube** (Data API v3): `<input type="password" autocomplete="off" spellcheck="false">` con pulsante "Mostra/Nascondi" (`aria-pressed`), "Salva", "Verifica" (costa 1 unità, lo dice l'etichetta), "Rimuovi chiave". Dopo il salvataggio si mostra solo "Chiave impostata: …A1b2" (ultimi 4 caratteri). Testo di aiuto: "La chiave resta su questo telefono (localStorage). Limitala al dominio di questo sito dalla Google Cloud Console." con link a istruzioni (`rel="noopener noreferrer"`). Nessun valore della chiave in log o URL visibili.
2. **Quota (stima)**: due righe con etichetta, `n / tetto`, barra 6 px (`<meter>` o `role="progressbar"` con testo equivalente) e testo di stato ("Disponibile", "Quasi esaurita" ≥ 90%, "Esaurita"). Nota: "Stima locale. Si azzera a mezzanotte del Pacifico, circa le 09:00 in Italia." Se è arrivato un 403 `quotaExceeded`, mostra "Esaurita (segnalata da YouTube)" anche se la stima è più bassa.
3. **Cache**: "N risultati salvati (≈ X KB)" + "Svuota cache" (azione reversibile: nessuna conferma, toast "Cache svuotata"). La cache non contiene playlist, coda né chiave.
4. **Informazioni**: versione e nota "Per ascoltare a schermo spento tieni il player in riproduzione prima di bloccare il telefono."

### 6.6 Import da Spotify (Libreria > Playlist, dettaglio di una playlist importata)

Direzione approvata dall'utente (nessun mockup: solo questo brief). Nessun token e nessun colore nuovo: classi nuove con i token esistenti (regole in "Regole CSS" qui sotto). Nessuna finestra modale: tutto in linea nello scroll di `.screen`, mai sopra l'iframe. L'anello di focus è quello in uso (viola, vedi `docs/decisions/2026-12-riproduzione-e-player.md`): questa sezione non lo ridefinisce.

**Decisioni dell'utente (non in discussione):** import dal file ufficiale "Scarica i tuoi dati" (più file selezionabili) accanto a "Importa da file" esistente; una playlist dell'app per ogni playlist Spotify, con brani "da abbinare" (titolo + artista, senza video); stessa gestione dei nomi duplicati ("Nome (2)") e stesso Annulla dell'import esistente; abbinamento a lotti con "Abbina i prossimi N brani" (N fisso: 10, 25, 50), 1 ricerca per brano, mai automatico all'apertura, si ferma a quota esaurita; primo risultato adatto = "Da confermare" (si riproduce comunque); alternative dalla stessa ricerca (salvate), "Cerca di nuovo" (1 ricerca), "Incolla un link"; filtro "live" con eccezione per i brani Spotify live e scelta tra gli scartati se nessuno passa; i brani "Da abbinare" non entrano in coda.

**Stati di un brano** (tre, sempre scritti in testo, mai solo colore o icona):

| Stato | Ha un video? | Si riproduce? | Segno nella riga |
|---|---|---|---|
| **Da abbinare** | no | no | `.row__flag` (warning) icona alert + "Da abbinare" e, sotto, il motivo (tabella sotto) |
| **Da confermare** | sì (scelto dall'app) | sì | `.row__flag` (warning) icona alert + "Da confermare" |
| **Abbinato** | sì (confermato o scelto dall'utente: alternativa o link) | sì | `.row__flag--ok` icona check + "Abbinato" |

Motivo di un "Da abbinare" (riga `.row__meta`, secondaria):

| Situazione | Testo |
|---|---|
| Mai cercato | "Non ancora cercato" |
| Cercato, nessun risultato | "Nessun risultato su YouTube" |
| Cercato, tutti i risultati erano live | "Trovati solo video live (3)" |

Un brano cercato senza esito **non rientra nel lotto successivo**: il lotto prende solo i "mai cercati", altrimenti rispenderebbe la quota sulla stessa ricerca. Si riprova solo a mano con "Cerca di nuovo".

#### A. Ingresso: Libreria > Playlist

Nuovo gruppo **"Importa da Spotify"**, tra "Le tue playlist" e "Backup" (titolo `h2.group__title` fuori, `.panel` sotto). Motivo: è un compito diverso dal backup; messo dentro "Backup" si confonderebbe con l'import dei file dell'app. Ordine DOM = visivo:

1. `<p>` "Porta qui le tue playlist di Spotify dal file «Scarica i tuoi dati». I brani restano «da abbinare» finché non hanno un video YouTube."
2. `<details>` nativo, sommario "Come ottengo il file?" (48 px): "Su spotify.com, Account, Privacy, «Scarica i tuoi dati». Chiedi i «Dati dell'account». Spotify te li manda per email e può volerci qualche giorno. Nello zip cerca i file che iniziano con «Playlist» (Playlist1.json…)." *(passaggi da verificare, vedi Non verificato)*.
3. `<label>` visibile "File delle playlist" + `<input type="file" multiple accept="application/json,.json" class="field field--file">` (stesso stile del campo esistente), `aria-describedby` all'errore.
4. Slot errore (`.field-error`, icona + testo `--color-danger`) e slot riepilogo (sotto).
5. `.hint` di privacy: "Il file resta su questo telefono. A YouTube arrivano solo titolo e artista di ogni brano, quando li abbini."

Di conseguenza il campo esistente in Backup si rinomina **"Importa un backup di myMPlayer"** (era "Importa da file") per non confondere i due ingressi. Se si sceglie un file Spotify nel campo del backup, l'errore dice "Questo è un file di Spotify. Usa «Importa da Spotify» qui sopra."; se si sceglie un backup dell'app nel campo Spotify: "Questo è un backup di myMPlayer. Usa «Importa un backup di myMPlayer» qui sotto."

**Riepilogo dopo la scelta dei file** (in linea, `.row__confirm` su `--color-surface-2`, `role="group"` `aria-label="Riepilogo importazione da Spotify"`, nessun contatto con la rete):

- Riga principale: "2 file letti: 5 playlist, 412 brani da abbinare."
- Righe secondarie (solo se > 0, una per riga): "Ignorati: 6 brani locali e 3 episodi di podcast." / "1 playlist vuota non importata." / "I nomi uguali a playlist che hai già diventano «Nome (2)»."
- File scartati: elenco `<ul>` "«Playlist3.json»: <motivo>" (motivi in "Stati"), il resto si importa comunque.
- Pulsanti in `.button-row`: **"Importa"** (primario) e **"Annulla"**. Con zero brani importabili non c'è "Importa": solo il testo "Nei file non ci sono brani da importare." e "Annulla".
- Focus su "Importa" (come "Unisci" oggi). Annuncio: "5 playlist, 412 brani da abbinare. Importa o Annulla". Annulla: svuota il riepilogo, annuncio "Importazione annullata", focus sul campo file.
- Dopo "Importa": toast `role="status"` "Importate 5 playlist da Spotify: 412 brani da abbinare. [Annulla]" (8 s, in pausa col focus; Annulla toglie le playlist appena create, come l'Annulla dell'import esistente). Focus sul campo file. Le righe nuove compaiono nell'elenco "Le tue playlist".
- Se qualche playlist supera i limiti dell'app (200 brani, 50 playlist): riga "Oltre i limiti dell'app: 31 brani di «Nome» non importati." Vedi Domande aperte 14.

**Riga di una playlist importata nell'elenco** (stesso `.row` di §8.5, più una riga di stato come nei Seguiti di §6.4):

| Situazione | Meta (secondaria) | Stato (`.row__count`, `--color-text`) |
|---|---|---|
| Ci sono brani non abbinati | "100 brani" | "8 da confermare · 60 da abbinare" (omette i zeri) |
| Tutti abbinati | "100 brani · 5 h 12 min" | `.row__flag--ok` check "Tutti abbinati" |
| Nessun brano abbinato | "100 brani" | "100 da abbinare" |

La durata si mostra solo quando tutti hanno un video (prima non è nota). `aria-label` della riga: "Apri «Nome». 100 brani. 8 da confermare, 60 da abbinare".

#### B. Dettaglio di una playlist importata (`#/libreria/playlist/<id>`)

Stessa rotta del dettaglio di §8.5: una playlist con almeno un brano "da abbinare" o "da confermare" aggiunge i blocchi seguenti. Una playlist importata già tutta abbinata si comporta come una normale (il pannello Abbinamento mostra solo "Tutti i brani hanno un video."). Ordine DOM = visivo:

1. `‹ Playlist` (come oggi).
2. `<h2 class="detail-title" tabindex="-1">` nome (il focus arriva qui all'apertura).
3. `.hint` stato complessivo, frase unica (zeri omessi): **"32 abbinati, 8 da confermare, 60 da abbinare"**. Sotto, `.hint` "Importata da Spotify · 100 brani". Se nel file erano stati ignorati dei brani: `.hint` "Ignorati dal file: 2 brani locali, 1 episodio." (il frontend salva il conteggio per playlist). Sopra la frase una `.meter` (`aria-hidden`, la frase è l'equivalente testuale) con riempimento = brani abbinati / totale. Traccia sotto 3:1 come la quota (già dichiarato in Domande aperte 5).
4. `.button-row`: **"Riproduci tutti"** (primario) e **"Aggiungi tutto in coda"**, solo sui brani con video (abbinati e da confermare, nell'ordine della playlist). Etichetta accessibile: "Riproduci i 40 brani con video di «Nome»". Dopo il tocco, un solo annuncio (toast `role="status"`): "In riproduzione «Titolo». 40 brani in coda. 60 senza video, saltati." / "40 brani aggiunti in coda. 60 senza video, saltati." Con 0 brani con video: `aria-disabled`, testo "Nessun brano ha ancora un video. Abbinali qui sotto." (via `aria-describedby`, non solo toast).
5. **Gruppo "Abbinamento"** (`h2.group__title` fuori, `.panel` sotto), vedi C.
6. **Filtro per stato** (`.tabs`, tablist con attivazione automatica come i segmenti di Libreria), tre voci con il conteggio su una seconda riga: **Da confermare · Da abbinare · Abbinati**. Al posto di tre gruppi impilati, perché con 100 brani il gruppo più lungo spingerebbe gli altri fuori schermo. Etichetta di ogni voce: nome sopra, numero sotto (13 px); a 320 px o con testo al 200% il nome può andare a capo (altezza minima 48, non fissa). Voce iniziale: la prima non vuota in quest'ordine (Da confermare, Da abbinare, Abbinati); la scelta resta finché si è nella playlist (non è nella URL). Voce selezionata: stile `.tab[aria-selected]` esistente. Sotto, `role="tabpanel"` `aria-labelledby` la voce, con la card di righe (`ol.rows.card`) in ordine di playlist. Cambio voce: annuncio "Da abbinare, 60 brani".
   - Pannello vuoto: `.block` "Nessun brano da confermare." / "Nessun brano da abbinare." / "Nessun brano abbinato ancora."
   - **Riordina** non c'è in una playlist con brani non abbinati (l'ordine mostrato è filtrato); il pulsante compare quando tutti sono abbinati. "Rimuovi" sta nel pannello ⋯.
7. **"Gestisci playlist"** invariato (Rinomina, Esporta, Elimina). L'export dei brani non abbinati: vedi Domande aperte 15.

#### C. Pannello "Abbinamento" (il lotto)

`.panel` con, in ordine:

1. **Quota**, `.hint`: "Oggi: 37 ricerche su 100 (stima). Ne restano 63. Ogni brano usa 1 ricerca, in comune con Cerca." Il numero viene dal contatore locale esistente (§6.5). Dopo un 403 `quotaExceeded` il testo diventa "Le ricerche di oggi sono esaurite (segnalato da YouTube)".
2. **Quanti brani**: `<fieldset>` con `<legend>` "Quanti brani abbinare" e tre radio nativi **10 · 25 · 50**, resi come segmenti (stesso aspetto di `.tab`, min 48×48, `.choice`), freccia sposta e seleziona (comportamento nativo dei radio). Predefinito 10 a ogni apertura. Valore non ricordato.
3. **Pulsante primario** (un solo primario nel gruppo), testo visibile: **"Abbina i prossimi 25 brani (25 ricerche)"**. Sotto, `.hint` collegato con `aria-describedby`: "Dopo questo lotto te ne restano 38 oggi (stima). Brani mai cercati: 58."
   - N effettivo = minimo tra il valore scelto, i brani mai cercati e le ricerche rimaste. Se è minore, il testo lo dice: "Abbina i prossimi 8 brani (8 ricerche)" e l'hint "Oggi ne restano solo 8: il lotto si ferma lì." / "Restano solo 8 brani da cercare."
   - Etichetta accessibile: "Abbina i prossimi 25 brani di «Nome». Usa 25 delle 63 ricerche rimaste oggi."
   - Il pulsante ha `aria-disabled="true"` con motivo visibile e associato (non solo grigio) quando: nessuna chiave, quota a 0, nessun brano mai cercato, offline.
4. **Durante il lotto** (stesso nodo pulsante, che resta con il focus, cambia testo in **"Ferma"** e diventa secondario; i radio passano in `aria-disabled`): `.hint` visibile "Abbino i brani… 7 di 25" e `.meter` (`aria-hidden`) sul lotto; conteggi in testa (§B.3) aggiornati a ogni brano. Le richieste vanno **una alla volta**. Il testo di avanzamento non è live; la live region `.sr-live` annuncia solo: all'inizio "Abbinamento avviato, 25 brani", ogni 5 brani "10 di 25", alla fine l'esito. Il pannello dice "Puoi fermare quando vuoi: i brani già abbinati restano. Tieni l'app aperta e lo schermo acceso finché finisce." La **riga dei brani si ridisegna solo a fine lotto**, per non spostare il focus né le righe sotto il dito.
   - "Ferma": termina dopo la richiesta in corso. Uscire dalla schermata, chiudere l'app o mettere in background ferma il lotto allo stesso modo; nulla riprende da solo e ogni brano già cercato è salvato subito.
5. **Esito** (resta nel pannello finché non si avvia un altro lotto o si lascia la playlist): `.hint` "Ultimo lotto: 25 brani cercati. 21 da confermare, 4 senza risultato adatto." Live: "Fatto. 21 da confermare, 4 da abbinare. Ricerche di oggi: 62 su 100 (stima)".

**Stati del pannello e del lotto**

| Stato | Presentazione | Microcopy |
|---|---|---|
| Nessuna chiave API | Il pannello diventa `.block`: sparisce il pulsante Abbina, c'è il primario "Vai a Impostazioni". L'import e "Incolla un link" funzionano | "Per abbinare i brani serve una chiave API." / aiuto "Puoi comunque incollare un link YouTube per ogni brano, da Azioni ⋯." |
| Chiave non valida (400/403 non quota) | `.banner` `role="alert"` + link "Vai a Impostazioni"; il lotto si ferma | "La chiave non è valida o non è abilitata per questo sito." |
| **Quota esaurita** (stima a 0, o 403 `quotaExceeded` durante il lotto) | `.banner` (`role="status"`) sopra il pulsante; Abbina in `aria-disabled` con motivo; "Cerca di nuovo" per brano in `aria-disabled`; tutto il resto (conferma, alternative, link, riproduzione) funziona | Prima del lotto: "Le ricerche di oggi sono esaurite. Tornano disponibili intorno alle 09:00. Riprendi domani da qui: i brani già abbinati restano." Se si ferma a metà: "Quota esaurita dopo 14 brani su 25. Gli altri 11 restano da cercare. Riprendi domani, intorno alle 09:00." |
| Errore di rete / 5xx | `.banner` `role="alert"` con "Riprova" (testuale, 48 px): rilancia il lotto sui brani rimasti. Il brano in corso resta "mai cercato" | "Non riesco a collegarmi. Ho abbinato 7 brani su 25. Gli altri restano da cercare." |
| Offline | Come errore di rete, ma il pulsante è `aria-disabled` finché non c'è connessione | "Sei offline. Puoi comunque riprodurre i brani abbinati." |
| Tutto cercato, restano "da abbinare" | Niente pulsante Abbina | "Ho già cercato tutti i brani. Per quelli rimasti da abbinare apri Azioni ⋯: Cerca di nuovo o Incolla un link." |
| Tutto abbinato | Solo testo | "Tutti i brani hanno un video." |
| Da confermare rimasti, niente da cercare | Testo + il filtro iniziale è "Da confermare" | "Restano 8 brani da confermare." |

#### D. Righe di brano

`<li class="row row--match" data-id>`: a sinistra `.row__main` (pulsante, min 64 px), a destra "Azioni ⋯" (`.icon-btn`, 48×48, `aria-expanded`). Il tocco sulla riga è **Riproduci da qui** per Abbinato e Da confermare (la coda contiene solo i brani con video da lì in poi; i "da abbinare" si saltano). Nel "Da abbinare" il tocco **apre il pannello Azioni** (non c'è nulla da riprodurre); `aria-label`: "«Titolo», Artista. Da abbinare, non ancora cercato. Apri le azioni".

Righe interne di `.row__text` (testo a capo con `overflow-wrap: anywhere`, mai solo ellipsis senza nome completo accessibile):

| Riga | Abbinato | Da confermare | Da abbinare |
|---|---|---|---|
| Copertina | miniatura del video YouTube 80×45 (`width`/`height` dichiarati, `loading="lazy"`) | idem | quadrato 80×45 `--color-surface-3` con l'icona playlist già esistente (`aria-hidden`), nessuna immagine |
| `.row__title` (600, 2 righe) | titolo Spotify | titolo Spotify | titolo Spotify |
| `.row__meta` | "Artista · Album" (1 riga, ellipsis) | idem | idem |
| `.row__meta` video | "Video: «Titolo video» · Canale" (max 2 righe, `.row__meta--wrap`). Il prefisso "Video:" distingue sempre il titolo YouTube da quello Spotify | idem | assente |
| Stato | `.row__flag--ok` check "Abbinato" | `.row__flag` alert "Da confermare" | `.row__flag` alert "Da abbinare" + motivo in `.row__meta` |
| Seconda riga della card (solo Da confermare), `.row__follow` come nelle serie di §8.6, allineata al testo | – | `.button-row` con **"Conferma"** (secondario con icona check, min-width 8,5 rem, `aria-label` "Conferma il video per «Titolo»") | – |

Scelta del designer: **"Conferma" ha un pulsante visibile in riga** (il compito si ripete decine di volte e due tocchi per brano sarebbero troppi), mentre alternative, ricerca e link stanno nel menu Azioni ⋯ come chiesto. Costo: la riga "Da confermare" sale a circa 130 px. Vedi Domande aperte 16.

`aria-label` del tocco su una riga abbinata: "Riproduci da «Titolo», Artista. Video: «Titolo video». Abbinato". Se il brano suona, vale la riga corrente di §8.4 (barra, barrette e "In riproduzione").

**Conferma** (pulsante in riga): lo stato passa a Abbinato, la riga lascia il filtro "Da confermare". Focus sul "Conferma" della riga successiva dello stesso filtro, altrimenti sulla voce del filtro. Annuncio (nessun toast, per non accodarne decine): "«Titolo» abbinato. 7 da confermare".

#### E. Pannello Azioni ⋯ (in linea sotto la riga)

Stesso componente di Cerca: `.row__menu` > `.row__actions` su `--color-surface-2`, un solo pannello aperto per elenco, Escape o secondo tocco su ⋯ lo chiudono con il focus su ⋯, nessun menu a comparsa. Il focus va al primo elemento del pannello. Dentro, nell'ordine DOM:

**Abbinato e Da confermare**
1. `<p>` "Video abbinato: «Titolo video» · Canale · 3:45" (secondario).
2. **"Altre versioni"** (`<h3>`, 14 px, 600): "Dalla stessa ricerca. Non usa altre ricerche." Fino a 4 alternative (vedi Domande aperte 17: si salvano 5 risultati per brano). Ogni alternativa è un `<li>` con copertina 80×45, titolo (2 righe), "Canale · durata", e sotto una `.button-row` con **"Ascolta"** (icona play; riproduce subito come il tocco su Cerca, senza scegliere) e **"Usa questo"** (secondario). `aria-label`: "Ascolta «Titolo video»" / "Usa «Titolo video» per «Titolo»". "Usa questo" porta il brano a Abbinato (una scelta esplicita vale conferma), chiude il pannello. Nessuna alternativa salvata (es. brano abbinato con un link): al posto dell'elenco "Nessun'altra versione salvata. Puoi cercare di nuovo o incollare un link."
3. `.button-row`: **"Cerca di nuovo (1 ricerca)"** e **"Incolla un link"** (entrambi `aria-expanded`, aprono un modulo in linea sotto la riga).
4. `.button-row`: **"Aggiungi in coda"**, **"Aggiungi a playlist…"** (selettore in linea esistente).
5. **"Rimuovi dalla playlist"** (`.btn--danger`): immediato, toast "Rimosso «Titolo». [Annulla]" (8 s), focus sulla riga successiva (o sul filtro).

**Da abbinare**
1. `<p>` con il motivo (tabella degli stati) e, sotto, "Cercato come: «Titolo Artista»" se già cercato.
2. Se ci sono risultati **scartati perché live** (e nessuno è passato): `<h3>` "Trovati solo video live" con la stessa lista di alternative di sopra, ogni voce con `.row__flag` (warning) "Live" accanto al titolo. "Usa questo" qui porta a Abbinato. Testo guida: "Li ho scartati perché sono live. Se ti va bene uno, sceglilo."
3. `.button-row`: se mai cercato, **"Cerca ora (1 ricerca)"** (primario del pannello); se già cercato, **"Cerca di nuovo (1 ricerca)"** (secondario); poi **"Incolla un link"**.
4. **"Rimuovi dalla playlist"** (danger).
Niente "In coda" né "Aggiungi a playlist…": non c'è nulla da riprodurre.

**Modulo "Cerca"** (in linea, `.panel.panel--raised` dentro il pannello): label visibile "Cosa cercare" `<input type="search" maxlength="100">` precompilato con "Titolo Artista" (modificabile), `.hint` "Usa 1 ricerca. Oggi ne restano 63 (stima).", `.button-row` con "Cerca" (primario) e "Annulla". Il focus va al campo. Esito: il pannello si aggiorna (nuove alternative, stato Da confermare se c'è un risultato adatto), il focus passa al paragrafo di esito (`tabindex="-1"`) che dice "Trovati 4 risultati. Il primo è da confermare." / "Nessun risultato adatto." Se il brano cambia filtro lascia la vista: vedi regola sotto.

**Modulo "Incolla un link"**: stesso modulo di Cerca §6.1.8 (label "Link YouTube", `type="url"`, validazione con `new URL()` e allowlist host, solo video) con "Usa questo link" (primario) e "Annulla". Funziona senza chiave: il titolo si completa quando il video parte. Errore sotto il campo con `aria-invalid`: "Questo non sembra un link a un video YouTube." Esito: stato Abbinato, annuncio "«Titolo» abbinato al link".

**Regola del focus quando una riga cambia stato** (Conferma, Usa questo, link, ricerca che trova un video, Rimuovi): la riga lascia il filtro corrente. Il focus passa al pulsante equivalente della riga successiva nello stesso filtro (la ⋯ se non c'è un "Conferma"), altrimenti alla voce del filtro. Annuncio sempre con la destinazione: "«Titolo»: trovato un video, da confermare. Lo trovi in Da confermare."

#### F. File non valido o formato sconosciuto

Errore in linea sotto il campo (`.field-error`, `role="alert"`, `aria-invalid`), un elenco per file se sono più d'uno. I file validi vanno comunque al riepilogo.

| Caso | Testo |
|---|---|
| Non è JSON | "«Playlist2.json»: il file non è leggibile." |
| JSON ma non delle playlist di Spotify | "«dati.json»: non sembra un file delle playlist di Spotify. Cerca i file che iniziano con «Playlist»." |
| Backup di myMPlayer | vedi §A |
| Troppo grande | "«Playlist1.json» supera N MB." (limite: Domande aperte 14) |
| Nessun brano importabile (solo locali, episodi, playlist vuote) | "Nei file non ci sono brani da importare." + conteggi degli ignorati |
| Lettura fallita | "Non riesco a leggere «Playlist1.json». Riprova." |

#### G. Focus e annunci (riepilogo)

| Evento | Focus | Annuncio (`.sr-live`, polite salvo dove indicato) |
|---|---|---|
| Scelta dei file | "Importa" nel riepilogo | "5 playlist, 412 brani da abbinare. Importa o Annulla" |
| File non valido | resta sul campo (errore `role="alert"`) | l'alert |
| Importa | campo file | toast `role="status"` con Annulla |
| Apro la playlist | `<h2>` | – |
| Cambio filtro | resta sulla voce | "Da abbinare, 60 brani" |
| Abbina i prossimi N | resta sullo stesso pulsante ("Ferma") | "Abbinamento avviato, 25 brani"; "10 di 25" ogni 5; esito finale |
| Ferma | resta sul pulsante | "Fermato dopo 12 brani su 25" |
| Quota finita nel lotto | resta sul pulsante | `role="status"` del banner |
| Errore di rete | resta sul pulsante | `role="alert"` del banner |
| Conferma / Usa questo / link | regola del focus in E | con destinazione e conteggio |
| Ascolta (alternativa) | resta sul pulsante | "In riproduzione «Titolo video»" |
| Riproduci tutti / In coda | resta sul pulsante | toast con brani saltati |

#### Regole CSS (per il frontend; nessun colore o token nuovo)

| Classe | Regola |
|---|---|
| `.row--match` | come `.row--series` (flex, wrap): `.row__main` `flex:1; min-width:0`; il ⋯ a destra; `.row__follow` (esistente) per "Conferma" |
| `.row__match-video` | riga "Video: …": `--text-xs`, `--color-text-secondary`, `white-space: normal` (come `.row__meta--wrap`) |
| `.choice` | radio nativo dentro `<label>` con aspetto di `.tab` (min 48×48, `--color-surface-3` quando selezionato, contorno accento 1 px, testo accento, sottolineatura interna 3 px come la scheda): il segno non è solo colore. Anello di focus sul `<label>` con `:has(input:focus-visible)` (verificare supporto, fallback: `input:focus-visible + span`) |
| `.alts` / `.alt` | lista dentro `.row__menu`: ogni `.alt` su `--color-surface-2`, filo `--color-border` tra una e l'altra, padding `--space-3`, copertina 80×45 + testo; `.button-row` sotto allineata al testo |
| `.tabs--count` | le tre voci del filtro: `flex:1 1 0; min-width:0`, contenuto in colonna (nome sopra, numero sotto), altezza `min-height: 48px` non fissa |
| `.button-row` | **ogni** gruppo di pulsanti della funzione (pannello Abbinamento, `.row__follow`, riga di ogni alternativa, moduli Cerca e link, riepilogo dell'import) usa `.button-row` con `gap: var(--space-3)`, `flex-wrap: wrap`, nessuna larghezza fissa oltre `8,5rem` e `max-width: 100%` (regola di §8.6). Il pulsante primario di "Abbinamento" e "Importa" possono occupare tutta la larghezza sotto i 360 px |

Contrasti: nessuna coppia nuova; valori di §8.3. Sul pannello Azioni (`--color-surface-2`): testo 14,09, secondario 7,24, warning 10,76, success 9,75, accento 7,43, contorno pulsanti 4,10. Pulsante pieno con anello interno scuro come da decisione sul focus.

Verifica richiesta al frontend: screenshot a 360 e 320 px (e testo Android al 200%) di: elenco con playlist importata, dettaglio con le tre voci del filtro, riga Da confermare, pannello ⋯ con alternative, lotto in corso, banner di quota.

## 7. Stati completi

| Stato | Dove | Presentazione | Testo (microcopy) |
|---|---|---|---|
| Vuoto | Coda, Playlist, Podcast, Cerca prima del primo uso, nessun risultato | Blocco centrato con titolo, riga di spiegazione, **un** pulsante primario; nessuna illustrazione | "La coda è vuota." / "Nessun risultato per «jazz»." |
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

Un solo tema (scuro). Decisione finale: **struttura a livelli** (card, superfici a toni diversi, mini-player come foglio rialzato, nessun bordo decorativo) con **tavolozza fredda-neutra con accento lilla**. I nomi dei token esistenti in `css/` restano; si aggiungono `--color-surface-mini`, `--color-accent-press`, `--color-accent-tint` e `--radius-play`.

### 8.1 Scala delle superfici

| Livello | Token | Hex | Dove |
|---|---|---|---|
| 0 Fondo | `--color-bg` | `#0E0F11` | sfondo di `.screen`, sfondo dei campi di testo |
| 1 Card | `--color-surface-1` | `#17191C` | `.card`, `.panel`, vaschetta delle schede, barra in basso |
| 2 Rialzato | `--color-surface-2` | `#1E2125` | hover di riga, pannello azioni in linea, banner, pannello di ricerca |
| 3 Mini-player | `--color-surface-mini` | `#262A2F` | foglio del mini-player, filo tra righe |
| 4 Selezionato | `--color-surface-3` | `#2F343A` | scheda selezionata, hover/premuto di pulsanti, traccia dei meter |
| Tinta accento | `--color-accent-tint` | `#2D2C3B` (16% di `#B8A2FF` su `#17191C`, in oklab) | riga corrente, pillola della voce attiva in barra |

Rapporti tra gradini consecutivi: 1,09 (0→1), 1,09 (1→2), 1,12 (2→3), 1,15 (3→4); mini-player su fondo 1,33; mini-player su barra (livello 1) 1,22. Sono gradini sottili, come nella direzione A mostrata nei mockup, e reggono la separazione perché si sommano ai raggi (16 px), ai vuoti tra gruppi (24 px) e al fatto che ogni livello è un'area, non un contorno. Rischio: su display LCD con luminosità bassa o in pieno sole il gradino 0→1 (1,09) si vede poco; la gerarchia resta leggibile perché i titoli di gruppo stanno fuori dalla card. Se alla prova su telefono non basta, il primo intervento è portare la card a `#191C20` (1,12), da ricontrollare.

### 8.2 Blocco token

```css
:root {
  color-scheme: dark;

  /* Superfici a livelli (grigi freddi, nessuna ombra per l'elevazione) */
  --color-bg:           #0E0F11;   /* 0 fondo */
  --color-surface-1:    #17191C;   /* 1 card, barra in basso */
  --color-surface-2:    #1E2125;   /* 2 rialzato: hover riga, azioni in linea, banner */
  --color-surface-mini: #262A2F;   /* 3 foglio del mini-player */
  --color-surface-3:    #2F343A;   /* 4 selezionato, hover/premuto, traccia meter */
  --color-video-bg:     #000000;

  /* Testo */
  --color-text:           #F2EFEA;
  --color-text-secondary: #A9AEB5;
  --color-text-disabled:  #7A8088;   /* esente da 1.4.3 */

  /* Accento (lilla) */
  --color-accent:       #B8A2FF;
  --color-accent-hi:    #CDBCFF;     /* hover del pulsante pieno */
  --color-accent-press: #A089F2;     /* premuto del pulsante pieno */
  --color-on-accent:    #180F35;
  --color-accent-tint:  color-mix(in oklab, var(--color-accent) 16%, var(--color-surface-1));
                                     /* fallback senza color-mix: #2D2C3B */

  /* Stato (sempre con icona e testo) */
  --color-danger:  #FF8A80;
  --color-success: #7FDCA4;
  --color-warning: #F2D064;

  /* Contorni e focus */
  --color-border:    #262A2F;        /* filo tra righe dentro la card: decorativo */
  --color-border-ui: #7A8189;        /* contorno di campi e pulsanti secondari: >= 3:1 su ogni superficie */
  --color-focus:     #FFD978;
  --color-toast-bg:  #363B42;

  /* Tipografia */
  --font-sans: "Atkinson Hyperlegible Next", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  --text-xs: 0.8125rem;  /* 13: etichette barra, meta */
  --text-sm: 0.875rem;   /* 14: secondario, titoli di gruppo */
  --text-md: 1rem;       /* 16: base */
  --text-lg: 1.125rem;   /* 18: titolo riga, titolo sezione */
  --text-xl: 1.375rem;   /* 22: h1 schermata */
  --weight-regular: 400; --weight-semibold: 600; --weight-bold: 700;
  --leading-tight: 1.25; --leading-body: 1.5;

  /* Spaziature (scala 4) */
  --space-1: 4px;  --space-2: 8px;  --space-3: 12px; --space-4: 16px;
  --space-5: 24px; --space-6: 32px; --space-7: 48px;

  /* Raggi */
  --radius-sm: 6px;     /* copertine */
  --radius-md: 12px;    /* pulsanti, campi, schede, toast */
  --radius-lg: 16px;    /* card, vaschetta schede, angoli superiori del mini-player */
  --radius-play: 14px;  /* pulsante play (quadrato arrotondato) */
  --radius-pill: 999px; /* pillola della barra, meter */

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
  --nav-h:       60px;             /* era 56 */
  --target:      48px;
  --land-video-w: max(356px, min(46vw,
      calc((100dvh - var(--mini-h-land) - var(--safe-top) - var(--safe-bottom)) * 16 / 9)));

  /* Movimento */
  --dur-fast: 120ms; --dur-base: 200ms;
  --ease: cubic-bezier(.2, 0, 0, 1);
}
@media (prefers-reduced-motion: reduce) { :root { --dur-fast: 0ms; --dur-base: 0ms; } }
@media (prefers-contrast: more) {
  :root { --color-text-secondary: #D0D4D9; --color-border: #7A8189; --color-border-ui: #9AA1A9; }
}
```

Correzioni rispetto alle tavolozze di partenza (dichiarate):
- `--color-border-ui` passa da `#6C737B` (tavolozza B) a **`#7A8189`**: `#6C737B` dava 2,62 su `surface-3` e 2,85 sulla tinta, quindi falliva sul pulsante premuto e sulla scheda selezionata. Con `#7A8189` il minimo è 3,18.
- `--color-border` smette di essere un contorno visibile (`#3A3F45` della B) e diventa il filo `#262A2F` tra le righe, 1,22 su card. È decorativo: nessuna informazione dipende da esso. Con `prefers-contrast: more` torna a `#7A8189`.
- `--color-success` è `#7FDCA4` (B) e non `#6FD8A0` del tema precedente.
- Il ciano e il bianco del focus di A non si usano: focus `#FFD978`.
- `--color-toast-bg` sale da `#2F343A` a `#363B42`: deve staccarsi dal fondo (1,70) e dalla card (1,56) e mantenere ≥ 4,5 per l'azione "Annulla" in accento (5,19).

### 8.3 Contrasti definitivi (WCAG 2.2, formula ufficiale, calcolati con script)

Testo e icone informative (soglia 4,5; 3 per i componenti):

| Primo piano | Hex | bg | card (1) | rialzato (2) | mini | selezionato (3) | tinta |
|---|---|---|---|---|---|---|---|
| `--color-text` | `#F2EFEA` | 16,72 | 15,36 | 14,09 | 12,59 | 10,94 | 11,93 |
| `--color-text-secondary` | `#A9AEB5` | 8,59 | 7,89 | 7,24 | 6,47 | 5,62 | 6,13 |
| `--color-accent` (testo, icone, ago) | `#B8A2FF` | 8,81 | 8,09 | 7,43 | 6,63 | 5,77 | 6,29 |
| `--color-danger` | `#FF8A80` | 8,40 | 7,72 | 7,08 | 6,32 | 5,50 | 5,99 |
| `--color-warning` | `#F2D064` | 12,77 | 11,73 | 10,76 | 9,61 | 8,36 | 9,11 |
| `--color-success` | `#7FDCA4` | 11,58 | 10,63 | 9,75 | 8,71 | 7,58 | 8,26 |
| `--color-border-ui` (contorni, min 3) | `#7A8189` | 4,87 | 4,47 | 4,10 | 3,66 | 3,18 | 3,47 |
| `--color-focus` (min 3) | `#FFD978` | 14,11 | 12,96 | 11,89 | 10,62 | 9,23 | 10,06 |
| `prefers-contrast: more`: border-ui | `#9AA1A9` | 7,35 | 6,75 | 6,19 | 5,53 | 4,81 | 5,24 |
| `prefers-contrast: more`: text-secondary | `#D0D4D9` | 12,88 | 11,83 | 10,85 | 9,69 | 8,43 | 9,19 |

Tutte le celle sono sopra la rispettiva soglia. Il testo disabilitato `#7A8088` (4,81 / 4,42 / 4,06 / 3,62 / 3,15 / 3,43 su bg / card / rialzato / mini / selezionato / tinta) è esente da 1.4.3 per i controlli disabilitati; non va usato per testo che porta informazione.

Altre coppie:

| Coppia | Rapporto | Soglia | Esito |
|---|---|---|---|
| `--color-on-accent` `#180F35` su `--color-accent` (normale) | 8,33 | 4,5 | OK |
| su `--color-accent-hi` `#CDBCFF` (hover) | 10,56 | 4,5 | OK |
| su `--color-accent-press` `#A089F2` (premuto) | 6,35 | 4,5 | OK |
| Pulsante pieno (accento) contro la superficie su cui sta: card / mini | 8,09 / 6,63 | 3 | OK |
| Ago `--color-accent` sul foglio mini-player | 6,63 | 3 | OK |
| Traccia della barra `--color-border-ui` sul mini-player | 3,66 | 3 | OK |
| Ago contro la traccia (alto 20 px, la traccia 4 px: l'ago sporge sul mini-player) | 1,81 | n/d | l'ago si legge contro il foglio (6,63), non contro la traccia |
| Barra laterale della riga corrente (accento su tinta) | 6,29 | 3 | OK |
| Pillola attiva: contorno 1 px accento su card | 8,09 | 3 | OK |
| Riempimento meter (accento) su traccia `surface-3` | 5,77 | 3 | OK |
| Traccia meter `surface-3` su card | 1,40 | 3 | **sotto soglia**: dichiarato. Il valore è comunicato dal riempimento (8,09 su card) e dal testo "n / tetto"; la traccia vuota non è l'unico indicatore |
| Anello focus `#FFD978` direttamente sull'accento pieno | 1,60 | 3 | **non ammesso**: l'anello sta sempre all'esterno con `outline-offset: 2px`, quindi appoggia su card/mini/bg (≥ 10,62) |
| Toast: `--color-text` su `#363B42` | 9,84 | 4,5 | OK |
| Toast: `--color-text-secondary` | 5,06 | 4,5 | OK |
| Toast: azione "Annulla" in accento | 5,19 | 4,5 | OK |
| Toast: errore `--color-danger` | 4,94 | 4,5 | OK |
| Toast contro il fondo / contro la card | 1,70 / 1,56 | n/d | forma separata, nessun contorno richiesto: il toast contiene solo testo e un pulsante testuale |
| Barra in basso, voce inattiva (`--color-text-secondary` su card) | 7,89 | 4,5 | OK |
| Barra in basso, voce attiva (accento su tinta) | 6,29 | 4,5 | OK |

Controlli da ripetere a codice finito (non possibili senza interfaccia reale): contrasto effettivo della tinta nei browser che non supportano `color-mix` (fallback `#2D2C3B` indicato; è il valore calcolato qui).

Tipografia: **Atkinson Hyperlegible Next** (variabile, solo sottoinsieme latino, `font-display: swap`, file in `fonts/` self-hosted), scelto per la leggibilità di titoli lunghi in schermo piccolo. Stack di sistema come fallback; senza approvazione dell'asset resta solo lo stack di sistema. Licenza: da verificare. Vedi Domande aperte 3.

Focus: anello 3 px `--color-focus`, `outline-offset: 2px`, su `:focus-visible` di tutti gli elementi, mai `outline: none` senza sostituto. Forced colors: i pulsanti hanno `border: 1px solid transparent`.

### 8.4 Regole per componente (tema a livelli)

Regola generale: **la separazione la fa il tono della superficie, non il contorno.** Nessuna ombra, nessun gradiente, nessun bordo decorativo. Gli unici contorni visibili sono quelli che servono a riconoscere un controllo (`--color-border-ui`, ≥ 3:1). Tutti i target ≥ 48 px.

| Componente | Regola |
|---|---|
| **Schermata** `.screen` | Sfondo `--color-bg`. Padding `16 12 32`. Gruppi separati da 24 px. `h1` 22 px con padding laterale 4. |
| **Gruppo** `.group` | Colonna: titolo di gruppo **fuori e sopra la card**, poi card; gap 8 px. Titolo `.group__title`: 14 px, peso 600, `--color-text-secondary`, tracking .02em, padding laterale 4; il conteggio ("12 brani") 400. Titolo di sezione importante (`.group-head`, Coda, Playlist, Impostazioni): 18 px in `--color-text`, con i pulsanti di gruppo a destra (a capo se manca spazio). Il titolo è un `h2`. |
| **Card** `.card` / **pannello** `.panel` | `--color-surface-1`, raggio 16, nessun contorno. `.card` contiene righe (overflow nascosto per gli angoli); `.panel` contiene moduli, padding 16, gap 12. Il pannello di ricerca usa `--color-surface-2` e i campi `--color-bg`. |
| **Righe** `.row` | Dentro la card, divise da un filo 1 px `--color-border` (decorativo, 1,22 su card). Altezza min 64. Hover/premuto su `.row__main`: `--color-surface-2`. Pannello azioni in linea (`.row__actions`): `--color-surface-2`, padding 12, pulsanti `.btn--sm` a capo. Nessun filo sotto l'ultima riga. |
| **Riga corrente** `[aria-current="true"]` | Sfondo `--color-accent-tint`, barra sinistra 4 px accento (`box-shadow: inset 4px 0 0`), copertina su `--color-surface-1`, tre barrette `.eq` accento (statiche con `prefers-reduced-motion`) e l'etichetta **"In riproduzione" visibile** (13 px, 600, accento) nella riga meta, prima del canale. Titolo `--color-text`. Nessun cambio all'hover: la riga resta com'è. Tre indicatori non cromatici: barra, barrette e testo. |
| **Schede segmentate** `.tabs` / `.tab` | Vaschetta `--color-surface-1`, raggio 16, padding 4, gap 4 (senza `overflow: hidden`, così l'anello di focus non viene tagliato). Scheda: **min-height 48** (era 44 in A), raggio 12, trasparente, testo `--color-text-secondary` 600. Selezionata: sfondo `--color-surface-3`, testo accento, sottolineatura interna 3 px accento (`inset 0 -3px 0`). Hover non selezionata: `--color-surface-2`. Le sotto-schede Episodi/Serie e i segmenti di Libreria usano lo stesso componente. |
| **Pulsanti** `.btn` | Secondario: trasparente, contorno 1 px `--color-border-ui`, testo `--color-text`, 600, raggio 12, min-height 48, padding 0 16. Hover e premuto: `--color-surface-3` (premuto anche contorno `--color-text`). `aria-pressed="true"`: `--color-surface-3` con contorno accento. Primario `.btn--primary`: `--color-accent`, testo `--color-on-accent`, contorno trasparente; hover `--color-accent-hi`; premuto `--color-accent-press`. **Un solo primario per schermata o per gruppo.** `.btn--danger`: come secondario con testo `--color-danger`. `.btn--wide` (es. "Altri risultati"): a tutta larghezza, sfondo `--color-surface-1`, nessun contorno. Disabilitato: testo `--color-text-disabled`, contorno `--color-border`, nessun hover. |
| **Pulsanti icona** `.icon-btn` | 48×48, raggio 12, trasparenti, icona `--color-text`; hover e premuto `--color-surface-3`. Play `.icon-btn--play`: quadrato arrotondato, raggio `--radius-play` (14), accento pieno, icona `--color-on-accent`, hover/premuto come il primario. |
| **Campi** `.field` | min-height 48, sfondo `--color-bg`, contorno 1 px `--color-border-ui`, raggio 12, padding 0 12. Errore: contorno 2 px `--color-danger` più icona e testo sotto. Label sempre visibile sopra (14 px, 600, secondario). |
| **Mini-player** `.mini` | Foglio rialzato: `--color-surface-mini`, **nessun bordo superiore**, raggio 16 solo agli angoli superiori (`16 16 0 0`), padding `8 8 4`. Titolo 600, canale secondario. Copertina 48×48 su `--color-surface-3`. Tempi 13 px secondario. Barra: traccia 4 px `--color-border-ui`, ago 3×20 accento. Pulsanti del podcast (−15, +30, velocità): `.btn` secondari a larghezza uguale. Altezze minime invariate (100 / 152 / 120). Il foglio non copre il video: sta nella sua riga della griglia. |
| **Barra in basso** `.nav` | Livello 1 (`--color-surface-1`), nessun bordo, `min-height: var(--nav-h)` (60) più safe-area. **Tre voci**: Cerca, Libreria, Impostazioni. Voce: colonna centrata, icona 24 px dentro una pillola 56×32 (raggio pillola), etichetta 13 px. Inattiva: tutto `--color-text-secondary`, pillola trasparente. **Attiva** (`aria-current="page"`): pillola `--color-accent-tint` con contorno interno 1 px accento, icona piena e etichetta in accento 600. Il tocco copre tutta la colonna (≥ 88×60). |
| **Impostazioni** | Ogni sezione è un gruppo: titolo `h2` fuori, card sotto. *Chiave API*: pannello con campo, "Mostra/Nascondi" (secondario, `aria-pressed`), "Salva" (primario), "Verifica", "Rimuovi chiave" (`.btn--danger`). *Quota*: una card con due `.quota-row` (etichetta, meter alto 10 px con traccia `--color-surface-3` e riempimento accento, testo "n / tetto · stato"); stato "Quasi esaurita" in `--color-warning` con icona, "Esaurita" in `--color-danger` con icona. *Cache* e *Informazioni*: card con righe a filo; "Svuota cache" secondario nella riga. Banner (quota esaurita, avvisi): `--color-surface-2`, testo e icona `--color-warning`, raggio 12. |
| **Toast** `.toast` | Dentro `.toast-host` (assoluto in basso in `.screen`). Sfondo `--color-toast-bg`, testo `--color-text`, raggio 12, padding `8 8 8 16`, nessun contorno né ombra. Con azione: testo a sinistra, a destra pulsante di testo "Annulla" **min 48×48**, testo accento 600, hover `--color-surface-3`. Errore: icona e testo in `--color-danger`, `role="alert"`. Durata ≥ 6 s, in pausa con focus o tocco. |
| **"Riproduci tutti"** | In dettaglio playlist e in "Serie": riga di pulsanti sopra la card dei brani, `.button-row` a capo. "Riproduci tutti" è l'unico primario (accento, icona play a sinistra); "Aggiungi tutto in coda" è secondario. Etichetta accessibile con il contesto: "Riproduci tutti i brani di «Nome»". Con 0 brani: `aria-disabled` e testo disabilitato. |
| **Stati vuoti, errore, caricamento** | Sempre dentro una card `--color-surface-1` (blocco centrato, titolo 18, riga di aiuto secondaria, un solo pulsante primario). Scheletri: righe con barre `--color-surface-3` dentro la card, senza shimmer con `prefers-reduced-motion`. Riquadro di errore: `--color-surface-2`, icona e titolo `--color-danger`. |

### 8.5 Fase 3: playlist, import/export, "Ascoltati" (ora Podcast) nello stesso stile

Tutte le schermate di Libreria usano il guscio descritto sopra: `h1` "Libreria", schede segmentate **Coda · Playlist · Podcast** (48 px), poi gruppi con titolo fuori e card sotto. Nessun elemento nuovo di libreria UI: si riusano `.group`, `.card`, `.row`, `.btn`, `.field`, `.tabs`, `.toast`.

**Elenco playlist** (`#/libreria/playlist`)
- Gruppo "Le tue playlist" + conteggio ("3 playlist"); a destra del titolo il pulsante secondario "Nuova playlist" (`aria-expanded`).
- "Nuova playlist" apre **in alto, sopra la card**, un `.panel` in `--color-surface-2`: label "Nome", campo (max 60), pulsanti "Crea" (primario) e "Annulla". Errori sotto il campo con icona e `aria-invalid`.
- Card di righe. Riga: `.row__main` (altezza 64, senza copertina: quadrato 48×48 `--color-surface-3` con icona playlist, `aria-hidden`), nome in 600 (2 righe, ellipsis), meta "12 brani · 48 min" secondaria; a destra `.icon-btn` "Azioni per «Nome»" (`aria-expanded`). Il tocco sulla riga apre il dettaglio.
- Azioni: `.row__actions` su `--color-surface-2` con "Rinomina" e "Elimina" (testo `--color-danger`).
- **Rinomina**: la riga diventa un `.panel` in linea su `--color-surface-2` con campo precompilato e "Salva" (primario) / "Annulla"; focus nel campo, Esc annulla.
- **Elimina con conferma**: la riga si sostituisce con un riquadro in `--color-surface-2`: testo "Eliminare «Nome»? I brani non vengono cancellati da YouTube." e due pulsanti, "Elimina" (`.btn--danger` con contorno) e "Annulla"; il focus parte su "Annulla". Dopo l'eliminazione, toast "Playlist «Nome» eliminata. [Annulla]" per 8 s.
- Vuoto: card con "Non hai ancora playlist." e primario "Crea la prima".

**Dettaglio playlist** (`#/libreria/playlist/<id>`)
- In cima "‹ Playlist" (`.btn` testuale, 48 px), `h2` con il nome (22 px), meta "12 brani · 48 min".
- Riga di pulsanti: "Riproduci tutti" (primario) e "Aggiungi tutto in coda" (secondario).
- Gruppo "Brani" + card di righe come in Coda: tocco = riproduci da lì, "Rimuovi" 48×48, "Riordina" con "Sposta su/giù" (stesse regole e live region di §6.2). La riga che sta suonando ha lo stile di riga corrente.
- Rinomina ed Elimina si ripetono qui come pulsanti secondari in fondo alla pagina, nel gruppo "Gestisci playlist" (stessa conferma in linea).
- Vuoto: "Questa playlist è vuota. Aggiungi brani da Cerca." con link primario "Vai a Cerca".

**Importa / Esporta JSON** (in fondo a Playlist, gruppo "Backup")
- Card con due righe. Riga 1: testo "Esporta tutte le playlist" + pulsante secondario "Esporta (JSON)"; dopo il click toast "Esportate 3 playlist". Riga 2: label visibile "Importa da file", `<input type="file" accept="application/json,.json">` stilizzato come `.field` (contorno `--color-border-ui`, min 48), con il testo del file scelto.
- Dopo la scelta: riquadro di riepilogo in linea su `--color-surface-2`: "3 playlist, 41 brani. I nomi uguali diventano «Nome (2)»." con "Unisci" (primario) e "Annulla". Esito: toast "Importate 3 playlist".
- Errore: `.field-error` con icona e testo `--color-danger` sotto il campo, `aria-describedby`: "File non valido: non è un export di myMPlayer." / "Il file supera 1 MB."

**"Ascoltati"** (ora segmento **Podcast**, `#/libreria/podcast`; stato nelle liste dei podcast; i gruppi In corso e Finiti valgono come sotto, Seguiti e il dettaglio sono in §6.4)
- Gruppi "In corso" e "Finiti", ciascuno con titolo fuori e card. Riga come risultato podcast: copertina 80×45, titolo, meta con stato **testuale**: "In corso · 12:30 di 45:10" oppure "Ascoltato". Sotto la meta, per "In corso", una barretta 3 px (traccia `--color-surface-3`, riempimento accento) che non è l'unico indicatore.
- Azioni in linea (`.row__actions`): "Riprendi" (primario nel pannello, solo per "In corso"), "Segna come non ascoltato" (secondario). Un episodio "Ascoltato" nelle liste di Cerca mostra l'icona spunta con `--color-success` e il testo "Ascoltato" nella meta; la riga non si attenua (il testo resta ≥ 4,5).
- Se l'episodio sta suonando, vale lo stile di riga corrente.
- Vuoto: card con "Qui compaiono gli episodi che ascolti."


### 8.6 Regole CSS per "Podcast seguiti" (nessun colore o token nuovo)

Da portare in `css/components.css`:

| Classe | Regola |
|---|---|
| `.row--series` | `display:flex; flex-wrap:wrap; align-items:center`; il suo `.row__main` è `flex:1; width:auto; min-width:0` (come `.row--result`) |
| `.row__follow` | `flex:1 0 100%`; `padding: 0 12px 12px calc(12px * 2 + 80px)` (allinea il pulsante al titolo, a destra della copertina) |
| `.row__follow .btn` | `min-width: 8.5rem`; l'icona spunta dentro: 20 px, `margin-inline-end: 8px` |
| `.follow-toggle` | solo per il pulsante nella `.button-row` del dettaglio (stessa regola icona 20 px); nessuno stile proprio, usa `.btn` e `.btn[aria-pressed="true"]` |
| `.row__count` | 14 px, `--color-text` (15,36 su card): il numero "5 da ascoltare" è più forte dell'età |
| `.row__meta--wrap` | `white-space: normal` per "Tocca per vedere gli episodi" |
| `.detail-head` | colonna, gap 12; contiene `‹ Podcast`, `.detail-title` (esiste), `.hint`, `.button-row`; `.detail-head .hint` ha `margin-top: -8px` |
| `.back` | `align-self:flex-start` (pulsante `btn--ghost`, non a tutta larghezza) |
| `.button-row` (esistente, in `css/screens.css`) | **Da riusare per OGNI gruppo di pulsanti della funzione.** Modifica: `gap: var(--space-3)` (oggi `--space-2`); resta `display:flex; flex-wrap:wrap` |

**Regola di spaziatura dei pulsanti (obbligatoria).** Vale per: intestazione del dettaglio (Riproduci tutti, Aggiungi tutti in coda, Aggiorna), riga serie in Cerca (Segui), dettaglio serie in Cerca (Riproduci tutti + Segui), "Non seguire più" nel gruppo Gestisci, "Mostra anche ascoltati", e la riga pulsanti del link incollato (`.link-form .button-row`).
- Tutti i gruppi usano la classe `.button-row` con `gap: var(--space-3)` in entrambe le direzioni (orizzontale e dopo il ritorno a capo).
- Distanza dal titolo/`.hint` sopra e dall'elenco sotto: almeno `--space-3` (nel `.detail-head` già garantita dal `gap: 12`; altrove margine o gap del contenitore).
- `flex-wrap: wrap` sempre: a 360 e 320 px i pulsanti vanno a capo e non si sovrappongono né escono dal pannello; nessuna larghezza fissa che superi il contenitore (`min-width` ≤ 8,5 rem, `max-width: 100%`).
- Nessun pulsante a contatto con un altro pulsante o con il bordo del pannello (padding del pannello ≥ `--space-3`). Un pulsante singolo in riga (es. "Segui" in `.row__follow`, "Non seguire più") rispetta lo stesso margine dagli elementi vicini.
- La barra di commutazione del mockup non faceva parte dell'app: i pulsanti attaccati visti lì non vanno replicati. Verifica del frontend: screenshot a 360 e 320 px.

Riusati senza modifiche: `.group`, `.group__title`, `.card`, `.rows`, `.row`, `.row__main`, `.row__flag--ok`, `.row__progress`, `.btn--wide`, `.btn--danger`, `.btn[aria-pressed]`, `.block`, `.banner`, `.hint`, `.toast`, `.toast--action`, `.row--skeleton`. Icone esistenti: check, play, list-plus, more, alert. Il banner "avviso" usa `--color-warning` su `--color-surface-2` (10,76); con un pulsante testuale dentro, il pulsante usa il colore accento (7,43) e resta ≥ 48 px.

Contrasti dei nuovi accostamenti (valori già calcolati in §8.3): `.row__count` `--color-text` su card 15,36; "Aggiornato…" `--color-text-secondary` su card 7,89; "Segui già" pressed, testo `--color-text` su `--color-surface-3` 10,94 e contorno accento su `--color-surface-3` 5,77 (≥ 3); "Tutto ascoltato" `--color-success` su card 10,63. Nessuna coppia nuova.

## 9. Accessibilità (WCAG 2.2 AA)

- Target: tutti i comandi ≥ 48×48 (minimo richiesto 24×24, 2.5.8); barra 60 px di altezza, schede segmentate 48 px; distanza tra target ≥ 4 px.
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
- Manifest: `manifest.webmanifest` con `display: standalone`, `theme_color` e `background_color` = `#0E0F11` (già coerente col nuovo fondo), icone 192 e 512 (da produrre). Necessario perché l'app "Aggiunta alla Home" si apra in standalone.
- `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`. Non usare `interactive-widget=resizes-content`: con la tastiera aperta il video e il dock riempirebbero lo schermo. Il campo di ricerca sta in alto in `.screen`, quindi resta visibile.

## 11. Note di handoff

**Mappa schermate → file**

| Blocco | File CSS | Modulo JS suggerito |
|---|---|---|
| Token | `css/tokens.css` (§8.2) | – |
| Reset, tipografia, focus, `.sr-only`, skip link | `css/base.css` | – |
| Griglia del guscio, `.player`, `.screen`, `.nav`, orizzontale | `css/screens.css` (sezione "shell") | `js/router.js`, `js/app.js` |
| Pulsante, campo, tab, riga, toast, scheletro, meter, mini-player | `css/components.css` | `js/ui/*.js`, `js/player.js`, `js/toast.js` |
| Schermate Cerca, Libreria (Coda/Playlist/Podcast), Impostazioni | `css/screens.css` | `js/screens/*.js`, `js/store.js`, `js/api.js` |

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

5. **Traccia del meter sotto 3:1.** Per la quota la traccia vuota (`--color-surface-3` su card) ha 1,40: il valore resta chiaro dal riempimento e dal testo. Se vuoi la traccia a 3:1 serve `--color-border-ui`, più pesante visivamente. Consiglio: lasciare così.
6. **Gradino fondo → card (1,09).** Se sul telefono la card si distingue poco, passare a `#191C20`. Decidi dopo averla vista.

7–12. **Podcast seguiti: risolte dall'utente** e riportate in §6.4 e §8.6 (toggle "Segui"/"Segui già" confermato; ordine episodi dal più recente con scaricamento fino a 500; azioni "tutti" solo su In corso e Da ascoltare; pulsante "Aggiorna" con cache 6 ore; "Svuota cache" non tocca i seguiti; Seguiti in ordine alfabetico).
13. **Import da Spotify: file di esempio.** Il formato del file (`Playlist1.json`: playlist con nome e brani con titolo, artista, album; brani locali ed episodi in campi separati) è descritto a memoria, non verificato. Serve un file reale (anche con pochi brani e nomi cambiati) per la validazione e per i messaggi di errore.
14. **Limiti dell'app.** Oggi 200 brani per playlist, 50 playlist, 1 MB per file. Una playlist Spotify può avere più di 200 brani e un file Playlist1.json più di 1 MB. Opzioni: (a) tenere i limiti e dire quanti brani restano fuori (default del brief); (b) alzarli per le playlist importate; (c) dividere in "Nome (parte 2)". **Consiglio (b) con un tetto più alto**, ma è una decisione sui dati: la prende l'utente.
15. **Export e backup dei brani non abbinati.** Il JSON dell'app ha solo ID video da 11 caratteri: esportando una playlist con brani "da abbinare" quei brani andrebbero persi. Opzioni: (a) esportarli con titolo e artista e accettarli in import (cambia lo schema, passa dal security-reviewer); (b) esportare solo quelli con video e dirlo nel toast. **Consiglio (a).**
16. **"Conferma" visibile in riga.** L'utente ha chiesto conferma e alternative nel menu Azioni ⋯. Ho aggiunto un pulsante "Conferma" in riga per i soli "Da confermare" (un tocco invece di due, sulla cosa che si ripete di più). Se preferisci tutto nel ⋯, si toglie `.row__follow` e "Conferma" va in cima al pannello.
17. **Quanti risultati salvare per brano.** Per le alternative senza nuove ricerche servono i risultati salvati: ho assunto **5 per brano** (ID, titolo, canale, durata, se scartato come live) per non gonfiare `localStorage` con centinaia di brani. Il frontend verifica la dimensione reale.
18. **"Cerca di nuovo" con testo modificabile.** Ho previsto il campo precompilato con "Titolo Artista", così la stessa ricerca non si ripete identica. Costa un tocco in più; se vuoi la ricerca immediata, il campo si toglie.
19. **Playlist vuote e brani duplicati.** Assunto: le playlist vuote non si importano (sono contate nel riepilogo); i brani ripetuti nella stessa playlist si importano entrambi.
20. **Annulla dell'import.** Assunto: Annulla del riepilogo (prima) più Annulla nel toast dopo "Importa" (8 s), come per l'import esistente. Il frontend segue il comportamento già in codice.

Suggerimento separato (non incluso): mostrare sempre in un `<details>` chiuso i risultati scartati perché live, anche quando altri risultati sono passati.
Cosa posso fare già senza risposte: tutto, con i default sopra dichiarati.

## 13. Non verificato

- **Aspetto visivo:** i mockup A e B sono stati eliminati dopo la scelta e non esiste un mockup della combinazione finale (livelli A con colori B). Nessuno screenshot della combinazione. La tinta (`#2D2C3B`), i gradini di superficie e i contrasti sono calcolati, non visti: va controllato su telefono, in particolare la distinzione tra fondo e card (1,09).
- Altezze utili reali di Brave standalone su Android (barra di stato, barra di navigazione) e safe-area: ipotesi. La barra a 60 px (era 56) toglie 4 px a `.screen`: tabella §5.1 ricalcolata a mano.
- Comportamento di `overscroll-behavior` contro il "tira per aggiornare" in Brave standalone.
- Supporto browser di container query, `color-mix()` e `dvh` su Brave Android (Chromium): atteso, non consultato su caniuse. Per `color-mix` c'è il fallback `#2D2C3B`.
- Licenza di Atkinson Hyperlegible Next e disponibilità del file woff2.
- Elenco CSP e attributi `title`/`allow` sull'iframe creato da `YT.Player`.
- Contatori di quota: stima locale; la regola "100 ricerche al giorno" dipende dalla pagina di quota consultata e può cambiare.
- Fase 3 (playlist, import/export, Ascoltati): specificata solo a parole, mai disegnata.
- Podcast seguiti (§6.4): mockup statico visto solo come immagine di Chrome headless con finestra più larga di 360 px (ritagliata a 360): nessun controllo reale di overflow orizzontale a 360 e 320 px, nessun screenshot a 768/1280/1920 (Playwright non disponibile, non installato). Il testo lungo di un titolo seguito, la riga serie da circa 124 px e il comportamento con testo di Android al 200% vanno provati su telefono. Il mockup non mostra l'espansione di "Azioni ⋯", il terzo gruppo "Ascoltati" a interruttore attivo e la posizione reale del toast (statico, in linea).

- Import da Spotify (§6.6): nessun mockup né screenshot (scelta dell'utente). Non verificati: formato reale del file Spotify; passaggi per ottenerlo (testo del `<details>`); altezze reali delle righe a 360 e 320 px e con testo al 200% (tre voci del filtro con conteggio, riga Da confermare da circa 130 px); resa di `.choice` e `:has()` su Brave Android; comportamento della ricerca in sequenza a schermo spento o app in background (il lotto potrebbe essere rallentato o sospeso: per questo il testo chiede di tenere lo schermo acceso); accuratezza della stima di quota rispetto a quella di Google; dimensione in `localStorage` di playlist con centinaia di brani e 5 risultati salvati ciascuno. Ogni modifica a lettura file, parsing JSON, query verso l'API e schema di export passa dal `security-reviewer`.

## 14. Fonti

- YouTube IFrame Player API, requisiti ed errori: https://developers.google.com/youtube/iframe_api_reference (consultata oggi).
- YouTube Data API, costo delle quote: https://developers.google.com/youtube/v3/determine_quota_cost (consultata oggi).
- WCAG 2.2 (2.4.11, 2.5.7, 2.5.8, 3.3.8) e WAI-ARIA APG (tabs): note da conoscenza consolidata, non riletti in questa sessione.
