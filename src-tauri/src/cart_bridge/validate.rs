//! Controllo campo per campo di ciò che manda l'estensione: tipi, elenchi chiusi, lunghezze. Tutto non fidato. Il
//! frontend ricontrolla (`src/widgets/cart/lib/bridge.ts`). Puro.

use std::collections::BTreeMap;

use base64::Engine;
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use serde_json::Value;

use super::auth::BROWSERS;

pub const MAX_PHOTO_BYTES: usize = 1024 * 1024;
const MAX_CENTS: i64 = 1_000_000_000;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Op {
    Hello,
    Pair,
    Carts,
    Check,
    Add,
    Price,
    Undo,
}

impl Op {
    /// Elenco chiuso: qualunque altro percorso è 404.
    pub fn from_path(path: &str) -> Option<Self> {
        Some(match path {
            "/v1/hello" => Self::Hello,
            "/v1/pair" => Self::Pair,
            "/v1/carts" => Self::Carts,
            "/v1/check" => Self::Check,
            "/v1/add" => Self::Add,
            "/v1/price" => Self::Price,
            "/v1/undo" => Self::Undo,
            _ => return None,
        })
    }

    pub fn name(self) -> &'static str {
        match self {
            Self::Hello => "hello",
            Self::Pair => "pair",
            Self::Carts => "carts",
            Self::Check => "check",
            Self::Add => "add",
            Self::Price => "price",
            Self::Undo => "undo",
        }
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Hello {
    pub nonce: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Pair {
    pub code: String,
    pub browser: String,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Empty {}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Check {
    url: String,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Price {
    url: String,
    price_cents: i64,
    currency: String,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Undo {
    request_id: String,
}

fn one() -> i64 {
    1
}

fn medium() -> String {
    "media".into()
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Add {
    request_id: String,
    cart_id: Option<i64>,
    name: String,
    price_cents: Option<i64>,
    currency: String,
    #[serde(default)]
    shop: String,
    url: String,
    #[serde(default = "one")]
    quantity: i64,
    #[serde(default = "medium")]
    priority: String,
    #[serde(default)]
    note: String,
    #[serde(default)]
    values: BTreeMap<String, String>,
    /// Immagine in base64, senza prefisso `data:`.
    photo: Option<String>,
}

fn text(value: &str, max: usize, newlines: bool) -> bool {
    value.chars().count() <= max && !value.chars().any(|c| c.is_control() && !(newlines && c == '\n'))
}

fn uuid(value: &str) -> bool {
    value.len() == 36
        && value.bytes().enumerate().all(|(i, b)| match i {
            8 | 13 | 18 | 23 => b == b'-',
            _ => b.is_ascii_digit() || (b'a'..=b'f').contains(&b),
        })
}

fn web_link(value: &str) -> bool {
    if value.len() > 2000 || value.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return false;
    }
    tauri::Url::parse(value).is_ok_and(|u| {
        matches!(u.scheme(), "http" | "https") && u.username().is_empty() && u.password().is_none() && u.host_str().is_some_and(|h| h.contains('.'))
    })
}

fn currency(value: &str) -> bool {
    matches!(value, "EUR" | "USD" | "GBP" | "CHF" | "JPY" | "CNY")
}

fn cents(value: i64) -> bool {
    (0..=MAX_CENTS).contains(&value)
}

/// JPEG, PNG o WebP dai primi byte. SVG e tutto il resto no.
fn photo(value: &str) -> bool {
    if value.len() > MAX_PHOTO_BYTES.div_ceil(3) * 4 {
        return false;
    }
    let Ok(bytes) = base64::engine::general_purpose::STANDARD.decode(value) else {
        return false;
    };
    bytes.starts_with(&[0xff, 0xd8, 0xff])
        || bytes.starts_with(b"\x89PNG\r\n\x1a\n")
        || (bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP"))
}

fn field_values(values: &BTreeMap<String, String>) -> bool {
    values.len() <= 30
        && values
            .iter()
            .all(|(k, v)| !k.is_empty() && k.len() <= 64 && k.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-') && text(v, 200, false))
}

fn parse<T: DeserializeOwned>(body: &[u8]) -> Option<T> {
    serde_json::from_slice(body).ok()
}

pub fn hello(body: &[u8]) -> Option<Hello> {
    parse::<Hello>(body).filter(|h| h.nonce.len() == 64 && h.nonce.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)))
}

pub fn pair(body: &[u8]) -> Option<Pair> {
    parse::<Pair>(body).filter(|p| p.code.len() == 6 && p.code.bytes().all(|b| b.is_ascii_digit()) && BROWSERS.contains(&p.browser.as_str()))
}

fn checked<T: DeserializeOwned + Serialize>(body: &[u8], valid: impl Fn(&T) -> bool) -> Option<Value> {
    parse::<T>(body).filter(valid).and_then(|v| serde_json::to_value(v).ok())
}

/// Il contenuto da passare al frontend, o None se qualcosa non torna. `hello` e `pair` non arrivano fin qui.
pub fn payload(op: Op, body: &[u8]) -> Option<Value> {
    match op {
        Op::Hello | Op::Pair => None,
        Op::Carts => checked::<Empty>(body, |_| true),
        Op::Check => checked::<Check>(body, |c| web_link(&c.url)),
        Op::Price => checked::<Price>(body, |p| web_link(&p.url) && cents(p.price_cents) && currency(&p.currency)),
        Op::Undo => checked::<Undo>(body, |u| uuid(&u.request_id)),
        Op::Add => checked::<Add>(body, |a| {
            uuid(&a.request_id)
                && a.cart_id.is_none_or(|id| id > 0)
                && !a.name.trim().is_empty()
                && text(&a.name, 300, false)
                && a.price_cents.is_none_or(cents)
                && currency(&a.currency)
                && text(&a.shop, 80, false)
                && web_link(&a.url)
                && (1..=99).contains(&a.quantity)
                && matches!(a.priority.as_str(), "alta" | "media" | "bassa")
                && text(&a.note, 1000, true)
                && field_values(&a.values)
                && a.photo.as_deref().is_none_or(photo)
        }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn add(patch: Value) -> Option<Value> {
        let mut base = json!({ "requestId": "0f8fad5b-d9cb-469f-a165-70867728950e", "cartId": 1, "name": "Cuffie", "priceCents": 18900, "currency": "EUR", "url": "https://www.amazon.it/dp/B0" });
        for (k, v) in patch.as_object().unwrap() {
            base[k] = v.clone();
        }
        payload(Op::Add, base.to_string().as_bytes())
    }

    #[test]
    fn prodotto_valido_con_i_valori_di_partenza() {
        let v = add(json!({})).unwrap();
        assert_eq!((v["quantity"].as_i64(), v["priority"].as_str(), v["note"].as_str()), (Some(1), Some("media"), Some("")));
        assert!(add(json!({ "cartId": null, "priceCents": null, "note": "riga 1\nriga 2", "values": { "0f8f-a": "Papà" } })).is_some());
    }

    #[test]
    fn ogni_campo_ha_i_suoi_limiti() {
        for bad in [
            json!({ "requestId": "1" }), json!({ "requestId": "0F8FAD5B-D9CB-469F-A165-70867728950E" }), json!({ "cartId": 0 }), json!({ "cartId": "1" }),
            json!({ "name": "  " }), json!({ "name": "x".repeat(301) }), json!({ "name": "a\u{0}b" }), json!({ "priceCents": -1 }), json!({ "priceCents": 12.5 }),
            json!({ "priceCents": 1_000_000_001_i64 }), json!({ "currency": "BTC" }), json!({ "shop": "x".repeat(81) }), json!({ "url": "javascript:alert(1)" }),
            json!({ "url": "file:///c:/x" }), json!({ "url": "https://localhost/x" }), json!({ "url": "https://u:p@x.it/" }), json!({ "url": format!("https://x.it/{}", "a".repeat(2000)) }),
            json!({ "quantity": 0 }), json!({ "quantity": 100 }), json!({ "priority": "urgente" }), json!({ "note": "x".repeat(1001) }), json!({ "values": { "a b": "x" } }),
            json!({ "values": { "a": 3 } }), json!({ "values": { "a": "x".repeat(201) } }), json!({ "sql": "DROP TABLE" }),
        ] {
            assert!(add(bad.clone()).is_none(), "{bad}");
        }
    }

    #[test]
    fn foto_dai_primi_byte() {
        let b64 = |b: &[u8]| base64::engine::general_purpose::STANDARD.encode(b);
        assert!(add(json!({ "photo": b64(&[0xff, 0xd8, 0xff, 0xe0]) })).is_some());
        assert!(add(json!({ "photo": b64(b"\x89PNG\r\n\x1a\n000") })).is_some());
        assert!(add(json!({ "photo": b64(b"RIFF0000WEBP") })).is_some());
        for bad in [b64(b"<svg xmlns='http://www.w3.org/2000/svg'/>"), b64(b"RIFF"), "non base64!".into(), "data:image/png;base64,AAAA".into(), String::new()] {
            assert!(add(json!({ "photo": bad })).is_none());
        }
        let mut big = vec![0u8; MAX_PHOTO_BYTES + 3];
        big[..3].copy_from_slice(&[0xff, 0xd8, 0xff]);
        assert!(add(json!({ "photo": b64(&big) })).is_none());
    }

    #[test]
    fn altre_operazioni() {
        assert!(payload(Op::Carts, b"{}").is_some());
        assert!(payload(Op::Carts, b"{\"a\":1}").is_none());
        assert!(payload(Op::Check, br#"{"url":"https://it.aliexpress.com/item/1.html"}"#).is_some());
        assert!(payload(Op::Price, br#"{"url":"https://x.it/","priceCents":null,"currency":"EUR"}"#).is_none());
        assert!(payload(Op::Undo, br#"{"requestId":"0f8fad5b-d9cb-469f-a165-70867728950e"}"#).is_some());
        assert!(payload(Op::Hello, br#"{"nonce":"aa"}"#).is_none());
        assert!(hello(format!("{{\"nonce\":\"{}\"}}", "a1".repeat(32)).as_bytes()).is_some());
        assert!(hello(br#"{"nonce":"aa"}"#).is_none());
        assert!(pair(br#"{"code":"012345","browser":"chrome"}"#).is_some());
        assert!(pair(br#"{"code":"12345a","browser":"chrome"}"#).is_none());
        assert!(pair(br#"{"code":"012345","browser":"<b>"}"#).is_none());
        for path in ["/", "/v1", "/v1/add/", "/v1/items", "/v1/add?x=1", "/v1/../v1/add"] {
            assert!(Op::from_path(path).is_none(), "{path}");
        }
    }
}
