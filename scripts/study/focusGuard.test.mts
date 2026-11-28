/*
 * Prove del Guardiano della concentrazione (widgets/study/timer/focusGuard.ts): soglie dei tre livelli, uscita e
 * ritorno, cambio di app nello stesso episodio, app consentite, videochiamate, PC sospeso, tratti della sessione
 * (unione, taglio alla fine, "Serve per studiare"), percentuale, lettura di dati rovinati, impostazioni.
 * Funzioni pure. Lancio (dalla cartella del repo):
 *   node scripts/study/focusGuard.test.mts
 */
import assert from "node:assert/strict";
import {
  DistractionLog,
  FocusGuard,
  GUARD_MAX_GAP_MS,
  distractionSeconds,
  focusPercent,
  isDistraction,
  parseAllowedApps,
  parseDistraction,
  parseDistractionCategories,
  serializeAllowedApps,
  serializeDistraction,
  serializeDistractionCategories,
  seenApps,
  summarizeFocus,
  type GuardApp,
  type GuardConfig,
  type GuardLevel,
} from "../../src/widgets/study/timer/focusGuard.ts";

let passed = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    passed++;
  } catch (error) {
    console.error(`FALLITO: ${name}`);
    throw error;
  }
}

const S = 1000;
const T0 = 1_800_000_000_000;
const STEAM: GuardApp = { key: "steam", name: "Steam", category: "game", call: false };
const YT: GuardApp = { key: "web:youtube", name: "YouTube (Chrome)", category: "video", call: false };
const CODE: GuardApp = { key: "code", name: "VS Code", category: "coding", call: false };
const SPOTIFY: GuardApp = { key: "spotify", name: "Spotify", category: "music", call: false };
const TEAMS: GuardApp = { key: "teams", name: "Teams", category: "chat", call: true };

function cfg(level: GuardLevel = "normal", extra: Partial<GuardConfig> = {}): GuardConfig {
  return { level, categories: new Set(["game", "social", "video", "chat"]), allowed: new Set(), quietInCalls: true, ...extra };
}

/** Giri ogni 5 s da `from` a `to` (compresi) con la stessa app; ritorna gli eventi. */
function run(g: FocusGuard, from: number, to: number, app: GuardApp | null, c: GuardConfig) {
  const events: string[] = [];
  const spans: { from: number; to: number; key: string }[] = [];
  for (let t = from; t <= to; t += 5 * S) {
    const step = g.check(t, app, c);
    if (step.event) events.push(`${step.event.type}@${(t - T0) / S}`);
    for (const s of step.spans) spans.push({ from: s.from, to: s.to, key: s.app.key });
  }
  return { events, spans };
}

test("distrazione: categoria accesa, consentite, chiamate, nessuna app", () => {
  assert.equal(isDistraction(STEAM, cfg()), true);
  assert.equal(isDistraction(CODE, cfg()), false);
  assert.equal(isDistraction(SPOTIFY, cfg()), false, "musica spenta di default");
  assert.equal(isDistraction(STEAM, cfg("normal", { allowed: new Set(["steam"]) })), false);
  assert.equal(isDistraction(TEAMS, cfg()), false, "zitto in videochiamata");
  assert.equal(isDistraction(TEAMS, cfg("normal", { quietInCalls: false })), true);
  assert.equal(isDistraction(null, cfg()), false);
});

test("Normale: sguardo a 20 s, notifica a 2 min, sollievo al ritorno", () => {
  const g = new FocusGuard();
  const c = cfg("normal");
  g.check(T0, CODE, c);
  const { events } = run(g, T0 + 5 * S, T0 + 125 * S, STEAM, c);
  // primo giro su Steam a 5 s: sguardo a 25 s, notifica a 125 s
  assert.deepEqual(events, ["glare@25", "notify@125"]);
  assert.equal(g.current, "alarm");
  const back = g.check(T0 + 130 * S, CODE, c);
  assert.equal(back.event?.type, "relief");
  assert.equal(back.event?.type === "relief" && back.event.notified, true);
  assert.equal(back.event?.type === "relief" && back.event.distractedMs, 125 * S);
  assert.deepEqual(back.spans.map((s) => [s.from - T0, s.to - T0]), [[5 * S, 130 * S]]);
  assert.equal(g.current, "calm");
});

