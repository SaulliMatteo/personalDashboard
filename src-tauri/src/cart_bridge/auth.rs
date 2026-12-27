//! Associazione tra l'app e l'estensione: codice breve, token, impronta (hash) e prova di identità dell'app.
//! Puro: l'orologio (`now`, millisecondi) arriva da fuori. Codice e token non vanno mai nei log né negli errori.

use hmac::{Hmac, Mac};
use sha2::{Digest, Sha256};
use subtle::ConstantTimeEq;

pub const CODE_TTL_MS: u64 = 3 * 60 * 1000;
pub const CODE_ATTEMPTS: u8 = 5;

/// Browser dichiarati dall'estensione, solo per scriverne il nome nelle impostazioni.
pub const BROWSERS: [&str; 6] = ["chrome", "edge", "opera", "brave", "firefox", "altro"];

/// Ciò che si conserva di un'associazione: mai il token, solo la sua impronta.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Association {
    pub origin: String,
    pub browser: String,
    pub since: u64,
    token_hash: [u8; 32],
}

pub fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn unhex32(text: &str) -> Option<[u8; 32]> {
    if text.len() != 64 || !text.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    let mut out = [0u8; 32];
    for (i, byte) in out.iter_mut().enumerate() {
        *byte = u8::from_str_radix(&text[i * 2..i * 2 + 2], 16).ok()?;
    }
    Some(out)
}

/// `chrome-extension://<32 lettere a-p>` (Chrome, Edge, Opera, Brave) o `moz-extension://<uuid>` (Firefox).
pub fn is_extension_origin(origin: &str) -> bool {
    if let Some(id) = origin.strip_prefix("chrome-extension://") {
        return id.len() == 32 && id.bytes().all(|b| (b'a'..=b'p').contains(&b));
    }
    if let Some(id) = origin.strip_prefix("moz-extension://") {
        return id.len() == 36
            && id.bytes().enumerate().all(|(i, b)| match i {
                8 | 13 | 18 | 23 => b == b'-',
                _ => b.is_ascii_digit() || (b'a'..=b'f').contains(&b),
            });
    }
    false
}

impl Association {
    /// Una riga per l'archivio sicuro. Nessun campo può contenere il separatore.
    pub fn to_line(&self) -> String {
        format!("v1|{}|{}|{}|{}", self.origin, self.browser, self.since, hex(&self.token_hash))
    }

    /// Una riga rovinata vale come nessuna associazione.
    pub fn from_line(line: &str) -> Option<Self> {
        let parts: Vec<&str> = line.split('|').collect();
        let ["v1", origin, browser, since, hash] = parts[..] else {
            return None;
        };
        if !is_extension_origin(origin) || !BROWSERS.contains(&browser) {
            return None;
        }
        Some(Self { origin: origin.into(), browser: browser.into(), since: since.parse().ok()?, token_hash: unhex32(hash)? })
    }

    /// Confronto a tempo costante sulle impronte.
    pub fn accepts(&self, token: &str) -> bool {
        let hash: [u8; 32] = Sha256::digest(token.as_bytes()).into();
        bool::from(hash.ct_eq(&self.token_hash))
    }

    /// Prova che chi risponde è l'app associata: solo lei e l'estensione conoscono l'impronta del token. La porta è nel
    /// calcolo, così un altro programma non può girare all'app vera la domanda ricevuta sulla propria.
    pub fn proof(&self, nonce: &str, port: u16) -> String {
        let mut mac = Hmac::<Sha256>::new_from_slice(&self.token_hash).expect("HMAC accetta chiavi di ogni lunghezza");
        mac.update(format!("hello|{nonce}|{port}").as_bytes());
        hex(&mac.finalize().into_bytes())
    }
}

struct Pairing {
    code: String,
    expires: u64,
    left: u8,
}

#[derive(Debug, PartialEq, Eq, Clone, Copy)]
pub enum PairError {
    /// Nessun codice in corso: mai chiesto, scaduto, già usato o bloccato.
    NoCode,
    WrongCode,
    /// Ultimo tentativo sbagliato: il codice non vale più.
    Blocked,
    Random,
}

#[derive(Default)]
pub struct Auth {
    pub association: Option<Association>,
    pairing: Option<Pairing>,
}

/// Sei cifre, tutte ugualmente probabili (si scartano i valori oltre l'ultimo multiplo di un milione).
fn new_code() -> Option<String> {
    const LIMIT: u32 = u32::MAX - u32::MAX % 1_000_000;
    loop {
        let mut raw = [0u8; 4];
        getrandom::fill(&mut raw).ok()?;
        let n = u32::from_le_bytes(raw);
        if n < LIMIT {
            return Some(format!("{:06}", n % 1_000_000));
        }
    }
}

impl Auth {
    /// Un codice nuovo; quello di prima non vale più.
    pub fn start_pairing(&mut self, now: u64) -> Option<(String, u64)> {
        let code = new_code()?;
        let expires = now + CODE_TTL_MS;
        self.pairing = Some(Pairing { code: code.clone(), expires, left: CODE_ATTEMPTS });
        Some((code, expires))
    }

    pub fn cancel_pairing(&mut self) {
        self.pairing = None;
    }

