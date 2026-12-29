//! Ponte tra l'estensione del browser e il Carrello (`src/widgets/cart/`): un server HTTP su `127.0.0.1`, spento di
//! default, che riceve un prodotto e lo passa al frontend. **Non è il server di File Transfer** (quello è aperto alla
//! rete di casa) e non scrive nel database: salva il frontend, e all'estensione si dice "aggiunto" solo dopo.
//! Difese e motivi: `docs/SICUREZZA.md`. Prove: `cargo test --lib cart_bridge`.
//!
//! Solo Windows e macOS: serve l'archivio sicuro per l'impronta del token (`secure_store.rs`), che su Linux non c'è; su
//! Android non c'è un'estensione. Lì i comandi esistono e dicono "non supportato".

use serde::Serialize;
use serde_json::Value;
use tauri::AppHandle;

#[cfg(any(windows, target_os = "macos"))]
mod auth;
#[cfg(any(windows, target_os = "macos"))]
mod extension;
#[cfg(any(windows, target_os = "macos"))]
mod server;
#[cfg(any(windows, target_os = "macos"))]
mod validate;

/// Codice dell'associazione in corso. Va solo alla pagina delle impostazioni, mai nei log.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PairingInfo {
    code: String,
    expires_at: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PairedInfo {
    browser: String,
    since: u64,
}

#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct BridgeStatus {
    supported: bool,
    port: Option<u16>,
    /// "ports": nessuna porta libera; "store": archivio sicuro non disponibile.
    error: Option<&'static str>,
    paired: Option<PairedInfo>,
    pairing: Option<PairingInfo>,
}

#[cfg(any(windows, target_os = "macos"))]
mod imp {
    use std::collections::HashMap;
    use std::path::PathBuf;
    use std::sync::atomic::{AtomicU64, Ordering};
    use std::sync::mpsc::{sync_channel, SyncSender};
    use std::sync::{Arc, Mutex};
    use std::time::{Duration, SystemTime, UNIX_EPOCH};

    use serde_json::{json, Value};
    use tauri::{AppHandle, Emitter, Manager};

    use super::auth::{Association, Auth};
    use super::server::{lock, Backend, BackendError, Limits, Server};
    use super::validate::Op;
    use super::{extension, BridgeStatus, PairedInfo, PairingInfo};
    use crate::secure_store;

    /// Lontane tra loro di proposito: Windows può riservare blocchi di porte vicine. Sotto 49152 (da lì in su le assegna
    /// il sistema) e non registrate a nessuno (elenco IANA, 2026-12). Le stesse nell'estensione: non cambiarle.
    const PORTS: [u16; 5] = [47615, 41873, 38291, 29417, 23659];
    const STORE_KEY: &str = "carrello-ponte";

    type Pending = Mutex<HashMap<u64, SyncSender<Result<Value, ()>>>>;

    #[derive(Default)]
    pub struct CartBridgeState {
        server: Mutex<Option<Server>>,
        auth: Arc<Mutex<Auth>>,
        error: Mutex<Option<&'static str>>,
        pending: Pending,
        next: AtomicU64,
    }