test("Gentile: solo lo sguardo, mai la notifica", () => {
  const g = new FocusGuard();
  const { events } = run(g, T0, T0 + 10 * 60 * S, STEAM, cfg("gentle"));
  assert.deepEqual(events, ["glare@20"]);
  assert.equal(g.current, "glare");
});

test("Severo: sguardo a 10 s, notifica a 30 s", () => {
  const g = new FocusGuard();
  const { events } = run(g, T0, T0 + 60 * S, STEAM, cfg("strict"));
  assert.deepEqual(events, ["glare@10", "notify@30"]);
});

test("uscita breve: niente sguardo, niente sollievo, ma il tratto conta", () => {
  const g = new FocusGuard();
  const c = cfg("normal");
  run(g, T0, T0 + 10 * S, STEAM, c);
  const back = g.check(T0 + 15 * S, CODE, c);
  assert.equal(back.event, null);
  assert.deepEqual(back.spans.map((s) => [s.from - T0, s.to - T0]), [[0, 15 * S]]);
});

test("da Steam a YouTube: stesso episodio, due pezzi", () => {
  const g = new FocusGuard();
  const c = cfg("normal");
  const a = run(g, T0, T0 + 15 * S, STEAM, c);
  const b = run(g, T0 + 20 * S, T0 + 120 * S, YT, c);
  assert.deepEqual(a.events, []);
  assert.deepEqual(b.events, ["glare@20", "notify@120"], "la scala non ricomincia cambiando app");
  assert.deepEqual(b.spans.map((s) => [s.key, s.from - T0, s.to - T0]), [["steam", 0, 20 * S]]);
  const end = g.check(T0 + 125 * S, null, c);
  assert.equal(end.event?.type === "relief" && end.event.app.key, "web:youtube");
  assert.deepEqual(end.spans.map((s) => [s.app.key, s.from - T0, s.to - T0]), [["web:youtube", 20 * S, 125 * S]]);
});

test("app consentita a metà: l'episodio si chiude", () => {
  const g = new FocusGuard();
  run(g, T0, T0 + 30 * S, STEAM, cfg("normal"));
  assert.equal(g.current, "glare");
  const step = g.check(T0 + 35 * S, STEAM, cfg("normal", { allowed: new Set(["steam"]) }));
  assert.equal(step.event?.type, "relief");
  assert.equal(g.current, "calm");
});

test("\"Serve per studiare\": il tratto ancora aperto si scarta, senza sollievo", () => {
  const g = new FocusGuard();
  run(g, T0, T0 + 130 * S, STEAM, cfg("normal"));
  assert.equal(g.current, "alarm");
  g.forget("web:youtube");
  assert.equal(g.current, "alarm", "un'altra app non tocca l'episodio");
  g.forget("steam");
  assert.equal(g.current, "calm");
  const step = g.check(T0 + 135 * S, STEAM, cfg("normal", { allowed: new Set(["steam"]) }));
  assert.equal(step.event, null);
  assert.deepEqual(step.spans, []);
});

test("PC sospeso: il buco non diventa distrazione e non c'è sollievo", () => {
  const g = new FocusGuard();
  const c = cfg("normal");
  run(g, T0, T0 + 30 * S, STEAM, c);
  const after = g.check(T0 + 30 * S + GUARD_MAX_GAP_MS, STEAM, c);
  // pezzo chiuso all'ultimo controllo, episodio nuovo da adesso (niente notifica subito)
  assert.deepEqual(after.spans.map((s) => [s.from - T0, s.to - T0]), [[0, 30 * S]]);
  assert.equal(after.event, null);
  assert.equal(g.current, "calm");
  assert.equal(g.episodeSince, T0 + 30 * S + GUARD_MAX_GAP_MS);
});

