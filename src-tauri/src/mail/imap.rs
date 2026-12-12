//! Il giro IMAP di In arrivo: TLS (rustls col verificatore dei certificati di sistema) sulla porta 993, accesso,
//! `SELECT INBOX`, ricerca degli UID nuovi, poi grandezza e contenuto. Solo lettura (`BODY.PEEK`).

use std::collections::HashMap;
use std::sync::{Arc, OnceLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use async_imap::{error::Error as ImapError, Client, Session};
use futures_util::TryStreamExt;
use rustls::pki_types::ServerName;
use rustls::ClientConfig;
use rustls_platform_verifier::BuilderVerifierExt;
use tokio::net::TcpStream;
use tokio::time::timeout;
use tokio_rustls::{client::TlsStream, TlsConnector};

use super::parse::{choose, imap_since, parse_message, start, uid_set, Found, Start};
use super::{err, Cursor, FetchResult, Kind, MAX_MESSAGE_BYTES, MAX_PER_FETCH};

type Imap = Session<TlsStream<TcpStream>>;

const CONNECT_TIMEOUT: Duration = Duration::from_secs(20);
/// Un singolo comando (anche lo scaricamento di un blocco).
const STEP_TIMEOUT: Duration = Duration::from_secs(60);
/// Rete di sicurezza per tutto il giro: il tetto ai byte lo tiene molto sotto.
const ROUND_TIMEOUT: Duration = Duration::from_secs(300);
/// Email scaricate per comando FETCH.
const BATCH: usize = 25;
/// Byte per giro: il resto arriva al giro dopo, così un giro lento non ricomincia sempre da capo.
const MAX_ROUND_BYTES: u64 = 40 * 1024 * 1024;

fn tls_config() -> Result<Arc<ClientConfig>, String> {
    static CONFIG: OnceLock<Result<Arc<ClientConfig>, String>> = OnceLock::new();
    CONFIG
        .get_or_init(|| {
            let provider = Arc::new(rustls::crypto::ring::default_provider());
            ClientConfig::builder_with_provider(provider)
                .with_safe_default_protocol_versions()
                .and_then(|b| b.with_platform_verifier())
                .map(|b| Arc::new(b.with_no_client_auth()))
                .map_err(|_| err::NETWORK.to_string())
        })
        .clone()
}

fn net_err<E>(_: E) -> String {
    err::NETWORK.to_string()
}

/// Un errore durante l'accesso: `NO` del server = credenziali rifiutate, il resto è rete o server.
fn login_err(e: ImapError) -> String {
    match e {
        ImapError::No(_) => err::AUTH.into(),
        ImapError::Io(_) | ImapError::ConnectionLost => err::NETWORK.into(),
        _ => err::SERVER.into(),
    }
}

fn cmd_err(e: ImapError) -> String {
    match e {
        ImapError::Io(_) | ImapError::ConnectionLost => err::NETWORK.into(),
        _ => err::SERVER.into(),
    }
}

async fn connect(kind: Kind, address: &str, secret: &str) -> Result<Imap, String> {
    let host = kind.host();
    let tcp = timeout(CONNECT_TIMEOUT, TcpStream::connect((host, 993))).await.map_err(net_err)?.map_err(net_err)?;
    let name = ServerName::try_from(host).map_err(net_err)?;
    let tls = timeout(CONNECT_TIMEOUT, TlsConnector::from(tls_config()?).connect(name, tcp))
        .await
        .map_err(net_err)?
        .map_err(net_err)?;
    let mut client = Client::new(tls);
    // il saluto del server
    timeout(CONNECT_TIMEOUT, client.read_response()).await.map_err(net_err)?.map_err(net_err)?.ok_or_else(|| err::NETWORK.to_string())?;
    let session = match kind {
        Kind::Gmail => timeout(CONNECT_TIMEOUT, client.login(address, secret)).await.map_err(net_err)?,
    };
    session.map_err(|(e, _)| login_err(e))
}

/// Accesso di prova (per "Prova e aggiungi"): entra, apre la Posta in arrivo ed esce.
pub async fn check_login(kind: Kind, address: &str, secret: &str) -> Result<(), String> {
    timeout(ROUND_TIMEOUT, async {
        let mut s = connect(kind, address, secret).await?;
        step(s.examine("INBOX")).await?;
        let _ = timeout(STEP_TIMEOUT, s.logout()).await;
        Ok(())
    })
    .await
    .map_err(net_err)?
}

pub async fn fetch(kind: Kind, address: &str, secret: &str, cursor: Option<Cursor>, since_days: u32) -> Result<FetchResult, String> {
    timeout(ROUND_TIMEOUT, async {
        let mut s = connect(kind, address, secret).await?;
        let result = fetch_in(&mut s, kind, cursor, since_days).await;
        let _ = timeout(STEP_TIMEOUT, s.logout()).await;
        result
    })
    .await
    .map_err(net_err)?
}

/// Un comando IMAP con il suo timeout (PC sospeso, rete caduta a metà).
async fn step<T>(fut: impl std::future::Future<Output = Result<T, ImapError>>) -> Result<T, String> {
    timeout(STEP_TIMEOUT, fut).await.map_err(net_err)?.map_err(cmd_err)
}

/// UID FETCH e raccolta delle risposte, col timeout.
async fn fetch_all(s: &mut Imap, set: String, query: &str) -> Result<Vec<async_imap::types::Fetch>, String> {
    timeout(STEP_TIMEOUT, async {
        let stream = s.uid_fetch(set, query).await?;
        stream.try_collect::<Vec<_>>().await
    })
    .await
    .map_err(net_err)?
    .map_err(cmd_err)
}

async fn fetch_in(s: &mut Imap, kind: Kind, cursor: Option<Cursor>, since_days: u32) -> Result<FetchResult, String> {
    // EXAMINE: la casella in sola lettura, così nemmeno per sbaglio cambia qualcosa
    let mailbox = step(s.examine("INBOX")).await?;
    let uid_validity = mailbox.uid_validity.unwrap_or(0);
    let begin = start(cursor.map(|c| (c.uid_validity, c.last_uid)), uid_validity, mailbox.uid_next);
    let (after, reset) = match begin {
        Start::Nothing => {
            let last_uid = cursor.map_or(0, |c| c.last_uid);
            return Ok(FetchResult { uid_validity, last_uid, reset: false, messages: Vec::new() });
        }
        Start::After(last) => (last, false),
        Start::Reset => (0, true),
    };
    let query = if reset {
        let now = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0);
        format!("SINCE {}", imap_since(now, since_days))
    } else {
        format!("UID {}:*", after.saturating_add(1))
    };
    let mut uids: Vec<u32> = step(s.uid_search(query)).await?.into_iter().filter(|u| *u > after).collect();
    uids.sort_unstable();
    if uids.is_empty() {
        // da capo e niente negli ultimi giorni: si parte da dove è ora la casella, senza riguardare tutto il resto
        let last_uid = if reset { mailbox.uid_next.map_or(0, |n| n.saturating_sub(1)) } else { after };
        return Ok(FetchResult { uid_validity, last_uid, reset, messages: Vec::new() });
    }
    // da capo bastano le più nuove: le grandezze solo di quelle che possono entrare
    if reset && uids.len() > MAX_PER_FETCH {
        uids.drain(..uids.len() - MAX_PER_FETCH);
    }

    // grandezza, arrivo e (Gmail) id di ogni email candidata
    let gmail = matches!(kind, Kind::Gmail);
    let query = if gmail { "(UID RFC822.SIZE INTERNALDATE X-GM-MSGID)" } else { "(UID RFC822.SIZE INTERNALDATE)" };
    let mut found = Vec::new();
    let mut extra: HashMap<u32, (i64, Option<String>)> = HashMap::new();
    for chunk in uids.chunks(200) {
        for f in fetch_all(s, uid_set(chunk), query).await? {
            let Some(uid) = f.uid else { continue };
            let arrived = f.internal_date().map(|d| d.timestamp_millis()).unwrap_or(0);
            extra.insert(uid, (arrived, f.gmail_msg_id().map(|id| format!("{id:x}"))));
            found.push(Found { uid, size: f.size });
        }
    }
    let choice = choose(&found, after, reset, MAX_PER_FETCH, MAX_ROUND_BYTES, MAX_MESSAGE_BYTES);

    let mut messages = Vec::with_capacity(choice.take.len());
    for whole in [true, false] {
        let group: Vec<u32> = choice.take.iter().filter(|t| t.1 == whole).map(|t| t.0).collect();
        for chunk in group.chunks(BATCH) {
            let query = if whole { "(UID BODY.PEEK[])" } else { "(UID BODY.PEEK[HEADER])" };
            for f in fetch_all(s, uid_set(chunk), query).await? {
                let Some(uid) = f.uid else { continue };
                let (arrived, web_id) = extra.get(&uid).cloned().unwrap_or((0, None));
                let raw = if whole { f.body() } else { f.header() };
                // un'email che non si scompone si salta (il cursore la passa comunque: riprovarla non cambierebbe nulla)
                if let Some(m) = raw.and_then(|raw| parse_message(uid, raw, !whole, arrived, web_id)) {
                    messages.push(m);
                }
            }
        }
    }
    messages.sort_by_key(|m| m.uid);
    Ok(FetchResult { uid_validity, last_uid: choice.last_uid, reset, messages })
}
