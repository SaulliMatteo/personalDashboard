/*
 * Prove di Pixy sul desktop (widgets/companion/desk/deskApi.ts): posizione salvata (lettura di valori rovinati,
 * frazioni fuori da 0..1, andata e ritorno) e filtro dei fumetti. Le geometrie della finestra sono provate in Rust
 * (`cargo test --lib desk_pixy`). Lancio (dalla cartella del repo):
 *   npx rolldown scripts/companion/desk.test.mts --file node_modules/.tmp/companion-desk.test.mjs --platform node
 *   node node_modules/.tmp/companion-desk.test.mjs
 */
import assert from "node:assert/strict";
import { parsePosition, serializePosition, showsBubble } from "../../src/widgets/companion/desk/deskApi";
import { DEFAULT_SETTINGS, PER_DEVICE_SETTINGS } from "../../src/core/settings/schema";

// posizione: vuota, rovinata, campi sbagliati
assert.equal(parsePosition(""), null);
assert.equal(parsePosition("{"), null);
assert.equal(parsePosition(JSON.stringify({ monitor: 3, x: 0.5, y: 0.5 })), null);
assert.equal(parsePosition(JSON.stringify({ monitor: "A", x: "0.5", y: 0.5 })), null);
assert.equal(parsePosition("null"), null);
// fuori da 0..1: si riporta dentro
assert.deepEqual(parsePosition(JSON.stringify({ monitor: "A", x: 1.7, y: -2 })), { monitor: "A", x: 1, y: 0 });
// andata e ritorno, nome del monitor tagliato
const long = "M".repeat(500);
const back = parsePosition(serializePosition({ monitor: long, x: 0.123456, y: 0.999 }));
assert.ok(back);
assert.equal(back.monitor.length, 200);
assert.equal(back.x, 0.1235);
assert.equal(back.y, 0.999);
// sta nel limite dell'impostazione (text, maxLength 300)
assert.ok(serializePosition({ monitor: long, x: 0.5, y: 0.5 }).length <= 300);

// fumetti: importanti = priorità da 1 in su (eventi, studio, obiettivi, l'utente), non le chiacchiere
assert.equal(showsBubble("important", 0), false);
assert.equal(showsBubble("important", 1), true);
assert.equal(showsBubble("important", 4), true);
assert.equal(showsBubble("all", 0), true);
assert.equal(showsBubble("never", 4), false);

// impostazioni: tutte per dispositivo, spento all'inizio
const keys = Object.keys(DEFAULT_SETTINGS).filter((k) => k.startsWith("deskPixy"));
assert.equal(keys.length, 11);
for (const k of keys) assert.ok(PER_DEVICE_SETTINGS.has(k as keyof typeof DEFAULT_SETTINGS), `${k} per dispositivo`);
assert.equal(DEFAULT_SETTINGS.deskPixyEnabled, false);

console.log("ok: Pixy sul desktop");
