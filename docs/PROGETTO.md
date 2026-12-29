# Progetto: comandi, verifica, convenzioni

Dashboard personale **local-first** per desktop e Android: Tauri v2 + React 19 + Vite + TypeScript + Tailwind v4,
dati in SQLite locale (`@tauri-apps/plugin-sql`, file `dashboard.db`). Codice, commenti e UI sono in **italiano**.
Il `README.md` è per chi scarica l'app (installazione, dati, privacy), non per chi sviluppa: le note per lo sviluppo
stanno nel `CLAUDE.md` (regole e indice) e in queste guide. `docs/mockup/` e `docs/STORIA.md` sono solo locali
(`.gitignore`), come `CLAUDE.local.md`.

## Comandi

```bash
npm install
npm run tauri dev      # sviluppo (finestra Tauri, compila anche Rust e C)
npm run tauri build    # installer
npm run build          # tsc -b + vite build: è il controllo dei tipi
npm run estensione     # estensione del Carrello in estensione/dist/ (istruzioni: estensione/LEGGIMI.md)
npm run lint           # oxlint (plugin react/typescript/oxc, vedi .oxlintrc.json); ~600 avvisi già noti
                       # (quasi tutti della pagina iPad impacchettata): il controllo è "nessun avviso nuovo"
cd src-tauri && cargo check   # dopo modifiche a Rust o C
```

Servono Node (LTS), Rust e i prerequisiti di Tauri v2 per il sistema. Android: `docs/ANDROID.md`.

## Verifica e prove

Non c'è un test runner né la CI di test: si verifica con `npm run build` + `npm run lint` (+ `cargo check`), più le
prove dell'area toccata. Sono script `.mts` lanciati con `node` (Node 24 toglie i tipi da solo); se importano file
senza estensione, prima un bundle con `npx rolldown`:

```bash
npx rolldown scripts/gruppi/chat.test.mts --file node_modules/.tmp/gruppi-chat.test.mjs --platform node
node node_modules/.tmp/gruppi-chat.test.mjs
```

