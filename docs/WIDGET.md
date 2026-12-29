# Dashboard e widget

Regole per un widget nuovo (5 temi, 1×1, token): `docs/TEMI.md`. Ricette (aggiungere un widget, un mini, una
notifica): `docs/ARCHITETTURA.md`, dove c'è anche la mappa di Studio, YouTube, Quaderno e Companion. Qui: la griglia
della dashboard e i widget che hanno regole proprie.

## Dashboard: convenzioni e insidie

- Il dettaglio di un widget si apre con il doppio click sulla cella; il doppio click su un controllo interno è
  ignorato, salvo i pulsanti a tutta cella marcati `data-cell-action`. I controlli fanno comunque `e.stopPropagation()`.
- Griglia della dashboard (`features/dashboard/Dashboard.tsx` + `core/layout/compactor.ts`): non scorre mai, le righe
  si dividono l'altezza disponibile. Il compactor è l'unico che decide le posizioni e non produce mai sovrapposizioni
  (scambio → sotto/sopra → posto libero più vicino, altrimenti si torna al layout di partenza). Al rilascio
  react-grid-layout ricalcola con il compactor e tiene quel risultato come stato interno: per questo `beginDrop()`
  va chiamata dal `mouseup` in capture su `window` *prima* della libreria, e `onDragStop` deve usare il layout che
  riceve, non calcolarne uno diverso (la libreria non si riallinea a props uguali alle precedenti).
- Dopo un drag i click sulla cella si ignorano per un attimo: il rilascio genera un click sul pulsante trascinato
  (es. aprirebbe un video o una nota). Un drag che non sposta nulla ed è entro `CLICK_JITTER_PX` non conta (trackpad
  del Mac): WebKit manda `dblclick` solo dopo il secondo `click`, quindi ciò che ferma il click (la protezione, un
  `<button disabled>`: si usa `aria-disabled`) su macOS si mangia anche il doppio click del dettaglio.
- react-grid-layout (react-draggable) annulla ogni `touchstart` sulle celle e col dito non arriverebbe nessun click:
  sui tablet senza mouse `features/dashboard/useLongPressGridDrag.ts` lo ferma prima e glielo ripassa dopo la
  pressione lunga. Non toglierlo.
- Dashboard del telefono (pagine 2×4, `phoneSizes`): `docs/MOBILE.md`.

## Lavagna (`widgets/whiteboard/`)

`@excalidraw/excalidraw` è pinnato `0.18.1`: i font si servono offline da `public/excalidraw-assets/fonts/`
(copiati da `scripts/copy-excalidraw-assets.mjs` in `predev`/`prebuild`, `EXCALIDRAW_ASSET_PATH` in
`widgets/whiteboard/lib/excalidrawAssets.ts`) e cartelle/nomi dei font cambiano tra versioni; se manca un file
Excalidraw ripiega su esm.sh. Aggiornandolo, ricontrollare che nessuna richiesta esca in rete.
Mockup: `docs/mockup/temi/lavagna.html`.

## Monitor di sistema (`widgets/sysmon/`)

Backend in `src-tauri/src/system_monitor/`, frontend in `src/widgets/sysmon/`. Mockup: `docs/mockup/temi/sysmon.html`. Prove: `node scripts/sysmon/metrics.test.mts` (dopo il bundle
con rolldown: scelta delle metriche, storico dei 60 s, forma che entra nella cella) e
`cd src-tauri && cargo test --lib system_monitor` (unità e "non disponibile → None").

- Legge solo l'hardware di questo computer, **senza driver né amministratore** (niente WinRing0/LibreHardwareMonitor:
  Defender li segnala) e **niente temperatura CPU su Windows** (servirebbe un driver: `cpuTempReason: "windows"`).
- Windows: sysinfo + PDH (`GPU Engine`, aggregato come Gestione attività: massimo tra i tipi di engine della somma) +
  D3DKMT (nome, VRAM, temperatura/ventola/consumo della GPU) + IOCTL sul disco aperto con accesso 0 (temperatura SSD).
  macOS: sysinfo `component` e `gpu` (codice non compilabile da Windows: lo prova solo la CI o un Mac).
- Ogni campo è `Option`: un dato che manca è `null` e la UI mostra "—", mai 0.
- Un solo thread (`sysmon`) che gira solo con iscritti (`sysmon_subscribe/unsubscribe`, contatori widget/dettaglio;
  processi completi e CPU per thread solo col dettaglio) e manda l'evento `sysmon:snapshot`; si ferma in `shutdown`
  (chiusura, `RunEvent::Exit`, `updater_prepare_install`). Il provider si iscrive solo con un `useSysmonFeed` montato e
  la finestra visibile; lo storico dei grafici (60 s) sta solo in memoria.
- Scelta delle metriche (`sysmonMetrics`) e intervallo (`sysmonInterval`) sono in `PER_DEVICE_SETTINGS`. Su Android e
  nel browser (`SYSMON_AVAILABLE` falso) il widget mostra solo il messaggio e non chiama nessun comando.
- Le celle cambiano con la finestra: la forma del widget la sceglie `lib/fit.ts` dallo spazio misurato (forma del
  mockup, poi righe "etichetta valore", poi senza intestazione, poi meno metriche), mai testi schiacciati.
- Su Windows l'elenco delle reti di sysinfo contiene anche i filtri NDIS ("Ethernet-QoS Packet Scheduler-0000"…): si
  scartano (`units::is_filter_instance`), altrimenti il traffico si conta più volte.

## Tempo allo schermo (`widgets/screentime/`)

