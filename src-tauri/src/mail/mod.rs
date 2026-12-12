//! In arrivo: le email delle caselle dell'utente nella dashboard (frontend in `src/core/mail/` e `src/features/mail/`).
//!
//! Solo lettura, solo sul PC: IMAP su TLS (porta 993) verso Gmail (`imap.gmail.com`, password per le app) e, dalla
//! fase 3, Outlook/Microsoft 365. Il Rust non scrive niente su disco: restituisce le email nuove al frontend, che le
//! tiene in SQLite (tabelle locali, mai nel sync).
//!
//! Difese:
//! - l'accesso di una casella (tipo, indirizzo e password) sta in una voce del portachiavi `posta_<id>` che la pagina
//!   non può leggere (`secure_store::internal_*`); dopo il salvataggio la pagina passa solo l'id;
//! - il server lo decide il Rust dal tipo salvato: dalla pagina non arrivano né host né porte;
//! - si scarica con `BODY.PEEK[]`, quindi sul server niente diventa letto;
//! - limiti: 300 email e 40 MB per giro (il resto al giro dopo), 4 MB per email (oltre, solo l'intestazione), un giro
//!   alla volta per casella, timeout per comando;
//! - gli errori sono codici fissi (`auth`, `rete`…): mai password, token o testo del server.

mod parse;

#[cfg(desktop)]
mod imap;

use std::collections::HashSet;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, State};

pub use parse::MailMessage;

/// Email al massimo per giro (da capo le più nuove di questi giorni, dopo il cursore le più vecchie: il resto al giro
/// dopo).
pub const MAX_PER_FETCH: usize = 300;
/// Oltre questa grandezza si scarica solo l'intestazione.
pub const MAX_MESSAGE_BYTES: u32 = 4 * 1024 * 1024;

/// Caselle con un giro in corso: un secondo giro sulla stessa aspetta il prossimo turno.
#[derive(Default)]
pub struct MailState {
    busy: Mutex<HashSet<String>>,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Gmail,
}

impl Kind {
    #[cfg_attr(not(desktop), allow(dead_code))]
    fn host(self) -> &'static str {
        match self {
            Kind::Gmail => "imap.gmail.com",
        }
    }
}

/// Ciò che sta nel portachiavi per una casella.
#[derive(Serialize, Deserialize)]
struct Stored {
    kind: Kind,
    address: String,
    secret: String,
}

/// Dove era arrivato l'ultimo giro (lo tiene il frontend in `mail_accounts`).
#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Cursor {
    pub uid_validity: u32,
    pub last_uid: u32,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FetchResult {
    pub uid_validity: u32,
    pub last_uid: u32,
    /// La casella è stata ricominciata da capo (primo giro o UIDVALIDITY cambiata): il frontend butta le email
    /// vecchie di questa casella e non fa notifiche per queste.
    pub reset: bool,
    pub messages: Vec<MailMessage>,
}

/// Codici di errore per il frontend (`core/mail/mailApi.ts` li traduce).
pub mod err {
    pub const INVALID: &str = "nonvalido";
    pub const AUTH: &str = "auth";
    pub const NETWORK: &str = "rete";
    pub const SERVER: &str = "server";
    pub const KEYRING: &str = "portachiavi";
    pub const NO_ACCOUNT: &str = "nessunaccesso";
    pub const BUSY: &str = "occupato";
    #[cfg_attr(desktop, allow(dead_code))]
    pub const UNSUPPORTED: &str = "nonsupportato";
}

fn secret_key(id: &str) -> String {
    format!("posta_{id}")
}

/// Id della casella: lo genera il frontend (`crypto.randomUUID`).
fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 40 && id.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

/// Indirizzo email: forma minima, niente spazi, caratteri di controllo o virgolette (finisce in un comando IMAP).
fn valid_address(a: &str) -> bool {
    let ok_chars = a.chars().all(|c| !c.is_whitespace() && !c.is_control() && c != '"' && c != '\\');
    let mut parts = a.split('@');
    let (Some(user), Some(domain), None) = (parts.next(), parts.next(), parts.next()) else {
        return false;
    };
    ok_chars && a.len() <= 254 && !user.is_empty() && domain.contains('.') && !domain.starts_with('.') && !domain.ends_with('.')
}

/// Password per le app di Google: 16 lettere, spesso incollate a gruppi di 4 con gli spazi (si tolgono).
fn normalize_password(p: &str) -> Option<String> {
    let p: String = p.chars().filter(|c| !c.is_whitespace()).collect();
    (!p.is_empty() && p.chars().count() <= 256 && !p.chars().any(char::is_control) && !p.contains('"') && !p.contains('\\'))
        .then_some(p)
}

/// Segna la casella come occupata finché vive.
struct BusyGuard<'a> {
    state: &'a MailState,
    id: String,
}

