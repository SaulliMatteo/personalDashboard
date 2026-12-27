//! Il server HTTP del ponte: solo `127.0.0.1`, solo `POST` JSON, una richiesta per connessione. Non sa nulla di Tauri
//! né del database: chi salva è `Backend` (nell'app il frontend, nelle prove una funzione).
//!
//! Ordine dei controlli, da non cambiare: dimensioni → metodo e percorso → `Host` → `Origin` → tipo di contenuto →
//! token → contenuto. Le risposte d'errore sono parole fisse: mai codici, token o dettagli.

use std::io::{ErrorKind, Read, Write};
use std::net::{Ipv4Addr, Shutdown, SocketAddr, TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

use serde_json::{json, Value};

use super::auth::{is_extension_origin, Association, Auth, PairError};
use super::validate::{self, Op};

const MAX_HEAD: usize = 16 * 1024;
const MAX_BODY: usize = 2 * 1024 * 1024;
const MAX_HEADERS: usize = 40;
const MAX_CONNECTIONS: usize = 8;
/// Richieste al minuto: con il token, e senza (`hello`, `pair`, token sbagliati). Separate: chi non ha il token non deve
/// poter esaurire quelle dell'estensione associata.
const RATE_TRUSTED: usize = 60;
const RATE_OPEN: usize = 30;

pub enum BackendError {
    /// Nessuna risposta in tempo: non si sa se ha salvato, l'estensione riprova con lo stesso uuid.
    Timeout,
    Failed,
}

pub trait Backend: Send + Sync {
    fn call(&self, op: Op, payload: Value, wait: Duration) -> Result<Value, BackendError>;
    /// Salva l'associazione nell'archivio sicuro; false se non ci riesce.
    fn save(&self, association: &Association) -> bool;
    fn now(&self) -> u64;
    /// L'associazione o il codice sono cambiati: le impostazioni si aggiornano.
    fn changed(&self);
}

#[derive(Clone, Copy)]
pub struct Limits {
    /// Tempo massimo di una richiesta, dall'arrivo alla risposta.
    pub total: Duration,
    /// Attesa massima del salvataggio.
    pub backend: Duration,
}

impl Default for Limits {
    fn default() -> Self {
        Self { total: Duration::from_secs(10), backend: Duration::from_secs(8) }
    }
}

/// Finestra scorrevole di un minuto.
struct Rate {
    max: usize,
    hits: Mutex<Vec<u64>>,
}

impl Rate {
    fn new(max: usize) -> Self {
        Self { max, hits: Mutex::new(Vec::new()) }
    }

    fn allow(&self, now: u64) -> bool {
        let mut hits = lock(&self.hits);
        hits.retain(|t| now.saturating_sub(*t) < 60_000);
        if hits.len() >= self.max {
            return false;
        }
        hits.push(now);
        true
    }
}

pub fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|e| e.into_inner())
}

struct Shared {
    port: u16,
    auth: Arc<Mutex<Auth>>,
    backend: Arc<dyn Backend>,
    limits: Limits,
    trusted: Rate,
    open: Rate,
    connections: AtomicUsize,
    stopping: AtomicBool,
}

pub struct Server {
    shared: Arc<Shared>,
    thread: Option<JoinHandle<()>>,
}

impl Server {
    /// Prova le porte in ordine, cominciando da `preferred` se è nell'elenco. Occupata e riservata dal sistema sono la
    /// stessa cosa: si passa alla successiva. None se non ce n'è nessuna.
    pub fn start(ports: &[u16], preferred: Option<u16>, auth: Arc<Mutex<Auth>>, backend: Arc<dyn Backend>, limits: Limits) -> Option<Self> {
        let first = preferred.filter(|p| ports.contains(p));
        let order = first.into_iter().chain(ports.iter().copied().filter(|p| Some(*p) != first));
        let (listener, port) = order
            .into_iter()
            .find_map(|port| TcpListener::bind((Ipv4Addr::LOCALHOST, port)).ok().map(|l| (l, port)))?;
        let shared = Arc::new(Shared {
            port,
            auth,
            backend,
            limits,
            trusted: Rate::new(RATE_TRUSTED),
            open: Rate::new(RATE_OPEN),
            connections: AtomicUsize::new(0),
            stopping: AtomicBool::new(false),
        });
        let accept = shared.clone();
        let thread = std::thread::Builder::new().name("cartbridge".into()).spawn(move || accept_loop(listener, accept)).ok()?;
        Some(Self { shared, thread: Some(thread) })
    }

