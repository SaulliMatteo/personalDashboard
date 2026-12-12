//! Scomposizione delle email (MIME) e piccoli aiuti puri di In arrivo: niente rete, provati con `cargo test --lib mail`.
//!
//! Tutto quello che esce di qui è **non fidato**: l'HTML lo ripulisce il frontend prima di mostrarlo
//! (`core/mail/mailHtml.ts`), i testi corti li togliamo dai caratteri di controllo e li accorciamo.

use mail_parser::{MessageParser, MimeHeaders, PartType};
use serde::Serialize;

/// Testo semplice tenuto per un'email (caratteri).
const MAX_TEXT: usize = 200_000;
/// HTML tenuto per un'email (byte, tagliato su un confine di carattere).
const MAX_HTML: usize = 600_000;
const MAX_SUBJECT: usize = 500;
const MAX_NAME: usize = 200;
const MAX_ADDR: usize = 320;
const MAX_SNIPPET: usize = 180;
const MAX_ATTACHMENTS: usize = 30;

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Attachment {
    pub name: String,
    pub size: u64,
}

/// Un'email come la riceve il frontend.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MailMessage {
    pub uid: u32,
    pub from_name: String,
    pub from_addr: String,
    pub subject: String,
    /// Millisecondi dall'epoca (Date dell'email, se manca l'arrivo sul server).
    pub date_ms: i64,
    pub snippet: String,
    pub text: Option<String>,
    pub html: Option<String>,
    pub attachments: Vec<Attachment>,
    /// Troppo grande per scaricarla: solo l'intestazione, si legge sul sito.
    pub too_big: bool,
    /// Id di Gmail in esadecimale (per "Apri in Gmail").
    pub web_id: Option<String>,
}

/// Caratteri invisibili che cambiano il verso del testo o non occupano spazio: con questi un mittente può fingersi
/// un altro ("moc.nozama" scritto al contrario), quindi si tolgono.
fn is_invisible(c: char) -> bool {
    matches!(c, '\u{200B}'..='\u{200F}' | '\u{202A}'..='\u{202E}' | '\u{2060}'..='\u{2069}' | '\u{FEFF}' | '\u{00AD}')
}

/// Toglie i caratteri di controllo (a capo compresi) e quelli invisibili, comprime gli spazi e accorcia.
pub fn clean_line(s: &str, max: usize) -> String {
    let mut out = String::new();
    let mut count = 0;
    let mut space = false;
    for c in s.chars() {
        if is_invisible(c) {
            continue;
        }
        if c.is_control() || c.is_whitespace() {
            space = count > 0;
            continue;
        }
        if count >= max {
            break;
        }
        if space {
            if count + 1 >= max {
                break;
            }
            out.push(' ');
            count += 1;
            space = false;
        }
        out.push(c);
        count += 1;
    }
    out
}

/// Primi `max` caratteri.
fn cut_chars(s: &str, max: usize) -> String {
    match s.char_indices().nth(max) {
        Some((i, _)) => s[..i].to_string(),
        None => s.to_string(),
    }
}

/// Primi `max` byte senza spezzare un carattere.
fn cut_bytes(s: &str, max: usize) -> String {
    if s.len() <= max {
        return s.to_string();
    }
    let mut end = max;
    while !s.is_char_boundary(end) {
        end -= 1;
    }
    s[..end].to_string()
}

/// Scompone un'email intera (`BODY[]`) o solo l'intestazione (`too_big`). `arrived_ms`: arrivo sul server
/// (INTERNALDATE), che fa da data quando c'è: la `Date` dell'email la scrive il mittente e può essere sbagliata (nel
/// futuro resterebbe in cima per sempre, troppo vecchia verrebbe buttata appena arrivata). `None` se i byte non sono
/// un'email.
pub fn parse_message(uid: u32, raw: &[u8], too_big: bool, arrived_ms: i64, web_id: Option<String>) -> Option<MailMessage> {
    let msg = MessageParser::default().parse(raw)?;
    let (from_name, from_addr) = msg
        .from()
        .and_then(|a| a.first())
        .map(|a| {
            (
                clean_line(a.name.as_deref().unwrap_or(""), MAX_NAME),
                clean_line(a.address.as_deref().unwrap_or(""), MAX_ADDR),
            )
        })
        .unwrap_or_default();
    let subject = clean_line(msg.subject().unwrap_or(""), MAX_SUBJECT);
    let date_ms = if arrived_ms > 0 {
        arrived_ms
    } else {
        msg.date().map(|d| d.to_timestamp().saturating_mul(1000)).filter(|ms| *ms > 0).unwrap_or(0)
    };

    let (text, html, attachments) = if too_big {
        (None, None, Vec::new())
    } else {
        // body_text converte da sola l'HTML in testo quando l'email ha solo HTML (serve all'anteprima)
        let text = msg.body_text(0).map(|t| cut_chars(&t, MAX_TEXT));
        let html = // una email solo testo ha come "HTML" il testo convertito: lì basta il testo
        if msg.html_part(0).is_some_and(|p| matches!(p.body, PartType::Html(_))) {
            msg.body_html(0).map(|h| cut_bytes(&h, MAX_HTML))
        } else {
            None
        };
        // solo gli allegati veri: le immagini dentro il testo (inline) delle newsletter no
        let attachments = msg
            .attachments()
            .filter(|p| match p.content_disposition() {
                Some(d) => d.is_attachment(),
                None => p.attachment_name().is_some(),
            })
            .take(MAX_ATTACHMENTS)
            .map(|p| Attachment {
                name: clean_line(p.attachment_name().unwrap_or("allegato"), MAX_NAME),
                size: p.len() as u64,
            })
            .collect();
        (text, html, attachments)
    };
    let snippet = clean_line(text.as_deref().unwrap_or(""), MAX_SNIPPET);

    Some(MailMessage { uid, from_name, from_addr, subject, date_ms, snippet, text, html, attachments, too_big, web_id })
}

