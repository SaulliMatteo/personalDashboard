/*
 * Prove di Pixy sul desktop (widgets/companion/desk/deskApi.ts): posizione salvata (lettura di valori rovinati,
 * frazioni fuori da 0..1, andata e ritorno), filtro dei fumetti e reazioni del cervello ai colpetti. Le geometrie della finestra sono provate in Rust
 * (`cargo test --lib desk_pixy`). Lancio (dalla cartella del repo):
 *   npx rolldown scripts/companion/desk.test.mts --file node_modules/.tmp/companion-desk.test.mjs --platform node
 *   node node_modules/.tmp/companion-desk.test.mjs
 */
import assert from "node:assert/strict";
import { MOVE_KEYS, parsePosition, serializePosition, showsBubble } from "../../src/widgets/companion/desk/deskApi";
import { DEFAULT_SETTINGS, PER_DEVICE_SETTINGS, isValidSetting } from "../../src/core/settings/schema";
import { getActivity } from "../../src/core/activity/activityBus";
import { CompanionBrain } from "../../src/widgets/companion/engine/brain";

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
assert.equal(keys.length, 22);
for (const k of keys) assert.ok(PER_DEVICE_SETTINGS.has(k as keyof typeof DEFAULT_SETTINGS), `${k} per dispositivo`);
assert.equal(DEFAULT_SETTINGS.deskPixyEnabled, false);

// colpetti: spavento al primo, ride dal secondo al quinto, seccato oltre (in 10 s); dopo 10 s si riparte
let t = 1_000_000;
const brain = new CompanionBrain({
  now: () => t,
  random: () => 0.3,
  config: {
    personality: "cheerful",
    disabled: new Set(),
    bubbles: true,
    bubbleRate: "normal",
    randomEmotes: false,
    emoteRate: "normal",
    idleMinutes: 10,
    userName: "",
    hotC: 30,
    coldC: 5,
  },
  input: { activity: getActivity(), foreground: null, idleSeconds: 0, appFocused: false, hour: 10 },
});
const poke = () => {
  brain.handleEvent({ type: "deskPoke" });
  return brain.snapshot();
};
let snap = poke();
assert.equal(snap.reaction?.emotion, "surprised");
assert.ok(snap.bubble && snap.bubble.priority >= 1, "il fumetto passa anche con «Solo importanti»");
for (let i = 2; i <= 5; i++) {
  t += 500;
  snap = poke();
  assert.equal(snap.reaction?.pose, "react_poke", `colpetto ${i}`);
}
t += 500;
assert.equal(poke().reaction?.emotion, "angry");
t += 11_000;
assert.equal(poke().reaction?.emotion, "surprised", "dopo 10 s si riparte dallo spavento");
t += 2000;
brain.handleEvent({ type: "deskHop" });
assert.equal(brain.snapshot().reaction?.emotion, "excited");
// finestra scorrevole: escono solo i colpetti più vecchi di 10 s, non tutti insieme
t += 20_000;
poke();
t += 9000;
assert.equal(poke().reaction?.pose, "react_poke", "secondo colpetto entro 10 s");
t += 1500;
assert.equal(poke().reaction?.pose, "react_poke", "il primo è uscito, il secondo no: non si riparte dallo spavento");
// la stessa frase non si ripete entro il suo cooldown (3 s per desk_poke_more)
t += 20_000;
poke();
t += 500;
const said = poke().bubble?.id;
t += 500;
assert.equal(poke().bubble?.id, said, "nessun fumetto nuovo entro 3 s");
// anche i doppi clic contano: 6 gesti in 10 s → seccato
t += 20_000;
for (let i = 0; i < 5; i++) {
  t += 300;
  brain.handleEvent({ type: i % 2 ? "deskHop" : "deskPoke" });
}
t += 300;
brain.handleEvent({ type: "deskHop" });
assert.equal(brain.snapshot().reaction?.emotion, "angry");

// lanci e cadute dal Rust (deskpixy:event): ognuno la sua faccia, il fumetto passa con «Solo importanti»
const tumble = (kind: "thrown" | "fell" | "dizzy" | "shaken") => {
  t += 20_000;
  brain.handleEvent({ type: "deskTumble", kind });
  return brain.snapshot();
};
assert.equal(tumble("thrown").reaction?.emotion, "excited");
assert.equal(tumble("fell").reaction?.emotion, "surprised");
const dizzy = tumble("dizzy");
assert.equal(dizzy.reaction?.emotion, "confused");
assert.equal(dizzy.reaction?.glyph, "star", "stordito: le stelline");
assert.ok(dizzy.bubble && showsBubble("important", dizzy.bubble.priority));
assert.equal(tumble("shaken").reaction?.emotion, "surprised");

// "Esplora" è una scelta valida di "Dove sta"
assert.ok(isValidSetting("deskPixyPlace", "explore"));
assert.ok(!isValidSetting("deskPixyPlace", "ovunque"));

// le azioni una per una: accese di default, per dispositivo, una per ogni voce di `Moves` (motion.rs)
for (const key of [...Object.values(MOVE_KEYS), "deskPixyPoke", "deskPixyDoubleClick"] as const) {
  assert.equal(DEFAULT_SETTINGS[key], true, key);
  assert.ok(PER_DEVICE_SETTINGS.has(key), key);
  assert.ok(isValidSetting(key, false), key);
}
assert.deepEqual(Object.keys(MOVE_KEYS), ["climb", "thread", "jump", "hang", "peek", "approach", "look", "throw", "shake"]);

console.log("ok: Pixy sul desktop");
