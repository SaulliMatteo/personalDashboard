/*
 * Prove di In arrivo: regole delle email importanti (core/mail/rules.ts) e decisioni pure (core/mail/mailLogic.ts).
 * Lancio (dalla cartella del repo):
 *   npx rolldown scripts/mail/rules.test.mts --file node_modules/.tmp/mail-rules.test.mjs --platform node
 *   node node_modules/.tmp/mail-rules.test.mjs
 */
import assert from "node:assert/strict";
import {
  categoriesInOrder,
  classify,
  cleanRuleValue,
  containsWord,
  DEFAULT_CATEGORIES,
  DEFAULT_RULES,
  normalize,
  type MailForRules,
  type MailRule,
} from "../../src/core/mail/rules";
import { DAY_MS, initialReadAt, mailBadge, mailNotices, shouldNotify, skipAutomatic } from "../../src/core/mail/mailLogic";
import { MIGRATIONS } from "../../src/core/db/migrations";

let passed = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    passed++;
  } catch (error) {
    console.error(`✗ ${name}`);
    throw error;
  }
}

const mail = (p: Partial<MailForRules>): MailForRules => ({ fromName: "", fromAddr: "", subject: "", snippet: "", ...p });
const cats = categoriesInOrder(DEFAULT_CATEGORIES);
const cat = (m: Partial<MailForRules>) => classify(mail(m), DEFAULT_RULES, cats);

test("normalizza maiuscole, accenti e spazi", () => {
  assert.equal(normalize("  Il PACCO è   in Consegna "), "il pacco e in consegna");
});

test("parole: dall'inizio di una parola", () => {
  assert.ok(containsWord("il pacco e stato consegnato", "consegna", false));
  assert.ok(!containsWord("riconsegna", "consegna", false));
  assert.ok(containsWord("spedizione n. 3", "spedizione", false));
});

test("mittenti: parola intera", () => {
  assert.ok(containsWord("ups <noreply@ups.com>", "ups", true));
  assert.ok(!containsWord("google groups <x@googlegroups.com>", "ups", true));
  assert.ok(containsWord("segreteria <segreteria@studenti.unipg.it>", "unipg.it", true));
  assert.ok(!containsWord("x <a@unipg.italia.com>", "unipg.it", true));
});

test("pacchi", () => {
  assert.equal(cat({ fromName: "Amazon.it", fromAddr: "spedizioni@amazon.it", subject: "Spedito: il tuo ordine" }), "pacco");
  assert.equal(cat({ fromName: "Zalando", subject: "I tuoi pacchi sono in consegna" }), "pacco");
  assert.equal(cat({ fromName: "Amazon.it", subject: "Il tuo pacco è in consegna" }), "pacco");
  assert.equal(cat({ fromName: "BRT", fromAddr: "noreply@brt.it", subject: "Avviso" }), "pacco");
  assert.equal(cat({ fromName: "Poste Italiane", fromAddr: "noreply@posteitaliane.it", subject: "Notifica" }), "pacco");
  // la pubblicità di un negozio non è un pacco
  assert.equal(cat({ fromName: "Amazon.it", fromAddr: "store-news@amazon.it", subject: "Offerte del giorno" }), null);
});

test("abbonamenti", () => {
  assert.equal(cat({ fromName: "Spotify", subject: "Il tuo abbonamento si rinnova il 18 dicembre" }), "abbo");
  assert.equal(cat({ fromName: "Spotify", subject: "Ci vediamo il 18: si rinnova da solo" }), "abbo");
  assert.equal(cat({ fromName: "Netflix", subject: "Problema con il pagamento" }), "abbo");
});

test("pubblicità: niente falsi allarmi", () => {
  assert.equal(cat({ fromName: "Zalando", subject: "Spedizione gratuita su tutto il sito" }), null);
  assert.equal(cat({ fromName: "Negozio", subject: "Consegna in 24 ore e pagamento sicuro" }), null);
  assert.equal(cat({ fromName: "Disney+", subject: "Abbonati ora con il 50% di sconto" }), null);
  assert.equal(cat({ fromName: "Segreteria", fromAddr: "tasse@unipg.it", subject: "Iscrizione all'anno accademico" }), null);
});

test("esami: mittente di UniPG E una parola", () => {
  assert.equal(cat({ fromName: "Segreteria", fromAddr: "segreteria@unipg.it", subject: "Appello di Analisi I" }), "esame");
  // stessa parola da fuori UniPG: no
  assert.equal(cat({ fromName: "Corso online", fromAddr: "info@corsi.it", subject: "Prepara l'esame" }), null);
  // UniPG senza parola: no
  assert.equal(cat({ fromName: "Biblioteca", fromAddr: "bib@unipg.it", subject: "Orari di dicembre" }), null);
  // Esame viene prima: un appello con "iscrizione" e "pagamento" resta un esame
  assert.equal(cat({ fromAddr: "sol@unipg.it", subject: "Iscrizione appello e pagamento tasse" }), "esame");
});

