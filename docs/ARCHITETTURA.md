# Architettura

Com'è fatta l'app e come si aggiunge un pezzo. Regole di rete e permessi: `docs/SICUREZZA.md`. Temi: `docs/TEMI.md`.
Backend nativo: `docs/BACKEND.md`. Le altre guide sono nell'indice del `CLAUDE.md`.

## Avvio

**Albero di avvio** (`src/app/App.tsx`): `DatabaseGate` (esegue le migrazioni, non monta nulla prima) →
`SettingsProvider` → `LayoutProvider` → `BootGate` (tiene la splash di `index.html` finché il layout non è pronto)
→ `CloudProvider` (account dei Gruppi, inerte senza configurazione) → `SocialProviders` (gruppi e moduli social)
→ `WidgetProviders` (monta i `provider` di tutti i widget, sempre attivi anche se il widget non è in dashboard)
→ `NavProvider` → vista corrente. Non c'è un router: la vista (`AppView` in `core/nav/useNav.ts`) è
`dashboard` | `catalog` | `settings` (pagina Impostazioni, `openSettings(sezione)`) | `widgetDetail` | `room`
(Stanza comune dei Gruppi, `social/room/`), e la pagina di dettaglio è il `detailComponent` del widget.

**Tutto è guidato dal registry.** `src/widgets/registry.ts` è l'unico elenco dei widget; ogni widget esporta una
`WidgetDefinition` (`core/widgets/types.ts`: taglie, `defaultPlacement`, `detailComponent`, `provider`,
`settingsGroup`, `mini`, `phoneSizes`, `chatActions`, `roomControls`, `detailBarAction` = pulsante della pagina nella barra in alto del telefono). Catalogo (che è anche Impostazioni > Widget: la
rotellina di una card apre il suo `settingsGroup`), dashboard, layout di default, provider, spazi in alto a destra
dell'intestazione (`mini`, `features/dashboard/HeaderSlots.tsx`) e comandi nell'intestazione della Stanza comune
(`roomControls`, raccolti in `app/App.tsx` e passati a `RoomPage`: così `social` non importa i widget) derivano da lì:
aggiungere un widget = cartella `src/widgets/<nome>/` + una riga nel registry (ricette più sotto).

**Comunicazione tra widget.** Le voci che `features` non può importare (es. "Stanza comune" nella barra laterale)
gliele passa `app/`. I widget comunicano tramite `core/activity/activityBus.ts`: **stato** (`publishActivity`,
sovrascrivibile) ed **eventi** (`emitActivityEvent`, momentanei), solo in memoria. Il Companion ascolta il bus per
reagire agli altri.

## Dati

- SQL solo nei `*Repository.ts` (es. `widgets/study/data/studyRepository.ts`); i componenti non scrivono SQL.
- Schema: migrazioni versionate in `core/db/migrations.ts`, solo **aggiunte in fondo** (`version` = ultima + 1),
  idempotenti (`IF NOT EXISTS`, `INSERT OR IGNORE`); mai modificare una migrazione rilasciata. Il runner
  (`core/db/index.ts`) guarda solo `PRAGMA user_version`: due rami che usano lo stesso numero si scontrano al merge, e
  un DB già passato da quel numero salta l'altra migrazione. Si rinumera la parte non rilasciata e si aggiunge una
  migrazione di "riparazione" che riesegue quella saltata (es. la v16).
- **Tabelle sincronizzate** (`SYNC_TABLES` in `core/sync/tables.ts`: Studio, Note, Raccolte, Tempo allo schermo, Calendario e piani, Carrello, impostazioni): una colonna
  nuova va aggiunta ai trigger (migrazione nuova con DROP/CREATE TRIGGER) e in `tables.ts`, altrimenti non viaggia
  tra i dispositivi. Dettagli in `docs/SYNC.md`.
- Impostazioni: `core/settings/schema.ts` è l'unica fonte (`DEFAULT_SETTINGS` + `SETTING_DEFS`; il controllo in UI
  compare da solo). Righe chiave/valore, niente migrazioni; valori non validi tornano al default (`sanitizeSettings`).
  Se le opzioni dipendono dal registry (che `core` non può importare) la chiave è `text` nello schema e la pagina
  passa a `SettingsSection` un `overrides` con il select (es. `headerSlot1/2` in `tabs/DashboardTab.tsx`).
  Del singolo dispositivo (non sincronizzate): `PER_DEVICE_SETTINGS`. Solo desktop: `desktopOnly`; solo dove ci sono i
  segnali di sistema (Windows e macOS): `systemSignals`; testi diversi su Android: `android: { label, description }`.