test("buco breve (finestra coperta, un giro al minuto): conta", () => {
  const g = new FocusGuard();
  const c = cfg("normal");
  g.check(T0, STEAM, c);
  const step = g.check(T0 + 60 * S, STEAM, c);
  assert.equal(step.event?.type, "glare");
  assert.equal(g.episodeSince, T0);
});

test("flush: chiude il pezzo in corso (fine del pomodoro, pausa)", () => {
  const g = new FocusGuard();
  run(g, T0, T0 + 40 * S, STEAM, cfg("normal"));
  assert.deepEqual(g.flush(T0 + 42 * S).map((s) => [s.from - T0, s.to - T0]), [[0, 42 * S]]);
  assert.equal(g.current, "calm");
  assert.deepEqual(g.flush(T0 + 50 * S), [], "niente in corso: niente pezzi");
});

test("tratti: unione della stessa app, taglio alla fine, Serve per studiare", () => {
  const log = new DistractionLog();
  log.add(100, 160, STEAM);
  log.add(163, 200, STEAM); // a 3 s: si unisce
  log.add(300, 320, YT);
  log.add(400, 400, STEAM); // vuoto
  log.add(1490, 1600, STEAM); // oltre la fine (25 min = 1500 s)
  const data = log.finish(1500);
  assert.deepEqual(data.spans.map((s) => [s.key, s.start, s.end]), [["steam", 100, 200], ["web:youtube", 300, 320], ["steam", 1490, 1500]]);
  assert.equal(distractionSeconds(data.spans), 130);
  log.forget("steam");
  assert.deepEqual(log.finish(1500).spans.map((s) => s.key), ["web:youtube"]);
});

test("secondi di distrazione: sovrapposti una volta sola", () => {
  assert.equal(distractionSeconds([{ start: 0, end: 10, key: "a", name: "A" }, { start: 5, end: 15, key: "b", name: "B" }]), 15);
  assert.equal(distractionSeconds([]), 0);
});

test("percentuale: arrotondata, mai fuori da 0..100", () => {
  assert.equal(focusPercent(1500, 120), 92);
  assert.equal(focusPercent(1500, 0), 100);
  assert.equal(focusPercent(1500, 5000), 0);
  assert.equal(focusPercent(0, 0), 100);
});

test("salvataggio: andata e ritorno; dati rovinati ignorati", () => {
  const log = new DistractionLog();
  log.add(10, 70, STEAM);
  log.see({ key: "spotify", name: "Spotify", category: "music" });
  log.see({ key: "spotify", name: "Spotify", category: "music" });
  log.glares = 1;
  const json = serializeDistraction(log.finish(1500));
  assert.equal(json.includes("title"), false);
  assert.deepEqual(parseDistraction(json), {
    spans: [{ start: 10, end: 70, key: "steam", name: "Steam" }],
    seen: [{ key: "spotify", name: "Spotify", category: "music" }],
    glares: 1,
    notifies: 0,
  });
  assert.equal(parseDistraction(null), null);
  assert.equal(parseDistraction("{rotto"), null);
  assert.deepEqual(parseDistraction('{"spans":[[5,2,"x","X"],["a",3,"x","X"],[1,2,"",""]],"seen":[["k","K","nonesiste"]],"glares":-1}'), {
    spans: [],
    seen: [],
    glares: 0,
    notifies: 0,
  });
});

test("impostazioni: categorie e app consentite", () => {
  assert.deepEqual([...parseDistractionCategories("game, video,coding,xyz,social")], ["game", "video", "social"]);
  assert.equal(serializeDistractionCategories(new Set(["video", "game"])), "game,video");
  const list = [{ key: "vlc", name: "VLC" }, { key: "web:youtube", name: "YouTube (Chrome)" }];
  assert.deepEqual(parseAllowedApps(serializeAllowedApps(list)), list);
  assert.equal(serializeAllowedApps([]), "");
  assert.deepEqual(parseAllowedApps(""), []);
  assert.deepEqual(parseAllowedApps("[{\"k\":\"a\"},{\"k\":\"b\",\"n\":\"B\"},{\"k\":\"b\",\"n\":\"B2\"}]"), [{ key: "b", name: "B" }]);
  assert.deepEqual(parseAllowedApps("non json"), []);
});

