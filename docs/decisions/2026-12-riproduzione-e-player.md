# Decisioni: riproduzione e player YouTube

Data: dicembre 2026. Versione 1.0.0.

## Il cambio brano resta al player
- La coda va al player con `loadPlaylist(ids, indice, secondi)` (o `cuePlaylist` se non deve partire). La pagina non decide mai il passaggio al brano successivo con timer o callback.
- Motivo: a schermo spento il JavaScript della pagina può essere rallentato o congelato, mentre il player continua.
- Conseguenze:
  - ogni modifica alla coda mentre suona ricarica la playlist dal secondo corrente (breve stacco);
  - un episodio raggiunto dal passaggio automatico parte da 0, e la pagina offre solo un toast "Riprendi da…" che usa `seekTo`.

## Blocco a schermo spento: causa trovata
- Sintomo: dopo alcuni minuti a schermo spento il brano successivo restava in `BUFFERING` fino alla riaccensione.
- Il registro eventi ha mostrato che la pagina non inviava alcun comando in quel momento. Lo stesso comportamento si ripeteva con il prototipo originale e con brani lunghi.
- Causa: restrizioni della batteria di Android su Brave. Togliendole il passaggio funziona, sia nel prototipo sia nell'app.
- Il README spiega come toglierle. Nessun codice per il background, come da requisiti.
- Correzioni fatte nello stesso giro, per allinearsi al prototipo:
  - non si scrive più `navigator.mediaSession.playbackState`;
  - niente handler play/pause;
  - nessun comando automatico al player quando la pagina è nascosta (tranne il salto dei video non incorporabili).

## Iframe creato a mano
- L'iframe si crea nella pagina e `YT.Player` vi si collega, per impostare `title`, `referrerpolicy="strict-origin-when-cross-origin"` e `allow` (regola `stack-web`).
- `allow` è uguale al default della libreria YouTube, per non differire dal prototipo. Si può restringere quando la riproduzione in background è stabile.
- Il meta `referrer` resta: senza, YouTube risponde con l'errore 153.

## CSP in `<meta>`
- GitHub Pages non permette header.
- `script-src` ammette l'host `https://www.youtube.com` intero. Restringerlo ai percorsi del widget rischia di rompere il player se YouTube li cambia, e va provato prima sul telefono (vedi `docs/security/finale.md`).

## Registro eventi (temporaneo)
- Serve alla diagnosi sul telefono: ha trovato il blocco in background e il bug di `mini.setRate`.
- Salva in `localStorage` al massimo 200 voci, con chiavi API oscurate.
- Va rimosso dopo le ultime prove: i file sono elencati in testa a `js/event-log.js`.

## Colore del focus
- Su richiesta dell'utente l'anello di focus passa dal giallo `#FFD978` del brief al viola dell'accento (`--color-focus: var(--color-accent)`).
- Contrasto minimo 5,19:1 (sul toast), sopra il 3:1 richiesto.
- Dentro le card l'anello è interno: sui pulsanti pieni di viola diventa scuro (`--color-on-accent`, 8,33:1).
- Il brief (§8) indica ancora il giallo: questa nota lo sostituisce.