    pub fn port(&self) -> u16 {
        self.shared.port
    }
}

impl Drop for Server {
    /// Ferma l'ascolto e libera la porta. `accept` è bloccante: lo sveglia una connessione a sé stesso.
    fn drop(&mut self) {
        self.shared.stopping.store(true, Ordering::SeqCst);
        let me = SocketAddr::from((Ipv4Addr::LOCALHOST, self.shared.port));
        let woken = TcpStream::connect_timeout(&me, Duration::from_secs(1)).is_ok();
        if let Some(thread) = self.thread.take() {
            if woken || thread.is_finished() {
                let _ = thread.join();
            }
        }
    }
}

fn accept_loop(listener: TcpListener, shared: Arc<Shared>) {
    for stream in listener.incoming() {
        if shared.stopping.load(Ordering::SeqCst) {
            return;
        }
        let Ok(stream) = stream else {
            // es. troppi file aperti: non girare a vuoto
            std::thread::sleep(Duration::from_millis(50));
            continue;
        };
        if shared.connections.fetch_add(1, Ordering::SeqCst) >= MAX_CONNECTIONS {
            shared.connections.fetch_sub(1, Ordering::SeqCst);
            continue; // chiusa senza risposta
        }
        let for_thread = shared.clone();
        let spawned = std::thread::Builder::new().name("cartbridge-req".into()).spawn(move || {
            // il contatore scende anche se il thread va in panico
            struct Leave(Arc<Shared>);
            impl Drop for Leave {
                fn drop(&mut self) {
                    self.0.connections.fetch_sub(1, Ordering::SeqCst);
                }
            }
            let guard = Leave(for_thread);
            serve(stream, &guard.0);
        });
        if spawned.is_err() {
            shared.connections.fetch_sub(1, Ordering::SeqCst);
        }
    }
}

struct Reply {
    status: u16,
    body: Value,
    /// L'origine a cui il browser può far leggere la risposta. Mai `*`.
    allow: Option<String>,
    preflight: bool,
}

impl Reply {
    fn error(status: u16, code: &'static str) -> Self {
        Self { status, body: json!({ "ok": false, "error": code }), allow: None, preflight: false }
    }

    fn ok(body: Value) -> Self {
        Self { status: 200, body, allow: None, preflight: false }
    }

    fn to(mut self, origin: &str) -> Self {
        self.allow = Some(origin.into());
        self
    }
}

fn reason(status: u16) -> &'static str {
    match status {
        200 => "OK",
        204 => "No Content",
        400 => "Bad Request",
        401 => "Unauthorized",
        403 => "Forbidden",
        404 => "Not Found",
        405 => "Method Not Allowed",
        408 => "Request Timeout",
        411 => "Length Required",
        413 => "Content Too Large",
        415 => "Unsupported Media Type",
        429 => "Too Many Requests",
        431 => "Request Header Fields Too Large",
        _ => "Service Unavailable",
    }
}

fn serve(mut stream: TcpStream, shared: &Shared) {
    let deadline = Instant::now() + shared.limits.total;
    let _ = stream.set_write_timeout(Some(Duration::from_secs(5)));
    let reply = match read_request(&mut stream, shared, deadline) {
        Ok(reply) | Err(reply) => reply,
    };
    let body = if reply.status == 204 { String::new() } else { reply.body.to_string() };
    let mut head = format!(
        "HTTP/1.1 {} {}\r\nContent-Length: {}\r\nConnection: close\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nVary: Origin\r\n",
        reply.status,
        reason(reply.status),
        body.len()
    );
    if reply.status != 204 {
        head.push_str("Content-Type: application/json\r\n");
    }
    if let Some(origin) = &reply.allow {
        head.push_str(&format!("Access-Control-Allow-Origin: {origin}\r\n"));
        if reply.preflight {
            head.push_str("Access-Control-Allow-Methods: POST\r\nAccess-Control-Allow-Headers: authorization, content-type\r\nAccess-Control-Max-Age: 600\r\n");
        }
    }
    head.push_str("\r\n");
    if stream.write_all(head.as_bytes()).and_then(|_| stream.write_all(body.as_bytes())).is_err() {
        return;
    }
    // Rifiutando prima di leggere tutto, chiudere subito farebbe perdere la risposta a chi sta ancora scrivendo.
    let _ = stream.shutdown(Shutdown::Write);
    let until = Instant::now() + Duration::from_millis(500);
    let _ = stream.set_read_timeout(Some(Duration::from_millis(200)));
    let mut sink = [0u8; 16 * 1024];
    let mut left = MAX_BODY + MAX_HEAD;
    while Instant::now() < until {
        match stream.read(&mut sink) {
            Ok(n) if n > 0 && n < left => left -= n,
            _ => break,
        }
    }
}

