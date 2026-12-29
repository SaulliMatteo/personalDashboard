# Backend nativo (src-tauri)

Regole di sicurezza (ACL dei comandi, `is_app_url`, CSP, difese del C di File Transfer): `docs/SICUREZZA.md`.
Android: `docs/ANDROID.md`. Monitor di sistema, Tempo allo schermo e File Transfer visti dal widget: `docs/WIDGET.md`.
I percorsi qui sotto sono relativi a `src-tauri/`.

## Moduli

`src/lib.rs` registra i plugin (sql, notification, fs/dialog/opener usati dal Quaderno, log in debug) e i comandi, e
crea la finestra `main`.

- **File Transfer**: server HTTP in C (`filetransfer/c/`; Winsock su Windows, socket POSIX su macOS/Linux, tutte le
  differenze in `platform.h`), compilato da `build.rs` con `cc` (che imposta `cfg(ft_native)`), esposto con i comandi
  `ft_*` di `src/file_transfer.rs`; va fermato alla chiusura della finestra. Su macOS la 5000 è di AirPlay: il server
  prova le porte successive. I percorsi passano al C in UTF-8: su Windows i file si aprono solo con le funzioni di
  `platform.h` (`file_open`, `make_dir`, `file_remove`), mai con `fopen`. Su Android il server non c'è e il widget **invia** al PC (`src/file_send.rs`,
  `ft_check_target`/`ft_send_file`; frontend `FileSendContext.tsx`/`FileSendDetail.tsx`, ruolo scelto in
  `data/fileSendApi.ts`): stessa richiesta della pagina dell'iPad, senza `Origin`. Dettagli in `docs/WIDGET.md`.
