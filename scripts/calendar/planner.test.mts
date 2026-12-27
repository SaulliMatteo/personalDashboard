/*
 * Prove del Pianificatore a ritroso (src/widgets/calendar/lib/planner.ts e src/core/calendar/planStatus.ts): pure.
 * Fuso fisso Europe/Rome (cambio d'ora: 29/3 e 25/10/2026). Lancio (dalla cartella del repo):
 *   npx rolldown scripts/calendar/planner.test.mts --file node_modules/.tmp/calendar-planner.test.mjs --platform node
 *   node node_modules/.tmp/calendar-planner.test.mjs
 */
process.env.TZ = "Europe/Rome";

import assert from "node:assert/strict";
import {
  allocate,
  blockQuanta,
  busyIntervals,
  dayBlocks,
  doneByDay,
  freeIntervals,
  generatePlan,
  loggedBefore,
  packBlocks,
  parseSlots,
  pickReferenceExam,
  planCapacity,
  planDays,
  progressDays,
  reconcilePlan,
  redistributePlan,
  serializeSlots,
  type PlanInput,
  type PlanSession,
} from "../../src/widgets/calendar/lib/planner";
import {
  hoursText,
  loweredTarget,
  planDeficit,
  planQuantum,
  shouldPropose,
  studyToCalendarMinutes,
  type PlanSubjectTiming,
} from "../../src/core/calendar/planStatus";
import type { CalendarEvent, RepeatRule } from "../../src/widgets/calendar/lib/types";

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
const at = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const clock = (t: number) => {
  const d = new Date(t);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

let nextId = 1;
function ev(fields: Partial<CalendarEvent> & { startAt: number; endAt: number }): CalendarEvent {
  return {
    id: nextId++,
    kind: "event",
    title: "",
    allDay: false,
    categoryId: null,
    subjectId: null,
    parentId: null,
    seriesId: null,
    originalStart: null,
    color: null,
    repeat: null,
    reminders: [],
    props: {},
    todos: [],
    description: "",
    done: [],
    planId: null,
    planPinned: false,
    planSlot: null,
    createdAt: 0,
    updatedAt: 0,
    ...fields,
  };
}

const POMODORO: PlanSubjectTiming = { mode: "pomodoro", workMinutes: 25, shortBreakMinutes: 5, longBreakMinutes: 15 };
const WINDOW = { startMin: 9 * 60, endMin: 21 * 60 };
// Esame mercoledì 9 dicembre 2026 alle 09:00; il piano parte venerdì 27 novembre (12 giorni: 27/11 → 8/12).
const EXAM = at(2026, 12, 9, 9);

function input(over: Partial<PlanInput> = {}): PlanInput {
  return {
    settings: { targetMinutes: 1200, studyDays: 0, dailyMaxMinutes: 180, lightLastDay: true },
    subject: POMODORO,
    window: WINDOW,
    examStart: EXAM,
    fromDay: "2026-11-27",
    events: [],
    planId: null,
    ...over,
  };
}

const dayKeyOf = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const overlaps = (a: { start: number; end: number }, b: { start: number; end: number }) => a.start < b.end && b.start < a.end;

// ---------------------------------------------------------------- quanto, blocchi, giorni

test("quanto: pomodoro 25+5 = 30, 50+10 = 60, cronometro 30; blocco fino a 90 minuti", () => {
  assert.equal(planQuantum(POMODORO), 30);
  assert.equal(planQuantum({ ...POMODORO, workMinutes: 50, shortBreakMinutes: 10 }), 60);
  assert.equal(planQuantum({ ...POMODORO, mode: "stopwatch" }), 30);
  assert.equal(blockQuanta(30), 3);
  assert.equal(blockQuanta(60), 1);
  assert.equal(blockQuanta(120), 1, "un pomodoro lungo resta un blocco solo");
});

test("giorni: da domani al giorno prima dell'esame; esame domani = nessun giorno", () => {
  const days = planDays("2026-11-27", EXAM);
  assert.equal(days.length, 12);
  assert.equal(days[0].getDate(), 27);
  assert.equal(days[11].getDate(), 8);
  assert.deepEqual(planDays("2026-12-09", EXAM), []);
  assert.deepEqual(planDays("2026-12-10", EXAM), []);
  // esame a mezzanotte e mezza: l'ultimo giorno è quello prima
  assert.equal(planDays("2026-12-07", at(2026, 12, 9, 0, 30)).length, 2);
  const none = generatePlan({ ...input({ fromDay: "2026-12-09" }), neededMinutes: 600 });
  assert.equal(none.blocks.length, 0);
  assert.equal(none.missingMinutes, 600);
});

// ---------------------------------------------------------------- distribuzione

test("20 h in 12 giorni: uniforme, mai oltre il tetto, l'ultimo giorno 1 h di ripasso", () => {
  const plan = generatePlan({ ...input(), neededMinutes: 1200 });
  assert.equal(plan.missingMinutes, 0);
  assert.equal(plan.plannedMinutes, 1200);
  const quanta = plan.days.map((d) => d.quanta);
  assert.deepEqual(quanta, [4, 4, 4, 4, 4, 3, 3, 3, 3, 3, 3, 2]);
  for (const d of plan.days) assert.ok(d.quanta <= d.capQuanta, `${d.day} oltre il tetto`);
  const normal = quanta.slice(0, -1);
  assert.ok(Math.max(...normal) - Math.min(...normal) <= 1, "il più uniforme possibile");
  assert.equal(plan.days[11].light, true);
  assert.equal(plan.days[11].capQuanta, 2, "ripasso leggero: 1 h");
  // un giorno da 2 h: blocchi da 1 h 30 + 30 min, dal primo spazio libero, con la pausa lunga in mezzo
  const day = plan.days[0];
  assert.deepEqual(day.blocks.map((b) => [b.slot, clock(b.start), clock(b.end)]), [
    ["2026-11-27#0", "09:00", "10:30"],
    ["2026-11-27#1", "10:45", "11:15"],
  ]);
});

test("ripasso leggero spento: l'ultimo giorno è come gli altri", () => {
  const plan = generatePlan({ ...input({ settings: { targetMinutes: 1200, studyDays: 0, dailyMaxMinutes: 180, lightLastDay: false } }), neededMinutes: 1200 });
  assert.equal(plan.days[11].light, false);
  assert.equal(plan.days[11].capQuanta, 6);
  assert.deepEqual(plan.days.map((d) => d.quanta), [4, 4, 4, 4, 3, 3, 3, 3, 3, 3, 3, 3]);
});

test("piano che non ci sta: mancano le ore, niente si stringe e nessun giorno supera il tetto", () => {
  const plan = generatePlan({ ...input({ settings: { targetMinutes: 4800, studyDays: 0, dailyMaxMinutes: 120, lightLastDay: true } }), neededMinutes: 4800 });
  // 11 giorni × 2 h + 1 h = 23 h
  assert.equal(plan.capacityMinutes, 23 * 60);
  assert.equal(plan.plannedMinutes, 23 * 60);
  assert.equal(plan.missingMinutes, 4800 - 23 * 60);
  for (const d of plan.days) assert.equal(d.quanta, d.capQuanta);
  for (const b of plan.blocks) assert.equal((b.end - b.start) % (30 * MIN), 0, "blocchi da pomodori interi");
});

test("giorni spenti: solo lun–ven, i fine settimana restano vuoti", () => {
  const plan = generatePlan({ ...input({ settings: { targetMinutes: 1200, studyDays: 0b0011111, dailyMaxMinutes: 180, lightLastDay: true } }), neededMinutes: 1200 });
  for (const d of plan.days) {
    const wd = (new Date(d.date).getDay() + 6) % 7;
    if (wd >= 5) {
      assert.equal(d.active, false, d.day);
      assert.equal(d.quanta, 0, d.day);
    }
  }
  assert.equal(plan.missingMinutes, 0);
  assert.equal(plan.plannedMinutes, 1200);
});

// ---------------------------------------------------------------- orari occupati

test("eventi occupati: serie settimanale, evento singolo; tutto il giorno e promemoria non tolgono niente", () => {
  const weekly: RepeatRule = { freq: "week", interval: 1, weekdays: 0, until: null, count: null, exdates: [] };
  const events = [
    // lezioni ogni lunedì 9–13, iniziate a ottobre
    ev({ title: "Lezioni", startAt: at(2026, 10, 5, 9), endAt: at(2026, 10, 5, 13), repeat: weekly }),
    // Relazione Lab venerdì 4/12, 9:30–20:30
    ev({ title: "Lab", startAt: at(2026, 12, 4, 9, 30), endAt: at(2026, 12, 4, 20, 30) }),
    ev({ title: "Gita", startAt: at(2026, 12, 1), endAt: at(2026, 12, 2), allDay: true }),
    ev({ kind: "reminder", title: "Chiama", startAt: at(2026, 12, 2, 9), endAt: at(2026, 12, 2, 9) }),
  ];
  const plan = generatePlan({ ...input({ events }), neededMinutes: 1200 });
  const busy = busyIntervals(events, at(2026, 11, 27), at(2026, 12, 9), null);
  assert.equal(busy.length, 3, "due lunedì + il Lab");
  for (const b of plan.blocks) for (const x of busy) assert.ok(!overlaps(b, x), `${b.slot} sopra un evento`);
  const monday = plan.days.find((d) => d.day === "2026-11-30")!;
  assert.equal(clock(monday.blocks[0].start), "13:00", "il lunedì si comincia dopo le lezioni");
  const lab = plan.days.find((d) => d.day === "2026-12-04")!;
  assert.equal(lab.freeMinutes, 60);
  assert.equal(lab.capQuanta, 2, "30 min la mattina + 30 la sera");
  assert.ok(lab.blocks.every((b) => b.end - b.start === 30 * MIN));
  const gita = plan.days.find((d) => d.day === "2026-12-01")!;
  assert.equal(gita.freeMinutes, 720, "tutto il giorno non occupa");
  assert.equal(plan.days.find((d) => d.day === "2026-12-02")!.freeMinutes, 720, "il promemoria è un istante");
});

test("buchi liberi: la pausa lunga tra due blocchi può togliere un pomodoro; la capacità è raggiungibile", () => {
  // buco di 2 h: 1 h 30 + 15 di pausa = restano 15 min, niente secondo blocco
  const free = [{ start: at(2026, 12, 1, 9), end: at(2026, 12, 1, 11) }];
  assert.equal(packBlocks(free, Infinity, 30, 3, 15).length, 1);
  for (let n = 0; n <= 3; n++) {
    assert.equal(packBlocks(free, n, 30, 3, 15).reduce((s, b) => s + (b.end - b.start) / (30 * MIN), 0), n);
  }
  const busy = [{ start: at(2026, 12, 1, 12), end: at(2026, 12, 1, 14) }, { start: at(2026, 12, 1, 13), end: at(2026, 12, 1, 15) }];
  assert.deepEqual(
    freeIntervals(new Date(2026, 11, 1), WINDOW, busy).map((f) => [clock(f.start), clock(f.end)]),
    [["09:00", "12:00"], ["15:00", "21:00"]],
    "eventi sovrapposti si uniscono"
  );
});

// ---------------------------------------------------------------- sessioni fissate

test("sessioni fissate: occupano, contano nel massimo e non si spostano mai; le non fissate si rigenerano", () => {
  const PLAN = 7;
  const pinned = ev({ kind: "study", planId: PLAN, planPinned: true, planSlot: "2026-11-28#0", startAt: at(2026, 11, 28, 10), endAt: at(2026, 11, 28, 12) });
  const loose = ev({ kind: "study", planId: PLAN, planSlot: "2026-11-29#0", startAt: at(2026, 11, 29, 9), endAt: at(2026, 11, 29, 10, 30) });
  const other = ev({ kind: "study", planId: 99, startAt: at(2026, 11, 30, 9), endAt: at(2026, 11, 30, 21) });
  const events = [pinned, loose, other];
  const plan = generatePlan({ ...input({ events, planId: PLAN }), neededMinutes: 1200 });
  const sat = plan.days.find((d) => d.day === "2026-11-28")!;
  assert.equal(sat.fixedMinutes, 120);
  assert.equal(sat.capQuanta, 2, "3 h meno le 2 fissate");
  for (const b of sat.blocks) assert.ok(!overlaps(b, { start: pinned.startAt, end: pinned.endAt }));
  const sun = plan.days.find((d) => d.day === "2026-11-29")!;
  assert.equal(clock(sun.blocks[0].start), "09:00", "la sessione non fissata del piano non occupa");
  assert.equal(plan.days.find((d) => d.day === "2026-11-30")!.capQuanta, 0, "un altro piano sì");
  assert.ok(!plan.blocks.some((b) => b.slot === pinned.planSlot && b.start === pinned.startAt), "la fissata non è tra i blocchi");
});

// ---------------------------------------------------------------- determinismo

test("determinismo: stessi input (anche in un altro ordine) → stessi blocchi e stessi slot", () => {
  const weekly: RepeatRule = { freq: "week", interval: 1, weekdays: 0b0000101, until: null, count: null, exdates: [] };
  const events = [
    ev({ title: "Lezioni", startAt: at(2026, 11, 2, 14), endAt: at(2026, 11, 2, 16), repeat: weekly }),
    ev({ title: "Cena", startAt: at(2026, 12, 3, 19), endAt: at(2026, 12, 3, 21) }),
  ];
  const a = generatePlan({ ...input({ events }), neededMinutes: 1500 });
  const b = generatePlan({ ...input({ events: [...events].reverse() }), neededMinutes: 1500 });
  assert.deepEqual(a, b);
  assert.equal(new Set(a.blocks.map((x) => x.slot)).size, a.blocks.length, "slot unici");
  assert.equal(serializeSlots(a.blocks), serializeSlots([...a.blocks].reverse()));
});

// ---------------------------------------------------------------- ora legale

test("cambio dell'ora: 29/3 dura 23 ore, 25/10 25; la finestra 9–21 resta di 12 ore", () => {
  const spring = new Date(2026, 2, 29);
  const full = { startMin: 0, endMin: 1440 };
  const sum = (f: { start: number; end: number }[]) => f.reduce((s, x) => s + (x.end - x.start) / MIN, 0);
  assert.equal(sum(freeIntervals(spring, full, [])), 23 * 60);
  assert.equal(sum(freeIntervals(new Date(2026, 9, 25), full, [])), 25 * 60);
  assert.equal(sum(freeIntervals(spring, WINDOW, [])), 12 * 60);
  const plan = generatePlan({
    ...input({ examStart: at(2026, 3, 31, 9), fromDay: "2026-03-28", window: full, settings: { targetMinutes: 720, studyDays: 0, dailyMaxMinutes: 240, lightLastDay: false } }),
    neededMinutes: 720,
  });
  assert.deepEqual(plan.days.map((d) => d.day), ["2026-03-28", "2026-03-29", "2026-03-30"]);
  const dst = plan.days[1];
  assert.equal(dst.quanta, 8);
  assert.equal(clock(dst.blocks[0].start), "00:00");
  for (const b of dst.blocks) assert.equal(new Date(b.start).getDate(), 29, "tutti i blocchi nel giorno giusto");
  // il secondo blocco inizia 1 h 45 dopo la mezzanotte (ore vere), cioè alle 01:45; il terzo alle 04:30 (dopo il salto)
  assert.equal(clock(dst.blocks[1].start), "01:45");
  assert.equal(clock(dst.blocks[2].start), "04:30");
  for (const b of plan.blocks) assert.equal((b.end - b.start) % (30 * MIN), 0);
});

// ---------------------------------------------------------------- ritardo e ridistribuzione

test("ritardo: obiettivo − fatto − in programma; soglia di 30 min, arrotondato al quanto", () => {
  assert.equal(planDeficit({ targetMinutes: 1440, doneBeforeTodayMinutes: 570, plannedFromTodayMinutes: 780, quantum: 30 }), 90);
  assert.equal(planDeficit({ targetMinutes: 1440, doneBeforeTodayMinutes: 600, plannedFromTodayMinutes: 820, quantum: 30 }), 0, "20 min: sotto la soglia");
  assert.equal(planDeficit({ targetMinutes: 1440, doneBeforeTodayMinutes: 600, plannedFromTodayMinutes: 790, quantum: 30 }), 60, "50 min → 1 h");
  assert.equal(planDeficit({ targetMinutes: 1440, doneBeforeTodayMinutes: 900, plannedFromTodayMinutes: 900, quantum: 30 }), 0, "avanti, non indietro");
  assert.equal(planDeficit({ targetMinutes: 1440, doneBeforeTodayMinutes: 600, plannedFromTodayMinutes: 805, quantum: 60 }), 60, "almeno un quanto");
  assert.equal(loweredTarget(1440, 90), 1320, "24 h − 1 h 30 → 22 h");
  assert.equal(loweredTarget(90, 60), 60, "mai sotto 1 h");
  assert.equal(shouldPropose(90, null), true);
  assert.equal(shouldPropose(20, null), false);
  assert.equal(shouldPropose(90, 90), false, "lasciato così");
  assert.equal(shouldPropose(110, 90), false);
  assert.equal(shouldPropose(120, 90), true, "cresciuto di altri 30 min");
  assert.equal(hoursText(90), "1 h 30");
  assert.equal(hoursText(120), "2 h");
  assert.equal(hoursText(30), "30 min");
});

test("studio registrato in minuti di calendario: 25 min di pomodoro = 30, il cronometro 1:1", () => {
  assert.equal(studyToCalendarMinutes(25 * 60, POMODORO), 30);
  assert.equal(studyToCalendarMinutes(50 * 60, POMODORO), 60);
  assert.equal(studyToCalendarMinutes(45 * 60, { ...POMODORO, mode: "stopwatch" }), 45);
  const done = doneByDay(
    [
      { subjectId: 1, startedAt: at(2026, 11, 27, 9), endedAt: at(2026, 11, 27, 9, 25), durationSeconds: 1500 },
      { subjectId: 1, startedAt: at(2026, 11, 27, 22), endedAt: at(2026, 11, 27, 22, 25), durationSeconds: 1500 },
      { subjectId: 2, startedAt: at(2026, 11, 27, 10), endedAt: at(2026, 11, 27, 11), durationSeconds: 3600 },
    ],
    1,
    POMODORO
  );
  assert.equal(done.get("2026-11-27"), 60, "anche fuori dai blocchi, solo quella materia");
});

test("ridistribuisci: il ritardo va sui prossimi giorni a mezz'ora per volta, saltando quelli con una fissata", () => {
  const PLAN = 3;
  // il piano già generato da sabato 28: 1 h al giorno
  const base = generatePlan({ ...input({ fromDay: "2026-11-28", planId: PLAN, settings: { targetMinutes: 660, studyDays: 0, dailyMaxMinutes: 180, lightLastDay: true } }), neededMinutes: 660 });
  const existing = base.blocks.filter((b) => b.day !== "2026-11-29");
  const pinned = ev({ kind: "study", planId: PLAN, planPinned: true, planSlot: "2026-11-29#0", startAt: at(2026, 11, 29, 10), endAt: at(2026, 11, 29, 11) });
  const events = [
    pinned,
    ...existing.map((b) => ev({ kind: "study", planId: PLAN, planSlot: b.slot, startAt: b.start, endAt: b.end })),
  ];
  const r = redistributePlan({
    ...input({ fromDay: "2026-11-28", planId: PLAN, events, settings: { targetMinutes: 660, studyDays: 0, dailyMaxMinutes: 180, lightLastDay: true } }),
    existing,
    addMinutes: 90,
  });
  assert.equal(r.addedMinutes, 90);
  assert.equal(r.missingMinutes, 0);
  const diff = r.days.map((d, i) => d.quanta - r.before[i]);
  assert.deepEqual(diff.slice(0, 5), [1, 0, 1, 1, 0], "sab +30, dom (fissata) niente, lun e mar +30");
  assert.equal(r.days[1].quanta, 0, "la domenica non prende blocchi nuovi");
  // gli altri giorni restano com'erano, con gli stessi slot
  const untouched = r.days.filter((_, i) => diff[i] === 0 && i !== 1);
  for (const d of untouched) assert.deepEqual(d.blocks, base.days.find((x) => x.day === d.day)!.blocks);
});

test("ridistribuisci oltre i tetti: dice quanto ci sta", () => {
  const plan = generatePlan({ ...input({ fromDay: "2026-12-07", settings: { targetMinutes: 240, studyDays: 0, dailyMaxMinutes: 120, lightLastDay: true } }), neededMinutes: 180 });
  assert.deepEqual(plan.days.map((d) => d.quanta), [4, 2]);
  const r = redistributePlan({
    ...input({ fromDay: "2026-12-07", settings: { targetMinutes: 240, studyDays: 0, dailyMaxMinutes: 120, lightLastDay: true } }),
    existing: plan.blocks,
    addMinutes: 120,
  });
  assert.equal(r.addedMinutes, 0, "lun pieno, mar è il ripasso leggero");
  assert.equal(r.missingMinutes, 120);
});

test("pomodoro 50+10 e cronometro: blocchi da pomodori interi", () => {
  const long = { ...POMODORO, workMinutes: 50, shortBreakMinutes: 10, longBreakMinutes: 20 };
  const plan = generatePlan({ ...input({ subject: long }), neededMinutes: 1200 });
  assert.equal(plan.quantum, 60);
  for (const b of plan.blocks) assert.equal(b.end - b.start, 60 * MIN);
  const d = plan.days[0];
  assert.deepEqual(d.blocks.map((b) => clock(b.start)), ["09:00", "10:20"], "con la pausa lunga di 20 min");
  const sw = dayBlocks({ day: "2026-12-01", free: [{ start: at(2026, 12, 1, 9), end: at(2026, 12, 1, 21) }] }, 4, { ...POMODORO, mode: "stopwatch" });
  assert.deepEqual(sw.map((b) => [clock(b.start), clock(b.end)]), [["09:00", "10:30"], ["10:45", "11:15"]]);
});

test("slot: i blocchi nuovi saltano gli slot presi da fissate (anche spostate in un altro giorno)", () => {
  const PLAN = 4;
  // D#0 fissata (nata il 1/12, spostata al 2/12): il 1/12 i blocchi nuovi partono da #1
  const moved = ev({ kind: "study", planId: PLAN, planPinned: true, planSlot: "2026-12-01#0", startAt: at(2026, 12, 2, 15), endAt: at(2026, 12, 2, 16) });
  const plan = generatePlan({ ...input({ events: [moved], planId: PLAN }), neededMinutes: 1200 });
  const dec1 = plan.days.find((d) => d.day === "2026-12-01")!;
  assert.deepEqual(dec1.taken, ["2026-12-01#0"]);
  assert.ok(dec1.blocks.length > 0);
  assert.equal(dec1.blocks[0].slot, "2026-12-01#1");
  assert.ok(!plan.blocks.some((b) => b.slot === moved.planSlot), "nessun blocco col suo slot");
  // un altro piano non conta
  const other = generatePlan({ ...input({ events: [moved], planId: 5 }), neededMinutes: 1200 });
  assert.equal(other.days.find((d) => d.day === "2026-12-01")!.blocks[0].slot, "2026-12-01#0");
  // e la riconciliazione tiene il blocco nuovo (lo slot non è "preso")
  const sessions: PlanSession[] = [
    { id: 1, slot: "2026-12-01#0", start: moved.startAt, end: moved.endAt, pinned: true },
    { id: 2, slot: "2026-12-01#1", start: dec1.blocks[0].start, end: dec1.blocks[0].end, pinned: false },
  ];
  assert.deepEqual(reconcilePlan(sessions, plan.blocks, at(2026, 11, 27)).remove, []);
});

test("ridistribuisci: le ore di un giorno che ha perso posto si rimettono sugli altri (niente sparisce)", () => {
  const PLAN = 6;
  const settings = { targetMinutes: 600, studyDays: 0, dailyMaxMinutes: 180, lightLastDay: true };
  const base = generatePlan({ ...input({ fromDay: "2026-11-28", planId: PLAN, settings }), neededMinutes: 600 });
  // poi arriva un evento che occupa tutta la finestra di lunedì 30
  const busyMonday = ev({ title: "Trasloco", startAt: at(2026, 11, 30, 8), endAt: at(2026, 11, 30, 22) });
  const events = [busyMonday, ...base.blocks.map((b) => ev({ kind: "study", planId: PLAN, planSlot: b.slot, startAt: b.start, endAt: b.end }))];
  const mondayBefore = base.days.find((d) => d.day === "2026-11-30")!.quanta * 30;
  assert.ok(mondayBefore > 0);
  const r = redistributePlan({ ...input({ fromDay: "2026-11-28", planId: PLAN, events, settings }), existing: base.blocks, addMinutes: 0 });
  assert.equal(r.days.find((d) => d.day === "2026-11-30")!.quanta, 0);
  assert.equal(r.plannedMinutes, base.plannedMinutes, "le ore tolte al lunedì sono andate altrove");
  assert.equal(r.addedMinutes, 0);
});

test("ora solare 25/10: un piano attraverso il cambio dà blocchi interi e nel giorno giusto", () => {
  const plan = generatePlan({
    ...input({ examStart: at(2026, 10, 27, 9), fromDay: "2026-10-24", window: { startMin: 0, endMin: 1440 }, settings: { targetMinutes: 720, studyDays: 0, dailyMaxMinutes: 240, lightLastDay: false } }),
    neededMinutes: 720,
  });
  assert.deepEqual(plan.days.map((d) => d.day), ["2026-10-24", "2026-10-25", "2026-10-26"]);
  assert.equal(plan.days[1].freeMinutes, 25 * 60);
  for (const b of plan.blocks) {
    assert.equal((b.end - b.start) % (30 * MIN), 0);
    assert.equal(dayKeyOf(b.start), b.day);
  }
  assert.equal(plan.plannedMinutes, 720);
});

test("allocate: girotondo, tetti, giorni saltati e una base più alta del tetto", () => {
  assert.deepEqual(allocate([2, 2, 2], [], 4).quanta, [2, 1, 1]);
  assert.deepEqual(allocate([1, 3, 3], [], 9), { quanta: [1, 3, 3], left: 2 });
  assert.deepEqual(allocate([3, 3, 3], [1, 1, 1], 2, [false, true, false]).quanta, [2, 1, 2]);
  assert.deepEqual(allocate([1, 3], [3, 0], 0).quanta, [1, 0], "una base oltre il tetto si riduce al tetto");
});

test("capacità: giorni spenti a zero, tetto = min(massimo, spazio)", () => {
  const { days } = planCapacity(input({ settings: { targetMinutes: 600, studyDays: 0b1000000, dailyMaxMinutes: 240, lightLastDay: false } }));
  for (const d of days) assert.equal(d.capQuanta, new Date(d.date).getDay() === 0 ? 8 : 0);
});

// ---------------------------------------------------------------- dopo un sync

test("riconciliazione: via le sessioni in più e i doppioni, orari riallineati, fissate e passate intoccate", () => {
  const slots = parseSlots(
    JSON.stringify([
      { slot: "2026-12-01#0", start: at(2026, 12, 1, 9), end: at(2026, 12, 1, 10) },
      { slot: "2026-12-02#0", start: at(2026, 12, 2, 9), end: at(2026, 12, 2, 10) },
    ])
  );
  const sessions: PlanSession[] = [
    { id: 1, slot: "2026-12-01#0", start: at(2026, 12, 1, 9), end: at(2026, 12, 1, 10), pinned: false },
    { id: 2, slot: "2026-12-02#0", start: at(2026, 12, 2, 14), end: at(2026, 12, 2, 15), pinned: false },
    { id: 3, slot: "2026-12-02#1", start: at(2026, 12, 2, 16), end: at(2026, 12, 2, 17), pinned: false },
    { id: 4, slot: "2026-12-03#0", start: at(2026, 12, 3, 9), end: at(2026, 12, 3, 10), pinned: true },
    { id: 5, slot: "2026-11-20#0", start: at(2026, 11, 20, 9), end: at(2026, 11, 20, 10), pinned: false },
    { id: 6, slot: "2026-12-01#0", start: at(2026, 12, 1, 9), end: at(2026, 12, 1, 10), pinned: false },
  ];
  const r = reconcilePlan(sessions, slots, at(2026, 11, 26));
  assert.deepEqual(r.remove.sort(), [3, 6]);
  assert.deepEqual(r.retime, [{ id: 2, start: at(2026, 12, 2, 9), end: at(2026, 12, 2, 10) }]);
  assert.deepEqual(r.create, []);
  assert.deepEqual(reconcilePlan(sessions.slice(0, 1), [], at(2026, 11, 26)).remove, [1], "senza slot: via");
  // uno slot che manca (cancellato da una ridistribuzione dell'altro dispositivo) si ricrea; uno preso da una fissata no
  const missing = reconcilePlan(
    [
      { id: 1, slot: "2026-12-01#0", start: at(2026, 12, 1, 9), end: at(2026, 12, 1, 10), pinned: true },
      { id: 2, slot: "2026-12-01#0", start: at(2026, 12, 1, 9), end: at(2026, 12, 1, 10), pinned: false },
    ],
    slots,
    at(2026, 11, 26)
  );
  assert.deepEqual(missing.remove, [2], "doppione di una fissata");
  assert.deepEqual(missing.create.map((b) => b.slot), ["2026-12-02#0"]);
  // gli slot passati non si ricreano
  assert.deepEqual(reconcilePlan([], slots, at(2026, 12, 1, 12)).create.map((b) => b.slot), ["2026-12-02#0"]);
});

test("slots: JSON rotto o con voci sbagliate → scartato", () => {
  assert.deepEqual(parseSlots("{"), []);
  assert.deepEqual(parseSlots(null), []);
  assert.deepEqual(parseSlots(JSON.stringify([{ slot: "x#0", start: 1, end: 2 }, { slot: "2026-12-01#0", start: 5, end: 3 }])), []);
  assert.equal(parseSlots(JSON.stringify([{ slot: "2026-12-01#0", start: 1, end: 2 }]))[0].day, "2026-12-01");
});

// ---------------------------------------------------------------- andamento e riferimento

test("andamento: in programma e fatto giorno per giorno fino a oggi", () => {
  const sessions: PlanSession[] = [
    { id: 1, slot: "2026-11-27#0", start: at(2026, 11, 27, 9), end: at(2026, 11, 27, 10), pinned: false },
    { id: 2, slot: "2026-11-29#0", start: at(2026, 11, 29, 9), end: at(2026, 11, 29, 11), pinned: true },
  ];
  const days = progressDays("2026-11-27", at(2026, 11, 29, 15), sessions, new Map([["2026-11-27", 60]]));
  assert.deepEqual(days.map((d) => [d.day, d.plannedMinutes, d.doneMinutes, d.today]), [
    ["2026-11-27", 60, 60, false],
    ["2026-11-28", 0, 0, false],
    ["2026-11-29", 120, 0, true],
  ]);
});

test("riferimento: l'ultimo esame passato della stessa materia, altrimenti l'ultimo; mai le serie", () => {
  const now = at(2026, 11, 26, 12);
  const c = [
    { id: 1, subjectId: 2, start: at(2026, 6, 20, 9), end: at(2026, 6, 20, 12), repeats: false },
    { id: 2, subjectId: 1, start: at(2026, 2, 10, 9), end: at(2026, 2, 10, 12), repeats: false },
    { id: 3, subjectId: 1, start: at(2026, 11, 2, 9), end: at(2026, 11, 2, 11), repeats: true },
    { id: 4, subjectId: 1, start: at(2026, 12, 9, 9), end: at(2026, 12, 9, 12), repeats: false },
  ];
  assert.equal(pickReferenceExam(c, 1, now, 4)?.id, 2);
  assert.equal(pickReferenceExam(c, 5, now, 4)?.id, 1, "nessun esame di quella materia: l'ultimo");
  assert.equal(pickReferenceExam([], 1, now, null), null);
  const spans = [
    { subjectId: 2, startedAt: at(2026, 6, 1, 9), endedAt: at(2026, 6, 1, 11), durationSeconds: 7200 },
    { subjectId: 2, startedAt: at(2026, 5, 20, 9), endedAt: at(2026, 5, 20, 11), durationSeconds: 7200 },
    { subjectId: 2, startedAt: at(2026, 6, 20, 10), endedAt: at(2026, 6, 20, 11), durationSeconds: 3600 },
  ];
  assert.equal(loggedBefore(spans, 2, at(2026, 6, 20, 9)), 7200, "solo le 3 settimane prima dell'inizio");
});

console.log(`pianificatore: ${passed} prove passate`);