/// Legge un pezzo entro la scadenza: chi manda un byte alla volta non tiene occupata la connessione.
fn read_some(stream: &mut TcpStream, buf: &mut Vec<u8>, deadline: Instant) -> Result<(), Reply> {
    let left = deadline.saturating_duration_since(Instant::now());
    if left.is_zero() {
        return Err(Reply::error(408, "timeout"));
    }
    let _ = stream.set_read_timeout(Some(left));
    let mut chunk = [0u8; 16 * 1024];
    match stream.read(&mut chunk) {
        Ok(0) => Err(Reply::error(400, "bad_request")),
        Ok(n) => {
            buf.extend_from_slice(&chunk[..n]);
            Ok(())
        }
        Err(e) if matches!(e.kind(), ErrorKind::WouldBlock | ErrorKind::TimedOut) => Err(Reply::error(408, "timeout")),
        Err(e) if e.kind() == ErrorKind::Interrupted => Ok(()),
        Err(_) => Err(Reply::error(400, "bad_request")),
    }
}

#[derive(Default)]
struct Head {
    method: String,
    path: String,
    host: Option<String>,
    origin: Option<String>,
    content_type: Option<String>,
    length: Option<String>,
    authorization: Option<String>,
}

/// None = servono altri byte. Un'intestazione che conta ripetuta è un errore: due letture diverse sono un rischio.
fn parse_head(buf: &[u8]) -> Result<Option<(Head, usize)>, Reply> {
    let bad = || Reply::error(400, "bad_request");
    let mut headers = [httparse::EMPTY_HEADER; MAX_HEADERS];
    let mut request = httparse::Request::new(&mut headers);
    let size = match request.parse(buf) {
        Ok(httparse::Status::Complete(size)) => size,
        Ok(httparse::Status::Partial) => return Ok(None),
        Err(httparse::Error::TooManyHeaders) => return Err(Reply::error(431, "headers")),
        Err(_) => return Err(bad()),
    };
    if request.version != Some(1) {
        return Err(bad());
    }
    let mut head = Head { method: request.method.unwrap_or("").into(), path: request.path.unwrap_or("").into(), ..Head::default() };
    for header in request.headers.iter() {
        let name = header.name.to_ascii_lowercase();
        let slot = match name.as_str() {
            "transfer-encoding" => return Err(bad()),
            "host" => &mut head.host,
            "origin" => &mut head.origin,
            "content-type" => &mut head.content_type,
            "content-length" => &mut head.length,
            "authorization" => &mut head.authorization,
            _ => continue,
        };
        let value = std::str::from_utf8(header.value).map_err(|_| bad())?;
        if slot.replace(value.into()).is_some() {
            return Err(bad());
        }
    }
    Ok(Some((head, size)))
}

fn read_request(stream: &mut TcpStream, shared: &Shared, deadline: Instant) -> Result<Reply, Reply> {
    let mut buf = Vec::new();
    let (head, size) = loop {
        read_some(stream, &mut buf, deadline)?;
        if let Some((head, size)) = parse_head(&buf)? {
            if size > MAX_HEAD {
                return Err(Reply::error(431, "headers"));
            }
            break (head, size);
        }
        if buf.len() > MAX_HEAD {
            return Err(Reply::error(431, "headers"));
        }
    };

    let preflight = head.method == "OPTIONS";
    if !preflight && head.method != "POST" {
        return Err(Reply::error(405, "method"));
    }
    let op = Op::from_path(&head.path).ok_or_else(|| Reply::error(404, "not_found"))?;
    // Host esatto: un sito che fa puntare il suo dominio a 127.0.0.1 (DNS rebinding) si ferma qui
    if head.host.as_deref() != Some(format!("127.0.0.1:{}", shared.port).as_str()) {
        return Err(Reply::error(403, "host"));
    }
    let origin = head.origin.as_deref().filter(|o| is_extension_origin(o)).ok_or_else(|| Reply::error(403, "origin"))?;
    let association = lock(&shared.auth).association.clone();
    let open = matches!(op, Op::Hello | Op::Pair);
    if !open {
        match &association {
            Some(a) if a.origin == origin => {}
            // senza associazione l'estensione deve poter leggere che va rifatta
            None => return Err(Reply::error(401, "not_paired").to(origin)),
            Some(_) => return Err(Reply::error(403, "origin")),
        }
    }
    if preflight {
        return Ok(Reply { status: 204, body: Value::Null, allow: Some(origin.into()), preflight: true });
    }
    handle(stream, shared, deadline, &head, op, origin, association, buf.split_off(size)).map_err(|r| r.to(origin)).map(|r| r.to(origin))
}