| Se tocchi | Prova |
|---|---|
| `social/`, `core/cloud/`, `supabase/` | `scripts/gruppi/<modulo>.test.mts` (chat, presence, room, leaderboard, friends, chatCards, sync, subjects, todo, pixy); pgTAP se tocchi il server |
| `core/sync/` o una tabella sincronizzata | `scripts/sync/records.test.mts`, `schema.test.mts` (SQLite vero, migrazioni da zero), `round.test.mts` |
| `widgets/notes/sync/filePlan.ts` | `scripts/sync/files.test.mts` |
| `widgets/notes/lib/attachmentPlaces.ts` (pop-up degli allegati) | `scripts/notes/attachments.test.mts` (bundle con rolldown) |
| `widgets/youtube/lib/recommender.ts` | `scripts/youtube/recommender.test.mts` |
| `core/layout/mobileLayout.ts` | `scripts/layout/mobileLayout.test.mts` |
| `widgets/study/timer/phases.ts` | `scripts/study/phases.test.mts` |
| Guardiano della concentrazione (`widgets/study/timer/focusGuard.ts`, colonne della 38) | `scripts/study/focusGuard.test.mts`; colonne in `scripts/sync/schema.test.mts` e `records.test.mts` |
| `widgets/study/lib/` | `scripts/studio/` (piano settimanale, Prospettiva) |
| Pixy sul desktop (`widgets/companion/desk/`, `src-tauri/src/desk_pixy/`) | `scripts/companion/desk.test.mts`, `cargo test --lib desk_pixy`; dal vivo: saltelli sulla barra, Esplora (arrampicata, corda dall'angolo e yo-yo, salti e tuffi, appeso di corda in corda sotto lo schermo e sotto le finestre), scuotere una finestra, lancio, finestra chiusa sotto di lui, due monitor, CPU col thread a 16 ms, colpetti e doppio clic, scelte cambiate dalla scheda "Sul desktop" con Pixy fuori, schermo intero su un altro monitor |
| `widgets/calendar/lib/` | `scripts/calendar/calendar.test.mts` (bundle con rolldown) |
| Pianificatore (`widgets/calendar/lib/planner.ts`, `core/calendar/planStatus.ts`, `data/planRepository.ts`) | `scripts/calendar/planner.test.mts` (fuso Europe/Rome, cambio d'ora) e `scripts/sync/round.test.mts` (due dispositivi) |
| Clessidra (`core/calendar/deadlines.ts`, `deadlineReadRepository.ts`, `widgets/hourglass/`) | `scripts/calendar/deadlines.test.mts` (fuso Europe/Rome, mezzanotte, cambio d'ora); flag della categoria in `scripts/sync/schema.test.mts` e `records.test.mts` |
| Token dei temi (`src/themes/`) | `node scripts/theme/tokens.mjs --ref dev` (docs/TEMI.md) e `scripts/theme/registry.test.mts` (bundle con rolldown); `npm run theme:report` per i pezzi ereditati |
| Effetti dei temi e momenti (`src/themes/effects.ts`, `app/ThemeEffects.tsx`, `core/theme/moments.ts`) | `scripts/theme/effects.test.mts` (bundle con rolldown); dal vivo: Vetro con sfondo animato acceso e spento, riflesso, finestra nascosta con la X e riaperta |
| Sfondo, animazioni e suoni di Ipogeo (`src/themes/ipogeo/`) | `scripts/theme/ipogeo.test.mts` (bundle con rolldown); a orecchio con "Ascolta" in Aspetto |
| Pixy di Ipogeo (`core/pixy/render/moth*.ts`), pose, emozioni, costumi e simboli nuovi | `scripts/theme/moth.test.mts` (bundle con rolldown); poi a occhio la pagina di Pixy in Ipogeo |
| Carrello (`widgets/cart/lib/`, `data/cartRepository.ts`, migrazione 40) | `scripts/cart/cart.test.mts` (bundle con rolldown; prezzi, totali, gruppi, link, foto e SQL su SQLite vero) |
| Ponte col browser (`src-tauri/src/cart_bridge/`, `widgets/cart/bridge/`, `lib/bridge.ts`) | `cd src-tauri && cargo test --lib cart_bridge` (server vero su porte libere) e `scripts/cart/bridge.test.mts` (bundle con rolldown) |
| Estensione del Carrello (`estensione/`) | `estensione/prove/lettura.test.mts` (bundle con rolldown: lettori su pagine di esempio, link, prova di identità, manifest) e `npm run estensione` (controllo dei tipi); dal vivo con una pagina vera di Amazon e AliExpress |
| `core/notify/inbox.ts` | `scripts/notify/inbox.test.mts` |
| In arrivo (`core/mail/`, `features/mail/`, `src-tauri/src/mail/`) | `scripts/mail/rules.test.mts` e `scripts/mail/mailHtml.test.mts` (bundle con rolldown), `cd src-tauri && cargo test --lib mail`; dal vivo: aggiungere un Gmail con la password per le app, primo giro, aprire un'email con immagini e link, email importante nuova dopo 5 minuti (notifica) |
| Suoni (`core/sound/`, `app/ThemeSounds.tsx`, `study/timer/alerts.ts`) | `scripts/theme/sounds.test.mts` (bundle con rolldown); dal vivo: il suono di fine fase dello Studio |
| Monitor di sistema | `scripts/sysmon/metrics.test.mts` e `cd src-tauri && cargo test --lib system_monitor` |
| `widgets/screentime/lib/`, `src-tauri/src/screen_time/` | `scripts/screentime/siteFromTitle.test.mts`, `logic.test.mts`, `studyLock.test.mts` e `cd src-tauri && cargo test --lib screen_time` (blocco: `--lib screen_block`) |
| `src-tauri/src/file_transfer.rs` | `cd src-tauri && cargo test --lib file_transfer` |

```bash
# Server dei Gruppi (Supabase locale, serve Docker): migrazioni in supabase/migrations/, test pgTAP in
# supabase/tests/database/ (helper condivisi in _aiuti.psql)
npx supabase start
npx supabase db reset      # riapplica le migrazioni da zero
npx supabase test db       # tutti i file pgTAP
```

Su Windows le porte 5432x di Supabase locale possono cadere nell'intervallo riservato da `winnat` ("bind forbidden"):
`net stop winnat` + `net start winnat` da amministratore.
Le logiche "pure" (es. `widgets/companion/engine/`, `core/pixy/engine/`, `widgets/youtube/lib/watchTracker.ts`,
`core/layout/compactor.ts`) hanno orologio e random iniettati apposta per essere provate senza browser.

## Convenzioni e insidie generali

- Valori "ultimi" in interval/listener di lunga durata → `core/hooks/useLatestRef.ts`.
- Contesti: `XContext.tsx` esporta solo il provider; contesto, tipo e hook in `useX.ts` (es. `useSettings.ts`).
- Testi con "Ctrl": `modKeyLabel()` di `core/system/platform.ts`. Click sui link esterni: `core/system/externalLinks.ts`.
- `tauri` e diversi plugin sono pinnati a versioni esatte (le successive vogliono `tauri ^2.12`): non aggiornarli
  senza leggere `docs/BACKEND.md`.
- `npm run tauri dev` con l'app installata aperta (anche solo nella tray, es. partita con l'avvio col computer):
  stesso identificativo, quindi single-instance porta in primo piano l'app installata e chiude quella di sviluppo.
  Sembra che le modifiche "non ci siano". Prima si chiude l'app installata (processo `app.exe`).
- I file sono UTF-8; PowerShell 5.1 con `Get-Content` mostra le accentate storte anche se sono corrette.
- Negli script Node, `String.replace` con una stringa che contiene `$` interpreta `` $` `` e `$&`: per testo
  letterale si passa una funzione (`replace(x, () => testo)`). È così che `docs/ARCHITETTURA.md` si era rovinato.
- Debito noto: `widgets/youtube/screens/WatchScreen.tsx` importa `study/data/studyRepository.ts` — non replicarlo.

Convenzioni di architettura (dati, registry, dipendenze): `docs/ARCHITETTURA.md`. Griglia della dashboard e singoli
widget: `docs/WIDGET.md`.