- **Companion (Pixy)**: `companion_snapshot` in `src/companion.rs` (inattività, app in primo piano e descrizione
  dell'eseguibile via `windows-sys`; su macOS inattività da CoreGraphics e app via `NSWorkspace`, con il bundle `.app`
  come "processo" e titolo vuoto). Lato frontend la catena è `core/system/appCategory.ts` (classifica l'app; con
  `core/system/systemApi.ts` serve anche allo stop automatico dello Studio, `study/timer/autoStop.ts`) →
  `engine/brain.ts` (sceglie la posa, puro) → `core/pixy/engine/poses.ts` (com'è fatta, con varianti per personalità) →
  `core/pixy/engine/animator.ts` (fotogrammi) → `core/pixy/render/` (campo SDF della faccia + costumi; LED in Fosforo,
  pieno negli altri temi), disegnati da `core/pixy/PixyFace.tsx`. Motore e disegno stanno in `core/pixy` perché li usano
  anche i Gruppi (i Pixy dei compagni nella Stanza comune); il cervello resta nel widget.
- **Notifiche con immagine** (Windows): comandi `notify_with_image` e `notify_with_actions` (pulsanti, evento
  `notify-action`; `src/notify.rs`, `tauri-winrt-notification`), chiamati solo da `core/notify/notifyApi.ts`. Resto in `docs/NOTIFICHE.md`.
- **Esporta/Importa i dati**: `core/db/backup.ts` + `src/db_backup.rs` (`VACUUM INTO`, import con controllo di
  intestazione e `user_version`, DB chiuso e pagina ricaricata; restano i `cloud_device_id:*` del dispositivo). Il DB
  sostituito resta accanto come `dashboard.db.prima` (solo l'ultimo): se il file importato era rovinato si recupera
  rinominandolo a mano.
- **Sessione dei Gruppi** (`src/secure_store.rs`): su Windows nel Credential Manager a pezzi (limite di 2560 byte per
  voce); su macOS **non nel Keychain** ma in un file per chiave in `<dati dell'app>/sessione/` (cartella 700, file 600,
  scrittura atomica con rinomina): senza Team ID ogni aggiornamento è un'altra app per il Keychain e la richiesta della
  password, se annullata, fa perdere la sessione (provato con 1.0.7 → 1.0.8). È una scelta dell'utente: meno protetta
  del Keychain (la legge qualsiasi processo dell'utente), ma senza richieste. Le voci delle versioni fino alla 1.0.9
  (servizi `<identifier>` e `<identifier>.sessione`) non si leggono né si cancellano: farebbero comparire la richiesta.
  Non tornare al Keychain su Mac senza un Team ID di Apple. Su Android: plugin `plugins/secure-store`.
- **Tempo allo schermo** (`src/screen_time/`): thread `screentime` che campiona ogni 2 s con `companion::foreground()` e
  `idle_seconds()` e costruisce i segmenti (`segments.rs`, puro, `cargo test --lib screen_time`); comandi
  `screentime_start/take/stop`. Niente su disco dal Rust: il titolo va solo al frontend. Si ferma in `shutdown`.
- **Blocco delle app al limite** (`src/screen_block.rs`, solo Windows; altrove i comandi non fanno nulla): thread
  `screenblock`, acceso finché `screenblock_set` ha bersagli, che ogni secondo legge la finestra davanti e mette sopra
  la finestra `blocco` (senza bordi, sempre in primo piano, sull'area di lavoro del monitor dell'app). Insidie: le
  chiamate alle finestre aspettano il thread principale, dove girano i comandi sincroni, quindi il thread decide col
  lucchetto preso e tocca le finestre solo dopo averlo lasciato; la finestra si crea dal thread (nascosta, appena ci
  sono bersagli), non da un comando. Il `CloseRequested` globale di `lib.rs` la esclude (Alt+F4 la nasconde soltanto,
  senza fermare server e conteggio) e la chiusura vera la distrugge (`screen_block::shutdown`), altrimenti l'app
  resterebbe aperta con una finestra nascosta. Test: `cargo test --lib screen_block`.
- **Pixy sul desktop** (`src/desk_pixy/`: `mod.rs` thread e comandi, `motion.rs` e `world.rs` puri, `windows_list.rs`
  le finestre delle altre app; Windows e macOS; su Linux `deskpixy_supported` dice no): thread
  `deskpixy`, acceso finché `deskpixy_config` dice `enabled`, che crea la finestra `pixy` (trasparente, senza bordi,
  sempre in primo piano, fuori dalla barra, `focusable(false)` = WS_EX_NOACTIVATE, mai il focus), la sposta, la fa
  muovere (`docs/WIDGET.md`), la segue nel trascinamento e decide i clic che passano (`set_ignore_cursor_events`).
  Ritmo: 16 ms mentre si muove, sta su una finestra (per seguirla e sentire la scossa) o col mouse vicino, 120 ms
  fermo, 250 ms nascosto (nascosto il movimento si ferma); elenco delle finestre ogni 250 ms solo in "Esplora";
  schermo intero e dashboard aperta ogni 500 ms. Feature `Win32_Graphics_Dwm` di windows-sys per
  `DwmGetWindowAttribute` (rettangolo senza il bordo invisibile, finestre nascoste da DWM). Stesse
  insidie del blocco: finestra creata dal thread (mai da un comando sincrono: su Windows si blocca tutto), lucchetto
  lasciato prima di toccare la finestra, esclusa dal `CloseRequested` globale (Alt+F4 non la chiude) e distrutta in
  `desk_pixy::shutdown`. Spento, la finestra si distrugge (libera la seconda WebView). La pagina si apre con
  `app_page_url` (`lib.rs`: su macOS installato `http://localhost:14321/pixy.html`). Test: `cargo test --lib desk_pixy`.
  Timer della principale: su Windows con Tauri 2.11 una finestra nascosta o ridotta non rallenta (wry non chiama
  `SetIsVisible(false)`, misurato); su macOS la principale ha `backgroundThrottling: "disabled"` (macOS 14+), così il
  cervello di Pixy e il timer dello Studio non si fermano col dashboard nel tray.
- **In arrivo** (`src/mail/`: `mod.rs` comandi e controlli, `imap.rs` il giro, `parse.rs` MIME puro; solo desktop,
  sul telefono i comandi rispondono `nonsupportato`): `mail_add_gmail` (accesso di prova, poi la voce `posta_<id>` nel
  portachiavi), `mail_forget`, `mail_fetch` (UID dopo il cursore, oppure `SEARCH SINCE` al primo giro o se cambia
  UIDVALIDITY). Per giro al massimo 300 email e 40 MB: da capo le più nuove, dopo il cursore le più vecchie e il
  cursore si ferma all'ultima presa, così un giro lento non ricomincia sempre da capo (`parse::choose`, puro); oltre
  4 MB (o senza grandezza) solo l'intestazione. Timeout per comando (60 s) più uno di sicurezza sul giro; un giro alla
  volta per casella. La data è l'arrivo sul server (INTERNALDATE), non la `Date` del mittente. TLS: `tokio-rustls` con `ring` e `rustls-platform-verifier` (certificati di sistema), le stesse versioni
  già nel Cargo.lock per l'updater; IMAP con `async-imap` (`runtime-tokio`). `mail-parser` è pinnata a `=0.11.9`: la
  1.x vuole Rust 1.98 (sopra il `rust-version`). Niente su disco dal Rust. Test: `cargo test --lib mail`.
  Solo Gmail: l'accesso Microsoft (OAuth XOAUTH2) è stato tolto perché UniPG non lascia registrare app agli studenti
  (2026-12-22); la posta UniPG arriva inoltrata a un Gmail dalle impostazioni di Outlook, e la regola Esame la
  riconosce dal mittente `unipg.it`.
- **Ponte del Carrello** (`src/cart_bridge/`: `mod.rs` comandi ed eventi, `server.rs` HTTP, `auth.rs` codice e token,
  `validate.rs` contenuti; Windows e macOS, altrove i comandi dicono "non supportato"): server HTTP scritto a mano con
  `httparse` e thread normali, solo `127.0.0.1`, una richiesta per connessione. Non è il server di File Transfer e non
  tocca il DB: manda `cart-bridge:request` alla finestra principale e aspetta `cart_bridge_reply` (8 s). Cinque porte
  fisse (`PORTS`), **lontane tra loro** perché Windows può riservare blocchi vicini, provate dall'ultima riuscita: sono
  anche nell'estensione, non si cambiano. `accept` è bloccante: lo ferma una connessione a sé stesso (`Drop` di
  `Server`). Si ferma in `shutdown` (chiusura, `RunEvent::Exit`, `updater_prepare_install`); con l'app nella tray resta
  acceso. Test: `cargo test --lib cart_bridge`.
- **Estensione del browser nell'installer** (`src/cart_bridge/extension.rs`): `npm run estensione` la copia in
  `src-tauri/estensione/` (nel repo c'è solo il segnaposto `LEGGIMI.txt`, senza cui `resources` farebbe fallire anche
  `cargo check`); `beforeBuildCommand` la costruisce a ogni build desktop. `cart_extension_open` la copia in
  `<dati dell'app>/estensione/Estensione Carrello` e la mostra: il browser rilegge quella cartella a ogni avvio, quindi il
  percorso non deve cambiare. All'avvio dell'app si rinnova da sola se c'era già ed è di un'altra versione.
- **Icona vicino all'orologio** (`src/app_tray.rs`, feature `tray-icon` di tauri): menu Apri / tempo di oggi / Esci.
  `CloseRequested` nasconde la finestra solo se il frontend ha acceso `closeToTray` (`app_set_close_to_tray`; finché
  non lo dice la X chiude come prima). **Uscita con salvataggio**: "Esci" manda `app:quitting`, il frontend finisce i
  lavori di `core/system/beforeQuit.ts` (l'ultimo pezzo di Tempo allo schermo) e chiama `app_quit`; dopo 2 s si esce comunque.
  Avvio col computer: `tauri-plugin-autostart` `=2.5.1` con `--hidden` (parte con la finestra nascosta; chiave `Run`
  su Windows, LaunchAgent su macOS). Insidia: il plugin registra il percorso dell'eseguibile in uso e la voce ha lo
  stesso nome per debug e release, e `is_enabled` guarda solo che esista. Per questo in `tauri dev` (`cfg(dev)`) non si
  può accendere (all'avvio partirebbe il debug senza Vite: ERR_CONNECTION_REFUSED) e l'app installata, se è acceso,
  riscrive la voce col proprio percorso a ogni apertura (`refresh_launch_at_startup` in `setup`). Su Android i comandi
  esistono e non fanno nulla.

## macOS

- L'app installata serve il frontend da `http://localhost:14321` (`tauri-plugin-localhost`, `src/lib.rs`): da
  `tauri://localhost` YouTube rifiuta il player (errore 153, niente referrer). La porta è anche in
  `capabilities/default.json` (`remote.urls`, senza la pagina perde l'IPC): cambiarla in entrambi i posti. Per Tauri
  quella è un'origine remota, quindi anche i comandi dell'app passano dall'ACL (altrimenti vengono rifiutati, e il
  portachiavi risulta "non disponibile").
- `on_navigation` vede anche le navigazioni degli iframe: un iframe nuovo da un altro host va in `is_embed_url`,
  altrimenti viene annullato e aperto nel browser.
- `macOSPrivateApi: true` (`tauri.conf.json`) con la feature `macos-private-api`: serve alla finestra trasparente di
  Pixy sul desktop. Una finestra a schermo intero sta in uno Spazio suo: Pixy non chiede di stare in tutti gli Spazi,
  così lì non compare. Mai provato su un Mac.
- Il codice macOS non si compila da Windows: lo prova solo la CI della release o un Mac.

## Aggiornamenti

`core/updater/`, `src/updater.rs`. Su Windows `install` chiude il processo con `std::process::exit` senza
`CloseRequested` né `RunEvent::Exit`: ciò che va fermato alla chiusura (server di File Transfer, campionatore del
Monitor di sistema, registratore di Tempo allo schermo, ponte del Carrello) va fermato anche in `updater_prepare_install`, chiamato prima di `install`; il riavvio su macOS
(`relaunch`) passa invece da `RunEvent::Exit` in `src/lib.rs`. La chiave pubblica in `plugins.updater.pubkey` non si
cambia più: le app installate accettano solo pacchetti firmati con la privata corrispondente (Secret
`TAURI_SIGNING_PRIVATE_KEY`); persa quella, chi ha l'app deve reinstallarla a mano. Con `createUpdaterArtifacts`
anche `npm run tauri build` in locale vuole `TAURI_SIGNING_PRIVATE_KEY` nell'ambiente. Per un installer di prova
senza la privata: un file fuori dal repo con `{ "bundle": { "createUpdaterArtifacts": false } }` e
`npm run tauri build -- --config <quel file>` (niente pacchetto per l'updater; gli aggiornamenti della CI restano validi).

## Release

- `.github/workflows/release.yml` (tag `v*` o avvio manuale) compila `.dmg` universale + installer Windows in una
  Release in bozza. Il build per macOS si fa solo su un Mac o in CI.
- macOS firmato in CI con un certificato **autofirmato** (niente account Apple; Secrets `MACOS_CERTIFICATE` = `.p12` in
  base64 e `MACOS_CERTIFICATE_PASSWORD`, CN `personalDashboard Self-Signed`): lo sblocco al primo avvio resta
  (istruzioni nel README). La firma resta uguale tra le versioni, ma **non basta al Keychain** (vedi la sessione dei
  Gruppi sopra). Il certificato non si cambia (vale 10 anni); `"-"` in `tauri.conf.json` resta solo per le build
  locali. La CI si ferma se mancano i Secrets o se la firma esce ad-hoc.
- La versione ha una sola fonte, `package.json` (`tauri.conf.json` ha `"version": "../package.json"`); `Cargo.toml` va
  tenuto uguale a mano (la CI si ferma se non coincide, o se il tag non è `v<versione>`).
- Per pubblicare: `npm version X.Y.Z --no-git-tag-version` + `version` in `src-tauri/Cargo.toml`, commit, poi
  `git tag vX.Y.Z && git push --tags` (oppure Actions › Release › Run workflow); finito, scrivi le note e pubblica la
  bozza: `release-notes.yml` copia il testo della release nel campo `notes` di `latest.json` (quello che l'app mostra).
- I valori dei Gruppi la CI li legge dai Secrets `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY` (senza, la build esce in
  solo locale), la firma degli aggiornamenti da `TAURI_SIGNING_PRIVATE_KEY` e `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`
  (senza, la build si ferma).
- Installer Windows (NSIS): `windows/hooks.nsh` (`bundle.windows.nsis.installerHooks`) dopo l'installazione avvisa
  Explorer (`SHChangeNotify`), altrimenti dopo un aggiornamento l'app fissata sulla barra resta un quadrato bianco.
- Le notifiche mostrano il nome dell'app solo nella versione installata; in `tauri dev` Windows le attribuisce a
  PowerShell.

## Versioni pinnate

`tauri` è `=2.11.3`. Le versioni successive dei plugin richiedono `tauri ^2.12`, quindi restano fissate (controllare
il manifesto su crates.io prima di aggiornarle):
- `tauri-plugin-notification` `=2.4.0` (e `tauri-winrt-notification` `=0.8.1`, la versione che usa);
- `tauri-plugin-localhost` `=2.3.1`;
- `tauri-plugin-deep-link` `=2.4.10` (anche npm);
- `tauri-plugin-single-instance` `=2.4.5`;
- `tauri-plugin-autostart` `=2.5.1`;
- `tauri-plugin-updater` `=2.12.0` e `tauri-plugin-process` `=2.3.1`, con le stesse versioni esatte su npm
  (`@tauri-apps/plugin-updater`, `@tauri-apps/plugin-process`).