test("modo e regole dell'utente", () => {
  const rules: MailRule[] = [{ category: "abbo", kind: "from", value: "palestra" }, ...DEFAULT_RULES];
  assert.equal(classify(mail({ fromName: "Palestra Fit", subject: "Ciao" }), rules, cats), "abbo");
  const andAbbo = cats.map((c) => (c.key === "abbo" ? { ...c, mode: "and" as const } : c));
  assert.equal(classify(mail({ fromName: "Palestra Fit", subject: "Ciao" }), rules, andAbbo), null);
  assert.equal(classify(mail({ fromName: "Palestra Fit", subject: "Rinnovo" }), rules, andAbbo), "abbo");
});

test("la migrazione 42 ha le stesse regole di partenza", () => {
  const mail = MIGRATIONS.find((m) => m.version === 42);
  assert.ok(mail);
  const insert = mail.statements.find((st) => st.includes("INSERT OR IGNORE INTO mail_rules"));
  assert.ok(insert);
  const rows = [...insert.matchAll(/\('(\w+)', '(\w+)', '([^']+)'\)/g)].map(([, category, kind, value]) => `${category}|${kind}|${value}`);
  assert.deepEqual(rows.sort(), DEFAULT_RULES.map((r) => `${r.category}|${r.kind}|${r.value}`).sort());
  for (const r of DEFAULT_RULES) assert.equal(cleanRuleValue(r.value), r.value, "valori già normalizzati");
});

test("valore di una regola pulito", () => {
  assert.equal(cleanRuleValue("  Poste\tItaliane\n"), "poste italiane");
  assert.equal(cleanRuleValue("x".repeat(100)).length, 60);
});

test("categorie in ordine con i default", () => {
  assert.deepEqual(
    categoriesInOrder([{ key: "pacco", mode: "or", notify: false }]).map((c) => [c.key, c.notify]),
    [["esame", true], ["pacco", false], ["abbo", true]]
  );
});

test("primo giro: le vecchie entrano già lette", () => {
  const now = 100 * DAY_MS;
  assert.equal(initialReadAt(true, now - 5 * DAY_MS, now), now);
  assert.equal(initialReadAt(true, now - DAY_MS, now), null);
  assert.equal(initialReadAt(false, now - 20 * DAY_MS, now), null);
  // al confine dei 3 giorni resta non letta; nel futuro anche
  assert.equal(initialReadAt(true, now - 3 * DAY_MS, now), null);
  assert.equal(initialReadAt(true, now + DAY_MS, now), null);
});

test("notifiche solo per le importanti nuove", () => {
  const on = new Set(["pacco", "esame"] as const);
  assert.ok(shouldNotify(false, "pacco", on));
  assert.ok(!shouldNotify(true, "pacco", on));
  assert.ok(!shouldNotify(false, "abbo", on));
  assert.ok(!shouldNotify(false, null, on));
});

test("notifiche: una per email, oltre 3 un riepilogo", () => {
  const m = (category: "pacco" | "esame" | null, fromName = "BRT") => ({ fromName, fromAddr: "x@brt.it", subject: "In consegna", category });
  assert.deepEqual(mailNotices([]), []);
  assert.deepEqual(mailNotices([m("pacco")]), [{ title: "Pacco · BRT", body: "In consegna" }]);
  assert.deepEqual(mailNotices([{ fromName: "", fromAddr: "", subject: "", category: "esame" }]), [{ title: "Esame · Mittente sconosciuto", body: "(senza oggetto)" }]);
  assert.equal(mailNotices([m("pacco"), m("pacco"), m("esame")]).length, 3);
  assert.deepEqual(mailNotices([m("pacco"), m("pacco"), m("esame"), m("pacco")]), [{ title: "4 email importanti", body: "Pacco 3 · Esame 1" }]);
  assert.deepEqual(mailNotices([m("pacco", "")]), [{ title: "Pacco · x@brt.it", body: "In consegna" }]);
  assert.deepEqual(mailNotices([m(null), m(null), m(null), m(null)]), [{ title: "4 email importanti", body: "Aprile in In arrivo." }]);
});

test("il controllo automatico salta gli accessi rifiutati", () => {
  assert.ok(skipAutomatic("auth"));
  assert.ok(skipAutomatic("nessunaccesso"));
  assert.ok(!skipAutomatic("rete"));
  assert.ok(!skipAutomatic(null));
});

test("segno sul pulsante", () => {
  const m = (id: number, category: "pacco" | null, read: boolean) => ({ id, category, readAt: read ? 1 : null });
  assert.deepEqual(mailBadge([m(1, "pacco", false), m(2, "pacco", true), m(3, null, false)], 0), { count: 1, dot: false });
  assert.deepEqual(mailBadge([m(3, null, false)], 0), { count: 0, dot: true });
  assert.deepEqual(mailBadge([m(3, null, false)], 3), { count: 0, dot: false });
  assert.deepEqual(mailBadge([], 0), { count: 0, dot: false });
});

console.log(`In arrivo, regole: ${passed} prove passate`);
