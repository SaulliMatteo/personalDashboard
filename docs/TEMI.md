# Temi e stile

## Regole

- I mockup approvati in `docs/mockup/` (`temi/`, `mobile/`, `gruppi/`, `widget/`; solo in locale, non nel repo) sono
  la fonte di verità per la grafica: l'app deve risultare identica. Se codice e mockup non concordano, vale il mockup.
  I mockup di base dei quattro temi citati nei commenti come `temi-dashboard/docs/design/temi/*.html` (`notte.html`,
  `widget-1x1.html`…) stanno in un altro progetto e non in questa cartella.
- Ogni colore viene dai token del tema: niente esadecimali nei componenti (eccezione: colori scelti dall'utente, come
  materie e cartelle).
- Ogni nuovo widget deve funzionare in tutti e 5 i temi (Notte, Opaco, Quaderno, Fosforo, Vetro), giorno e
  notte, e avere una taglia 1×1 ultra minimal. Anche le pagine di dettaglio usano il linguaggio completo del tema
  (parti per tema, non solo colori).

## Come funzionano

6 temi, scelti con `data-theme` su `<html>`. Ogni tema ha la sua cartella `src/themes/<id>/`: `theme.ts` (soli dati:
etichetta, variante nativa, accent, colori della splash) e `tokens.css` (i token di tutte e due le varianti e
l'anteprima di Aspetto). L'elenco è `src/themes/registry.ts`; il resto dell'app importa `ThemeId`, `THEME_IDS` e
`THEMES` da `core/theme/themes.ts`. I token comuni a tutti stanno in `src/themes/base.css`; `src/themes/tokens.css`
importa tutto nell'ordine giusto (a parità di specificità vince l'ultimo: prima i comuni, poi Notte, che vale anche da
ripiego su `:root`, poi gli altri). `registry.ts` e i `theme.ts` non importano niente dell'app: li legge `core`.
Ogni tema ha due varianti, giorno e notte (`data-mode`, impostazione `themeMode` con `auto` che segue il sistema):
cambiano solo i colori, e un token nuovo va in entrambi i blocchi. Il codice legge il tema risolto con `useTheme()` (`mode`,
`accent`…), mai `themeMode`.
Quando un pezzo cambia *forma* per tema si usa `useThemeVariant(map)` (`core/theme/variants.ts`), mai
`if (theme === …)`; le varianti-componente si rendono con `createElement` (lint `static-components`). Le card per
tema dei widget stanno in `card/cards.ts` e le pagine di dettaglio riusano la card M. In Opaco ogni widget ha un
pigmento (`data-pigment` sulla cella e su `.detail-scope`) che ridefinisce i token. Un `.css` accanto a ogni
componente, niente CSS globale fuori da `src/styles/` e `src/themes/`. `.main` in `AppShell` è l'unico elemento che scrolla, tranne
nella Stanza comune (`AppShell scroll={false}`): lì la pagina sta nella finestra e scorre solo la lista Membri.

## Cambiare il design

- Colori, raggi, font, spaziature: `src/themes/<id>/tokens.css` (e le impostazioni Aspetto/Effetti, che li sovrascrivono su `<html>`).
- Usa sempre i token (`--bg-card`, `--surface-1/2/3`, `--accent`, `--on-accent`, `--text-*`): così il tema chiaro funziona da solo.
- Ogni componente ha il suo `.css` accanto; niente CSS globale fuori da `src/styles/` e `src/themes/`.
- Come appare il timer (colori, testo, anello): `widgets/study/timer/useTimerView.ts`, usato da widget e pagina.
- I temi sono 5 (Notte, Opaco, Quaderno, Fosforo, Vetro), ognuno in due varianti, giorno e notte, che
  cambiano **solo i colori** (forme, font e componenti restano quelli del tema). Su `<html>` ci sono `data-theme` e
  `data-mode` (`giorno|notte`, già risolta). La variante nativa (Notte e Fosforo: notte; Opaco, Quaderno e
  Vetro: giorno) è il blocco `:root[data-theme="<id>"]` del suo `tokens.css`; l'altra è un blocco completo
  `:root[data-theme][data-mode]` nello stesso file. Un token nuovo va aggiunto in entrambi i blocchi. I mockup in `docs/mockup/` sono la
  fonte di verità (Vetro: `docs/mockup/temi/Temi Vetro e Ombra.html`, che ha anche il vecchio tema Ombra).