- Metadati interni dell'app: store chiave/valore `core/db/meta.ts`, non le impostazioni.
- Tabelle **solo locali** volute (mai in `tables.ts`): la campanella (`app_notifications`) e In arrivo (migrazione 42:
  `mail_accounts`, `mail_messages`, `mail_categories`, `mail_rules`): le email restano sul computer che le scarica e
  non finiscono nemmeno in "Esporta i dati" (`core/db/backup.ts` apre la copia e la svuota con `clearMailInCopy`,
  poi VACUUM: caselle e regole restano, cursori azzerati).
- Il DB reale è `dashboard.db` nella cartella dati dell'app (Windows: `%APPDATA%\it.matteo.personalDashboard\`), lo
  stesso in dev e nell'app installata: se l'installata è aperta lo blocca, chiuderla prima di `npm run tauri dev`.

## Backend nativo, in breve

`src-tauri/src/lib.rs` registra plugin e comandi e crea la finestra `main` (in `tauri.conf.json` ha `create: false`). Su Windows c'è una seconda finestra, `blocco`
(Tempo allo schermo, `src/screen_block.rs`), creata dal Rust quando serve; su Windows e macOS la finestra `pixy` (Pixy
sul desktop, `src/desk_pixy/`, pagina `pixy.html` con ingresso `src/pixy-main.tsx`, build a due pagine in
`vite.config.ts`).
Lato frontend ogni widget chiama `invoke()` da un solo file `data/*Api.ts` (segnali di sistema condivisi da
`core/system/systemApi.ts`). Sui sistemi non supportati (oggi: Linux) l'app deve compilare e i widget mostrano un
errore chiaro. Moduli, macOS, aggiornamenti e release: `docs/BACKEND.md`; cosa serve per un comando nuovo:
`docs/SICUREZZA.md`.

## Mappa delle cartelle

Fuori da `src/`: `estensione/` è l'estensione del browser per il Carrello (build a parte, `npm run estensione`). Riusa le
funzioni pure di `src/widgets/cart/lib/`, `data/photo.ts`, icone e controlli del Carrello e i token dei temi.