/// Data IMAP (`12-Dec-2026`) di `days` giorni fa rispetto a `now_s` (secondi, UTC), per `SEARCH SINCE`.
pub fn imap_since(now_s: i64, days: u32) -> String {
    const MONTHS: [&str; 12] = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    let day = now_s.div_euclid(86_400) - i64::from(days);
    let (y, m, d) = civil_from_days(day);
    format!("{d}-{}-{y}", MONTHS[(m - 1) as usize])
}

/// Giorni dall'epoca → (anno, mese, giorno) del calendario gregoriano (algoritmo di Howard Hinnant).
fn civil_from_days(z: i64) -> (i64, u32, u32) {
    let z = z + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    (if m <= 2 { y + 1 } else { y }, m, d)
}

/// Da dove parte un giro.
#[derive(Debug, PartialEq)]
pub enum Start {
    /// Niente di nuovo (UIDNEXT non è andato oltre l'ultimo visto): nemmeno la ricerca.
    Nothing,
    /// Le email dopo questo UID.
    After(u32),
    /// Da capo: le email degli ultimi giorni (primo giro, o UIDVALIDITY cambiata).
    Reset,
}

/// `cursor` = (uid_validity, last_uid) salvati; `uid_validity` e `uid_next` = quelli della casella adesso.
/// Un server senza UIDVALIDITY (0) conta come uguale se anche prima era 0: altrimenti ogni giro ricomincerebbe.
pub fn start(cursor: Option<(u32, u32)>, uid_validity: u32, uid_next: Option<u32>) -> Start {
    match cursor {
        Some((v, last)) if v == uid_validity => {
            if uid_next.is_some_and(|n| n <= last.saturating_add(1)) {
                Start::Nothing
            } else {
                Start::After(last)
            }
        }
        _ => Start::Reset,
    }
}

/// Una email trovata, con la sua grandezza (None = il server non l'ha detta).
#[derive(Clone, Copy, Debug)]
pub struct Found {
    pub uid: u32,
    pub size: Option<u32>,
}

/// Cosa scaricare in questo giro e fin dove spostare il cursore.
#[derive(Debug, PartialEq)]
pub struct Choice {
    /// In ordine di UID; `true` = intera, `false` = solo l'intestazione.
    pub take: Vec<(u32, bool)>,
    pub last_uid: u32,
}

/// Al più `max_count` email e circa `max_bytes` per giro, così un giro lento non va in timeout e ricomincia sempre da
/// capo. Da capo si prendono le più nuove e il cursore va oltre tutte (le più vecchie restano fuori di proposito);
/// dopo il cursore si prendono le più vecchie e il cursore si ferma all'ultima presa: il resto arriva al giro dopo.
/// Grande (o senza grandezza) = oltre `big`: solo l'intestazione, contata 64 KB. Almeno una email per giro.
pub fn choose(found: &[Found], after: u32, reset: bool, max_count: usize, max_bytes: u64, big: u32) -> Choice {
    let mut list: Vec<Found> = found.iter().copied().filter(|f| f.uid > after).collect();
    list.sort_unstable_by_key(|f| f.uid);
    list.dedup_by_key(|f| f.uid);
    let newest = list.last().map(|f| f.uid);
    if reset {
        list.reverse();
    }
    let mut take = Vec::new();
    let mut bytes = 0u64;
    for f in &list {
        let whole = f.size.is_some_and(|s| s <= big);
        let cost = if whole { u64::from(f.size.unwrap_or(0)) } else { 64 * 1024 };
        if !take.is_empty() && (take.len() >= max_count || bytes + cost > max_bytes) {
            break;
        }
        bytes += cost;
        take.push((f.uid, whole));
    }
    take.sort_unstable_by_key(|t| t.0);
    let last_uid = if reset { newest.unwrap_or(after) } else { take.last().map_or(after, |t| t.0) };
    Choice { take, last_uid: last_uid.max(after) }
}