- Il tema Ombra (varianti "Ombra"/"Fiamma", Rune dello Studio, Pixy ombra/fiamma, personalità Sarcastico e Stoico)
  è stato tolto su richiesta dell'utente il 2026-12-23: chi l'aveva scelto torna a Notte (`LEGACY_THEMES` di
  `schema.ts`). Con lui sono spariti `perMode` e i nomi delle varianti per tema: ogni tema ha solo Giorno e Notte.
- Token che usa solo Vetro (default spenti in `src/themes/base.css`): `--accent-2`, `--font-flavor`,
  `--photo-filter`, `--pane-*`, `--card-inset`, `--sheen`, `--blur`, `--card-gloss`.
- Vetro: dietro l'app c'è `.app-wall` (sfondo del tema, vedi Effetti), con la foto sfocata da `--photo-filter`; la sidebar è
  un'isola di vetro e `.main` un grande pannello (`shell.css`), le card hanno `backdrop-filter` (`BorderGlow.css`).
  `--modal-bg` resta pieno, perché lo usano anche le `<option>` dei menu nativi. In Vetro `--btn-primary-bg` è un
  gradiente: va usato solo come `background`, mai in `color-mix` o come colore.
- Vetro, finestre e pannelli: `--modal-bg` è pieno, quindi finestre, pannelli laterali e menu a comparsa usano
  `--glass-pop-bg` + `backdrop-filter: var(--glass-pop-filter)` (vetro del mockup; negli altri temi `--modal-bg` e
  nessun filtro). Un `backdrop-filter` fa da riferimento ai figli `position: fixed`: non va su contenitori grandi
  con menu fissi dentro (per il foglio delle Note solo il colore). La pagina Notes, le Impostazioni e i loro pezzi
  hanno anche regole `:root[data-theme="vetro"]` con i colori del mockup (vetro su vetro, forme invariate).
- Vetro, sfondo: senza immagine `src/themes/vetro/GlassWall.tsx` disegna su canvas una stanza con i token `--room-*` (ridisegnata
  al cambio di variante); con un'immagine scelta in Aspetto (`core/theme/wallpaper.ts`) mostra quella. L'immagine
  sta nella tabella locale `device_wallpaper` (migrazione 28, non sincronizzata, già ridimensionata a 1600 px JPEG
  come data URL): Esporta/Importa i dati copia tutto il database, quindi la porta con sé.
- Vetro, effetti (impostazioni per dispositivo del gruppo `glass`, attributi su `<html>` da `applySettings.ts`):
  `glassSheen` → `data-glass-sheen` (riflesso che segue il puntatore), `glassAnimatedWall` (lenta deriva
  dello sfondo, la muove `ThemeEffects`), `glassStrongBlur` → `data-glass` `strong|light` (con `light` il blur resta solo su
  `.main` e le card sono più opache). Tutto il movimento si spegne con `data-animations="off"` e con
  `prefers-reduced-motion`.
- **Effetti**: un tema li dichiara tutti in `src/themes/<id>/effects.ts` (tipi in `effectTypes.ts`, registro
  `src/themes/effects.ts`): `background` (dietro l'app), `overlay` (sopra, non prende i clic), `pointer` (segue il
  puntatore), `transition` (cambio di pagina), `reactions` (animazioni legate a un momento). Li monta e li ferma solo
  `app/ThemeEffects.tsx`: con animazioni spente o `prefers-reduced-motion` resta il solo sfondo, fermo; a finestra
  nascosta o ridotta a icona (`useWindowVisible`) lo sfondo va in pausa e il resto si smonta; sul telefono conta
  `onPhone` e il puntatore non c'è mai. Un pezzo non guarda mai da sé queste cose. Un tema senza effetti (`{}`) non
  monta niente. Una transizione parte a pagina già cambiata: un'animazione non ritarda mai un'azione.
  Quando finisce da sé toglie i suoi nodi e chiama `done`. Le regole sono in `app/effectRules.ts` (pure, provate).