```
src/
├─ main.tsx                  entry point: importa gli stili e monta <App/> (con `?view=blocco` solo la schermata di blocco)
├─ pixy-main.tsx             entry di pixy.html: solo la finestra di Pixy sul desktop (widgets/companion/desk/)
├─ app/                      guscio dell'applicazione
│   ├─ App.tsx               albero dei provider + vista corrente
│   ├─ DatabaseGate.tsx      non monta nulla finché le migrazioni DB non sono finite
│   ├─ BootGate.tsx          tiene la splash finché il layout non è pronto (failsafe 10 s)
│   ├─ splash.ts             controllo della schermata di avvio definita in index.html
│   ├─ ThemeEffects.tsx      ospite degli effetti dei temi (ThemeSounds.tsx = i suoni); useMoments.ts = i momenti dell'app (docs/TEMI.md)
│   └─ AppShell.tsx / shell.css   sidebar + area contenuto (.main è l'UNICO che scrolla)
├─ core/                     infrastruttura, NON conosce nessun widget specifico
│   ├─ db/                   client SQLite, migrazioni versionate, store chiave/valore "meta"
│   ├─ settings/             schema.ts = UNICA fonte di verità delle impostazioni
│   ├─ layout/               griglia: contesto, repository, compactor (spinta ritardata)
│   ├─ nav/                  vista corrente (dashboard / catalogo / dettaglio widget / impostazioni / stanza comune);
│   │                        intents.ts: "apri il widget X così" (nota, timer con materia, vista o piano del calendario)
│   ├─ study/, notes/        letture in sola lettura per gli altri widget (materie, studio fatto, titoli delle note)
│   ├─ calendar/             Calendario per chi non è il Calendario: planStatus.ts (ritardo, puro),
│   │                        planReadRepository.ts (solo letture + "Lascia così" in meta) per lo Studio e la
│   │                        Clessidra; deadlines.ts (scadenze della Clessidra, puro) e deadlineReadRepository.ts
│   │                        (solo letture); calendarChanges.ts ("il calendario è cambiato", solo memoria)
│   ├─ cloud/                UNICO punto con Supabase (account, gruppi, totali, presenza, orologio): docs/GRUPPI.md
│   ├─ sync/                 sync dei miei dati tra dispositivi: tables.ts (tabelle e colonne), engine/ (puro:
│                            traduzione degli id, giro pull+push, scheduler), syncRepository.ts (UNICO SQL del
│                            sync), SyncContext.tsx/useSync.ts, syncEvents.ts (onSyncApplied), syncTasks.ts
│                            (compiti dopo il giro, es. i file delle Note). Vedi docs/SYNC.md
│   ├─ theme/                themes.ts (riesporta src/themes/, resolveMode, ACCENT_PRESETS), variants.ts (useThemeVariant),
│                            moments.ts (momenti dell'app per effetti e suoni), useTheme.ts (tema con la variante risolta), useSystemDark.ts (prefers-color-scheme)
│   ├─ sound/                engine.ts = UNICO AudioContext; themeSounds.ts (suoni e ambiente del tema), crowd.ts (regole, puro)
│   ├─ widgets/              tipi (WidgetDefinition), taglie, WidgetFrame (cornice comune, con l'eventuale fregio del tema),
│   │                        WidgetView (disegna un widget e ne dà l'id alla cornice: griglia, telefono e catalogo passano da qui)
│   ├─ activity/             bacheca delle attività: i widget pubblicano (studio, video, file)
│   │                        e chi vuole ascolta, senza importarsi a vicenda
│   │                        (lo Studio pubblica anche studyTodaySeconds/Spans per intestazione e sidebar)
│   ├─ system/               systemApi.ts: invoke("companion_snapshot") → src-tauri/src/companion.rs (inattività
│   │                        di sistema + app in primo piano; Windows, macOS); appCategory.ts: app → categoria
│   │                        (pura); appName.ts: nome leggibile di un'app. Li usano il Companion, il Tempo allo
│   │                        schermo e lo Studio (stop automatico e Guardiano)
│   ├─ notify/               notifier.ts: UNICO punto da cui partono le notifiche (sendAppNotification); un
│   │                        decoratore registrato dal Companion le firma Pixy. notifyApi.ts: invoke
│   │                        "notify_with_image" / "notify_with_actions" (src-tauri/src/notify.rs, toast con
│   │                        immagine e pulsanti su Windows)
│   ├─ mail/                 In arrivo (solo PC): mailApi.ts = UNICO invoke dei comandi mail_* (src-tauri/src/mail/),
│   │                        mailRepository.ts (SQL), mailStore.ts (stato a livello di modulo, giri ogni 5 minuti,
│   │                        regole), rules.ts e mailLogic.ts (puri), mailHtml.ts (HTML delle email → nodi, puro),
│   │                        useMailPolling.ts (montato in app/App.tsx: giri e notifiche)
│   ├─ updater/              aggiornamenti dell'app (Impostazioni > Generale > Versione e aggiornamenti):
│   │                        updaterApi.ts = UNICO punto con getVersion/check/download/install/relaunch
│   │                        (tauri-plugin-updater/process) e invoke("updater_prepare_install") → src-tauri/
│   │                        src/updater.rs; useUpdater.ts = stato (idle/controllo/disponibile/download/
│   │                        installazione/errore) a livello di modulo. In rete solo col pulsante o col controllo
│   │                        giornaliero `autoCheckUpdates` (docs/SICUREZZA.md); la UI è features/settings/tabs/UpdateSection.tsx. Nessun widget lo importa
│   ├─ report/               periods.ts: periodi (settimana/mese/anno) e barre per i grafici di report
│   └─ hooks/                hook generici (useLatestRef, useNow, useDocumentVisible, useWindowVisible, useReducedMotion,
│                            usePointerDrag)
├─ features/                 schermate dell'app (dashboard + intestazione, sidebar, mail/ = In arrivo: pulsante e
│                            pannello nell'intestazione ("Segna tutte come lette" vale per tutte le caselle e solo qui, mai su Gmail), lettura, Impostazioni > In arrivo, dialog del Gmail,
│                            settings/SettingsPage.tsx: pagina Impostazioni con le schede in tabs/;
│                            settings/catalog/: le card del catalogo, usate dalla scheda Widget e dalla pagina catalogo)
├─ widgets/                  un widget = una cartella
│   ├─ registry.ts           l'UNICO elenco dei widget
│   ├─ WidgetProviders.tsx   monta i provider richiesti dai widget
│   ├─ study/                widget Studio (vedi sotto)
│   ├─ filetransfer/         widget File Transfer (vedi docs/WIDGET.md)
│   ├─ youtube/              widget YouTube (vedi sotto)
│   ├─ notes/                widget Quaderno (vedi sotto)
│   ├─ companion/            widget Companion (vedi sotto)
│   ├─ calendar/             widget Calendario (docs/WIDGET.md)
│   ├─ hourglass/            Clessidra delle scadenze: legge il Calendario da core/calendar/ (docs/WIDGET.md)
│   ├─ cart/                 Carrello: cose da comprare divise in carrelli; bridge/ = ponte col browser (docs/WIDGET.md)
│   ├─ clock/, date/         Orario e Giorno: solo 1×1 + mini dell'intestazione
│   └─ weather/              Meteo (Open-Meteo, opzionale): 1×1 + mini, provider con cache
├─ social/                   i Gruppi (opzionali, docs/GRUPPI.md)
│   ├─ registry.ts / types.ts  l'UNICO elenco dei moduli social (SocialModule, gemello di WidgetDefinition)
│   ├─ SocialProviders.tsx   monta GroupsProvider e i provider dei moduli
│   ├─ groups/               il nucleo lato UI: gruppi, membri, gruppo scelto, azioni, finestre, stati
│   ├─ presence/             comune ai moduli: hub dei canali di presenza (puro), orologio del server
│   ├─ modules/study/        Studio insieme: invio dei totali, presenza del timer, classifica
│   ├─ modules/pixy/         i Pixy di tutti: aspetto sempre, espressioni e fumetti solo se condivisi
│   ├─ widget/               il widget Gruppi (registrato in widgets/registry.ts) e la pagina Gruppi
│   └─ room/                 la Stanza comune (vista "room"): sale da 8 posti con i Pixy veri
├─ ui/                       componenti riusabili senza logica di dominio
│                            (BackButton, ConfirmButton, NumberField, BorderGlow, ProgressBar per tema,
│                            InfoTip: la "i" delle spiegazioni)
├─ themes/                   un tema per cartella (theme.ts = definizione, tokens.css = colori/raggi/font delle due varianti),
│                            registry.ts (elenco), base.css (token comuni), tokens.css (importa tutto): docs/TEMI.md
└─ styles/                   base.css, tailwind.css
```