    fn now_ms() -> u64 {
        SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64)
    }

    struct Frontend(AppHandle);

    impl Backend for Frontend {
        fn call(&self, op: Op, payload: Value, wait: Duration) -> Result<Value, BackendError> {
            let state = self.0.state::<CartBridgeState>();
            let id = state.next.fetch_add(1, Ordering::SeqCst) + 1;
            let (tx, rx) = sync_channel(1);
            lock(&state.pending).insert(id, tx);
            let sent = self.0.emit_to("main", "cart-bridge:request", json!({ "id": id, "op": op.name(), "payload": payload }));
            let result = match sent {
                Ok(()) => rx.recv_timeout(wait).map_err(|_| BackendError::Timeout).and_then(|r| r.map_err(|()| BackendError::Failed)),
                Err(_) => Err(BackendError::Failed),
            };
            lock(&state.pending).remove(&id);
            result
        }

        fn save(&self, association: &Association) -> bool {
            secure_store::write(&self.0, STORE_KEY, &association.to_line()).is_ok()
        }

        fn now(&self) -> u64 {
            now_ms()
        }

        fn changed(&self) {
            let _ = self.0.emit_to("main", "cart-bridge:changed", ());
        }
    }

    pub fn status(app: &AppHandle) -> BridgeStatus {
        let state = app.state::<CartBridgeState>();
        let port = lock(&state.server).as_ref().map(Server::port);
        let error = *lock(&state.error);
        let mut auth = lock(&state.auth);
        BridgeStatus {
            supported: true,
            port,
            error,
            paired: auth.association.as_ref().map(|a| PairedInfo { browser: a.browser.clone(), since: a.since }),
            pairing: auth.pairing(now_ms()).map(|(code, expires_at)| PairingInfo { code, expires_at }),
        }
    }

    pub fn start(app: &AppHandle, preferred: Option<u16>) -> BridgeStatus {
        let state = app.state::<CartBridgeState>();
        {
            let mut server = lock(&state.server);
            if server.is_none() {
                *lock(&state.error) = match secure_store::read(app, STORE_KEY) {
                    Err(_) => Some("store"),
                    Ok(line) => {
                        lock(&state.auth).association = line.as_deref().and_then(Association::from_line);
                        *server = Server::start(&PORTS, preferred, state.auth.clone(), Arc::new(Frontend(app.clone())), Limits::default());
                        if server.is_some() { None } else { Some("ports") }
                    }
                };
            }
        }
        status(app)
    }

    pub fn stop(app: &AppHandle) {
        let state = app.state::<CartBridgeState>();
        let server = lock(&state.server).take();
        drop(server);
        lock(&state.auth).cancel_pairing();
        *lock(&state.error) = None;
        // chi aspetta una risposta riceve subito l'errore
        lock(&state.pending).clear();
    }

    pub fn pair_start(app: &AppHandle) -> BridgeStatus {
        let state = app.state::<CartBridgeState>();
        if lock(&state.server).is_some() {
            let _ = lock(&state.auth).start_pairing(now_ms());
        }
        status(app)
    }

    pub fn pair_cancel(app: &AppHandle) -> BridgeStatus {
        lock(&app.state::<CartBridgeState>().auth).cancel_pairing();
        status(app)
    }

    /// Prima in memoria (vale subito), poi nell'archivio. L'errore si dice: al riavvio l'associazione tornerebbe.
    pub fn unpair(app: &AppHandle) -> Result<BridgeStatus, String> {
        lock(&app.state::<CartBridgeState>().auth).association = None;
        secure_store::delete(app, STORE_KEY)?;
        Ok(status(app))
    }

    /// Dov'è nell'installer (`bundle.resources`) e dove la legge il browser.
    fn extension_paths(app: &AppHandle) -> Option<(PathBuf, PathBuf)> {
        let source = app.path().resource_dir().ok()?.join("estensione-browser");
        let target = app.path().app_data_dir().ok()?.join("estensione").join("Estensione Carrello");
        Some((source, target))
    }

    /// Prepara la cartella e la mostra selezionata, pronta da trascinare nella pagina delle estensioni.
    pub fn open_extension(app: &AppHandle) -> Result<String, String> {
        let (source, target) = extension_paths(app).ok_or("Cartella dei dati non disponibile")?;
        extension::install(&source, &target).map_err(|e| {
            log::warn!("Estensione del Carrello non preparata: {e}");
            "Non sono riuscito a preparare la cartella dell'estensione".to_string()
        })?;
        // il percorso serve comunque ("Carica estensione non pacchettizzata"): se la finestra non si apre non è un errore
        if let Err(e) = tauri_plugin_opener::reveal_item_in_dir(&target) {
            log::warn!("Cartella dell'estensione non mostrata: {e}");
        }
        Ok(target.to_string_lossy().into_owned())
    }

    pub fn refresh_extension(app: &AppHandle) {
        if let Some((source, target)) = extension_paths(app) {
            if let Err(e) = extension::refresh(&source, &target) {
                log::warn!("Estensione del Carrello non aggiornata: {e}");
            }
        }
    }

    /// Solo per una richiesta in corso: un id sconosciuto o già risposto non fa niente.
    pub fn reply(app: &AppHandle, id: u64, ok: bool, data: Value) {
        let sender = lock(&app.state::<CartBridgeState>().pending).remove(&id);
        if let Some(sender) = sender {
            let _ = sender.try_send(if ok { Ok(data) } else { Err(()) });
        }
    }
}