    /// Codice e scadenza da mostrare nelle impostazioni.
    pub fn pairing(&mut self, now: u64) -> Option<(String, u64)> {
        if self.pairing.as_ref().is_some_and(|p| now >= p.expires) {
            self.pairing = None;
        }
        self.pairing.as_ref().map(|p| (p.code.clone(), p.expires))
    }

    /// Codice giusto → token (da mandare una volta sola) e associazione da salvare. Il codice si consuma comunque.
    pub fn try_pair(&mut self, origin: &str, browser: &str, code: &str, now: u64) -> Result<(String, Association), PairError> {
        if self.pairing(now).is_none() {
            return Err(PairError::NoCode);
        }
        let pairing = self.pairing.as_mut().ok_or(PairError::NoCode)?;
        if !bool::from(pairing.code.as_bytes().ct_eq(code.as_bytes())) {
            pairing.left -= 1;
            if pairing.left == 0 {
                self.pairing = None;
                return Err(PairError::Blocked);
            }
            return Err(PairError::WrongCode);
        }
        self.pairing = None;
        let mut raw = [0u8; 32];
        getrandom::fill(&mut raw).map_err(|_| PairError::Random)?;
        let token = hex(&raw);
        let token_hash = Sha256::digest(token.as_bytes()).into();
        Ok((token, Association { origin: origin.into(), browser: browser.into(), since: now, token_hash }))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const ORIGIN: &str = "chrome-extension://abcdefghijklmnopabcdefghijklmnop";

    fn wrong(code: &str) -> &'static str {
        if code == "000000" { "111111" } else { "000000" }
    }

    #[test]
    fn origini_delle_estensioni() {
        assert!(is_extension_origin(ORIGIN));
        assert!(is_extension_origin("moz-extension://0f8fad5b-d9cb-469f-a165-70867728950e"));
        for bad in ["", "null", "https://amazon.it", "chrome-extension://", "chrome-extension://abcdefghijklmnopabcdefghijklmnoz",
            "chrome-extension://abcdefghijklmnopabcdefghijklmnop/", "chrome-extension://ABCDEFGHIJKLMNOPABCDEFGHIJKLMNOP", "moz-extension://0f8fad5bd9cb469fa16570867728950eabcd"] {
            assert!(!is_extension_origin(bad), "{bad}");
        }
    }

    #[test]
    fn codice_giusto_una_volta_sola() {
        let mut auth = Auth::default();
        assert_eq!(auth.try_pair(ORIGIN, "chrome", "123456", 0).unwrap_err(), PairError::NoCode);
        let (code, _) = auth.start_pairing(1000).unwrap();
        assert!(code.len() == 6 && code.bytes().all(|b| b.is_ascii_digit()));
        let (token, association) = auth.try_pair(ORIGIN, "chrome", &code, 2000).unwrap();
        assert_eq!(token.len(), 64);
        assert!(association.accepts(&token));
        assert!(!association.accepts(&token[..63]) && !association.accepts(""));
        assert_eq!(auth.try_pair(ORIGIN, "chrome", &code, 2001).unwrap_err(), PairError::NoCode);
    }

    #[test]
    fn codice_scaduto() {
        let mut auth = Auth::default();
        let (code, expires) = auth.start_pairing(0).unwrap();
        assert!(auth.pairing(expires - 1).is_some());
        assert_eq!(auth.try_pair(ORIGIN, "chrome", &code, expires).unwrap_err(), PairError::NoCode);
        assert!(auth.pairing(expires).is_none());
    }

    #[test]
    fn troppi_tentativi_bloccano_anche_il_codice_giusto() {
        let mut auth = Auth::default();
        let (code, _) = auth.start_pairing(0).unwrap();
        for _ in 0..CODE_ATTEMPTS - 1 {
            assert_eq!(auth.try_pair(ORIGIN, "chrome", wrong(&code), 1).unwrap_err(), PairError::WrongCode);
        }
        assert_eq!(auth.try_pair(ORIGIN, "chrome", wrong(&code), 1).unwrap_err(), PairError::Blocked);
        assert_eq!(auth.try_pair(ORIGIN, "chrome", &code, 1).unwrap_err(), PairError::NoCode);
    }

    #[test]
    fn archivio_senza_token() {
        let mut auth = Auth::default();
        let (code, _) = auth.start_pairing(0).unwrap();
        let (token, a) = auth.try_pair(ORIGIN, "edge", &code, 7).unwrap();
        let line = a.to_line();
        assert!(!line.contains(&token));
        assert_eq!(Association::from_line(&line), Some(a));
        for bad in ["", "v1", "v2|a|b|1|c", &line[..line.len() - 1], &line.replace("chrome-extension", "https"), &line.replace("edge", "boh")] {
            assert_eq!(Association::from_line(bad), None);
        }
    }

    #[test]
    fn la_prova_dipende_da_nonce_porta_e_token() {
        let pair = || {
            let mut auth = Auth::default();
            let (code, _) = auth.start_pairing(0).unwrap();
            auth.try_pair(ORIGIN, "chrome", &code, 0).unwrap().1
        };
        let (a, b) = (pair(), pair());
        assert_eq!(a.proof("aa", 1000), a.proof("aa", 1000));
        assert_ne!(a.proof("aa", 1000), a.proof("ab", 1000));
        assert_ne!(a.proof("aa", 1000), a.proof("aa", 1001));
        assert_ne!(a.proof("aa", 1000), b.proof("aa", 1000));
    }
}