impl<'a> BusyGuard<'a> {
    fn take(state: &'a MailState, id: &str) -> Result<Self, String> {
        let mut busy = state.busy.lock().map_err(|_| err::BUSY.to_string())?;
        if !busy.insert(id.to_string()) {
            return Err(err::BUSY.into());
        }
        Ok(Self { state, id: id.to_string() })
    }
}

impl Drop for BusyGuard<'_> {
    fn drop(&mut self) {
        if let Ok(mut busy) = self.state.busy.lock() {
            busy.remove(&self.id);
        }
    }
}

/// Prova l'accesso a un Gmail e, se va, lo salva nel portachiavi. Da qui in poi la pagina passa solo `id`.
#[tauri::command]
pub async fn mail_add_gmail(
    app: AppHandle,
    state: State<'_, MailState>,
    id: String,
    address: String,
    password: String,
) -> Result<(), String> {
    let address = address.trim().to_lowercase();
    let (true, true, Some(password)) = (valid_id(&id), valid_address(&address), normalize_password(&password)) else {
        return Err(err::INVALID.into());
    };
    let _busy = BusyGuard::take(&state, &id)?;
    imp::check_login(Kind::Gmail, &address, &password).await?;
    let stored = Stored { kind: Kind::Gmail, address, secret: password };
    let json = serde_json::to_string(&stored).map_err(|_| err::KEYRING.to_string())?;
    crate::secure_store::internal_set(&app, &secret_key(&id), &json).map_err(|_| err::KEYRING.into())
}

/// Dimentica l'accesso di una casella (le email le cancella il frontend).
#[tauri::command]
pub async fn mail_forget(app: AppHandle, id: String) -> Result<(), String> {
    if !valid_id(&id) {
        return Err(err::INVALID.into());
    }
    crate::secure_store::internal_remove(&app, &secret_key(&id)).map_err(|_| err::KEYRING.into())
}

/// Un giro su una casella: le email nuove dopo `cursor`, oppure (senza cursore o se la casella è cambiata) quelle
/// degli ultimi `since_days` giorni.
#[tauri::command]
pub async fn mail_fetch(
    app: AppHandle,
    state: State<'_, MailState>,
    id: String,
    cursor: Option<Cursor>,
    since_days: u32,
) -> Result<FetchResult, String> {
    if !valid_id(&id) || !(1..=60).contains(&since_days) {
        return Err(err::INVALID.into());
    }
    let _busy = BusyGuard::take(&state, &id)?;
    let raw = crate::secure_store::internal_get(&app, &secret_key(&id))
        .map_err(|_| err::KEYRING.to_string())?
        .ok_or_else(|| err::NO_ACCOUNT.to_string())?;
    let stored: Stored = serde_json::from_str(&raw).map_err(|_| err::NO_ACCOUNT.to_string())?;
    imp::fetch(stored.kind, &stored.address, &stored.secret, cursor, since_days).await
}

#[cfg(desktop)]
mod imp {
    pub use super::imap::{check_login, fetch};
}

/// Sul telefono In arrivo non c'è.
#[cfg(not(desktop))]
mod imp {
    use super::{err, Cursor, FetchResult, Kind};

    pub async fn check_login(_kind: Kind, _address: &str, _password: &str) -> Result<(), String> {
        Err(err::UNSUPPORTED.into())
    }

    pub async fn fetch(_k: Kind, _a: &str, _s: &str, _c: Option<Cursor>, _d: u32) -> Result<FetchResult, String> {
        Err(err::UNSUPPORTED.into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn argomenti_controllati() {
        assert!(valid_id("3f2a9c1e-0b7d-4e55-9d1a-2c3b4d5e6f70"));
        assert!(!valid_id(""));
        assert!(!valid_id("../x"));
        assert!(!valid_id("ABC"));

        assert!(valid_address("matteo.rossi@gmail.com"));
        assert!(valid_address("m@studenti.unipg.it"));
        assert!(!valid_address("senza-chiocciola"));
        assert!(!valid_address("a@b@c.it"));
        assert!(!valid_address("a@nodot"));
        assert!(!valid_address("a b@gmail.com"));
        assert!(!valid_address("a\"@gmail.com"));
        assert!(!valid_address("a@gmail.com\r\nA1 LOGOUT"));

        assert_eq!(normalize_password("abcd efgh ijkl mnop").as_deref(), Some("abcdefghijklmnop"));
        assert_eq!(normalize_password("   "), None);
        assert_eq!(normalize_password("ab\"cd"), None);
    }

    #[test]
    fn una_casella_alla_volta() {
        let state = MailState::default();
        let first = BusyGuard::take(&state, "a").unwrap();
        assert_eq!(BusyGuard::take(&state, "a").err().as_deref(), Some(err::BUSY));
        assert!(BusyGuard::take(&state, "b").is_ok());
        drop(first);
        assert!(BusyGuard::take(&state, "a").is_ok());
    }
}