### Il widget Studio (`widgets/study/`)

```
study/
├─ index.ts                  WidgetDefinition (nome, taglie, provider, pagina di dettaglio)
├─ StudyProviders.tsx        il provider del widget: TimerProvider
├─ StudyWidget.tsx/.css      widget in dashboard (1x1 anello aperto, 2x2 con elenco materie)
├─ StudyDetail.tsx/.css      pagina a schermo intero: schede Timer, Report e Prospettiva
├─ detail/                   TimerTab, SubjectList, ReportTab, PerspectiveTab (+ css accanto)
├─ components/               TimerRing, ModeToggle, SubjectSettingsPopup, NumberField
├─ timer/                    TimerContext (stato e logica), useTimerView (come si DISEGNA il timer),
│                            alerts.ts (suono di fine fase), autoStop.ts (quando fermarsi da solo:
│                            inattività o app che distrae, puro con orologio iniettato), focusGuard.ts e
│                            guardApp.ts (Guardiano della concentrazione, docs/WIDGET.md)
├─ guard/                    barra delle tre scelte, resoconto, riga del report, impostazioni del Guardiano
├─ data/studyRepository.ts   tutte le query SQL di Studio
└─ lib/                      format.ts, colors.ts, report.ts, schedule.ts (funzioni pure)
```

### Il widget YouTube (`widgets/youtube/`)

```
youtube/
├─ index.ts                  WidgetDefinition (taglie 2×1, 1×1, 1×2, 3×2; nessun provider: il video si ferma
│                            lasciando la pagina, la posizione viene salvata)
├─ YoutubeWidget.tsx/.css    widget in dashboard
├─ YoutubeDetail.tsx/.css    pagina con tre schermate: HomeScreen, LibraryScreen, WatchScreen
├─ screens/                  le tre schermate
├─ components/               player, righe/miniature video, cartelle, dialoghi, NotesPanel (appunti a tempo)
├─ hooks/useYoutubeData.ts   cartelle e video tutti in memoria, reload() dopo ogni modifica
├─ hooks/useSuggestion.ts    il video consigliato (si rilegge dopo Non ora / Scarta / Annulla)
├─ data/youtubeRepository.ts tutte le query SQL di YouTube
└─ lib/                      funzioni pure: youtube.ts (URL/id), library.ts, notes.ts, folderOptions.ts,
                             watchTracker.ts (conta i secondi in riproduzione, orologio iniettato),
                             studyLink.ts (cartella ↔ materia con lo stesso nome), launch.ts (widget → video da aprire),
                             recommender.ts (classifica dei consigli, orologio e random iniettati);
                             con stato di modulo: suggestion.ts (UN consiglio condiviso da widget, mini e Home,
                             scelta salvata in meta `youtube.suggestion`) e discard.ts ("Scarta" con 8 s per annullare)
```

**Consigli.** Il widget non propone più "l'ultimo iniziato". `lib/recommender.ts` dà un punteggio a ogni video non
guardato: è la somma pesata di segnali tra -1 e 1 (riscoperta, interesse, in corso, abbandono, serie, varietà,
preferenze, rinvii, tempo residuo per fascia oraria), con i pesi in `WEIGHTS`. Poi estrae a caso tra i migliori (al
massimo 3, entro il 15% del primo). La scelta resta la stessa finché il video non viene guardato, rinviato, scartato o
eliminato, o finché non cambia la fascia oraria.