#[cfg(not(any(windows, target_os = "macos")))]
mod imp {
    use super::BridgeStatus;
    use serde_json::Value;
    use tauri::AppHandle;

    #[derive(Default)]
    pub struct CartBridgeState;

    pub fn status(_app: &AppHandle) -> BridgeStatus {
        BridgeStatus::default()
    }
    pub fn start(app: &AppHandle, _preferred: Option<u16>) -> BridgeStatus {
        status(app)
    }
    pub fn stop(_app: &AppHandle) {}
    pub fn pair_start(app: &AppHandle) -> BridgeStatus {
        status(app)
    }
    pub fn pair_cancel(app: &AppHandle) -> BridgeStatus {
        status(app)
    }
    pub fn unpair(app: &AppHandle) -> Result<BridgeStatus, String> {
        Ok(status(app))
    }
    pub fn reply(_app: &AppHandle, _id: u64, _ok: bool, _data: Value) {}
    pub fn open_extension(_app: &AppHandle) -> Result<String, String> {
        Err("Il collegamento col browser non è disponibile su questo sistema".into())
    }
    pub fn refresh_extension(_app: &AppHandle) {}
}

pub use imp::CartBridgeState;

/// Ferma il server e libera la porta (chiusura, uscita, aggiornamento). Si può chiamare più volte.
pub fn shutdown(app: &AppHandle) {
    imp::stop(app);
}

/// All'avvio, dopo un aggiornamento dell'app: rinnova la cartella dell'estensione già preparata.
pub fn refresh_extension(app: &AppHandle) {
    imp::refresh_extension(app);
}

// `async`: fuori dal thread principale, perché toccano l'archivio sicuro e aspettano il thread del server.

#[tauri::command(async)]
pub fn cart_bridge_status(app: AppHandle) -> BridgeStatus {
    imp::status(&app)
}

/// `preferred`: l'ultima porta riuscita; vale solo se è tra quelle dell'app.
#[tauri::command(async)]
pub fn cart_bridge_start(app: AppHandle, preferred: Option<u16>) -> BridgeStatus {
    imp::start(&app, preferred)
}

#[tauri::command(async)]
pub fn cart_bridge_stop(app: AppHandle) -> BridgeStatus {
    imp::stop(&app);
    imp::status(&app)
}

#[tauri::command(async)]
pub fn cart_bridge_pair_start(app: AppHandle) -> BridgeStatus {
    imp::pair_start(&app)
}

#[tauri::command(async)]
pub fn cart_bridge_pair_cancel(app: AppHandle) -> BridgeStatus {
    imp::pair_cancel(&app)
}

#[tauri::command(async)]
pub fn cart_bridge_unpair(app: AppHandle) -> Result<BridgeStatus, String> {
    imp::unpair(&app)
}

#[tauri::command(async)]
pub fn cart_bridge_reply(app: AppHandle, id: u64, ok: bool, data: Value) {
    imp::reply(&app, id, ok, data);
}

/// Nessun argomento: i percorsi li decide il Rust. Restituisce quello della cartella, da copiare.
#[tauri::command(async)]
pub fn cart_extension_open(app: AppHandle) -> Result<String, String> {
    imp::open_extension(&app)
}