#[allow(clippy::too_many_arguments)]
fn handle(
    stream: &mut TcpStream,
    shared: &Shared,
    deadline: Instant,
    head: &Head,
    op: Op,
    origin: &str,
    association: Option<Association>,
    mut body: Vec<u8>,
) -> Result<Reply, Reply> {
    let content_type = head.content_type.as_deref().unwrap_or("").to_ascii_lowercase().replace(' ', "");
    if content_type != "application/json" && content_type != "application/json;charset=utf-8" {
        return Err(Reply::error(415, "content_type"));
    }
    let now = shared.backend.now();
    let open = matches!(op, Op::Hello | Op::Pair);
    let limited = || Reply::error(429, "rate");
    if open {
        if !shared.open.allow(now) {
            return Err(limited());
        }
    } else {
        // Il token prima del contenuto: chi non è associato non fa leggere 2 MB
        let token = head.authorization.as_deref().and_then(|a| a.strip_prefix("Bearer ")).unwrap_or("");
        if !association.as_ref().is_some_and(|a| a.accepts(token)) {
            return Err(if shared.open.allow(now) { Reply::error(401, "token") } else { limited() });
        }
        if !shared.trusted.allow(now) {
            return Err(limited());
        }
    }

    let length = head.length.as_deref().ok_or_else(|| Reply::error(411, "length"))?;
    if length.is_empty() || length.len() > 10 || !length.bytes().all(|b| b.is_ascii_digit()) {
        return Err(Reply::error(400, "bad_request"));
    }
    let length: usize = length.parse().map_err(|_| Reply::error(400, "bad_request"))?;
    if length > MAX_BODY {
        return Err(Reply::error(413, "too_large"));
    }
    while body.len() < length {
        read_some(stream, &mut body, deadline)?;
    }
    if body.len() != length {
        return Err(Reply::error(400, "bad_request"));
    }

    let invalid = || Reply::error(400, "invalid");
    match op {
        Op::Hello => {
            let hello = validate::hello(&body).ok_or_else(invalid)?;
            // un'altra estensione non viene a sapere che ce n'è già una associata
            let proof = association.filter(|a| a.origin == origin).map(|a| a.proof(&hello.nonce, shared.port));
            Ok(Reply::ok(json!({ "ok": true, "app": "personal-dashboard", "version": 1, "paired": proof.is_some(), "proof": proof })))
        }
        Op::Pair => {
            let pair = validate::pair(&body).ok_or_else(invalid)?;
            let result = {
                let mut auth = lock(&shared.auth);
                auth.try_pair(origin, &pair.browser, &pair.code, now).and_then(|(token, association)| {
                    if !shared.backend.save(&association) {
                        return Err(PairError::Random);
                    }
                    auth.association = Some(association);
                    Ok(token)
                })
            };
            shared.backend.changed();
            match result {
                Ok(token) => Ok(Reply::ok(json!({ "ok": true, "token": token }))),
                Err(PairError::NoCode) => Err(Reply::error(403, "no_code")),
                Err(PairError::WrongCode) => Err(Reply::error(403, "wrong_code")),
                Err(PairError::Blocked) => Err(Reply::error(403, "blocked")),
                Err(PairError::Random) => Err(Reply::error(503, "store")),
            }
        }
        _ => {
            let payload = validate::payload(op, &body).ok_or_else(invalid)?;
            let wait = shared.limits.backend.min(deadline.saturating_duration_since(Instant::now()));
            match shared.backend.call(op, payload, wait) {
                Ok(data) => Ok(Reply::ok(json!({ "ok": true, "data": data }))),
                Err(BackendError::Timeout) => Err(Reply::error(503, "timeout")),
                Err(BackendError::Failed) => Err(Reply::error(503, "failed")),
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::AtomicU64;

    const ORIGIN: &str = "chrome-extension://abcdefghijklmnopabcdefghijklmnop";
    const OTHER: &str = "chrome-extension://ponmlkjihgfedcbaponmlkjihgfedcba";
    const NONCE: &str = "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff";

    /// Fa le veci del frontend: salva per uuid, così un doppione si vede.
    #[derive(Default)]
    struct Fake {
        clock: AtomicU64,
        saved: Mutex<Vec<String>>,
        calls: AtomicUsize,
        silent: AtomicBool,
        broken_store: AtomicBool,
    }

    impl Backend for Fake {
        fn call(&self, op: Op, payload: Value, wait: Duration) -> Result<Value, BackendError> {
            self.calls.fetch_add(1, Ordering::SeqCst);
            if self.silent.load(Ordering::SeqCst) {
                std::thread::sleep(wait);
                return Err(BackendError::Timeout);
            }
            if op == Op::Add {
                let id = payload["requestId"].as_str().unwrap().to_string();
                let mut saved = lock(&self.saved);
                if !saved.contains(&id) {
                    saved.push(id);
                }
            }
            Ok(json!({ "op": op.name() }))
        }
        fn save(&self, _: &Association) -> bool {
            !self.broken_store.load(Ordering::SeqCst)
        }
        fn now(&self) -> u64 {
            self.clock.load(Ordering::SeqCst)
        }
        fn changed(&self) {}
    }

    struct Rig {
        server: Server,
        fake: Arc<Fake>,
        auth: Arc<Mutex<Auth>>,
    }

    /// Porte libere scelte dal sistema.
    fn free_ports(n: usize) -> Vec<u16> {
        let held: Vec<TcpListener> = (0..n).map(|_| TcpListener::bind("127.0.0.1:0").unwrap()).collect();
        held.iter().map(|l| l.local_addr().unwrap().port()).collect()
    }

    fn rig_with(limits: Limits) -> Rig {
        let fake = Arc::new(Fake::default());
        let auth = Arc::new(Mutex::new(Auth::default()));
        // tra il rilascio e il bind un'altra prova può prendere la porta: ce n'è più d'una
        let server = Server::start(&free_ports(4), None, auth.clone(), fake.clone(), limits).unwrap();
        Rig { server, fake, auth }
    }

    fn rig() -> Rig {
        rig_with(Limits::default())
    }

    fn raw(port: u16, bytes: &[u8]) -> (u16, String, Value) {
        let mut s = TcpStream::connect(("127.0.0.1", port)).unwrap();
        s.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
        let _ = s.write_all(bytes);
        let mut out = Vec::new();
        let _ = s.read_to_end(&mut out);
        let text = String::from_utf8_lossy(&out).into_owned();
        let (head, body) = text.split_once("\r\n\r\n").unwrap_or((&text, ""));
        let status = head.split(' ').nth(1).and_then(|s| s.parse().ok()).unwrap_or(0);
        (status, head.to_ascii_lowercase(), serde_json::from_str(body).unwrap_or(Value::Null))
    }

    struct Req<'a> {
        method: &'a str,
        path: &'a str,
        host: Option<String>,
        origin: Option<&'a str>,
        kind: &'a str,
        token: Option<&'a str>,
        body: String,
        extra: &'a str,
    }

    impl<'a> Req<'a> {
        fn new(path: &'a str, token: Option<&'a str>, body: Value) -> Self {
            Self { method: "POST", path, host: None, origin: Some(ORIGIN), kind: "application/json", token, body: body.to_string(), extra: "" }
        }
        fn send(&self, port: u16) -> (u16, String, Value) {
            let mut head = format!("{} {} HTTP/1.1\r\nHost: {}\r\n", self.method, self.path, self.host.clone().unwrap_or(format!("127.0.0.1:{port}")));
            if let Some(o) = self.origin {
                head += &format!("Origin: {o}\r\n");
            }
            if let Some(t) = self.token {
                head += &format!("Authorization: Bearer {t}\r\n");
            }
            head += &format!("Content-Type: {}\r\nContent-Length: {}\r\n{}\r\n", self.kind, self.body.len(), self.extra);
            raw(port, (head + &self.body).as_bytes())
        }
    }

    impl Rig {
        fn port(&self) -> u16 {
            self.server.port()
        }
        fn code(&self) -> String {
            lock(&self.auth).start_pairing(self.fake.now()).unwrap().0
        }
        fn pair(&self) -> String {
            let code = self.code();
            let (status, _, body) = Req::new("/v1/pair", None, json!({ "code": code, "browser": "chrome" })).send(self.port());
            assert_eq!(status, 200);
            body["token"].as_str().unwrap().to_string()
        }
        fn proof(&self, port: u16) -> Value {
            Req::new("/v1/hello", None, json!({ "nonce": NONCE })).send(port).2["proof"].clone()
        }
    }

    fn product(id: u8) -> Value {
        json!({ "requestId": format!("0f8fad5b-d9cb-469f-a165-7086772895{id:02x}"), "cartId": 1, "name": "Cuffie", "priceCents": 18900, "currency": "EUR", "url": "https://www.amazon.it/dp/B0" })
    }

    fn error(reply: &(u16, String, Value)) -> (u16, &str) {
        (reply.0, reply.2["error"].as_str().unwrap_or(""))
    }

    #[test]
    fn associazione_e_aggiunta() {
        let r = rig();
        let token = r.pair();
        let reply = Req::new("/v1/add", Some(&token), product(1)).send(r.port());
        assert_eq!((reply.0, &reply.2["ok"]), (200, &json!(true)));
        assert!(reply.1.contains(&format!("access-control-allow-origin: {ORIGIN}")));
        assert!(!reply.1.contains("allow-origin: *"));
    }

    #[test]
    fn stesso_prodotto_due_volte() {
        let r = rig();
        let token = r.pair();
        for _ in 0..2 {
            assert_eq!(Req::new("/v1/add", Some(&token), product(1)).send(r.port()).0, 200);
        }
        assert_eq!(lock(&r.fake.saved).len(), 1);
    }

    #[test]
    fn token_mancante_sbagliato_e_revocato() {
        let r = rig();
        assert_eq!(error(&Req::new("/v1/carts", None, json!({})).send(r.port())), (401, "not_paired"));
        let token = r.pair();
        assert_eq!(error(&Req::new("/v1/carts", None, json!({})).send(r.port())), (401, "token"));
        assert_eq!(error(&Req::new("/v1/carts", Some(&"0".repeat(64)), json!({})).send(r.port())), (401, "token"));
        assert_eq!(Req::new("/v1/carts", Some(&token), json!({})).send(r.port()).0, 200);
        lock(&r.auth).association = None;
        assert_eq!(error(&Req::new("/v1/carts", Some(&token), json!({})).send(r.port())), (401, "not_paired"));
        // una nuova associazione toglie valore al token vecchio
        let new = r.pair();
        assert_eq!(error(&Req::new("/v1/carts", Some(&token), json!({})).send(r.port())), (401, "token"));
        assert_eq!(Req::new("/v1/carts", Some(&new), json!({})).send(r.port()).0, 200);
        assert_eq!(r.fake.calls.load(Ordering::SeqCst), 2);
    }

    #[test]
    fn host_e_origin_estranei() {
        let r = rig();
        let token = r.pair();
        for host in ["localhost", "127.0.0.1", "evil.example", "0.0.0.0"] {
            let host = if host == "127.0.0.1" { host.to_string() } else { format!("{host}:{}", r.port()) };
            let mut q = Req::new("/v1/add", Some(&token), product(1));
            q.host = Some(host);
            assert_eq!(error(&q.send(r.port())), (403, "host"));
        }
        for origin in [None, Some("null"), Some("https://www.amazon.it"), Some("http://127.0.0.1:5173"), Some(OTHER)] {
            let mut q = Req::new("/v1/add", Some(&token), product(1));
            q.origin = origin;
            let reply = q.send(r.port());
            assert_eq!(error(&reply), (403, "origin"));
            assert!(!reply.1.contains("access-control-allow-origin"));
        }
        assert_eq!(r.fake.calls.load(Ordering::SeqCst), 0);
    }

    #[test]
    fn codice_scaduto_e_troppi_tentativi() {
        let r = rig();
        let pair = |code: &str| Req::new("/v1/pair", None, json!({ "code": code, "browser": "chrome" })).send(r.port());
        assert_eq!(error(&pair("123456")), (403, "no_code"));
        let code = r.code();
        r.fake.clock.fetch_add(super::super::auth::CODE_TTL_MS, Ordering::SeqCst);
        assert_eq!(error(&pair(&code)), (403, "no_code"));
        let code = r.code();
        let wrong = if code == "000000" { "111111" } else { "000000" };
        for _ in 0..4 {
            assert_eq!(error(&pair(wrong)), (403, "wrong_code"));
        }
        assert_eq!(error(&pair(wrong)), (403, "blocked"));
        assert_eq!(error(&pair(&code)), (403, "no_code"));
        assert!(lock(&r.auth).association.is_none());
    }

    #[test]
    fn archivio_sicuro_rotto_niente_associazione() {
        let r = rig();
        r.fake.broken_store.store(true, Ordering::SeqCst);
        let code = r.code();
        assert_eq!(error(&Req::new("/v1/pair", None, json!({ "code": code, "browser": "chrome" })).send(r.port())), (503, "store"));
        assert!(lock(&r.auth).association.is_none());
    }

    #[test]
    fn richieste_troppo_grandi() {
        let r = rig();
        let token = r.pair();
        let mut q = Req::new("/v1/add", Some(&token), json!({}));
        q.body = "x".repeat(MAX_BODY + 1);
        assert_eq!(error(&q.send(r.port())), (413, "too_large"));
        let long = format!("X-Lungo: {}\r\n", "a".repeat(MAX_HEAD));
        let mut q = Req::new("/v1/carts", Some(&token), json!({}));
        q.extra = &long;
        assert_eq!(q.send(r.port()).0, 431);
        let many = "X-A: 1\r\n".repeat(MAX_HEADERS);
        let mut q = Req::new("/v1/carts", Some(&token), json!({}));
        q.extra = &many;
        assert_eq!(q.send(r.port()).0, 431);
        assert_eq!(r.fake.calls.load(Ordering::SeqCst), 0);
    }

    #[test]
    fn richieste_malformate() {
        let r = rig();
        let token = r.pair();
        let send = |f: &dyn Fn(&mut Req)| {
            let mut q = Req::new("/v1/carts", Some(&token), json!({}));
            f(&mut q);
            q.send(r.port()).0
        };
        assert_eq!(send(&|q| q.method = "GET"), 405);
        assert_eq!(send(&|q| q.method = "DELETE"), 405);
        assert_eq!(send(&|q| q.path = "/v1/items"), 404);
        assert_eq!(send(&|q| q.kind = "text/plain"), 415);
        assert_eq!(send(&|q| q.kind = "application/x-www-form-urlencoded"), 415);
        assert_eq!(send(&|q| q.extra = "Transfer-Encoding: chunked\r\n"), 400);
        assert_eq!(send(&|q| q.extra = "Content-Length: 2\r\n"), 400);
        assert_eq!(send(&|q| q.extra = "Host: evil.example\r\n"), 400);
        assert_eq!(send(&|q| q.extra = "Origin: https://evil.example\r\n"), 400);
        assert_eq!(send(&|q| q.body = "{".into()), 400);
        assert_eq!(send(&|q| q.body = "[]x".into()), 400);
        assert_eq!(raw(r.port(), b"ciao\r\n\r\n").0, 400);
        assert_eq!(raw(r.port(), format!("POST /v1/hello HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nOrigin: {ORIGIN}\r\nContent-Type: application/json\r\n\r\n", r.port()).as_bytes()).0, 411);
        assert_eq!(r.fake.calls.load(Ordering::SeqCst), 0);
    }

    #[test]
    fn preflight_solo_per_l_origine_ammessa() {
        let r = rig();
        r.pair();
        let ask = |origin| {
            let mut q = Req::new("/v1/add", None, json!({}));
            q.method = "OPTIONS";
            q.origin = Some(origin);
            q.send(r.port())
        };
        let ok = ask(ORIGIN);
        assert_eq!(ok.0, 204);
        assert!(ok.1.contains("access-control-allow-headers: authorization, content-type"));
        for origin in [OTHER, "https://www.amazon.it"] {
            let no = ask(origin);
            assert_eq!(no.0, 403);
            assert!(!no.1.contains("access-control"));
        }
    }

    #[test]
    fn richiesta_lenta() {
        let r = rig_with(Limits { total: Duration::from_millis(300), backend: Duration::from_millis(200) });
        let started = Instant::now();
        assert_eq!(raw(r.port(), b"POST /v1/hello HTTP/1.1\r\nHost:").0, 408);
        assert!(started.elapsed() < Duration::from_secs(3));
    }

    #[test]
    fn il_frontend_non_risponde() {
        let r = rig_with(Limits { total: Duration::from_secs(2), backend: Duration::from_millis(150) });
        let token = r.pair();
        r.fake.silent.store(true, Ordering::SeqCst);
        assert_eq!(error(&Req::new("/v1/add", Some(&token), product(1)).send(r.port())), (503, "timeout"));
        r.fake.silent.store(false, Ordering::SeqCst);
        assert_eq!(Req::new("/v1/add", Some(&token), product(1)).send(r.port()).0, 200);
    }

    #[test]
    fn troppe_richieste() {
        let r = rig();
        let token = r.pair();
        // chi non ha il token esaurisce solo la sua quota
        for _ in 0..RATE_OPEN + 3 {
            Req::new("/v1/carts", Some("no"), json!({})).send(r.port());
        }
        assert_eq!(error(&Req::new("/v1/carts", Some("no"), json!({})).send(r.port())), (429, "rate"));
        for _ in 0..RATE_TRUSTED {
            assert_eq!(Req::new("/v1/carts", Some(&token), json!({})).send(r.port()).0, 200);
        }
        assert_eq!(error(&Req::new("/v1/carts", Some(&token), json!({})).send(r.port())), (429, "rate"));
        r.fake.clock.fetch_add(60_000, Ordering::SeqCst);
        assert_eq!(Req::new("/v1/carts", Some(&token), json!({})).send(r.port()).0, 200);
    }

    #[test]
    fn troppe_connessioni_non_bloccano_per_sempre() {
        let r = rig_with(Limits { total: Duration::from_millis(500), backend: Duration::from_millis(200) });
        let idle: Vec<TcpStream> = (0..MAX_CONNECTIONS).map(|_| TcpStream::connect(("127.0.0.1", r.port())).unwrap()).collect();
        std::thread::sleep(Duration::from_millis(100));
        assert_eq!(Req::new("/v1/hello", None, json!({ "nonce": NONCE })).send(r.port()).0, 0);
        drop(idle);
        std::thread::sleep(Duration::from_millis(900));
        assert_eq!(Req::new("/v1/hello", None, json!({ "nonce": NONCE })).send(r.port()).0, 200);
    }

    #[test]
    fn porte_occupate() {
        let start = |ports: &[u16], preferred| Server::start(ports, preferred, Arc::default(), Arc::new(Fake::default()), Limits::default());
        let busy = TcpListener::bind("127.0.0.1:0").unwrap();
        let taken = busy.local_addr().unwrap().port();
        assert!(start(&[taken], None).is_none());
        let free = free_ports(1)[0];
        let server = start(&[taken, free], Some(taken)).unwrap();
        assert_eq!(server.port(), free);
        // due app aperte (due utenti sullo stesso PC): la seconda non ruba la porta alla prima
        assert!(start(&[taken, free], None).is_none());
        drop(server);
        // chiusa la prima, la porta torna libera
        assert_eq!(start(&[taken, free], None).unwrap().port(), free);
        // una preferita fuori elenco non conta
        assert!(start(&[taken], Some(free)).is_none());
    }

    #[test]
    fn porta_cambiata_associazione_valida() {
        let r = rig();
        let token = r.pair();
        let old = r.port();
        let Rig { server, fake, auth } = r;
        drop(server);
        let _busy = TcpListener::bind(("127.0.0.1", old)).unwrap();
        let mut ports = vec![old];
        ports.extend(free_ports(3));
        let server = Server::start(&ports, Some(old), auth.clone(), fake.clone(), Limits::default()).unwrap();
        assert_ne!(server.port(), old);
        assert_eq!(Req::new("/v1/carts", Some(&token), json!({})).send(server.port()).0, 200);
    }

    #[test]
    fn hello_smaschera_un_programma_estraneo() {
        let r = rig();
        assert_eq!(r.proof(r.port()), Value::Null);
        r.pair();
        let association = lock(&r.auth).association.clone().unwrap();
        // ciò che calcola l'estensione, per la porta a cui si è collegata
        assert_eq!(r.proof(r.port()), json!(association.proof(NONCE, r.port())));
        // un programma su un'altra porta gira la domanda all'app vera: la risposta vale per la porta sbagliata
        let fake_port = r.port().wrapping_add(1);
        assert_ne!(r.proof(r.port()), json!(association.proof(NONCE, fake_port)));
        // un'altra estensione non sa nemmeno che c'è un'associazione
        let mut q = Req::new("/v1/hello", None, json!({ "nonce": NONCE }));
        q.origin = Some(OTHER);
        assert_eq!(q.send(r.port()).2["paired"], json!(false));
    }

    #[test]
    fn ascolta_solo_su_questo_pc() {
        let r = rig();
        // l'indirizzo di rete di questa macchina, se c'è (connect UDP non manda niente)
        let lan = std::net::UdpSocket::bind("0.0.0.0:0").and_then(|s| s.connect("192.0.2.1:9").and_then(|_| s.local_addr()));
        if let Ok(addr) = lan {
            if !addr.ip().is_loopback() && !addr.ip().is_unspecified() {
                assert!(TcpStream::connect_timeout(&SocketAddr::new(addr.ip(), r.port()), Duration::from_millis(800)).is_err());
            }
        }
    }
}
