/*
 * Prove della Clessidra delle scadenze (src/core/calendar/deadlines.ts): pure.
 * Fuso fisso Europe/Rome (cambio d'ora: 29/3 e 25/10/2026). Lancio (dalla cartella del repo):
 *   npx rolldown scripts/calendar/deadlines.test.mts --file node_modules/.tmp/calendar-deadlines.test.mjs --platform node
 *   node node_modules/.tmp/calendar-deadlines.test.mjs
 */
process.env.TZ = "Europe/Rome";

import assert from "node:assert/strict";
import {
  behindText,
  buildDeadlines,
  cueKeyAt,
  deadlineAt,
  deadlineCues,
  deadlineCueKey,
  FALLBACK_SPAN_MS,
  hoursText,
  leftLabel,
  pickDeadline,
  prepOf,
  sandFrom,
  sandLeft,
  shortWhen,
  urgentWhen,
  whenLabel,
  type DeadlineEvent,
  type DeadlinePlan,
} from "../../src/core/calendar/deadlines";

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

const MIN = 60_000;
const H = 60 * MIN;
const D = 24 * H;
const at = (y: number, mo: number, d: number, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();

let nextId = 1;
function ev(p: Partial<DeadlineEvent> & { startAt: number }): DeadlineEvent {
  return {
    id: nextId++,
    kind: "event",
    title: "Esame",
    endAt: p.startAt + 2 * H,
    allDay: false,
    categoryId: 1,
    repeats: false,
    createdAt: p.startAt - 60 * D,
    ...p,
  };
}
const FLAG = new Set([1]);
const NO_PLANS = new Map<number, DeadlinePlan>();

test("entrano solo gli eventi delle categorie accese, senza serie, sessioni né promemoria", () => {
  const now = at(2026, 12, 1, 10);
  const list = buildDeadlines(
    [
      ev({ title: "sì", startAt: at(2026, 12, 9, 9) }),
      ev({ title: "altra categoria", startAt: at(2026, 12, 9, 9), categoryId: 2 }),
      ev({ title: "senza categoria", startAt: at(2026, 12, 9, 9), categoryId: null }),
      ev({ title: "serie", startAt: at(2026, 12, 9, 9), repeats: true }),
      ev({ title: "studio", startAt: at(2026, 12, 9, 9), kind: "study" }),
      ev({ title: "promemoria", startAt: at(2026, 12, 9, 9), kind: "reminder" }),
    ],
    FLAG,
    NO_PLANS,
    now
  );
  assert.deepEqual(list.map((d) => d.title), ["sì"]);
  // nessuna categoria accesa: niente
  assert.equal(buildDeadlines([ev({ startAt: at(2026, 12, 9, 9) })], new Set(), NO_PLANS, now).length, 0);
});

test("istante: inizio per gli eventi con orario, 23:59 dell'ultimo giorno per quelli di tutto il giorno", () => {
  assert.equal(deadlineAt({ startAt: at(2026, 12, 9, 9), endAt: at(2026, 12, 9, 11), allDay: false }), at(2026, 12, 9, 9));
  assert.equal(deadlineAt({ startAt: at(2026, 12, 4), endAt: at(2026, 12, 5), allDay: true }), at(2026, 12, 4, 23, 59));
  // più giorni: la fine dell'ultimo
  assert.equal(deadlineAt({ startAt: at(2026, 12, 4), endAt: at(2026, 12, 7), allDay: true }), at(2026, 12, 6, 23, 59));
  // tutto il giorno a cavallo del cambio dell'ora (25/10: il giorno dura 25 ore)
  assert.equal(deadlineAt({ startAt: at(2026, 10, 25), endAt: at(2026, 10, 26), allDay: true }), at(2026, 10, 25, 23, 59));
});

test("in corso tra inizio e fine; sparisce quando l'evento finisce", () => {
  const e = ev({ startAt: at(2026, 12, 9, 9), endAt: at(2026, 12, 9, 11) });
  const during = buildDeadlines([e], FLAG, NO_PLANS, at(2026, 12, 9, 10));
  assert.equal(during.length, 1);
  assert.equal(during[0].ongoing, true);
  assert.equal(during[0].sand, 0);
  assert.equal(during[0].urgent, true);
  assert.equal(leftLabel(during[0], at(2026, 12, 9, 10)), "in corso");
  assert.equal(urgentWhen(during[0], at(2026, 12, 9, 10)), "fino alle 11:00");
  assert.equal(buildDeadlines([e], FLAG, NO_PLANS, at(2026, 12, 9, 11)).length, 0);
  // tutto il giorno: c'è fino a mezzanotte, mai "in corso" durante il giorno
  const day = ev({ startAt: at(2026, 12, 4), endAt: at(2026, 12, 5), allDay: true });
  const noon = buildDeadlines([day], FLAG, NO_PLANS, at(2026, 12, 4, 12));
  assert.equal(noon[0].ongoing, false);
  assert.equal(leftLabel(noon[0], at(2026, 12, 4, 12)), "11 h 59");
  assert.equal(buildDeadlines([day], FLAG, NO_PLANS, at(2026, 12, 5)).length, 0);
});

test("ordine: dalla più vicina (a pari istante, l'id)", () => {
  const now = at(2026, 12, 1, 10);
  const a = ev({ title: "a", startAt: at(2026, 12, 9, 9) });
  const b = ev({ title: "b", startAt: at(2026, 12, 4), endAt: at(2026, 12, 5), allDay: true });
  const c = ev({ title: "c", startAt: at(2026, 12, 2, 8) });
  const c2 = ev({ title: "c2", startAt: at(2026, 12, 2, 8) });
  assert.deepEqual(buildDeadlines([a, b, c2, c], FLAG, NO_PLANS, now).map((d) => d.title), ["c", "c2", "b", "a"]);
});

test("partenza della sabbia: dal piano, dalla creazione o da 30 giorni prima", () => {
  const due = at(2026, 12, 20, 9);
  const plan: DeadlinePlan = { examId: 1, startDay: "2026-12-01", targetMinutes: 600, doneMinutes: 0, quantum: 30 };
  assert.equal(sandFrom({ createdAt: at(2026, 11, 1) }, due, plan), at(2026, 12, 1));
  assert.equal(sandFrom({ createdAt: at(2026, 12, 10) }, due, null), at(2026, 12, 10));
  assert.equal(sandFrom({ createdAt: at(2026, 9, 1) }, due, null), due - FALLBACK_SPAN_MS);
  // piano con un giorno non valido: come senza piano
  assert.equal(sandFrom({ createdAt: at(2026, 12, 10) }, due, { ...plan, startDay: "boh" }), at(2026, 12, 10));
});

test("sabbia: (scadenza − adesso) / (scadenza − partenza), tra 0 e 1", () => {
  const from = at(2026, 12, 1);
  const due = at(2026, 12, 11);
  assert.equal(sandLeft(from, due, at(2026, 12, 6)), 0.5);
  assert.equal(sandLeft(from, due, from - D), 1);
  assert.equal(sandLeft(from, due, due), 0);
  // evento creato dopo la sua scadenza (inserito a cose fatte): piena finché non scade
  assert.equal(sandLeft(due + H, due, due - H), 1);
});

test("etichette: giorni di calendario da 24 ore in su, ore e minuti sotto", () => {
  const now = at(2026, 12, 1, 23);
  // 34 ore: due giorni di calendario
  assert.equal(leftLabel({ at: at(2026, 12, 3, 9), ongoing: false }, now), "2 g");
  assert.equal(leftLabel({ at: at(2026, 12, 13, 9), ongoing: false }, at(2026, 12, 1, 10)), "12 g");
  assert.equal(leftLabel({ at: now + 7 * H + 40 * MIN, ongoing: false }, now), "7 h 40");
  assert.equal(leftLabel({ at: now + 7 * H + 5 * MIN, ongoing: false }, now), "7 h 05");
  assert.equal(leftLabel({ at: now + 40 * MIN, ongoing: false }, now), "40 min");
  // il minuto in corso si conta: mai "0 min"
  assert.equal(leftLabel({ at: now + 10_000, ongoing: false }, now), "1 min");
  // esattamente 24 ore: ancora ore
  assert.equal(leftLabel({ at: now + D, ongoing: false }, now), "24 h 00");
  // oltre le 24 ore ma il giorno dopo: "1 g"
  assert.equal(leftLabel({ at: at(2026, 12, 2, 23, 30), ongoing: false }, now), "1 g");
});

test("etichette attraverso il cambio dell'ora (29/3 e 25/10)", () => {
  // 28/3 sera → 30/3 mattina: due giorni di calendario anche se il 29 dura 23 ore
  assert.equal(leftLabel({ at: at(2026, 3, 30, 9), ongoing: false }, at(2026, 3, 28, 20)), "2 g");
  // 24/10 22:00 → 25/10 21:00 = 24 ore (il 25 ha un'ora in più): ancora ore
  assert.equal(leftLabel({ at: at(2026, 10, 25, 21), ongoing: false }, at(2026, 10, 24, 22)), "24 h 00");
  // 28/3 22:00 → 29/3 22:00 = 23 ore vere
  assert.equal(leftLabel({ at: at(2026, 3, 29, 22), ongoing: false }, at(2026, 3, 28, 22)), "23 h 00");
});

test("25/10 (25 ore): una scadenza di oggi oltre le 24 ore è comunque urgente, in ore", () => {
  const now = at(2026, 10, 25, 0, 30);
  const day = ev({ title: "Consegna", startAt: at(2026, 10, 25), endAt: at(2026, 10, 26), allDay: true });
  assert.ok(day.endAt - MIN - now > D);
  const [d] = buildDeadlines([day], FLAG, NO_PLANS, now);
  assert.equal(d.urgent, true);
  assert.equal(leftLabel(d, now), "24 h 29");
  assert.equal(urgentWhen(d, now), "oggi alle 23:59");
  assert.equal(deadlineCues([d], now).length, 1);
  // tutto il giorno su un giorno normale: urgente da mezzanotte, non prima
  const dec = ev({ startAt: at(2026, 12, 4), endAt: at(2026, 12, 5), allDay: true });
  assert.equal(buildDeadlines([dec], FLAG, NO_PLANS, at(2026, 12, 3, 23, 58))[0].urgent, false);
  assert.equal(buildDeadlines([dec], FLAG, NO_PLANS, at(2026, 12, 4, 0, 0))[0].urgent, true);
  // più giorni: urgente solo nell'ultimo
  const multi = ev({ startAt: at(2026, 12, 4), endAt: at(2026, 12, 7), allDay: true });
  const first = buildDeadlines([multi], FLAG, NO_PLANS, at(2026, 12, 4, 12))[0];
  assert.equal(first.urgent, false);
  assert.equal(first.ongoing, false);
  assert.equal(leftLabel(first, at(2026, 12, 4, 12)), "2 g");
});

test("sabbia dentro la lista: ripiego a 30 giorni, creazione dopo, piano", () => {
  const due = at(2026, 12, 31, 12);
  const now = due - 15 * D;
  const old = ev({ startAt: due, createdAt: at(2026, 1, 1) });
  const [a] = buildDeadlines([old], FLAG, NO_PLANS, now);
  assert.equal(a.from, due - FALLBACK_SPAN_MS);
  assert.equal(a.sand, 0.5);
  // creato 10 giorni prima della scadenza: parte da lì
  const late = ev({ startAt: due, createdAt: due - 20 * D });
  assert.equal(buildDeadlines([late], FLAG, NO_PLANS, now)[0].sand, 15 / 20);
  // creato dopo la scadenza (inserito a cose fatte): piena
  const after = ev({ startAt: due, createdAt: due + D });
  assert.equal(buildDeadlines([after], FLAG, NO_PLANS, now)[0].sand, 1);
});

test("oggi / domani alle, riga corta e data lunga", () => {
  const now = at(2026, 12, 1, 14);
  const today = { at: at(2026, 12, 1, 22, 10), endAt: at(2026, 12, 1, 23), ongoing: false };
  const tomorrow = { at: at(2026, 12, 2, 8), endAt: at(2026, 12, 2, 9), ongoing: false };
  assert.equal(urgentWhen(today, now), "oggi alle 22:10");
  assert.equal(urgentWhen(tomorrow, now), "domani alle 08:00");
  assert.equal(shortWhen(today, now), "oggi 22:10");
  assert.equal(shortWhen(tomorrow, now), "domani 08:00");
  assert.equal(shortWhen({ at: at(2026, 12, 4, 23, 59), endAt: at(2026, 12, 5), ongoing: false }, now), "ven 4 dic");
  // domani ma oltre le 24 ore: la data
  assert.equal(shortWhen({ at: at(2026, 12, 2, 20), endAt: at(2026, 12, 2, 21), ongoing: false }, now), "mer 2 dic");
  assert.equal(whenLabel({ at: at(2026, 12, 9, 9) }), "mer 9 dic · 09:00");
  assert.equal(whenLabel({ at: at(2026, 12, 4, 23, 59) }), "ven 4 dic · 23:59");
  // a mezzanotte "oggi" cambia
  assert.equal(urgentWhen({ at: at(2026, 12, 2, 0, 30), endAt: at(2026, 12, 2, 1), ongoing: false }, at(2026, 12, 1, 23, 50)), "domani alle 00:30");
  assert.equal(urgentWhen({ at: at(2026, 12, 2, 0, 30), endAt: at(2026, 12, 2, 1), ongoing: false }, at(2026, 12, 2, 0, 5)), "oggi alle 00:30");
});

test("ultime 24 ore: urgente sì/no al confine", () => {
  const due = at(2026, 12, 9, 9);
  const e = ev({ startAt: due });
  assert.equal(buildDeadlines([e], FLAG, NO_PLANS, due - D - MIN)[0].urgent, false);
  assert.equal(buildDeadlines([e], FLAG, NO_PLANS, due - D)[0].urgent, true);
});

test("preparazione: fatte / obiettivo e indietro rispetto al tempo passato, arrotondato al quanto", () => {
  const from = at(2026, 12, 1);
  const due = at(2026, 12, 11);
  const plan: DeadlinePlan = { examId: 1, startDay: "2026-12-01", targetMinutes: 1440, doneMinutes: 570, quantum: 30 };
  // al 6/12 (metà tempo passato, contato fino a stamattina): attese 720, fatte 570 → 150 indietro
  const mid = prepOf(plan, from, due, at(2026, 12, 6, 15));
  assert.equal(mid.fraction, 570 / 1440);
  assert.equal(mid.behindMinutes, 150);
  // in pari (o avanti): 0
  assert.equal(prepOf({ ...plan, doneMinutes: 800 }, from, due, at(2026, 12, 6, 15)).behindMinutes, 0);
  // meno di mezzo quanto: in pari
  assert.equal(prepOf({ ...plan, doneMinutes: 710 }, from, due, at(2026, 12, 6, 15)).behindMinutes, 0);
  // oltre mezzo quanto: un quanto
  assert.equal(prepOf({ ...plan, doneMinutes: 700 }, from, due, at(2026, 12, 6, 15)).behindMinutes, 30);
  // il primo giorno del piano non si è mai indietro
  assert.equal(prepOf({ ...plan, doneMinutes: 0 }, from, due, at(2026, 12, 1, 20)).behindMinutes, 0);
  // fatto più dell'obiettivo: barra piena
  assert.equal(prepOf({ ...plan, doneMinutes: 2000 }, from, due, at(2026, 12, 6)).fraction, 1);
  // nella lista: col piano c'è, senza no
  const e = ev({ startAt: due });
  const list = buildDeadlines([e, ev({ startAt: due + H })], FLAG, new Map([[e.id, { ...plan, examId: e.id }]]), at(2026, 12, 6, 15));
  assert.equal(list[0].from, from);
  assert.equal(list[0].prep?.behindMinutes, 150);
  assert.equal(list[1].prep, null);
});

test("testi della barra: ore con la virgola, ritardo", () => {
  assert.equal(hoursText(570), "9,5");
  assert.equal(hoursText(1440), "24");
  assert.equal(hoursText(0), "0");
  assert.equal(behindText(60), "1 h");
  assert.equal(behindText(90), "1 h 30");
  assert.equal(behindText(45), "45 min");
});

test("1×2: la scadenza scelta, o la prossima se non c'è più (0 = automatica)", () => {
  const now = at(2026, 12, 1, 10);
  const a = ev({ startAt: at(2026, 12, 3, 9) });
  const b = ev({ startAt: at(2026, 12, 9, 9) });
  const list = buildDeadlines([a, b], FLAG, NO_PLANS, now);
  assert.equal(pickDeadline(list, 0)?.id, a.id);
  assert.equal(pickDeadline(list, b.id)?.id, b.id);
  assert.equal(pickDeadline(list, 9999)?.id, a.id);
  assert.equal(pickDeadline([], b.id), null);
});

test("Pixy: una chiave per scadenza nelle ultime 24 ore, non in corso; spostata = chiave nuova", () => {
  const now = at(2026, 12, 1, 14);
  const soon = ev({ title: "Esercizi Fisica", startAt: at(2026, 12, 1, 21, 40) });
  const far = ev({ startAt: at(2026, 12, 9, 9) });
  const running = ev({ startAt: at(2026, 12, 1, 13), endAt: at(2026, 12, 1, 15) });
  const cues = deadlineCues(buildDeadlines([soon, far, running], FLAG, NO_PLANS, now), now);
  assert.deepEqual(cues, [{ key: deadlineCueKey(soon.id, soon.startAt), title: "Esercizi Fisica", left: "7 h 40" }]);
  assert.equal(cueKeyAt(cues[0].key), soon.startAt);
  assert.ok(Number.isNaN(cueKeyAt("soon:1:2")));
  const moved = deadlineCues(buildDeadlines([{ ...soon, startAt: soon.startAt + H, endAt: soon.endAt + H }], FLAG, NO_PLANS, now), now);
  assert.notEqual(moved[0].key, cues[0].key);
});

console.log(`OK: ${passed} prove superate`);