test("report: media pesata, giorni, app più frequenti; sessioni senza Guardiano ignorate", () => {
  const DAY = 86_400_000;
  const days = [0, 1, 2].map((i) => ({ start: T0 + i * DAY, end: T0 + (i + 1) * DAY }));
  const json = (spans: [number, number, string, string][], seen: [string, string, string][] = []) => JSON.stringify({ v: 1, spans, seen });
  const sessions = [
    { endedAt: T0 + 1000, durationSeconds: 1500, distractionSeconds: 150, distractionJson: json([[0, 120, "steam", "Steam"], [200, 230, "web:youtube", "YouTube (Chrome)"]]) },
    { endedAt: T0 + DAY + 1000, durationSeconds: 1500, distractionSeconds: 0, distractionJson: json([], [["spotify", "Spotify", "music"]]) },
    { endedAt: T0 + DAY + 2000, durationSeconds: 1500, distractionSeconds: 0, distractionJson: null },
    { endedAt: T0 + 5 * DAY, durationSeconds: 1500, distractionSeconds: 60, distractionJson: json([[0, 60, "steam", "Steam"]]) },
  ];
  const sum = summarizeFocus(sessions, days)!;
  assert.equal(sum.sessions, 3);
  assert.equal(sum.distractionSeconds, 210);
  assert.equal(sum.percent, focusPercent(4500, 210));
  assert.deepEqual(sum.perDay, [90, 100, null]);
  assert.deepEqual(sum.topApps.map((a) => [a.name, a.seconds]), [["Steam", 180], ["YouTube (Chrome)", 30]]);
  assert.equal(summarizeFocus([sessions[2]], days), null);
  assert.deepEqual(seenApps(sessions).map((a) => a.key), ["spotify"]);
});

test("PC sospeso e fase chiusa prima del giro dopo: il pezzo finisce all'ultimo controllo", () => {
  const g = new FocusGuard();
  run(g, T0, T0 + 10 * S, STEAM, cfg("normal"));
  const spans = g.flush(T0 + 2 * 3600 * S);
  assert.deepEqual(spans.map((s) => [s.from - T0, s.to - T0]), [[0, 10 * S]]);
  const h = new FocusGuard();
  run(h, T0, T0 + 10 * S, STEAM, cfg("normal"));
  assert.deepEqual(h.flush(T0 + 12 * S).map((s) => s.to - T0), [12 * S], "senza buco si chiude adesso");
});

test("tempo osservato: i giri contano, il primo e i buchi no", () => {
  const g = new FocusGuard();
  const c = cfg("normal");
  assert.equal(g.check(T0, null, c).watchedMs, 0);
  assert.equal(g.check(T0 + 5 * S, null, c).watchedMs, 5 * S);
  assert.equal(g.check(T0 + 5 * S + GUARD_MAX_GAP_MS, null, c).watchedMs, 0);
  assert.equal(g.check(T0 + 10 * S + GUARD_MAX_GAP_MS, STEAM, c).watchedMs, 5 * S);
});

test("tratti oltre il massimo: non si disegnano ma i secondi restano", () => {
  const log = new DistractionLog();
  for (let i = 0; i < 70; i++) log.add(i * 20, i * 20 + 10, { key: i % 2 ? "steam" : "discord", name: "x" });
  const data = log.finish(3000);
  assert.equal(data.spans.length, 60);
  assert.equal(distractionSeconds(data.spans) + log.droppedSeconds, 700);
});

test("app consentite: oltre il limite si lasciano fuori le ultime, mai tutto l'elenco", () => {
  const many = Array.from({ length: 400 }, (_, i) => ({ key: `app-${i}-${"x".repeat(20)}`, name: `Programma numero ${i}` }));
  const text = serializeAllowedApps(many);
  assert.ok(text.length > 0 && text.length <= 8000);
  const back = parseAllowedApps(text);
  assert.ok(back.length > 50 && back.length < 400);
  assert.equal(back[0].key, many[0].key);
});

console.log(`focusGuard: ${passed} prove passate`);