Dati usati:
- `video_watch_sessions`: i segmenti di `WatchTracker` (≤30 s l'uno), raggruppati in sessioni per video con pause
  sotto i 5 minuti;
- `video_feedback`: rinvii di "Non ora" e `last_suggested_at`;
- `video_channel_feedback`: scarti per canale, che restano anche dopo l'eliminazione del video.

"Scarta" non archivia nulla: allo scadere degli 8 s il video viene eliminato. Se l'app si chiude prima, resta salvato.
Prova: `scripts/youtube/recommender.test.mts`.

Il tempo di visione può essere registrato come studio nella materia che ha lo stesso nome della
cartella del video. **Debito noto**: `screens/WatchScreen.tsx` importa direttamente
`study/data/studyRepository.ts`, violando la regola "un widget non importa un altro widget".
Va spostato in `core/` (o fatto passare dall'activityBus) quando si tocca quella parte.

### Il widget Quaderno (`widgets/notes/`)

```
notes/
├─ index.ts                  WidgetDefinition (taglie 3×1, 1×1, 2×2)
├─ NotesWidget.tsx           smista le card per tema (card/)
├─ NotesDetail.tsx/.css      pagina: cartelle a sinistra, elenco note, editor (anche schermo diviso)
├─ card/, mini/, chat/, sync/ card della dashboard, finestra mini, note tra Amici, sync
├─ collections/              raccolte (pagina, tabella, schede, bacheca, vista collegata nella nota)
├─ components/               FolderPanel, FolderTree, NoteCollection, NoteEditor,
│                            PageSurface (pagina di carta: contentEditable NON controllato da React),
│                            InkLayer (canvas per penna/evidenziatore/gomma), AnchorCitations ("Citata in")…
├─ data/                     notesRepository.ts (note_folders, notes, note_pages, indici note_bookmarks e
│                            note_anchors), collectionsRepository.ts (note_collection_*): tutto l'SQL
└─ lib/                      html.ts (sanitizeHtml), blocks.ts (blocchi e serializzazione dell'editor),
                             bookmarks.ts (segni), anchors.ts + anchorsStore.ts (frasi collegabili e collegamenti
                             @ a note e frasi), collections.ts + collectionsStore.ts, tables.ts, history.ts,
                             exportNote.ts, viewExport.ts, vault.ts (copia su disco)…
```

Collegamenti dentro le note (tutti nell'HTML della pagina, che resta l'unica fonte):

- **Segni** `<span data-bm>` e **frasi collegabili** `<span data-anchor>` (tasto destro "Rendi collegabile",
  Ctrl+Alt+L). Le tabelle `note_bookmarks` e `note_anchors` sono solo **indici locali**: si ricalcolano dall'HTML a
  ogni salvataggio della pagina (`savePage`, `insertPage`) e dopo il sync, e non viaggiano col sync.
- **Collegamenti @** (menu "@": note, frasi, righe delle raccolte): `<span data-ref-note>`, `<span data-ref-anchor>`,
  `<span data-ref-row>`. Il testo dell'etichetta lo riallinea `PageSurface` dall'indice; "Citata in" e "Usata in"
  cercano l'attributo nelle pagine salvate. Da fuori (altre app, note ricevute dagli Amici) `sanitizeHtml` li toglie;
  copiati dentro l'app restano, e una frase copiata che esiste ancora altrove torna testo normale.

Barra degli strumenti (desktop): i comandi sono in gruppi (`lib/toolbarConfig.ts`); quelli nascosti stanno
nell'impostazione per dispositivo `notesToolbarHidden` (id separati da virgole, "" = tutto visibile). Si sceglie in
`components/ToolbarSettings.tsx`, aperto dal menu ⋯, dal tasto destro sulla barra e da Impostazioni → Widget → Notes
(`settingsPanel`). La barra del telefono non cambia; i comandi nascosti restano con scorciatoie e menu "/".

Allegati: niente striscia sopra la pagina. Nella barra in basso c'è il pulsante con la graffetta e il numero (assente
con 0 allegati), che apre la griglia `components/AttachmentsGallery.tsx`; la stessa griglia sta nel foglio "Opzioni
della nota" del telefono. Clic su un elemento = inserito nel cursore; sul desktop si trascina nel punto della pagina
con i puntatori (non il drag-and-drop HTML, che la finestra usa per i file dall'esterno). "Mostra nella nota" e
l'etichetta "Non nella nota" cercano i blocchi immagine e file nell'HTML salvato delle pagine (`lib/attachmentPlaces.ts`;
prima di aprire il pop-up si salva la pagina) e vanno a giro tra i punti; il lampeggio `data-att-flash` lo toglie
`serializeEditor`, quindi non finisce mai nella pagina salvata.

Blocchi PDF (`components/pdf/`): pagina prima/dopo, "vai a pagina", miniature e vista "una pagina alla volta"
(`PdfBlockInfo.slides`, salvata nel blocco). Il testo delle pagine si seleziona (lo strato di testo riattiva
`user-select`, spento dall'app in `shell.css`); la barra della selezione copia, evidenzia e cita nella nota.
L'evidenziazione diventa tratti dell'evidenziatore in `pdf_ink` (`lib/pdf/pdfHighlight.ts`): il PDF resta intatto.

### Il widget Companion (`widgets/companion/`)

```
companion/
├─ index.ts                  WidgetDefinition (taglie 1×1, 2×1, 2×2; provider; pagina)
├─ CompanionContext.tsx      UN cervello + UN animatore per tutta l'app; polling dei segnali
│                            di sistema; tutti i canvas leggono lo stesso fotogramma
├─ CompanionWidget.tsx/.css  widget in dashboard
├─ CompanionDetail.tsx/.css  pagina: anteprima, personalità, animazioni on/off, impostazioni
├─ components/CompanionFace  il Companion con il canvas comune (core/pixy/PixyFace.tsx) + fumetto
├─ engine/                   logica PURA, testabile senza browser
│   ├─ brain.ts              decide umore, sguardo, reazioni, fumetti (orologio e random iniettati)
│   ├─ animations.ts         catalogo delle animazioni accendibili/spegnibili
│   └─ subjectKind.ts        nome della materia → tipo (matematica, scienze, lingue…)
├─ notify/                   notifiche firmate da Pixy: pixyNotifications.ts (espressione, emoji, frase per tipo,
│                            puro), renderNotificationFace.ts (faccia nello stile del tema → PNG)
├─ desk/                     Pixy sul desktop: ponte nella principale, finestra "pixy", parti di card e pagina,
│                            impostazioni (docs/WIDGET.md)
└─ (segnali di sistema e categorie delle app: core/system/, condivisi con lo Studio)

(motore e disegno di Pixy stanno in core/pixy/, così li usano anche i Gruppi per i Pixy dei compagni:)
core/pixy/
├─ PixyFace.tsx/.css         canvas + ciclo di disegno (~30 fps) + fumetto, per qualunque sorgente di fotogrammi
├─ engine/                   logica PURA: face.ts (parametri ed emozioni), animator.ts (interpola, battiti di ciglia,
│                            sguardo, respiro), personalities.ts (frasi, ritmo, ritocchi), poses.ts (pose e varianti),
│                            snapshot.ts (BrainSnapshot: lo stato del cervello che serve per animare)
└─ render/                   stili grafici: ledRenderer.ts (matrice LED), solidRenderer.ts, moth*.ts (falena di Ipogeo), styles.ts (registro); costumes.ts (forme dei costumi: fiamma, coperta,
                             libro…) e sdf.ts (distanze)
```

Dati che Pixy legge dall'activityBus oltre a studio e video: `studySubjectName` (Studio), `weatherTemperature`
(Meteo, solo se il widget scarica il dato), `videoPaused`/`videoProgress`/`videoDurationSeconds` (player YouTube).

Flusso: eventi/stato (activityBus, sistema, mouse) → `brain` (poche volte al minuto) →
`animator` (ogni fotogramma) → `render/<stile>` (disegna i parametri).
Per un nuovo stile grafico basta un renderer che disegni gli stessi parametri.

## Regole di dipendenza (non violarle)

```
app  →  features, widgets, social, core, themes/effects
features  →  core, widgets/registry, ui, themes/effects (solo Aspetto, per le impostazioni del tema)
widgets/<nome>  →  core, ui          (mai features, mai un altro widget)
widgets/registry  →  social          (solo per registrare il widget Gruppi)
social  →  core, ui                  (mai un widget: li legge dall'activityBus e dal DB in sola lettura)
core  →  ui (solo WidgetFrame→BorderGlow), widgets/registry (solo per il layout di default) e themes (solo dati: registry, types, pigments, e frames per la cornice)
themes  →  niente                    (definizioni, token e fregi delle card; mai un widget: le card per tema restano nei widget)
themes/effects.ts, <id>/effects.ts e i loro pezzi  →  core  (perciò core non li importa mai: sarebbe un ciclo)
ui  →  niente
```

Un widget non importa mai un altro widget: se due widget condividono qualcosa, quel qualcosa
sale in `core/` o `ui/`.

## Ricette

### Aggiungere un widget
1. Crea `src/widgets/<nome>/` con il componente (riceve `{ w, h }` = taglia in celle) e un `index.ts`
   che esporta una `WidgetDefinition` (id, name, description, component, sizes, …).
2. Aggiungilo in `src/widgets/registry.ts`.
   Catalogo (Impostazioni > Widget e pagina catalogo), dashboard, layout di default e provider si aggiornano da soli.
3. Opzionali: `detailComponent` (pagina aperta cliccando il widget), `provider` (contesto sempre attivo),
   `settingsGroup` (gruppo di impostazioni aperto dalla rotellina della sua card nel catalogo), `defaultPlacement`.

### Aggiungere un modulo social (una cosa da fare insieme nei Gruppi)
Esempio già fatto: `social/modules/pixy/` (migrazione `supabase/migrations/…_pixy.sql`, prove `scripts/gruppi/pixy.test.mts`).
1. **Server**: una migrazione nuova in fondo a `supabase/migrations/` (mai modificarne una già applicata) che accende la
   `feature_key` (`^[a-z][a-z0-9_]{1,30}$`, non si cambia più) in `group_features`: per i gruppi esistenti con un
   `insert … on conflict do nothing`, per quelli nuovi con un trigger `after insert on public.groups` (funzione
   `SECURITY DEFINER`, `SET search_path = ''`, nomi completi, `revoke` a tutti). I canali
   `group:<id>:<feature_key>` sono già autorizzati dall'unica regola su `realtime.messages`: non serve altro.
   Tabelle nuove: RLS attiva (la controlla da sola `01_accesso.sql`), `revoke` dei default, lettura solo a chi condivide
   un gruppo (`private.shares_group_with` / `private.is_group_member`), scritture vincolate o via RPC.
2. **Test**: un file `supabase/tests/database/NN_<nome>.sql` (aiuti in `_aiuti.psql`), poi `npx supabase db reset` e
   `npx supabase test db`.
3. **App**: `src/social/modules/<nome>/` con `feature.ts` (la chiave), un `index.ts` che esporta un `SocialModule` e,
   se serve, il suo `provider` (montato sempre, lavora solo con l'account `ready`). Aggiungilo in `social/registry.ts`.
4. **Rete solo da `core/cloud/`**: i canali con `joinPresenceChannel` (`core/cloud/presence.ts`) tramite il hub comune
   `social/presence/presenceHub.ts` (gli passi un `PresenceCodec`: cosa mandi e come validi ciò che arriva); le query
   in un file `core/cloud/<nome>Api.ts`. Mai `@supabase/supabase-js` fuori da `core/cloud/`.
5. **Payload**: con la versione `v` (chi riceve ignora le versioni che non conosce), istanti in ora del server,
   validazione campo per campo (tipi, elenchi chiusi, lunghezze, intervalli), campi in più tolti, testo degli altri
   sempre come testo (mai `dangerouslySetInnerHTML`). Parti pure con orologio iniettato + uno script
   `scripts/gruppi/<nome>.test.mts`.
6. **Privacy**: ciò che esce è spento di default se dice qualcosa di ciò che fai, con un'impostazione nel gruppo
   `groups` di `core/settings/schema.ts` (e in "Cosa vedono gli altri" della pagina Gruppi, `social/widget/GroupsSharing.tsx`); aggiorna l'informativa della
   scheda Account e `docs/GRUPPI.md`.
7. **UI**: dentro `social/` (widget Gruppi, Stanza comune o una vista nuova), con i token del tema in entrambi i file.
   Un dominio nuovo (non Supabase) va anche nella CSP di `src-tauri/tauri.conf.json` (`csp` e `devCsp`).
8. Ricorda all'autore `npx supabase db push` per portare la migrazione sul progetto.

### Aggiungere un'impostazione
1. `core/settings/schema.ts`: chiave con valore di default in `DEFAULT_SETTINGS`.
2. Stesso file: una voce in `SETTING_DEFS` (gruppo, sezione, etichetta, tipo). Il controllo compare da solo.
   Un controllo che lo schema non sa disegnare: `custom: true` nella voce (niente controllo standard) e un pannello
   proprio nella `settingsPanel` della `WidgetDefinition`, mostrato nella card del catalogo (es. il Guardiano).
3. Leggila con `useSettings()`. Nessuna migrazione: sono righe chiave/valore e le chiavi mancanti usano il default.
   Valori non validi nel DB vengono sostituiti dal default (`sanitizeSettings`).

Le impostazioni sono una pagina (`openSettings(sezione)` di `NavContext`): Aspetto, Dashboard, Widget, Generale e Account (accesso ai Gruppi, vedi `docs/GRUPPI.md`).
La scheda Widget è il catalogo: le impostazioni di un widget si aprono dentro la sua card (rotellina);
`openSettings("widget:<id>")` apre la scheda con quella card già aperta.

### Aggiungere un mini (spazi in alto a destra della dashboard)
1. Nel widget: `mini/<Nome>Mini.tsx` + `<Nome>Mini.css` accanto, stessa forma degli altri mini (elemento visivo a
   sinistra, due righe di testo: 13px testo primario + 12px secondario; numeri con `--font-display`).
2. Nella sua `WidgetDefinition`: `mini: <Nome>Mini`. Compare da solo tra le scelte di Impostazioni > Dashboard.
3. Deve funzionare nei 6 temi e stare in ~56px di altezza. Doppio click sullo spazio = dettaglio (se c'è).
Gli spazi sono `headerSlot1`/`headerSlot2` nello schema (`"auto"` = come il mockup del tema, `HEADER_SLOT_AUTO`
nello stesso file). I due spazi non possono mostrare lo stesso mini, e non vanno mai a capo: un mini si
restringe (`min-width: 0`, testi con l'ellissi) invece di allargarsi.

### Far reagire il Companion a qualcosa di nuovo
1. Nel widget che "sa" la cosa: `publishActivity({...})` (stato) o `emitActivityEvent({...})` (momento),
   da `core/activity/activityBus.ts` (aggiungi il tipo lì).
2. In `widgets/companion/engine/brain.ts`: gestiscilo in `handleEvent` o `decideBehavior`.
3. Se serve una frase: una chiave in `personalities.ts` per ogni personalità.

### Mandare una notifica di sistema
1. Un nuovo `kind` in `AppNotificationKind` (`core/notify/notifier.ts`), poi `sendAppNotification({ kind, title, body })`
   dal widget (rispettando le sue impostazioni di notifica). Mai `sendNotification` del plugin direttamente.
2. In `widgets/companion/notify/pixyNotifications.ts`: espressione, emoji e chiave della frase per quel `kind`;
   se la frase è nuova, una chiave in `personalities.ts` per ogni personalità.

### Cambiare lo schema del DB
Aggiungi un elemento **in fondo** a `core/db/migrations.ts` (`version` = ultima + 1).
Non modificare mai una migrazione già rilasciata. Gli statement devono poter essere rieseguiti
(`IF NOT EXISTS`, `INSERT OR IGNORE`; un `ALTER TABLE ADD COLUMN` già applicato viene ignorato dal runner).

### Sincronizzare una tabella (o una colonna) nuova
1. Migrazione locale nuova con i trigger (DROP/CREATE TRIGGER come la 23) e la tabella in `core/sync/tables.ts`
   (colonne, riferimenti ad altre tabelle, colonne solo locali); `scripts/sync/schema.test.mts` segnala ciò che manca.
2. Il tipo in `SYNC_KINDS` (`core/sync/syncSetup.ts`) e nel check di `kind` di `sync_records` (migrazione Supabase
   nuova); se un "Unisci" deve riconoscere gli elementi uguali, la chiave naturale in `SAME_ELEMENT` di `engine/round.ts`.
3. Id locali dentro i contenuti: traduzione in `engine/records.ts`. File: `listFileReferences` di `notesRepository.ts`.
4. Chi tiene quelle righe in memoria si ricarica con `onSyncApplied`. Prove: records, schema, round.

### Cambiare il design
Token, varianti per tema, pigmenti e card: `docs/TEMI.md`.

### Aggiungere una proprietà a una materia
Colonna in una nuova migrazione → campo in `Subject`/`SubjectRow`/`PATCH_COLUMNS` (`study/data/studyRepository.ts`)
→ controllo in `components/SubjectSettingsPopup.tsx`.

## Convenzioni

- Contesti React: `XContext.tsx` esporta **solo** il `XProvider`; tipo del valore, `createContext` e hook stanno in
  `useX.ts` accanto (es. `core/settings/useSettings.ts`). Così l'aggiornamento a caldo di Vite non crea un secondo
  contesto (errore "useX deve essere usato dentro <XProvider>") e il lint `only-export-components` resta pulito.
- Stato "ultimo valore" dentro callback di lunga durata (interval, listener): `useLatestRef`.
- Le query SQL stanno solo nei `*Repository.ts`; i componenti non scrivono SQL.
- Impostazioni = preferenze dell'app (schema). Dati e metadati interni = tabelle/`meta`.
- Il dettaglio di un widget si apre con il **doppio click** sulla cella (Dashboard.tsx). Il doppio click su un controllo interno (button, link, input) viene ignorato; un pulsante che occupa tutta la cella (1×1) va marcato `data-cell-action` perché il doppio click apra comunque il dettaglio. I controlli continuano a fare `e.stopPropagation()` sul click.