Backend in `src-tauri/src/screen_time/` (registratore del computer; `android.rs` + plugin `plugins/usage-stats` per il
telefono) e `src-tauri/src/app_tray.rs` (icona vicino all'orologio, avvio col computer), frontend in
`src/widgets/screentime/`. Mockup: `docs/mockup/widget/tempo-allo-schermo.html` (widget in dashboard, proposta A),
`docs/mockup/temi/tempo-pc.html` (pagina) e `tempo-pc-telefono.html` (telefono, filtro e dispositivi). Prove (dopo il bundle con rolldown):
`scripts/screentime/classify.test.mts` (classificazione dei segmenti), `migrations.test.mts` (migrazioni
su SQLite vero) e `logic.test.mts` (ore e mezzanotte,
focus e serie, limiti, pause e sessioni, settimana, etichette delle date, dispositivi), `androidEvents.test.mts`
(eventi di Android → tratti, pacchetti → app, giorni persi); `scripts/sync/round.test.mts`
(righe di due dispositivi col sync); `cd src-tauri && cargo test --lib screen_time` (segmenti).

- **Privacy**: il titolo della finestra esce dal Rust solo verso il frontend, serve a `classifyApp` (es. una chiamata
  nel browser) e poi si butta. Nel DB vanno solo app, categoria e secondi. Non loggare titoli e non salvarli in `meta`.
- **Niente siti** (scelta dell'utente): ogni browser (`BROWSER_KEYS` di `lib/classify.ts`) conta come app, sempre
  categoria "Browser"; un video nel browser senza toccare nulla non conta. Le migrazioni 29 (Opera) e 30 (tutti) hanno
  unito le righe vecchie con un sito e tolto i limiti per sito; dalla 31 la tabella non ha più la colonna. Le vecchie scelte di categoria per un sito (`web:…` in `companionAppCategories`) restano ma non contano più.
  La pagina: App a sinistra, Limiti sopra Pause a destra (`.stp-stack`).
- **Perché in Rust**: con la finestra nascosta la WebView rallenta i timer JS (fino a uno al minuto). Il thread
  `screentime` campiona ogni 2 s (stesse letture di Pixy, `companion.rs`) e tiene i segmenti; il provider li ritira
  ogni 30 s (`screentime_take`), su `visibilitychange` e prima di uscire (`core/system/beforeQuit.ts`).
- **Avvio e stop del registratore stanno nello stesso effetto e passano dalla stessa coda** (`queueRef` in
  `ScreenTimeContext.tsx`): con StrictMode, se solo lo stop passava dalla coda, al Rust arrivavano avvio, avvio, stop e
  il registratore restava spento.
- Catena di un segmento: `lib/classify.ts` (app con `classifyApp` + correzioni manuali `companionAppCategories`,
  condivise con Pixy; i browser sempre "Browser"; la
  dashboard stessa è `__self`; schermata di blocco = via dal PC) → `lib/aggregate.ts` (spezza su ore e mezzanotte; l'inattività conta
  solo in video/musica/chiamate) → `screen_usage` (`seconds += ?` sulla riga di qui, `device_kind` di `THIS_DEVICE`).
- Tabelle: `screen_usage` (migrazione 31, giorno × ora × app × dispositivo) **sincronizzata** (`lazy`, vedi
  `docs/SYNC.md`): ci sono anche le righe degli altri dispositivi (`origin_device` non NULL, `device_kind`
  computer/telefono). Nel cloud solo app, categoria e secondi, nella tabella privata del sync. Sessioni
  (`screentime_sessions`, tempo continuo, una pausa ≥ 5 min la chiude) e limiti (`screentime_limits`, migrazione 27)
  restano di questo dispositivo. Si tengono 400 giorni, pulizia una volta al giorno (`screentime_pruned_day` in
  `meta`), anche delle righe arrivate. Il tipo `screen_usage` va prima aggiunto su Supabase
  (`…_sync_tempo_schermo.sql`, `docs/GRUPPI.md` § 9.7).
- Dispositivi (`lib/devices.ts`): filtro "Tutti / Computer / Telefono" (`screentimeDeviceFilter`, per dispositivo,
  si vede e vale solo col sync acceso) per widget e pagina; con "Tutti" e tempo su tutti e due, segno del dispositivo
  accanto alle app e "PC … · tel. …" nelle righe. La stessa `app_key` su PC e telefono è una riga sola. Limiti, menu
  dell'icona e pause contano solo le righe di qui (`local`). "telefono aggiornato alle…" = l'ultimo secondo arrivato.
- Limiti: avviso all'80 % (facoltativo) e al 100 %, una volta al giorno per limite (`screentime_limit_notices` in
  `meta`). Pausa: promemoria ogni `screentimeBreakMinutes` di tempo continuo. Notifiche firmate da Pixy.
- **Blocco al limite** (solo Windows, `SCREENBLOCK_AVAILABLE`; mockup `docs/mockup/widget/tempo-blocco.html`): un
  limite con `block` (migrazione 35, interruttore nel dialog) a tempo finito fa coprire l'app da una schermata. A ogni
  salvataggio (~30 s) e quando cambiano i limiti `pushBlock` (`ScreenTimeContext.tsx`) manda al Rust le app da coprire
  (`blockTargets` in `lib/limits.ts`; per una categoria `limitApps` in `lib/summary.ts`: app viste ieri e oggi, scelte
  a mano e, per Browser, i browser noti); il Rust (`src-tauri/src/screen_block.rs`) guarda l'app davanti ogni secondo e
  mette sopra la finestra `blocco` (`?view=blocco` in `main.tsx` → `block/BlockScreen.tsx`, senza DB: tema e testi
  dal Rust; `main.tsx` toglie subito la splash di `index.html`, che lì nessun BootGate toglierebbe). "Chiudi" = `WM_CLOSE` come la X; "Altri 15 minuti" una volta al giorno per limite
  (`screentime_block_extensions` in `meta`, salvata dall'evento `screenblock:extended`; lo controlla anche il Rust);
  "Apri la dashboard" = evento `app:open-widget` → `NavContext`. Un'app di una categoria mai vista oggi viene presa al
  salvataggio dopo (≤ ~1 min). Nel widget l'avviso più urgente diventa "bloccata fino a mezzanotte" o "N min in più,
  poi si blocca" (Piccola: "bloccato"); nella pagina il lucchetto accanto ai limiti che bloccano.
- **Prima lo studio** (solo Windows; mockup `docs/mockup/widget/prima-lo-studio.html`): una regola sola, scheda sopra
  "Limiti di oggi" (`detail/StudyLockCard.tsx`) e dialog (`detail/StudyLockDialog.tsx`). Le app della classe svago
  (app viste qui negli ultimi 60 giorni con `localAppsSince`, più le righe di oggi e le scelte a mano), più "Blocca
  anche", meno "Non bloccare mai", restano coperte finché non si fa lo studio di oggi, oppure fino a
  `screentimeStudyLockUntil` ("" = solo studio). Obiettivi da UNA fonte (`screentimeStudyLockSource`): `subjects` =
  obiettivo del giorno delle materie (se nessuna ne ha, una riga "Studio" con l'obiettivo generale, qualsiasi materia);
  `planner` = sessioni `kind='study'` di oggi non ripetute e non di tutto il giorno (`loadPlannedStudyToday` in
  `core/calendar/planReadRepository.ts`, minuti di calendario → studio con `calendarToStudySeconds`). Lo Studio pubblica
  sul bus `studySubjects` (obiettivo, fatto, `lastEndAt`): la fase in corso conta (`liveSeconds` in
  `lib/studyLock.ts`) solo se è iniziata dopo l'ultima sessione registrata della materia, così non si conta due volte.
  Fatto tutto con lo studio REGISTRATO (non con la fase in corso, che si può annullare): si ricorda in `meta`
  (`screentime_study_lock_done`, letto prima di bloccare) e lo svago resta libero fino a mezzanotte. Dopo mezzanotte
  materie (`studySubjectsDayStart`) e piano di ieri non valgono: niente blocco finché lo Studio non rilegge. Col timer
  che corre un `setTimeout` avvisa il Rust nel secondo in cui l'obiettivo si chiude; l'orario passa al salvataggio
  dopo (≤ ~30 s). Il Pianificatore considera solo le materie attive. Prove: `scripts/screentime/studyLock.test.mts`. Niente
  proroga; i bersagli `study` vincono sui limiti della stessa app; senza il conteggio acceso non blocca. Schermata:
  materie al posto dell'anello, "Studia …" apre il timer con la materia pronta (`study:<id>` → intent `openTimer` in
  `NavContext`), "Chiudi …". Impostazioni `screentimeStudyLock*` per dispositivo, senza voce in `SETTING_DEFS`.
  Le sessioni che si ripetono nel Calendario non contano (la loro espansione sta nel Calendario).
- Focus/svago: classe per categoria (`lib/focus.ts`, `screentimeFocusClasses`; vuota = default), editor nella pagina
  (Settimana). Conteggio, soglie e filtro sono in `PER_DEVICE_SETTINGS`; classi, obiettivo di focus e
  `companionAppCategories` si sincronizzano (la vista somma i dispositivi, la categoria deve essere la stessa).
- **Widget** (`ScreenTimeWidget.tsx`, proposta A del mockup): ogni taglia dice una cosa sola e c'è un solo numero
  grande, il totale di oggi. Piccola: anello delle classi con dentro "oggi", il tempo grande ("5:12", `clockTime`) e sotto "ore" o
  "minuti" (con un limite vicino "al limite"/"bloccato" al posto di "oggi"); Larga: totale, una riga (ieri,
  o PC/telefono con "Tutti") e 3 app come barre (`AppBars`, il tempo solo sulla prima); Alta: anche la giornata a
  parole (`DayInWords`, al posto della legenda); Media: anello del focus e la giornata in 6 momenti di 4 ore
  (`DayMoments`). Le celle cambiano altezza con le righe della griglia (4-8), quindi la Piccola e la Larga si
  adattano con `@container`: nella Piccola l'anello prende tutta l'altezza e il testo dentro scala con lui (l'anello
  è un container, unità `cqw`; sotto i 112 px di anello sparisce "oggi"); la Larga non ha titolo, il totale sta al
  centro della metà sinistra (il segno del filtro va davanti alla riga sotto) e con la cella bassa le app sono 2
  (mai una riga tagliata). Alta e Media: `AppBars` con `fit` prende lo spazio che resta e mostra solo le app che ci
  stanno intere (misura con ResizeObserver e di nuovo coi caratteri caricati), quindi mai sopra l'avviso; il resto
  della card non si stringe; nell'Alta la giornata a parole e l'avviso al massimo 2 righe, sotto i 320 px via la
  frase, sotto i 250 via anche la barra delle classi. Limiti, pausa e permesso del telefono sono **un solo avviso**, il più urgente (`pickAlert` in
  `lib/widgetText.ts`: app bloccata → proroga in corso → limite all'80 % → pausa oltre `screentimeBreakMinutes` →
  permesso), e con l'avviso le app
  sono meno. L'anello ha una forma per tema (`card/rings.tsx`, `SCREENTIME_RINGS`), il resto cambia forma col CSS. Il dettaglio sta tutto nella pagina.
- Pagina (`ScreenTimeDetail.tsx` + `detail/`): `usePeriodData` legge il giorno o la settimana dal DB e per oggi usa le
  righe del provider; si rilegge a ogni `revision` (una categoria cambiata a mano si vede anche nei giorni passati;
  dopo un giro del sync con `screen_usage` il provider rilegge, `onSyncApplied`). Il
  giorno di oggi viene da `now` del contesto, non da `Date.now()` nel render (lint `purity`).
- Dove si conta (`canRecord`): Windows e macOS col registratore (`SCREENTIME_AVAILABLE`, con limiti, pause e menu
  dell'icona: `hasLimits`) e il telefono (`SCREENTIME_PHONE`). Su Linux widget e pagina mostrano solo le righe arrivate
  col sync (`SCREENTIME_VIEWABLE`), senza chiamare comandi; rileggono ogni minuto e al ritorno sull'app. Nel browser
  solo il messaggio.
- **Telefono** (`data/phoneUsage.ts`, `lib/androidEvents.ts`, `lib/androidApps.ts`): non c'è un registratore, l'app
  non gira in sottofondo. Con il permesso "Accesso ai dati di utilizzo" (`PACKAGE_USAGE_STATS`, lo accende l'utente
  nella pagina di Android; `needsAccess`/`grantAccess` nel contesto, ricontrollato a ogni ritorno sull'app) il
  provider legge la cronologia di Android (`UsageStatsManager.queryEvents`) all'avvio, al ritorno e ogni 30 s ad app
  aperta, da `screentime_android_cursor` in `meta` fino ad adesso. Un'app conta da quando va in primo piano a quando
  non lo è più, si spegne o blocca lo schermo, o arriva un'altra app; la Home non conta (`__home`), la dashboard è
  `__self`. **Il tratto ancora aperto (di solito la dashboard stessa) non si conta: il cursore resta al suo inizio**,
  così rileggere non conta due volte. Il cursore si salva dopo le righe. Alla prima lettura si chiedono 30 giorni
  (Android ne ha circa una settimana); se Android non ha più i giorni dal cursore in poi, il buco va in
  `screentime_android_gaps` e la Settimana lo dice (avviso e tratteggio sulle colonne, solo sul telefono).
  Pacchetti → righe: `KNOWN_PACKAGES` dà la chiave del PC (`com.discord` → `discord`) così su "Tutti" è una riga
  sola; gli altri tengono il pacchetto come chiave e il nome di Android, categoria da `ApplicationInfo.category`, poi
  dalle regole del PC sul nome. Niente limiti né promemoria (al loro posto Dispositivi e Sessioni = le volte che lo
  prendi in mano). `screentimeEnabled` vale anche qui (voce `screenUsage` delle impostazioni, testi `android`): il
  permesso fa da cancello, quindi senza permesso non si conta comunque.
- La X che nasconde la finestra (`closeToTray`, default sì) e "Avvia con il computer" stanno in Impostazioni ›
  Generale › Finestra e avvio (`features/settings/tabs/WindowSection.tsx`); il collegamento col Rust è
  `core/system/useAppWindowBridge.ts`.

## Calendario (`widgets/calendar/`)

Mockup: la cartella `calendario/` dei mockup locali. Il tipo si legge dalla **forma**, in tutti i temi: quadratino = evento,
cerchio = sessione di studio pianificata (vuoto in programma, pieno fatta), campanella = promemoria (un'ora sola; vuota
da fare, piena fatto), chip tratteggiato = nota collegata. Griglia fatta a mano (niente librerie di calendario).

```
calendar/
├─ index.ts                  WidgetDefinition (taglie 2×2, 1×1, 2×1; pagina; mini; provider)
├─ CalendarWidget.tsx        card per tema con useThemeVariant(CALENDAR_CARDS) (card/cards.ts; Vetro per ora
│                            usa la card di base)
├─ CalendarDetail.tsx/.css   pagina: Mese / Settimana / Giorno (l'ultima vista in meta), filtri, evento rapido,
│                            pannello; legge l'intento "calendar" (openView / new delle card, openPlan dello Studio)
├─ CalendarWatchProvider.tsx sempre montato: hooks/useCalendarWatch.ts manda i promemoria (solo con l'app aperta,
│                            recupero all'apertura con `calendar_reminders_checked_at` in meta), i momenti per il
│                            Companion (calendarSoon, plannedStudyMissed, plannedStudyDone, calendarReminder,
│                            deadlineNear della Clessidra: chiavi già dette in meta `calendar_deadline_cues_told`) e fa
│                            rileggere tutto quando il sync porta tipi `calendar_*`; hooks/usePlanReconcile.ts
│                            riallinea i piani di preparazione all'apertura e dopo un sync
├─ views/                    MonthView, TimeGrid (settimana e giorno: trascina per creare/spostare/allungare),
│                            DaySidebar, filters.ts
├─ panel/                    EventPanel (pannello laterale) + editor: ripetizione, promemoria, categoria (con
│                            l'interruttore "Mostra nella Clessidra"), colore,
│                            proprietà personalizzate, cose da fare, sessioni collegate
├─ components/               ItemChip, KindMark (le forme), QuickEventPopover, MonthPicker, NotePicker…
├─ plan/                     Pianificatore a ritroso: PlanPage (piano nuovo o da modificare con l'anteprima; piano in
│                            corso con l'andamento e la proposta se sei indietro), usePlanData (dati della pagina)
├─ card/ + mini/             card 1×1, 2×1, 2×2 e il mini dell'intestazione
├─ hooks/useCalendarData.ts  dati di un intervallo (occorrenze, note, materie, studio fatto)
├─ data/                     calendarRepository.ts (l'SQL degli elementi, tabelle delle migrazioni 32–33),
│                            planRepository.ts (l'SQL dei piani, migrazione 36: classe su un SqlDb, provata in
│                            round.test.mts), occurrenceOps.ts (serie: "solo questa / tutte"; fissa le sessioni
│                            del piano modificate a mano), calendarChanges.ts (ri-esporta
│                            core/calendar/calendarChanges.ts: la rilettura la ascolta anche la Clessidra)
└─ lib/                      logica PURA con orologio iniettato (prova scripts/calendar/calendar.test.mts):
                             dates, recurrence (regola + eccezioni, cambio d'ora), monthLayout, weekLayout,
                             studyProgress (pianificato contro fatto, ±30 min), reminders, cues, format, serialize,
                             planner (Pianificatore, prova scripts/calendar/planner.test.mts)
```

- Niente import di `study` o `notes`: materie e studio fatto da `core/study/studyReadRepository.ts` (colori da
  `core/study/subjectColors.ts`), titoli delle note da `core/notes/noteRefsRepository.ts`. Aprire una nota o il timer
  con la materia pronta (evidenziata, non parte da sola) passa dagli intenti di `core/nav/intents.ts`
  (`requestWidgetIntent` + `openWidgetDetail`). Lo Studio pubblica `studySubjectId` sul bus per lo stato "in corso".
- Serie: `repeat` (JSON) con `exdates`; "solo questa" = riga con `series_id` + `original_start`. Promemoria fatti:
  `done` (JSON degli inizi delle occorrenze). Nei JSON nessun id locale (proprietà per `uid`, istanti): il sync
  (migrazione 34) traduce solo le colonne di riferimento.
- Notifiche: tipo `calendarReminder`, firmate da Pixy, solo sul desktop (su Android per ora non si pianifica nulla).
  Pigmento Opaco: `malva`. Telefono: il dettaglio mostra solo la vista Giorno.

### Pianificatore a ritroso (`plan/`, `lib/planner.ts`, `core/calendar/`)

Dal pannello di un evento con una materia: "Pianifica la preparazione" (o "Apri il piano"). Mockup "Pianificatore" e
"Ritardo", per ora solo Notte, Opaco, Quaderno, Fosforo e Ipogeo (Vetro: versione di Notte coi suoi token
`--plan-*`, in `src/themes/`). Non cambia mai niente da solo: ogni modifica è un
pulsante.

- **Unità**: minuti di calendario. Quanto q = lavoro + pausa breve della materia (25+5 = 30), col cronometro 30;
  blocco = pomodori interi fino a 1 h 30, tra due blocchi la pausa lunga (cronometro: 15 min). Lo studio registrato
  conta ×q/lavoro (25 min di pomodoro = 30 di calendario).
- **Generazione** (`generatePlan`, pura e deterministica): giorni da domani al giorno prima dell'esame, solo quelli di
  studio; finestra `studyPlanDayStart/End` (impostazioni sincronizzate, a mezz'ore). Occupano: gli elementi con
  orario di ogni tipo (serie comprese) e le sessioni fissate; non occupano tutto il giorno, promemoria e le sessioni
  non fissate del piano stesso. Tetto del giorno = min(massimo scelto − fissate, spazio impacchettato); ultimo giorno
  col ripasso 1 h. Distribuzione a girotondo un quanto alla volta, poi primo spazio libero. Se non ci sta: "Mancano
  X h" e il pulsante resta spento, niente si stringe.
- **Ritardo** (`core/calendar/planStatus.ts`, puro, usato anche dallo Studio): obiettivo − fatto da `start_day` a
  ieri − in programma da oggi (fissate comprese), mostrato da 30 min, arrotondato al quanto. Si corregge da solo dopo
  una ridistribuzione o un obiettivo abbassato. "Lascia così" salva il ritardo in `meta`
  (`study_plan_dismissed:<id>`, per dispositivo): la proposta torna solo da 30 min in più. Ridistribuisci
  (`redistributePlan`) aggiunge sui giorni da domani saltando quelli con una fissata; Abbassa = obiettivo − ritardo
  all'ora in giù. Lo Studio mostra "Sei indietro" (`widgets/study/detail/PlanLateBox.tsx`, legge
  `core/calendar/planReadRepository.ts`) e apre la pagina con l'intento `openPlan`.
- **Fissate**: una sessione del piano modificata a mano (pannello, trascinamento, "solo questa") diventa
  `plan_pinned = 1` (lucchetto) ed esce dagli `slots`; la cancellazione a mano pure. Eliminare il piano toglie le
  sessioni future non fissate; passate e fissate restano come sessioni normali collegate all'esame. Eliminare
  l'esame elimina il suo piano.
- **Sync**: id globali deterministici (`plan:<uid dell'esame>`, sessioni `plan:<uid>:<giorno>#<n>`, vedi
  `docs/SYNC.md`) e riconciliazione con gli `slots` del piano dopo ogni sync.

## Clessidra delle scadenze (`widgets/hourglass/`)

Quanto manca alle scadenze del Calendario: la sabbia è il tempo, la barra sotto la preparazione (solo con un piano).
Mockup: tavola "Clessidra" di `docs/mockup/widget/mockup-clessidra-pianificatore-pixy.html` e
`docs/mockup/widget/clessidra-extra.html` (scelta della scadenza, ultime 24 ore in 1×2/2×2, stati vuoti, interruttore
nella categoria, telefono). Notte, Opaco, Quaderno, Fosforo e Ipogeo (i bozzoli di `components/Cocoon.tsx`, stesse
proprietà di `Hourglass`, passati alla card di Notte con `Glass`); per ora Vetro usa la card di Notte coi
suoi token `--hg-*` (in `src/themes/`). Pigmento Opaco: `senape`.

```
hourglass/
├─ index.ts                  WidgetDefinition (taglie 1×2, 2×2, 1×1, le stesse sul telefono; niente pagina)
├─ HourglassWidget.tsx       card per tema con useThemeVariant(HOURGLASS_CARDS) (card/cards.ts)
├─ card/                     HourglassCardNotte (dati + HourglassCardView, la vista coi dati già letti),
│                            HourglassCardFosforo (sabbia a puntini), hourglassCard.css (taglie e temi)
├─ components/Hourglass.tsx  la clessidra in SVG; il filo è un tratteggio animato in CSS (hourglass.css)
└─ hooks/useDeadlines.ts     letture ogni minuto, a ogni cambio del Calendario e dopo un sync
```

- **Quali eventi**: `kind = 'event'` di una categoria con `show_in_hourglass = 1` (interruttore a clessidra nel
  popover della categoria del Calendario; il nome della categoria non conta), mai serie né eccezioni. Istante: l'inizio,
  o le 23:59 dell'ultimo giorno per tutto il giorno. Sparisce quando l'evento finisce; tra inizio e fine "in corso".
  Logica pura in `core/calendar/deadlines.ts` (prova `scripts/calendar/deadlines.test.mts`), letture in
  `core/calendar/deadlineReadRepository.ts`.
- **Sabbia** = (scadenza − adesso) / (scadenza − partenza); partenza = mezzanotte di `start_day` del piano, senza piano
  la più recente tra creazione dell'evento e 30 giorni prima. Etichette: giorni di calendario da 24 ore in su ("12 g"),
  sotto "7 h 40" / "40 min" e "oggi/domani alle HH:MM".
- **Barra** (con un piano, da `loadPlanLateness`): fatte (fino a ieri) / obiettivo; "indietro" quando la parte fatta è
  sotto la parte di tempo passata fino a stamattina, arrotondata al quanto del piano.
- **Ultime 24 ore**: colore d'avviso (`--hg-warn-*`) e filo più svelto. Pixy (anche senza il widget in dashboard) fa
  la posa `react_deadline` (costume `hourglass`) con la frase `deadline_near`, una volta per scadenza: la manda
  `useCalendarWatch` del Calendario (evento `deadlineNear` del bus); si spegne con l'animazione "Scadenza vicina".
- **1×2**: la scadenza si sceglie dalla freccia in alto a destra (menu nel body col pigmento della cella);
  impostazione `hourglassEventId` per dispositivo (0 = automatica, la prossima; se l'evento non c'è più torna alla
  prossima). **Clic** su una scadenza: intento `calendar: openPlan` (la pagina del piano, o "Pianifica la
  preparazione"). Stati vuoti: nessuna categoria accesa (pulsante "Apri il Calendario") e nessuna scadenza.
- **Animazione**: il livello cambia una volta al minuto; il filo si ferma con la finestra nascosta (`data-paused`,
  `core/hooks/useDocumentVisible.ts`), con `data-animations="off"` e con `prefers-reduced-motion`.

## Carrello (`widgets/cart/`)

Quello che si vuole comprare in negozi diversi, diviso in carrelli con campi personalizzati. Mockup:
`docs/mockup/widget/carrello.html` (`#<tema>-<variante>-<vista>`). Tutti e 6 i temi. Pigmento Opaco: `senape`.
Prova: `scripts/cart/cart.test.mts`. Si sincronizza tra i propri dispositivi (`docs/SYNC.md`); il
ponte col browser resta dentro il computer.

```
cart/
├─ index.ts                  WidgetDefinition (taglie 2×2, 2×1, 1×1; pagina; mini; provider; "+" nella barra del telefono)
├─ CartProvider.tsx/useCart.ts  carrelli e prodotti in memoria; ogni scrittura va in fila, poi si rilegge tutto
├─ CartWidget.tsx, card/     CartCard (sceglie da CART_CARDS), CardsM e CardsS (una forma per tema; Ipogeo per ora usa
│                            quelle di Notte), CardParts (pezzi comuni, menu del titolo), CardEmpty, useCartCard (dati)
├─ CartDetail.tsx, detail/   pagina: ItemRow, ItemFields (modifica), CartEditor (nuovo/modifica carrello), AddForm
├─ components/               Dialog (foglio dal basso sul telefono), TextField (salva all'uscita), Photo/usePhoto
├─ data/                     cartRepository.ts (tutto l'SQL, su un SqlDb), photo.ts (riduzione della foto)
├─ bridge/                   ponte col browser: useCartBridge (nel provider), handleRequest, pannello delle impostazioni
└─ lib/                      PURO: money, totals, groups, fields, price, shop, image, bridge, types
```

- **Dati** (migrazione 40): `carts` (campi in JSON, ognuno con un uuid: rinominarlo non perde i valori), `cart_items`,
  `cart_photos` (a parte: gli elenchi leggono solo quando è stata salvata, la foto la carica `usePhoto` quando serve).
  `cart_items.request_id` è unico e serve all'estensione: **non deve entrare nel sync** (un vincolo violato al pull
  fermerebbe il giro).
- **Colori**: nel DB il nome (`tinta1`…`tinta4`), il colore vero è il token `--cart-tintaN` (in fondo a `src/themes/base.css`,
  ricavato dai token del tema). I negozi prendono i quattro colori in ordine di spesa. Oltre quattro parti, le card
  mostrano le tre più care e "Altri".
- **Un prodotto sta in un carrello o in "Senza carrello"** (`cart_id` NULL). Eliminare un carrello prima sposta i
  prodotti, poi lo cancella. I valori dei campi di un altro carrello restano in `field_values`, nascosti, e tornano se
  il prodotto torna lì. Togliere un campo compilato chiede conferma.
- **Totali**: prezzo × quantità dei soli da comprare, in centesimi. Un prezzo che manca resta fuori e si segnala. Le
  valute diverse dall'euro non si convertono (servirebbe la rete): compaiono a parte ("più 12,00 $").
- **Prezzi scritti a mano** (`parsePrice`): se il testo è ambiguo (`12,345`, intervalli, "al kg") il risultato è null e
  resta il prezzo di prima. Il confronto col prezzo di partenza riparte se cambia la valuta; una modifica nello stesso
  giorno è una correzione (`lib/price.ts`).
- **Elenco della pagina**: in "Tutti", per carrello e dentro per negozio; le card seguono il mockup (tutti = per
  carrello, uno solo = per negozio).
- **Trascinamento** (`detail/useCartDrag.ts`, con `core/hooks/usePointerDrag.ts`): una riga si lascia su una scheda o su
  un gruppo (`data-cart-drop`), poi per 7 s si può annullare. Puntatori e non drag-and-drop HTML, che la finestra usa
  per i file; col dito dopo una pressione lunga, e `touchmove` è ascoltato da subito (se no la pagina scorre).
- **Link**: solo `http`/`https` (`parseLink`), ricontrollati quando si leggono dal DB e prima dell'`<a href>`, perché
  `externalLinks.ts` ammette anche `mailto:`. L'app non scarica mai la pagina del negozio.
- **Foto**: JPEG, PNG o WebP riconosciuti dai primi byte (SVG no), ridisegnate a 480 px e al massimo 150 KB. Il file si
  sceglie con un `<input type="file">`: non serve nessun permesso `fs`. La stessa riga si aggiorna, per il sync.
- **Quale carrello mostra il widget**: `cartWidgetCartId` per dispositivo (0 = tutti), dal titolo della 2×2; vale per
  tutte le taglie. Un id che non c'è più vale come "tutti". Il mini mostra sempre tutto.
- **Ponte col browser** (`bridge/`, server in `src-tauri/src/cart_bridge/`, difese in `docs/SICUREZZA.md`): spento di
  default (`cartBridgeEnabled`, per dispositivo), solo Windows e macOS (`BRIDGE_AVAILABLE`). Il Rust manda
  `cart-bridge:request`, `parseBridgeRequest` ricontrolla, `handleBridgeRequest` esegue in fila con le altre scritture e
  risponde con `cart_bridge_reply`: "aggiunto" si dice solo a salvataggio fatto. Stesso `requestId` = un prodotto solo;
  carrello sparito → "Senza carrello"; foto non valida → prodotto senza foto. Lo stesso prodotto si riconosce con
  `linkKey` (codice di Amazon e AliExpress, altrimenti il link senza tracciamento). L'ultima porta riuscita sta in `meta`
  (`cart_bridge_port`).
- **Estensione** (`estensione/`, arriva con l'installer: "Come installare l'estensione" nel pannello, `estensione/LEGGIMI.md`): legge la pagina solo quando si preme l'icona e
  non salva niente senza conferma. Ordine delle fonti: lettore dedicato (`amazon.ts`, `aliexpress.ts`), JSON-LD, microdati,
  meta tag, titolo; la prima fonte che parla del prezzo decide, e se non è uno solo (varianti, intervalli, primo acquisto)
  il campo resta vuoto. `cleanLink` toglie tracciamento e affiliazioni. Foto: scaricamento normale, poi ritaglio della
  scheda se niente la copre, altrimenti senza. App chiusa: coda nel browser (40 al massimo) con lo stesso uuid, consegnata
  aprendo la finestra o all'avvio del browser. Le porte sono in tre posti (`mod.rs`, `ponte.ts`, `manifest.json`): la
  prova controlla che coincidano.
- Celle basse: le container query in fondo a `cartCard.css` tolgono prima righe e legenda, mai il totale.
- Quaderno: il corsivo sporge a destra, quindi chi ha `overflow: hidden` tiene un po' di `padding-right` (`.cart-el`).

## Guardiano della concentrazione (`widgets/study/guard/`, `timer/focusGuard.ts`)

Pixy guarda l'app in primo piano durante il **lavoro** del pomodoro (cronometro compreso) e reagisce alle
distrazioni. Mockup: tavola "Pixy guardiano" di `docs/mockup/widget/mockup-clessidra-pianificatore-pixy.html` e
`docs/mockup/widget/guardiano-extra.html` (tre scelte nella dashboard, resoconto, riga "Concentrazione" del report,
impostazioni, dialog delle app consentite, telefono). Per ora solo Notte, Opaco (pigmento salvia della pagina dello
Studio; impostazioni e dialog neutri), Quaderno (post-it, che resta chiaro anche di notte), Fosforo e Ipogeo; Vetro
prende i valori di partenza dei token `--guard-*` (in `src/themes/base.css`).

```
study/
├─ timer/focusGuard.ts    puro: livelli, isDistraction, FocusGuard (sguardo, notifica, sollievo, pezzi di
│                         distrazione), DistractionLog, formato di distraction_json, chip e app consentite,
│                         riassunto della settimana (prova scripts/study/focusGuard.test.mts)
├─ timer/guardApp.ts      app in primo piano → GuardApp (classifyApp + appDisplayName; un sito ha chiave web:<sito>)
├─ timer/TimerContext.tsx il giro ogni 5 s (lo stesso dello Stop automatico), il registro della fase, le tre scelte
└─ guard/                 GuardBar (tre scelte), FocusReportCard (resoconto in pausa), FocusWeek (riga del
                          report), GuardSettings (pannello nella card dello Studio), AllowedAppsDialog, guard.css
```

- **Acceso** solo con `studyGuardEnabled`, «Osserva l'app in primo piano» di Pixy (`companionWatchForegroundApp`) e i
  segnali di sistema (Windows, macOS). Sul telefono resta solo la riga che lo dice; i resoconti fatti sul PC arrivano
  col sync.
- **Distrazione** = app di una categoria accesa in "Distrazioni durante lo studio" (`studyDistractions`, sincronizzata,
  default giochi, social, video), non consentita (`studyAllowedApps` per tutte le materie, `subjects.allowed_apps` per
  una sola) e non una videochiamata se `studyGuardQuietInCalls`. La stessa regola vale per lo **Stop automatico**
  (prima aveva tre interruttori suoi, convertiti all'aggiornamento).
- **Livelli** (`studyGuardLevel`, per dispositivo): gentile = sguardo dopo 20 s e niente notifica; normale = 20 s e
  notifica dopo 2 min; severo = 10 s e 30 s. Lo sguardo è la posa `guard_glare`, la notifica la posa `guard_alarm` +
  il toast con tre pulsanti (`focusGuard` in `docs/NOTIFICHE.md`); tornando a studiare `react_relief`. Animazione da
  spegnere: "Guardiano" (`study_guard`).
- **Tre scelte** (toast su Windows, barra nella pagina dello Studio sempre, su macOS l'unico posto): "Torno a
  studiare", "Pausa breve" (parte subito la pausa breve del pomodoro, il lavoro fatto si salva; col cronometro mette
  in pausa), "Serve per studiare" (l'app diventa consentita per quella materia e i suoi pezzi si tolgono).
- **Cosa si salva**: in `study_sessions.distraction_seconds` e `distraction_json` (solo nome e chiave del programma,
  mai il titolo della finestra; offset in secondi di studio, quindi giusti anche con le pause). Le distrazioni non
  tolgono minuti allo Studio. Resoconto a fine pomodoro (solo se finito, nella pausa che segue) e riga
  "Concentrazione" nel report della settimana (sessioni con `distraction_json` non nullo). Si salva solo se il
  Guardiano ha guardato almeno l'80% della sessione (`GUARD_MIN_WATCHED_SHARE`: app riaperta a metà, Guardiano acceso
  a metà, PC sospeso), altrimenti la percentuale direbbe "concentrato" per il tempo non visto. Un buco di 3 minuti tra
  due controlli (PC sospeso) non è mai distrazione, nemmeno se la fase si chiude prima del giro dopo.
- Non guarda l'inattività: una finestra di gioco in primo piano col PC lasciato lì conta come distrazione finché lo
  Stop automatico non ferma il timer.
- **Impostazioni**: pannello proprio (`settingsPanel` della `WidgetDefinition`), le voci `custom` dello schema non
  disegnano il controllo standard.

## Pixy sul desktop (`widgets/companion/desk/`, `src-tauri/src/desk_pixy/`)

Pixy esce dalla finestra e sta sopra le altre app: saltella sulla barra delle app, sta fermo in un angolo o, in
"Esplora", gira per lo schermo arrampicandosi sulle finestre. Solo
Windows e macOS; su Linux e sul telefono l'opzione non c'è (sul telefono la pagina di Pixy lo dice). Mockup: tavole
"Pixy sul desktop" e "impostazioni e menu" di `docs/mockup/widget/mockup-clessidra-pianificatore-pixy.html` e
`docs/mockup/widget/pixy-desktop-extra.html` (pulsante nella card 2×2 e nella pagina, card "è uscito"; le scelte
stanno nella scheda "Sul desktop" della pagina) e `docs/mockup/widget/pixy-desktop-vivo.html` (seconda versione,
approvata: **solo il quadratino**, niente braccia né gambe, e come si muove). Tutti e 6 i temi: Notte, Opaco
(pigmento blu polvere di Pixy), Quaderno (post-it), Fosforo, Vetro (vetro lucido col riflesso, `--desk-sheen`). Token `--desk-*` in
`src/themes/`.

```
companion/desk/
├─ deskApi.ts             comandi ed eventi tra le due finestre, tipi, posizione salvata, filtro dei fumetti
│                         (prova scripts/companion/desk.test.mts)
├─ useDeskPixyBridge.ts   nella principale (dentro CompanionProvider): scelte al Rust, stato alla finestra "pixy",
│                         colpetti e doppi clic al cervello (eventi deskPoke/deskHop dell'activityBus)
├─ DeskPixyWindow.tsx     la finestra "pixy" (pixy.html → src/pixy-main.tsx): quadratino con la posa, filo, fumetto
│                         (sopra o sotto), corde, occhi verso il cursore, saltello del colpetto
├─ DeskCardParts.tsx      pulsantino della card 2×2, riquadro "è uscito", pulsante e scheda "Sul desktop" della pagina
├─ DeskOptions.tsx        le scelte, con le righe delle altre impostazioni (settingsFields.css: menu e interruttori),
│                         in pagina e nelle impostazioni
└─ DeskPixySettings.tsx   pannello nelle impostazioni di Pixy (settingsPanel): acceso + DeskOptions
```

- **Due finestre, un cervello.** Il cervello resta nella principale (CompanionProvider, attivo anche senza card in
  dashboard quando `deskPixyEnabled`). La finestra `pixy` è un ingresso a parte e leggero (`pixy.html`, circa 300 KB
  di JS, niente DB, sync, dashboard né splash): riceve lo snapshot e le impostazioni di disegno (`deskpixy:state`) e
  anima la faccia con un `FaceAnimator` suo (gli istanti del cervello sono `Date.now()`, uguali nelle due finestre).
  Quando è pronta chiama `deskpixy_ready` e la principale le rimanda lo stato.
- **Il Rust muove la finestra** (thread `deskpixy`, `desk_pixy/mod.rs`): posizione, movimento (`motion.rs`, sotto),
  trascinamento (segue il cursore: la finestra non prende mai il focus, quindi il
  trascinamento di sistema non partirebbe; su Windows finisce anche col tasto rilasciato fuori, `GetAsyncKeyState`),
  clic che passano (`set_ignore_cursor_events` tranne sul corpo), e il nascondersi con un'app a
  schermo intero **sul monitor di Pixy** (finestra in primo piano che lo copre tutto e non è solo ingrandita: con la
  barra a scomparsa anche una finestra ingrandita copre il monitor) o con la dashboard aperta. Un clic senza spostamento
  non sposta Pixy (a metà salita o appeso alla corda resta com'era). Manda alla pagina dove disegnare (`deskpixy:layout`,
  pixel CSS, col fumetto sotto, il punto da cui parte la corda `rope` e la corda appena lanciata `toss`), la posa
  (`deskpixy:motion`) e dove guardare (`deskpixy:pointer`, -1..1 come nella card, solo col cursore entro 420 px, a
  passi di 0,05). La finestra è larga 3,4 lati (margine per la capriola, il lancio e lo schiacciarsi) e alta corpo +
  fumetto + un margine (più un lato mentre gira sullo spigolo, `reach_below`). **Appeso alla corda** è larga quanto
  serve per la corda lanciata (`SWING_REACH`, 150 px per parte), parte dal punto della corda (col posto del fumetto
  sopra, se va sopra) ed è alta quanto la corda più lunga di quella discesa (`Rope.room`): non cambia mentre la corda
  si allunga. "In un angolo" non sale oltre il posto del fumetto. Prove: `cargo test --lib desk_pixy`.
- **Come si muove** (`motion.rs`, puro, mockup `pixy-desktop-vivo.html` e `pixy-desktop-corde.html`). Pose (`data-pose` in `desk.css`): `rest`,
  `look` (si piega verso il mouse vicino, a meno di 140 px), `hop` (cammina, sulla barra e in Esplora: saltelli
  continui a 36 px/s; **niente rotolata**, tolta dall'utente),
  `climb` (sale il fianco come un bruco: si allunga, poi è il 35% del lato più su, un gradino ogni 0,6 s; lo
  spostamento si fa **alla fine** del gradino, `pending`, così l'animazione finisce dove va il corpo), `peek` (inclinato sul bordo),
  `over` (si cala: va fino all'**angolo vero** della finestra, si sporge e gira sullo spigolo; alla fine il corpo è
  di lato, un lato più giù, con `pending` come i gradini: niente teletrasporto), `thread` (appeso di lato alla corda
  attaccata all'angolo; lunghezza **a caso** da 20 px a poco sopra il primo bordo sotto, `drop_floor`; nel 35% dei
  casi 1-3 volte lo **yo-yo**: risale al 35-70% e riscende svelto), `back` (risale sul bordo: il corpo torna subito
  sul bordo e l'animazione parte da dov'era), `hang` (a testa in giù sotto un **soffitto**: il bordo alto dello
  schermo, salendo un lato, o il fondo di una finestra, calandosi col filo lungo il fianco fino in fondo e poi `catch`,
  mezzo giro che finisce capovolto sotto; corda a caso 45-110 px, dondola, poi 1-4 volte **lancia una corda** più
  avanti e ci passa con un'andata del pendolo, `Swing`: distanza = 2 × corda × sin(25-40°), continua; il pendolo lo
  calcola il Rust e la pagina inclina il corpo come la corda, `--dk-tilt`; alla fine cade, scende col filo fino a poco
  sopra quello che c'è sotto o si lancia su un bordo), `jump` (capriola verso un bordo entro 600 px e 350 px più su,
  per afferrare un fianco che comincia fino a 300 px più su, **tuffo** dalla fine del bordo di una finestra fino al
  primo bordo sotto un punto 20-260 px più in là, o lancio da appeso e da metà lato dello schermo), `shake`, `thrown` (gira), `fall` (allungato),
  `land` (schiacciato), `dizzy` (atterrato oltre 1500 px/s: ondeggia e il cervello mette le stelline), `dragged`. Ogni
  gradino o salto incrementa `step`: `data-step` alternato fa ripartire l'animazione. Animazioni spente o movimento ridotto: le pose restano ferme
  (capovolto, inclinato), il corpo si sposta a scatti. Ogni tanto va incontro al mouse se è alla sua altezza.
- **Esplora** (`world.rs`, puro): dall'elenco delle finestre (`windows_list.rs`, ogni 250 ms) e dall'area di lavoro
  del monitor ricava i **bordi** su cui stare (il fondo, il bordo alto di ogni finestra con posto sopra, meno i pezzi
  coperti da finestre davanti, almeno un lato di lunghezza) e i **fianchi** su cui salire (i due lati di ogni
  finestra dalla cima fino alla prima finestra davanti, e i bordi dello schermo, che portano al soffitto). Su Windows
  `EnumWindows` in ordine z, visibili, non ridotte, non nascoste da DWM (`DWMWA_CLOAKED`), non tool window, non di
  questa app, almeno 200×100, rettangolo da `DWMWA_EXTENDED_FRAME_BOUNDS`; solo rettangoli, mai titoli. Su macOS per
  ora nessuna finestra (restano fondo e bordi dello schermo). I bordi sanno se i loro estremi sono gli **angoli veri**
  della finestra (`corner0`/`corner1`: non il punto dove comincia una finestra davanti, e con posto accanto dentro lo
  schermo): la corda parte solo da lì. I **soffitti** (`Ceiling`) sono il bordo alto dello schermo (sempre il primo) e
  il fondo delle finestre con almeno due lati di posto sotto, meno i pezzi coperti. Mentre sta su una finestra (o ci
  sale, o è appeso alla sua corda o sotto di lei) ne rilegge il rettangolo **ogni 16 ms**: se si sposta piano Pixy viaggia con lei; con almeno 3 inversioni di
  direzione in 1 s e un'ampiezza oltre 30 px **molla la presa** e cade con la spinta della finestra; cade anche se la
  finestra si chiude, si riduce, sparisce o gliene finisce davanti un'altra (controllo a ogni elenco nuovo). Lasciato
  andare in corsa (velocità degli ultimi 100 ms oltre 450 px/s) **vola**: gravità, rimbalzi sui bordi dello schermo,
  atterra sul primo bordo sotto. "Sulla barra" usa lo stesso movimento senza finestre (cade e si lancia anche lì).
  Al cervello arrivano `deskpixy:event` → evento `deskTumble` dell'activityBus (`thrown` contento, `fell` e `shaken`
  spaventato, `dizzy` confuso con le stelline; frasi `desk_thrown`, `desk_fell`, `desk_dizzy`, `desk_shaken`). Dopo un
  trascinamento o un lancio, quando è di nuovo fermo, si salva la posizione (non a ogni salto da solo).
- **Clic sul corpo** = colpetto, subito (niente attesa del doppio clic): saltello di spavento nella finestra e
  reazione del cervello (evento `deskPoke`: spavento al primo, ride se continui, seccato oltre 5 in 10 s, frasi
  `desk_poke*` delle personalità). **Doppio clic** = saltello contento (`deskHop`; il primo clic ha già dato il
  colpetto; conta anche lui tra i colpetti). Una pressione oltre 600 ms senza muoversi non è un colpetto. "Nascosto
  fino alle…" si ricontrolla ogni 30 s (dopo una sospensione i timer del WebView arrivano in ritardo). **Tieni premuto** = trascina (se "Posso trascinarlo"). Lasciato, cade (o vola, se lanciato) sulla barra e in Esplora, o
  resta dove l'hai messo ("In un angolo"); la posizione si salva come monitor + frazioni dell'area di lavoro
  (`deskPixyPosition`). Il clic destro non fa niente.
- **Scheda "Sul desktop"** della pagina di Pixy (solo Windows e macOS; altrove la riga che lo dice): Vai sul desktop /
  Richiamalo qui, Nascondi per un'ora / Mostralo di nuovo, e le scelte di `DeskOptions`, che valgono subito anche con
  Pixy fuori (la principale rimanda la `Config` al Rust). La finestra `pixy` non cambia nessuna scelta: le sue azioni
  sono un elenco chiuso (`Action` in `desk_pixy/mod.rs`: `poke`, `doubleClick`).
- **Le azioni una per una** (scheda "Sul desktop", gruppi Come si muove / Con il mouse / Con te / Quando si
  nasconde): oltre a Cammina e Trascina, `deskPixyClimb`, `Jump`, `Thread`, `Hang`, `Peek` (si vedono solo con
  "Esplora"), `Approach`, `Look` (occhi verso il cursore e fermarsi a guardarlo), `Throw`, `Shake` (solo Esplora),
  `Poke`, `DoubleClick`; tutte accese di default. Arrivano al Rust come `moves` della `Config` (`Moves` in
  `motion.rs`; senza `moves` = tutte accese): un'azione spenta non viene più scelta e quella scelta ma non ancora iniziata si lascia perdere (`allowed`); a metà
  salita o appeso sotto un soffitto, spenta la salita (o "Si appende e dondola") o passato alla barra, molla e cade;
  corda e salto già iniziati finiscono. "Salta" vale anche per tuffi e lanci; "Si appende e dondola" per il soffitto
  dello schermo e per sotto le finestre. Senza appendersi non sale i bordi dello schermo (porterebbero solo in cima) e
  non va sotto le finestre; senza "Mi guarda" il Rust non manda
  `deskpixy:pointer`; senza lancio, lasciato in corsa cade dritto; senza scossa segue la finestra senza mollare.
  Colpetti e doppio clic li filtra la finestra `pixy` (`poke`/`doubleClick` in `DeskState`): senza doppio clic ogni
  clic è un colpetto.
- **Ipogeo**: niente guscio né schermo, il corpo è la falena, col contorno `--desk-body-rim` che la stacca dagli sfondi scuri
  e chiari. `stance.ts` dice a `PixyFace` come tenere il corpo in ogni posa (`stance`: ali aperte che battono nei salti e nelle
  cadute, strette quando è appesa; antenne giù quando atterra): una posa nuova del Rust che non è in piedi va aggiunta lì.
  Il movimento resta quello di tutti, cambiano solo alcune `@keyframes` (`dk-moth-*`, `dk-glide-*`: niente capriola). Le ali
  aperte escono dal riquadro del corpo: `.dk-face` è più largo e i clic restano sul corpo.
- **Lo schermo** riempie il guscio: la cornice è sottile quanto il bordo (`padding` di `.dk-shell` = 1,5 px × `--dk-k`,
  richiesta dell'utente) e gli angoli dello schermo sono concentrici a quelli del guscio.
- **La faccia** nel quadratino ha 4 punti di margine (`FACE_MARGIN` in `DeskPixyWindow.tsx`: cuffie, cappelli e
  simboli che salgono escono dalla faccia di 3-4 punti) e in Fosforo e Vetro i punti scendono sotto i 3 px
  (`minPointSize={1}`), se no nel Piccolo la faccia è più larga dello schermo e gli occhi si tagliano.
- **Fumetti**: "Importanti" = priorità ≥ 1 del cervello (tutti tranne le chiacchiere spontanee). Mentre Pixy è fuori i fumetti
  compaiono solo sul desktop, mai nella card (`useCompanionCard` in `card/CompanionCards.tsx`, uguale in tutti i temi).
- **Si nasconde**: "Nascondi per un'ora" (`deskPixyHiddenUntil`), videochiamata = app di categoria "call" in primo
  piano (serve «Osserva l'app in primo piano»; la condivisione dello schermo in sé non si vede), schermo intero,
  dashboard aperta (spento di default).
- **Impostazioni** `deskPixy*`: tutte **per dispositivo** (`PER_DEVICE_SETTINGS`, mai sincronizzate: dipendono dagli
  schermi di questo computer), `custom` (si cambiano da DeskOptions, nella scheda "Sul desktop" e in DeskPixySettings). Nessuna tabella.
- **Sicurezza**: capability `pixy.json`, vedi `docs/SICUREZZA.md`.
- Da fare: "Sulla finestra attiva" (nel mockup) è una fase a parte; macOS mai provato dal vivo (e senza finestre
  in Esplora: `CGWindowListCopyWindowInfo` darebbe i rettangoli senza permessi, da provare su un Mac).

## File Transfer (`widgets/filetransfer/`)

Riceve file dall'iPad via Wi-Fi: il PC avvia un piccolo server HTTP, l'iPad apre l'indirizzo
(o scansiona il QR) e carica i file.

```
iPad ──HTTP──▶ server C (Winsock / POSIX) ──▶ cartella "received"
                    ▲
                    │ chiamate dirette (FFI)
              src-tauri/src/file_transfer.rs   (comandi ft_*)
                    ▲
                    │ invoke()
              widgets/filetransfer/            (widget + pagina di dettaglio)
```

### Dove sta cosa

```
src-tauri/
├─ build.rs                       compila i .c con la crate `cc` (Windows, macOS, Linux) e imposta cfg(ft_native)
├─ filetransfer/
│   ├─ c/                         network.c, http.c, httpserver.c (+ .h): il server;
│   │                             platform.h = unico punto con #ifdef _WIN32 (socket, thread, mkdir)
│   └─ public/                    pagina web per l'iPad (build di FileTransfer/web)
└─ src/file_transfer.rs           comandi Tauri: ft_start_server, ft_stop_server, ft_status,
                                  ft_list_files, ft_read_preview, ft_open_folder
src/widgets/filetransfer/
├─ index.ts                       WidgetDefinition (taglie 2×1, 1×1, 2×2; provider; dettaglio)
├─ FileTransferContext.tsx        stato condiviso: server, indirizzo, file (polling 2 s se acceso)
├─ FileTransferWidget.tsx/.css    widget in dashboard
├─ FileTransferDetail.tsx/.css    pagina: server + QR, file ricevuti, anteprima
├─ data/fileTransferApi.ts        UNICO punto con invoke()
└─ lib/format.ts
```

### Dati

I file ricevuti stanno nella cartella dati dell'app, sotto `file-transfer/received`
(il pulsante "Apri cartella" nella pagina la apre in Esplora file o nel Finder).

### Aggiornare la pagina web dell'iPad

La pagina servita all'iPad (`src-tauri/filetransfer/public/`) è un build copiato da un progetto esterno: **non
modificarla a mano**.

Dopo aver modificato `FileTransfer/web/src`, compila con `sync-web.bat` del progetto originale e
copia il contenuto di `FileTransfer/server/public/` in `src-tauri/filetransfer/public/`.

### Telefono Android: invia invece di ricevere

Su Android il server non c'è e il widget **invia** al PC (`src-tauri/src/file_send.rs`, `ft_check_target`/`ft_send_file`;
frontend `FileSendContext.tsx`/`FileSendDetail.tsx`, ruolo scelto in `data/fileSendApi.ts`): stessa richiesta della
pagina dell'iPad, senza `Origin`. Indirizzo scritto a mano e ricordato.

### Sicurezza

Il server è esposto sulla rete locale senza autenticazione: le difese (in `http.c` e in `file_send.rs`) sono elencate
in `docs/SICUREZZA.md` e **non vanno tolte**.

### Limiti

- Il server C funziona su Windows (Winsock), macOS e Linux (socket POSIX + pthread). Sugli altri sistemi
  l'app si compila e il widget mostra un errore se si prova ad avviarlo.
- La porta è 5000; se è occupata il server prova fino alla 5009 e mostra quella reale. Su macOS la 5000
  è quasi sempre di AirPlay Receiver (Impostazioni › Generali › AirDrop e Handoff).
- Su macOS stop e disconnessioni: `shutdown()` prima di `close()` per sbloccare `accept()`, e
  `SO_NOSIGPIPE` perché un iPad che chiude a metà non uccida l'app.
- Se Windows chiede il permesso del firewall al primo avvio del server, va concesso alle reti private
  (su macOS: "Consenti" alle connessioni in entrata; con la firma ad-hoc può richiederlo a ogni aggiornamento):
  senza, l'iPad non riesce a collegarsi.