/// Insieme di UID per un comando IMAP (`1,5,7`).
pub fn uid_set(uids: &[u32]) -> String {
    uids.iter().map(u32::to_string).collect::<Vec<_>>().join(",")
}

#[cfg(test)]
mod tests {
    use super::*;

    const SIMPLE: &str = "From: \"Amazon.it\" <spedizioni@amazon.it>\r\n\
        To: io@gmail.com\r\n\
        Subject: =?UTF-8?Q?Il_tuo_pacco_=C3=A8_in_consegna?=\r\n\
        Date: Sat, 12 Dec 2026 10:42:00 +0100\r\n\
        Message-ID: <abc@amazon.it>\r\n\
        Content-Type: text/plain; charset=utf-8\r\n\
        \r\n\
        Consegna prevista   entro le 21:00.\r\nCorriere: BRT\r\n";

    const MULTI: &str = "From: Segreteria <segreteria@unipg.it>\r\n\
        Subject: Appello\r\n\
        Date: Fri, 11 Dec 2026 09:15:00 +0000\r\n\
        MIME-Version: 1.0\r\n\
        Content-Type: multipart/mixed; boundary=\"XX\"\r\n\
        \r\n\
        --XX\r\n\
        Content-Type: text/html; charset=utf-8\r\n\
        \r\n\
        <p>Iscrizioni <b>aperte</b></p><script>alert(1)</script>\r\n\
        --XX\r\n\
        Content-Type: application/pdf; name=\"Calendario appelli.pdf\"\r\n\
        Content-Disposition: attachment; filename=\"Calendario appelli.pdf\"\r\n\
        Content-Transfer-Encoding: base64\r\n\
        \r\n\
        JVBERi0xLjQK\r\n\
        --XX--\r\n";

    #[test]
    fn email_semplice() {
        let m = parse_message(7, SIMPLE.as_bytes(), false, 0, None).unwrap();
        assert_eq!(m.uid, 7);
        assert_eq!(m.from_name, "Amazon.it");
        assert_eq!(m.from_addr, "spedizioni@amazon.it");
        assert_eq!(m.subject, "Il tuo pacco è in consegna");
        assert_eq!(m.date_ms, 1_797_068_520_000);
        assert_eq!(m.snippet, "Consegna prevista entro le 21:00. Corriere: BRT");
        assert!(m.html.is_none());
        assert!(m.attachments.is_empty());
    }

    #[test]
    fn html_e_allegato() {
        let m = parse_message(8, MULTI.as_bytes(), false, 1, None).unwrap();
        // l'HTML resta com'è (lo ripulisce il frontend), l'anteprima è solo testo
        assert!(m.html.as_deref().unwrap().contains("<script>"));
        assert!(m.snippet.starts_with("Iscrizioni aperte"));
        assert!(!m.snippet.contains('<'));
        assert_eq!(m.attachments, vec![Attachment { name: "Calendario appelli.pdf".into(), size: 9 }]);
    }

    #[test]
    fn solo_intestazione() {
        let head = SIMPLE.split("\r\n\r\n").next().unwrap().to_string() + "\r\n\r\n";
        let m = parse_message(9, head.as_bytes(), true, 1, Some("18c".into())).unwrap();
        assert!(m.too_big && m.text.is_none() && m.html.is_none());
        assert_eq!(m.subject, "Il tuo pacco è in consegna");
        assert_eq!(m.web_id.as_deref(), Some("18c"));
    }

    #[test]
    fn senza_data_e_senza_arrivo() {
        let raw = "From: a@b.it\r\nSubject: x\r\n\r\nciao\r\n";
        assert_eq!(parse_message(1, raw.as_bytes(), false, 0, None).unwrap().date_ms, 0);
        assert_eq!(parse_message(1, raw.as_bytes(), false, 42_000, None).unwrap().date_ms, 42_000);
    }

    #[test]
    fn righe_pulite() {
        assert_eq!(clean_line("  a\r\nb\t\u{7}c  ", 50), "a b c");
        assert_eq!(clean_line("àèìòù", 3), "àèì");
        assert_eq!(clean_line("abc def", 4), "abc");
        assert_eq!(clean_line("abc def", 5), "abc d");
        assert_eq!(clean_line("Ama\u{200B}zon \u{202E}ti.nozama", 50), "Amazon ti.nozama");
        assert_eq!(cut_bytes("aè", 2), "a");
        assert_eq!(cut_chars("aèb", 2), "aè");
    }