- **Momenti** (`core/theme/moments.ts`, elenco chiuso): tocco, cambio pagina, timer avviato, timer in pausa, attività
  completata, fine ciclo, notifica, errore. Un widget dice cosa è successo con `emitActivityEvent`, mai quale effetto.
  Nel `catch` di un'azione **dell'utente** si usa `reportActionError` (o `emitActionFailed` se l'errore è già a
  schermo) di `core/activity/activityBus.ts`; mai per lavori in background (sync, giri a tempo, caricamenti).
- `movesWith` è facoltativo: senza, lo sfondo non si muove mai.
- Sfondo animato di un tema nuovo: `movesWith: "themeAnimatedBackground"` (per dispositivo, compare in Aspetto solo coi
  temi che lo usano). Vetro tiene la sua `glassAnimatedWall`.
- **Suoni** (`core/sound/`): un tema dichiara in `effects.ts` anche `sounds` (un suono per momento) e `ambient` (continuo),
  sintetizzati con Web Audio, mai file. Li accende `app/ThemeSounds.tsx`: ognuno ha il suo interruttore in Aspetto
  (`SOUND_SETTINGS`, più `themeAmbient` e `themeSoundVolume`), **spenti di default**, per dispositivo, visibili solo se il
  tema li dichiara, con "Ascolta". `engine.ts` è l'unico `AudioContext` dell'app (nasce al primo suono, si sospende dopo
  2 s di silenzio e si chiude dopo altri 30, o se resta bloccato: cuffie staccate, PC sospeso): un suono collega i suoi nodi a `stage.out`, parte da `stage.at` e finisce entro `seconds`, code
  comprese. I suoni non dipendono dalle animazioni e si sentono anche a finestra nascosta; l'ambiente invece tace a finestra
  nascosta o ridotta a icona e mentre va un video del widget YouTube.
  - Mai ammassati (`crowd.ts`): 90 ms tra due tocchi, mezzo secondo tra due suoni uguali, al massimo 4 insieme. Il tocco
    aspetta 60 ms: se lo stesso clic cambia pagina o avvia il timer si sente solo quel suono.
  - Fine fase dello Studio: `playChime` (`study/timer/alerts.ts`) suona come sempre con `studySoundEnabled` e
    `studyVolume`, ma tace se il tema ha acceso il suono dello stesso momento (fine pomodoro = ciclo finito; fine pausa e
    stop automatico = notifica, se le notifiche dello Studio sono accese). Mai due suoni insieme.
    Se la fase finita completa anche l'obiettivo, "attività completata" tace.
  - Un pomodoro scoperto in ritardo (PC sospeso, `late` nell'evento) non è un momento: né suoni né animazioni.
    La fine della pausa in ritardo invece manda la notifica in quel momento, quindi il suo suono sì.
- Effetti del puntatore: un solo listener, `src/themes/vetro/pointerSheen.ts`, scrive `--lx/--ly` su ogni card.
- Pixy di Vetro: stile `glass` di `core/pixy/render/styles.ts` (matrice LED con i punti spenti visibili) in un
  riquadro lucido (`.cv-box`). Il quadrante dello Studio è `GlassDial` (`Dials.tsx`). In Vetro orologio,
  data, meteo, File Transfer, Monitor, Tempo al PC, Lavagna e YouTube usano le card di Notte: coi token bastano.
- L'impostazione `themeMode` è `giorno|notte|auto`: `auto` segue il sistema (`useSystemDark`) anche ad app aperta.
  `useTheme()` restituisce il tema risolto (`mode`, `scheme`, `glow`, `defaultAccent`, `accent`): il codice non
  guarda mai `themeMode` direttamente. L'accent personalizzato è uno per variante (`ACCENT_KEYS` in `schema.ts`).
  Lo script in `index.html` applica tema e variante dalla cache (`pd-theme`, `pd-mode`, `pd-theme-mode`) prima del
  bundle, ricalcolando `auto` dal sistema; la splash ha i colori di tutte le 12 combinazioni. Un tema nuovo ha la
  sua cartella `src/themes/<id>/`, una riga in `registry.ts` e un `@import` in `src/themes/tokens.css`; da lì la build
  scrive in `index.html` temi ammessi, variante nativa e colori della splash (`scripts/theme/htmlPlugin.ts`, segnaposto
  `__TEMI__` e `__SPLASH_DEI_TEMI__`), e Aspetto legge per l'anteprima
  `--preview-<id>-{bg,a,b,border,radius}` (variante nativa) e `--preview-<id>-<altra variante>-…`, scritti in un blocco
  `:root` del suo `tokens.css`.
- Tema in costruzione: con `base: "notte"` in `theme.ts` un tema può mancare nelle mappe `ThemeVariants` e prende la
  voce della base (che deve essere un tema completo, altrimenti la build si ferma). È temporaneo: a lavoro finito si
  toglie `base` e il compilatore pretende ogni voce. Il CSS non si eredita: i selettori `[data-theme="notte"]` non
  valgono per un tema basato su Notte, che parte dall'aspetto comune dei componenti (come Vetro) coi suoi token.
  `npm run theme:report -- <id>` elenca pezzi suoi, ereditati, regole CSS della base e token presi dal ripiego.
  Oggi nessun tema ha una `base`.
- Un tema che una versione vecchia dell'app non conosce (arriva col sync, `theme` viaggia) si vede come Notte, ma la riga nel
  database resta com'è: `sanitizeSettings` ripiega solo in memoria e si salvano solo le chiavi cambiate dall'utente. Non
  riscrivere mai `theme` al caricamento.
- I canvas che leggono i token (faccia del Companion, inchiostro delle Note) li rileggono quando cambiano
  `theme.id`/`theme.mode`. Nelle Note il colore `THEME_INK` (`#f2f2f4`) si disegna con `--text-primary`.
- Quando un pezzo cambia **forma** per tema (non solo colore) si usa `useThemeVariant(map)` di
  `core/theme/variants.ts` con una `ThemeVariants<T>` (una voce per tema), mai
  `if (theme === …)`.
  Se la variante è un componente, si rende con `createElement(Variant, props)` (regola lint `static-components`).
- Le card per tema dei widget stanno in `card/cards.ts` (es. `STUDY_CARDS`, `COMPANION_CARDS`): la pagina di
  dettaglio riusa la card M del tema, così è identica alla dashboard.
- In Opaco ogni widget ha un pigmento (`data-pigment`, mappa in `src/themes/opaco/pigments.ts`) che ridefinisce i token nel suo riquadro
  e nella sua pagina di dettaglio (`.detail-scope`). In Quaderno `.card-postit` dà l'aspetto del post-it.
- Token di forma utili: `--card-*`, `--panel-*`, `--radius-item` (pillola in Opaco/Fosforo, non usarlo per
  righe alte), `--btn-ghost-*`/`--btn-primary-*`, `--row-active-*`, `--display-texture`/`--display-border`,
  `--thumb-*` (miniature video), `--main-bg` (in Quaderno è il foglio a quadretti).
- Le scritte non sono pulsanti: etichette, tag, chip e allegati hanno angoli piccoli (al massimo 4px, es.
  `min(4px, var(--radius-item))`), mai la pillola o il cerchio dei pulsanti (`--radius-item`, `--radius-pill`).
  Richiesta ripetuta dell'utente.
- Spiegazioni nelle Impostazioni (righe dello schema, schede, In arrivo): niente paragrafi sotto etichette e titoli,
  ogni spiegazione va in `ui/InfoTip` (icona
  "i" accanto all'etichetta, dentro `<span className="itip-label">`): al passaggio del mouse, col focus o col tocco
  compare un riquadro con il testo, corto (una o due frasi; `<p>` per andare a capo). Restano scritti solo i dati, gli
  errori, gli stati ("Controllo…") e i messaggi degli stati vuoti, che dicono cosa fare. Con un controllo vicino si
  passa `id` all'InfoTip e lo si usa in `aria-describedby`. Richiesta dell'utente (2026-12-22), mockup
  `docs/mockup/temi/info-spiegazioni.html`. Dentro widget, pagine dei widget, Gruppi e catalogo invece le spiegazioni
  restano scritte: la "i" lì è stata provata e tolta su richiesta dell'utente (2026-12-23).
- Suggerimenti al passaggio: i `title` non mostrano il riquadro bianco di sistema; `ui/titleTips.ts` (installato in
  `main.tsx`) li disegna coi colori del tema, stesso aspetto della "i" (`.itip--title`). Basta mettere `title`.


## Aggiungere un tema

Quasi tutto sta in `src/themes/<id>/`. Prima il mockup approvato in `docs/mockup/temi/`, nelle due varianti.

1. **Definizione**: `src/themes/<id>/theme.ts` (etichetta, descrizione, variante nativa, accent, colori della splash) e una
   riga in `src/themes/registry.ts`. Mentre lo costruisci `base: "notte"` lascia prendere da Notte ciò che manca.
2. **Token**: `src/themes/<id>/tokens.css` con il blocco della variante nativa (`:root[data-theme="<id>"]`), quello completo
   dell'altra (`…[data-mode="…"]`) e i `--preview-<id>-*` per Aspetto; un `@import` in `src/themes/tokens.css`.
   Contrasto: 4,5:1 per i testi, 3:1 per bordi e simboli che portano informazione. I token nuovi hanno un default in
   `base.css` se li usa anche CSS che vale per altri temi. `--radius-card/panel/item` restano **un numero solo** (altrove
   finiscono in `calc()` e `min()`). La forma degli angoli la dà `--shape-card/panel/item` (di base uguale al raggio): i
   componenti scrivono `border-radius: var(--shape-…)`, e un tema può metterci quattro angoli diversi.
3. **Font**: pacchetto `@fontsource` importato in `src/main.tsx` e `src/pixy-main.tsx`, solo i pesi usati.
   Se il font è molto più piccolo degli altri, un `fonts.css` del tema con gli stessi file e `size-adjust` (Ipogeo).
4. **Da non fare a mano**: temi ammessi e splash in `index.html`, scelta e anteprima in Aspetto escono dal registro.
   **Cornice delle card** (facoltativa): un componente in `src/themes/<id>/`, con la voce in `src/themes/frames.ts`. Lo monta
   `WidgetFrame` e riceve l'id del widget (da `WidgetView`); può sporgere dal bordo e non prende i clic. `::before` e
   `::after` di `BorderGlow` sono già del glow.
5. **Effetti e suoni** (facoltativi): `src/themes/<id>/effects.ts` con i pezzi che servono e la voce in
   `src/themes/effects.ts` (`{}` se non ne ha: il tema resta fermo e muto). Se per un effetto devi guardare impostazioni,
   telefono o finestra nascosta dentro il tema, va corretta la struttura (`app/ThemeEffects.tsx`, `ThemeSounds.tsx`).
6. **Forme**: `npm run theme:report -- <id>` elenca le mappe `ThemeVariants` ereditate (card dei widget, quadranti, faccia di
   Pixy…) e le regole CSS solo di Notte, che non si ereditano. Per ogni voce decidi: una variante sua o quella di un altro
   tema scritta apposta. Tutte le taglie, la 1×1, le pagine di dettaglio, il telefono, Pixy sul desktop (`--desk-*`).
7. **Fine**: togli `base` da `theme.ts`; il compilatore pretende ogni voce rimasta. Aggiorna il numero dei temi in
   `CLAUDE.md` e qui.
8. **Prove**: `tokens.mjs --ref dev` (gli altri temi identici), `registry`, `effects`, `sounds`, `ipogeo` e `lantern.test.mts` in
   `scripts/theme/` (l'elenco dei temi senza suoni è in `sounds.test.mts`), build e lint; dal vivo ogni widget e pagina,
   giorno e notte, computer e telefono.

Per togliere un tema: cartella, riga nel registro, `@import`, voci nelle mappe (le indica il compilatore) e il tema di
ripiego in `LEGACY_THEMES` di `schema.ts`.

## Ipogeo

Sesto tema, dal mockup `docs/mockup/temi/Tema Ipogeo.html`.
- Sfondo: `city.ts` (puro) scrive gli SVG della città, `Scene.tsx` li disegna una volta per variante e misura della
  finestra, uno per canvas: tre strati (volte, torri, radici) e le luci a parte, nel solo riquadro `LIT_BOX`. Poi si muovono
  solo `transform` e `opacity` (`scene.css`): nebbia, polvere, tremolio delle luci, e gli strati che seguono il puntatore
  (`parallax.ts`). Mai ridisegnare a ogni fotogramma. I colori sono i token `--cave-*`.
- Le finestre della città sono accese finché il timer dello Studio corre (`studyTimer.runningSince` della bacheca), anche con
  le animazioni spente: allora si accendono di colpo e non tremolano.
- Animazioni brevi (`motion.ts`): il buio che si riapre al cambio di pagina (440 ms: è la seconda metà di quello del mockup,
  la pagina sotto è già cambiata), la lucciola che vola alla lanterna per un'attività completata (**solo se la lanterna si
  vede**: `visibleLantern` cerca `.lantern` in finestra e non coperta), lo sciame a fine ciclo (dal centro se la lanterna non
  si vede; mai sul telefono).
- Suoni (`sounds.ts`): tutti nel riverbero di 4,2 s della grotta, uno solo per contesto audio (prepararlo
  costa circa 30 ms: uno per suono faceva scattare l'app a ogni tocco). `sound(descrizione, secondi, note)`
  aggiunge da sé la coda del riverbero.
- Card: angoli alternati, doppio filo e uno stemma diverso per ogni widget. Un widget nuovo va aggiunto a `BY_WIDGET` in
  `Frame.tsx`, altrimenti ha la cornice ma non lo stemma.
- `controls.css` (lo importa `Frame.tsx`) dà la forma a linguette, interruttori, pulsanti, titoli, etichette e barre di tutte
  le pagine. Una linguetta o un'etichetta nuova va aggiunta ai suoi elenchi di classi. Un testo che sta direttamente sulla
  città, fuori da un riquadro, prende lì un fondo pieno.
- Lanterna dello Studio (`study/components/dial/`): il liquido è la fase, una lucciola per ciclo finito (al massimo 4, il
  conto è scritto accanto), col cronometro si riempie in un'ora, in pausa è ferma. Conti in `lanternLevel.ts`.
- Il colore delle pause di un tema è `--theme-study-break`, mai `--study-break` (lì scrive la scelta dell'utente): da esso
  Impostazioni legge il colore da mostrare finché l'utente non ne sceglie uno.
- Pixy è una falena intera, senza bocca ("Mostra la bocca" non ha effetto): stile `moth` di `core/pixy/render/styles.ts`.
  `mothParts.ts` ha i dati (un'espressione per emozione, un oggetto per costume, un simbolo per `GlyphId`), `mothRenderer.ts`
  dipinge. Un'emozione, un costume o un simbolo nuovo va aggiunto anche lì (lo pretende TypeScript), a misura del riquadro
  160×196 del mockup. Con `t` = 0 un oggetto si disegna fermo e completo: così escono le miniature e l'app senza animazioni.
  - Tre misure decise dallo spazio: intera, semplificata (sotto 84 px di larghezza, come nella Stanza comune), busto
    (riquadri bassi e immagine delle notifiche, `tiny`).
  - Colori: `--pixy-*`; occhi, brace e luci sono `--face-on`, o `--face-accent` se l'utente ha scelto l'accent (di giorno è
    schiarito, la testa è scura). Li legge `core/pixy/faceColor.ts`.
  - `figure: true` nello stile: la galleria delle pose mostra le miniature (`PoseThumb.tsx`) al posto della freccia.
  - Sul desktop non ha guscio: il corpo è la falena (docs/WIDGET.md, Pixy sul desktop).
- Clessidra: due bozzoli di vetro (`hourglass/components/Cocoon.tsx`), voce sua in `HOURGLASS_CARDS`. Pianificatore, "Sei
  indietro" e Guardiano hanno solo CSS, in fondo ai loro file. I token `--hg-*`, `--guard-*` e `--desk-*` in `base.css` sono
  dichiarati anche su `[data-pigment]`: in `tokens.css` stanno in un blocco con lo stesso selettore, altrimenti nelle celle non
  valgono.
- Carrello: per ora le forme di Notte coi token di Ipogeo (manca il mockup, eccezione in `CLAUDE.md`); lo stemma è suo.
- Voci di `theme:report` lasciate apposta: le card del Carrello; `SYSMON_CHARTS` = grafico di Notte (linea con velo, come nel mockup, coi colori di
  Ipogeo); `--hg-cap` dal ripiego (il bozzolo non ha i tappi) e `--guard-dialog-bg`, `--desk-body`, `--desk-body-line`,
  `--desk-display` (fondo delle finestre uguale agli altri, niente guscio). Le regole CSS solo di Notte sono bagliori, sfumature e
  il carattere di Notte: qui la forma la danno `controls.css` e i CSS dei widget.
- Un avanzamento è una radice (linea con un punto in fondo), un confronto di altezze è un tubo pieno.
- `--cave-light` (la luce) di giorno quasi non si vede sulle card: sempre col contorno `--cave-light-line`.

## Prova dei token

`node scripts/theme/tokens.mjs --ref dev` confronta in un browser vero (Edge o Chrome senza finestra) il valore calcolato
di ogni token con quello di un altro commit: ogni tema × giorno/notte, dentro i pigmenti di Opaco e nei blocchi che
ridefiniscono i token. Con `--css dist/assets/<file>.css` controlla il CSS compilato. Dura pochi secondi; se si
aggiunge un blocco con un selettore nuovo lo script lo dice, e va messo in `BLOCKS`.

## Insidie

- `<select>` nativi: il menu aperto lo disegna il sistema, quindi `color-scheme: inherit` sul select e sfondo pieno
  sulle `option` (`--modal-bg`); `--panel-bg` non va bene, in Fosforo è trasparente e il menu esce bianco.
- La WebView di Android non conosce `scrollbar-width`: una barra stilizzata con `::-webkit-scrollbar` va tolta a mano.
- Pixy sul desktop (finestra `pixy`): token `--desk-*` in `src/themes/`, in tutti e 6 i
  temi (`--desk-body-rim` bordo chiaro, `--desk-sheen` riflesso solo in Vetro, `--desk-thread` il filo). I raggi
  sono in pixel per il corpo Medio (84 px): `desk.css` li moltiplica per `--dk-k`, così Piccolo e Grande hanno le
  stesse proporzioni del mockup.
- Animazioni con trasformazioni: ogni passo di una `@keyframes` deve avere **le stesse funzioni nello stesso
  ordine** (`rotate(0deg) scale(1.1, .9)` → `rotate(360deg) scale(1, 1)`), altrimenti il browser interpola le
  matrici e una rotazione di 360° non gira.

## Mockup dei Gruppi (`docs/mockup/gruppi/`)

Ogni file è una schermata e contiene tutte le 8 versioni (4 temi × giorno e notte); si sceglie dal selettore in basso a
destra o dall'indirizzo: `stanza-comune.html#tema=opaco&modo=notte` (`tema` = notte | opaco | quaderno | fosforo,
`modo` = giorno | notte; nella Stanza comune anche `stato` = privato | vuota | offline).

| File | Schermata |
|---|---|
| `stanza-comune.html` | Stanza comune, senza scorrimento: sala, lista Membri, schede Messaggi e Da fare |
| `impostazioni-stanza.html` | Pagina Gruppi (dettaglio del widget): "Cosa vedono gli altri", gruppi, schede Gruppo / Classifica / Report |
| `widget.html` | Widget Gruppi 1×1, M (classifica) e L (solo classifica, con barre; il titolo non va mai a capo) |
| `finestre.html` | Scelta del nome utente, Crea un gruppo, Entra con un codice (nello stato di errore) |
| `primo-accesso.html` | Stanza comune senza account: "Accedi con Google" e cosa viene condiviso |
| `stati.html` | Accesso in corso nel browser, nessun gruppo, gruppi non raggiungibili |
| `amici-notifiche.html` | Campanella, pannello degli amici, chat e schede dei widget |

- La sala è un disegno diverso per tema, non solo colori: Notte illustrazione notturna, Opaco blocchi di pigmento senza
  contorni, Quaderno penna sul foglio a quadretti con la luce a evidenziatore, Fosforo matrice di LED con lo studio in
  LED rosso. Cambia anche tra chiaro e scuro dello stesso tema.
- I mockup caricano i font da Google Fonts solo per comodità: nell'app si usano i pacchetti `@fontsource` locali.
- Pigmento in Opaco: i mockup usano "blu" per la sala e il widget e "carta" per le impostazioni; nell'app decide
  `pigmentFor` del registry.
- Stato mai affidato solo al colore: c'è sempre il testo del timer o "pausa", e ogni posto occupato è un `<button>`
  con `aria-label`.
- Nomi, tempi e codici sono inventati; il piccolo motore JavaScript in fondo a ogni file serve solo a mostrare il
  mockup e non va riusato nell'app.
