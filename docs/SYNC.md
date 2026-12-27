# Sync tra dispositivi

I file senza cartella stanno in `src/core/sync/`. Server e flusso completo: `docs/GRUPPI.md` § 5 ("Sync dei miei
dati"); ricetta per una tabella nuova: `docs/ARCHITETTURA.md`.

Prove: `scripts/sync/records.test.mts`, `schema.test.mts` (SQLite vero con `node:sqlite`, tutte le migrazioni da
zero), `round.test.mts` (due dispositivi su SQLite vero e un server finto), `files.test.mts` per `filePlan.ts`.

## Righe

- Le tabelle sincronizzate (`SYNC_TABLES` in `tables.ts`: Studio, Note, Raccolte, Tempo allo schermo, Calendario, piani di preparazione,
  Carrello, impostazioni) hanno trigger SQLite (migrazione 23; Tempo allo schermo 31, Calendario 34, piani 36, flag della Clessidra sulle
  categorie 37, distrazioni e app consentite 38, Carrello 41) che danno a ogni riga un id globale (`sync_map`) e segnano le righe cambiate (`sync_outbox`); tacciono
  con `sync_state.applying = 1`.
- Una colonna nuova in una di quelle tabelle va aggiunta ai trigger (migrazione nuova con DROP/CREATE TRIGGER) e in
  `tables.ts`, altrimenti non viaggia (`schema.test.mts` lo segnala). Nei trigger niente `OR IGNORE`/`OR REPLACE`: con
  un UPSERT esterno SQLite non li rispetta.
- Gli id locali dentro i contenuti (`data-view`, `data-ref-row`, campi delle righe e delle viste) li traduce
  `engine/records.ts`: un riferimento nuovo a un id va aggiunto lì.
- Impostazioni del singolo dispositivo: `PER_DEVICE_SETTINGS` in `core/settings/schema.ts` (es. `hourglassEventId`, la
  scadenza della 1×2 della Clessidra: è un id locale, diverso su ogni dispositivo; tutte le `deskPixy*` di Pixy sul
  desktop: dipendono dagli schermi del computer).
- `calendar_categories.show_in_hourglass` (migrazione 37) viaggia con la categoria; da una versione vecchia arriva
  senza e prende il default 0 (`defaults` in `tables.ts`). Supabase non cambia: il tipo `calendar_category` c'era già.
  Rischio che resta: una versione vecchia dell'app che modifica la categoria (nome, colore) la rimanda senza il flag
  e, vincendo l'ultima modifica, lo spegne su tutti i dispositivi; si riaccende a mano.
  Restano del dispositivo, in `meta`, le scadenze già dette da Pixy (`calendar_deadline_cues_told`).
- Guardiano (migrazione 38): `study_sessions.distraction_seconds`/`distraction_json` e `subjects.allowed_apps`
  viaggiano con la riga (trigger rifatti); da una versione vecchia arrivano coi default 0, NULL e `''`. Supabase non
  cambia. Impostazioni: `studyDistractions` e `studyAllowedApps` sincronizzate, `studyGuardEnabled`, `studyGuardLevel`
  e `studyGuardQuietInCalls` per dispositivo. Niente va ai Gruppi (`social/` non legge queste colonne).
  Stesso rischio della 37: una versione vecchia che modifica la materia la rimanda senza `allowed_apps` e la svuota.
  `allowed_apps` (e `studyAllowedApps`) è un elenco intero: due dispositivi offline che consentono app diverse alla
  stessa materia tengono solo l'ultima modifica.
- Il giro (`engine/round.ts`, puro: pull per `seq`, poi push del registro) lo fa partire `SyncProvider`
  (`SyncContext.tsx`, solo con l'account pronto e `syncEnabled`); l'SQL sta tutto in `syncRepository.ts` e la rete in
  `core/cloud/syncApi.ts` (server: `supabase/migrations/…_sync.sql`, righe leggibili solo dal proprio utente).
- Le scritture del sync tengono i trigger accesi e tolgono subito la loro voce dal registro (il flag `applying` serve
  solo a "Usa i dati del cloud").
- Chi tiene in memoria righe sincronizzate le rilegge con `onSyncApplied` (`syncEvents.ts`, come fanno impostazioni e
  timer dello Studio; le Note passano da `widgets/notes/sync/NotesSyncProvider.tsx`, che toglie le cartelle su disco
  delle note cancellate, ricalcola gli indici dei segni e delle frasi collegabili (`note_bookmarks`, `note_anchors`:
  locali, non viaggiano) e la copia su disco e poi avvisa pagina, card e mini con `lib/remoteChanges.ts`).
- I tipi accesi sono `SYNC_KINDS` in `syncSetup.ts`: uno nuovo entra nel registro da solo al primo giro.
- Un tipo nuovo va prima aggiunto al check `sync_records_kind` su Supabase: `sync_push` scrive un blocco intero in una
  volta, e un tipo sconosciuto fa rifiutare tutto il blocco, quindi il sync di ogni cosa si ferma finché la
  migrazione non è applicata. Per dati piccoli si può usare un'impostazione (come `studyLevelReached` dello Studio).
- Tabelle con `origin: true` (`study_sessions`, `screen_usage`): `origin_device` NULL = riga fatta qui; al push diventa
  l'id di questo dispositivo, al pull torna NULL se è il mio. I totali dei Gruppi contano solo le sessioni con
  `origin_device` NULL; limiti e menu dell'icona di Tempo allo schermo solo le righe di qui.
- `screen_usage` ha un indice unico sulle righe di qui (giorno, ora, app): una riga mia che torna dal cloud senza id
  locale (DB rifatto) prende sempre il posto di quella uguale (`ADOPT_OWN` in `engine/round.ts`), anche senza `adopt`.
- **Id globali deterministici** (piani di preparazione del Calendario, migrazione 36): `findBy`/`adopt` valgono solo al
  primo giro con "Unisci" o per `ADOPT_OWN`; nei giri normali un uid sconosciuto si inserisce sempre. Per non avere
  doppioni quando due dispositivi offline creano lo stesso piano, `planRepository.ts` riscrive l'uid casuale del
  trigger con `SyncRepository.claimUid`: piano `plan:<uid dell'esame>`, sessione `plan:<uid dell'esame>:<slot>`
  (slot `YYYY-MM-DD#n`). `claimUid` toglie prima le mappe rimaste di righe cancellate (slot tolto e ricreato prima del
  push: parte l'upsert, la cancellazione vecchia resta senza uid) e rifiuta un uid di una riga ancora viva.
- **Riconciliazione dei piani**: `study_plans.slots` (JSON) dice quali sessioni future non fissate deve avere il
  piano (l'ultima generazione vince). Dopo ogni sync che porta `study_plan` o `calendar_event`
  (`hooks/usePlanReconcile.ts`, anche all'apertura) `reconcile` toglie quelle in più e i doppioni, riallinea gli orari
  e ricrea quelle che mancano (con l'id deterministico, quindi senza doppioni). Se una sessione non fissata è più
  recente del piano, la versione nuova del piano non è ancora arrivata: il piano si salta (riprova al giro dopo).
  Le righe toccate dalla riconciliazione prendono l'`updated_at` del piano, così non sembrano più nuove di lui.
- **La fissata vince** (`STICKY` in `engine/round.ts`): `plan_pinned` non torna mai a 0, quindi tra una versione
  fissata e una no vince la fissata, a qualunque ora. Caso: un dispositivo sposta a mano una sessione mentre l'altro,
  offline, ridistribuisce e la sposta. Chi ha la fissata ignora l'altra e la rimette nel registro più nuova
  (`SyncRepository.requeue`), così il cloud e l'altro dispositivo si allineano al giro dopo; chi ha la non fissata
  prende quella arrivata anche se ha una modifica sua più recente. Le cancellazioni restano "vince la più recente".
  Prova: `round.test.mts` ("la sessione fissata … vince"). Per un'altra colonna così basta aggiungerla a `STICKY`.
  Rischi che restano: (1) una versione vecchia dell'app che modifica una sessione del piano la stacca (le colonne nuove
  arrivano coi default); (2) dopo un "Unisci" possono esserci due piani per lo stesso esame (nessun indice unico: un
  vincolo violato al pull fermerebbe il giro): vale il più recente; (3) una sessione fissata su un dispositivo e
  cancellata sull'altro (che non lo sapeva) segue la più recente delle due.
- Riferimento in avanti: `calendar_event.plan_id → study_plan` (il piano viene dopo gli eventi perché punta
  all'esame). È facoltativo: lo regge l'attesa dei riferimenti mancanti (`records.test.mts` lo ammette solo così).
- Colonne del piano: tutte sincronizzate. `study_plans` (exam_id, subject_id, target_minutes, study_days,
  daily_max_minutes, light_last_day, start_day, slots) e su `calendar_events` `plan_id`, `plan_pinned`, `plan_slot`:
  la generazione deve dare lo stesso piano su ogni dispositivo. Per dispositivo solo il "Lascia così" (`meta`).
  Supabase: `…_sync_piani.sql` aggiunge `study_plan` al check (va applicata prima di installare).
- **Carrello** (migrazione 41): `cart`, `cart_item`, `cart_photo`. Nei JSON nessun id locale (i campi hanno un uuid).
  - `cart_items.request_id` **non viaggia** (indice unico, serve al ponte di quel computer): non aggiungerlo alle colonne.
    Restano del dispositivo anche `cartWidgetCartId`, `cartBridgeEnabled`, `cart_bridge_port` (`meta`) e l'impronta del
    token (archivio sicuro).
  - Carrello eliminato altrove: il prodotto resta, in "Senza carrello" (`cart_id` facoltativo). Prodotto eliminato altrove:
    `CartProvider` toglie le foto rimaste (`pruneOrphanPhotos`).
  - La foto è una riga a parte, così cambiare un prezzo non la rimanda; cambiarla modifica la stessa riga.
  - Con "Unisci" due carrelli sono lo stesso solo se hanno anche lo stesso istante di creazione: due "Regali" fatti a
    mano hanno campi con id diversi e unirli nasconderebbe i valori.
  - Vince l'ultima modifica **per riga intera**: prezzo cambiato su un dispositivo e nota sull'altro, entrambi offline,
    tengono solo la più recente. Accettato, come per il resto del sync.
  - Supabase: `…_sync_carrello.sql` aggiunge i tre tipi al check, **da applicare prima di avviare l'app nuova** (anche
    `npm run tauri dev`, se il sync è acceso).
- Peso di un invio: `SYNC_BATCH_MAX_BYTES` (4 MB, `core/cloud/syncApi.ts`) oltre a `SYNC_BATCH`; `round.ts` divide in più
  blocchi. Un elemento più pesante passa da solo (il server ne ammette 2 MB).
- Tabelle `lazy: true` (`screen_usage`, che cambia ogni 30 s): le loro modifiche non fanno partire un giro
  (`SYNC_EAGER_TABLES`, letto dal controllo del registro in `SyncContext.tsx`); viaggiano col giro successivo (al
  massimo ogni 5 minuti).

## File

Allegati, immagini e PDF delle pagine, campi File delle raccolte non sono righe: li muove
`widgets/notes/sync/fileSync.ts` dopo ogni giro (registrato con `registerSyncTask` di `syncTasks.ts`) nel bucket
privato `sync-files` (`<user_id>/<note|collection>/<uid>/<nome in base64url>`, rete solo in
`core/cloud/syncFilesApi.ts`). Cosa caricare, scaricare o togliere lo decide `filePlan.ts` (puro) dalle righe che li
citano e da `sync_files` (migrazione 24: i file già sia qui sia nel cloud). Un riferimento nuovo a un file va in
`listFileReferences` di `notesRepository.ts`. Lo Storage non si svuota da SQL: `deleteAccount` cancella prima i file.
Una nota ricevuta da un amico arriva con i suoi file dal bucket `friend-files` (`docs/GRUPPI.md` § Amici): una volta
salvata in "Ricevute" i file sono nella sua cartella e da lì li porta questo sync, come quelli di ogni altra nota. Lo
spazio del piano gratuito (circa 1 GB di file) è uno solo per i due bucket.