    #[test]
    fn l_arrivo_fa_da_data() {
        // la Date dice 2026-12-12, ma è arrivata ora: vale l'arrivo
        assert_eq!(parse_message(1, SIMPLE.as_bytes(), false, 5_000, None).unwrap().date_ms, 5_000);
    }

    #[test]
    fn immagini_dentro_il_testo_non_sono_allegati() {
        let raw = "From: a@b.it\r\nSubject: x\r\nMIME-Version: 1.0\r\n\
            Content-Type: multipart/related; boundary=\"R\"\r\n\r\n\
            --R\r\nContent-Type: text/html\r\n\r\n<p>ciao</p>\r\n\
            --R\r\nContent-Type: image/png; name=\"logo.png\"\r\nContent-Disposition: inline; filename=\"logo.png\"\r\n\
            Content-Transfer-Encoding: base64\r\n\r\niVBORw0K\r\n--R--\r\n";
        assert!(parse_message(1, raw.as_bytes(), false, 1, None).unwrap().attachments.is_empty());
    }

    #[test]
    fn charset_latin1() {
        let raw = b"From: a@b.it\r\nSubject: =?ISO-8859-1?Q?Iscrizione_all'appello_=E8_aperta?=\r\n\
            Content-Type: text/plain; charset=windows-1252\r\nContent-Transfer-Encoding: 8bit\r\n\r\nCaff\xe8 \x80 5\r\n";
        let m = parse_message(1, raw, false, 1, None).unwrap();
        assert_eq!(m.subject, "Iscrizione all'appello è aperta");
        assert_eq!(m.snippet, "Caffè € 5");
    }

    #[test]
    fn date_imap() {
        // 2026-12-12 00:00 UTC
        let now = 1_797_033_600;
        assert_eq!(imap_since(now, 0), "12-Dec-2026");
        assert_eq!(imap_since(now, 30), "12-Nov-2026");
        assert_eq!(imap_since(now, 406), "1-Nov-2025");
        // 29 febbraio
        assert_eq!(imap_since(1_709_208_000, 0), "29-Feb-2024");
    }

    #[test]
    fn da_dove_parte_il_giro() {
        assert_eq!(start(None, 7, Some(10)), Start::Reset);
        assert_eq!(start(Some((6, 9)), 7, Some(10)), Start::Reset);
        assert_eq!(start(Some((7, 9)), 7, Some(10)), Start::Nothing);
        assert_eq!(start(Some((7, 9)), 7, Some(12)), Start::After(9));
        assert_eq!(start(Some((7, 9)), 7, None), Start::After(9));
        // server senza UIDVALIDITY: non ricomincia a ogni giro
        assert_eq!(start(Some((0, 9)), 0, Some(12)), Start::After(9));
    }

    fn f(uid: u32, size: u32) -> Found {
        Found { uid, size: Some(size) }
    }

    #[test]
    fn scelta_dopo_il_cursore() {
        let found: Vec<Found> = (1..=10).map(|u| f(u, 100)).collect();
        // "N:*" restituisce l'ultimo anche se è già visto: va scartato
        assert_eq!(choose(&[f(4, 1)], 4, false, 10, 1_000, 50), Choice { take: vec![], last_uid: 4 });
        // le più vecchie prima, e il cursore si ferma all'ultima presa
        let c = choose(&found, 3, false, 3, u64::MAX, 1_000);
        assert_eq!(c, Choice { take: vec![(4, true), (5, true), (6, true)], last_uid: 6 });
        // tetto ai byte (ma almeno una)
        assert_eq!(choose(&found, 0, false, 99, 250, 1_000).take, vec![(1, true), (2, true)]);
        assert_eq!(choose(&[f(1, 5_000)], 0, false, 99, 10, 10_000).take, vec![(1, true)]);
    }

    #[test]
    fn scelta_da_capo() {
        let found: Vec<Found> = (1..=10).map(|u| f(u, 100)).collect();
        // le più nuove, e il cursore oltre tutte
        let c = choose(&found, 0, true, 3, u64::MAX, 1_000);
        assert_eq!(c, Choice { take: vec![(8, true), (9, true), (10, true)], last_uid: 10 });
        assert_eq!(choose(&[], 0, true, 3, 10, 10), Choice { take: vec![], last_uid: 0 });
    }

    #[test]
    fn grandi_e_senza_grandezza_solo_intestazione() {
        let found = [f(1, 100), f(2, 5_000), Found { uid: 3, size: None }];
        assert_eq!(choose(&found, 0, false, 10, u64::MAX, 1_000).take, vec![(1, true), (2, false), (3, false)]);
        assert_eq!(uid_set(&[1, 5, 7]), "1,5,7");
    }
}
