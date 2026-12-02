/*
 * Prove di "Prima lo studio" (widgets/screentime/lib/studyLock.ts): orario, fase in corso, obiettivi dalle due fonti,
 * stato del giorno, app da bloccare, bersagli per il Rust. Orari nell'ora locale.
 * Lancio (dalla cartella del repo):
 *   npx rolldown scripts/screentime/studyLock.test.mts --file node_modules/.tmp/st-lock.test.mjs --platform node
 *   node node_modules/.tmp/st-lock.test.mjs
 */
import assert from "node:assert/strict";
import type { StudySubjectToday, StudyTimerSnapshot } from "../../src/core/activity/activityBus";
import { DEFAULT_CLASSES } from "../../src/widgets/screentime/lib/focus";
import { SELF_KEY } from "../../src/widgets/screentime/lib/classify";
import {
  dayStartOf,
  evaluateLock,
  leftSeconds,
  liveSeconds,
  lockApps,
  lockStatus,
  parseLockApps,
  parseUntil,
  serializeLockApps,
  studyGoals,
  studyTargets,
  untilToday,
  type StudyLockConfig,
} from "../../src/widgets/screentime/lib/studyLock";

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

const at = (y: number, m: number, d: number, h = 0, min = 0, s = 0) => new Date(y, m - 1, d, h, min, s).getTime();
const NOW = at(2026, 12, 2, 15, 40);
const cfg: StudyLockConfig = { enabled: true, source: "subjects", until: "19:00", blockApps: [], allowApps: [] };
const subj = (id: number, goalMin: number, doneMin: number, lastEndAt = 0): StudySubjectToday => ({
  id,
  name: `M${id}`,
  color: "#123456",
  goalSeconds: goalMin * 60,
  doneSeconds: doneMin * 60,
  lastEndAt,
});
const timer = (over: Partial<StudyTimerSnapshot>): StudyTimerSnapshot => ({
  phase: "work",
  mode: "pomodoro",
  runningSince: NOW - 10 * 60_000,
  phaseTotalSeconds: 25 * 60,
  accumulatedSeconds: 0,
  changedAt: NOW - 10 * 60_000,
  ...over,
});

test("orario", () => {
  assert.equal(parseUntil("19:00"), 19 * 60);
  assert.equal(parseUntil("9:05"), 9 * 60 + 5);
  assert.equal(parseUntil(" 9:05 "), 9 * 60 + 5);
  assert.equal(parseUntil("24:00"), null);
  assert.equal(parseUntil("9:5"), null);
  assert.equal(parseUntil(""), null);
  assert.equal(untilToday("19:00", NOW), at(2026, 12, 2, 19, 0));
  // giorno del cambio d'ora: l'orario resta quello del muro
  assert.equal(new Date(untilToday("19:00", at(2026, 3, 29, 12))!).getHours(), 19);
  assert.equal(new Date(untilToday("19:00", at(2026, 10, 25, 12))!).getHours(), 19);
});

test("app scelte a mano", () => {
  const list = parseLockApps('[{"k":"Steam","n":"Steam"},{"k":"steam","n":"doppia"},{"k":""},{"n":"senza"},{"k":"discord"}]');
  assert.deepEqual(list, [
    { key: "steam", name: "Steam" },
    { key: "discord", name: "discord" },
  ]);
  assert.deepEqual(parseLockApps(serializeLockApps(list)), list);
  assert.equal(serializeLockApps([]), "");
  assert.deepEqual(parseLockApps("non json"), []);
});

test("fase in corso", () => {
  const s = subj(1, 60, 20);
  assert.equal(liveSeconds(timer({}), 1, s, NOW), 600);
  assert.equal(liveSeconds(timer({}), 2, s, NOW), 0, "altra materia");
  assert.equal(liveSeconds(timer({ phase: "break" }), 1, s, NOW), 0, "pausa del pomodoro");
  assert.equal(liveSeconds(timer({ runningSince: null, accumulatedSeconds: 300 }), 1, s, NOW), 300, "in pausa: conta quanto fatto");
  assert.equal(liveSeconds(timer({ runningSince: NOW - 40 * 60_000 }), 1, s, NOW), 25 * 60, "tetto del pomodoro");
  assert.equal(liveSeconds(timer({ phaseTotalSeconds: 0, runningSince: NOW - 40 * 60_000 }), 1, s, NOW), 40 * 60, "cronometro");
  // sessione appena registrata dove la fase era partita: già in doneSeconds
  assert.equal(liveSeconds(timer({}), 1, subj(1, 60, 20, NOW - 10 * 60_000), NOW), 0);
  assert.equal(liveSeconds(timer({}), 1, subj(1, 60, 20, NOW - 30 * 60_000), NOW), 600, "sessione di prima: la fase conta");
  // iniziata ieri: conta da mezzanotte
  const justAfter = at(2026, 12, 3, 0, 5);
  assert.equal(liveSeconds(timer({ runningSince: justAfter - 20 * 60_000 }), 1, s, justAfter), 5 * 60);
});

test("obiettivi dalle materie", () => {
  const subjects = [subj(1, 60, 40), subj(2, 30, 30), subj(3, 0, 10)];
  const goals = studyGoals({ source: "subjects", subjects, generalGoalSeconds: 0, planned: [], timer: timer({}), timerSubjectId: 1, now: NOW })!;
  assert.deepEqual(goals.map((g) => [g.subjectId, g.goalSeconds, g.doneSeconds, g.live]), [
    [1, 3600, 2400 + 600, true],
    [2, 1800, 1800, false],
  ]);
  assert.equal(leftSeconds(goals), 600);
  // nessuna materia con obiettivo: l'obiettivo generale, qualsiasi materia
  const general = studyGoals({ source: "subjects", subjects: [subj(1, 0, 15), subj(2, 0, 10)], generalGoalSeconds: 3600, planned: [], timer: null, timerSubjectId: null, now: NOW })!;
  assert.deepEqual(general.map((g) => [g.subjectId, g.name, g.goalSeconds, g.doneSeconds]), [[null, "Studio", 3600, 1500]]);
  assert.deepEqual(studyGoals({ source: "subjects", subjects: [subj(1, 0, 15)], generalGoalSeconds: 0, planned: [], timer: null, timerSubjectId: null, now: NOW }), []);
  assert.equal(studyGoals({ source: "subjects", subjects: null, generalGoalSeconds: 0, planned: [], timer: null, timerSubjectId: null, now: NOW }), null);
});

test("obiettivi dal Pianificatore", () => {
  const planned = [
    { subjectId: 1, subjectName: "Vecchio nome", subjectColor: null, studySeconds: 3000, blocks: 2 },
    { subjectId: 9, subjectName: "Archiviata", subjectColor: null, studySeconds: 1500, blocks: 1 },
    { subjectId: 2, subjectName: "M2", subjectColor: null, studySeconds: 0, blocks: 1 },
  ];
  const goals = studyGoals({ source: "planner", subjects: [subj(1, 0, 20), subj(2, 0, 0)], generalGoalSeconds: 0, planned, timer: null, timerSubjectId: null, now: NOW })!;
  assert.deepEqual(goals.map((g) => [g.subjectId, g.name, g.goalSeconds, g.doneSeconds, g.blocks]), [[1, "M1", 3000, 1200, 2]]);
});

test("stato del giorno", () => {
  const goals = [{ subjectId: 1, name: "A", color: null, goalSeconds: 3600, doneSeconds: 1200, live: false, blocks: null }];
  assert.deepEqual(lockStatus({ ...cfg, enabled: false }, goals, null, NOW), { kind: "off" });
  assert.deepEqual(lockStatus(cfg, null, null, NOW), { kind: "idle" });
  assert.deepEqual(lockStatus(cfg, [], null, NOW), { kind: "idle" });
  assert.deepEqual(lockStatus(cfg, goals, null, NOW), { kind: "blocked", leftSeconds: 2400 });
  assert.deepEqual(lockStatus(cfg, goals, null, at(2026, 12, 2, 19, 0)), { kind: "time", leftSeconds: 2400 });
  assert.deepEqual(lockStatus({ ...cfg, until: "" }, goals, null, at(2026, 12, 2, 23, 0)), { kind: "blocked", leftSeconds: 2400 });
  assert.deepEqual(lockStatus(cfg, [{ ...goals[0], doneSeconds: 3600 }], null, NOW), { kind: "done", at: NOW });
  assert.deepEqual(lockStatus(cfg, goals, 123, NOW), { kind: "done", at: 123 }, "già fatto oggi");
});

test("mezzanotte: materie e piano di ieri non valgono per oggi", () => {
  const midnight = at(2026, 12, 3, 0, 0, 20);
  const yesterday = dayStartOf(NOW);
  const act = { studySubjects: [subj(1, 60, 60)], studySubjectsDayStart: yesterday, studyTodayGoalSeconds: 0, studyTimer: null, studySubjectId: null };
  const empty = { dayStart: yesterday, items: [] };
  assert.deepEqual(evaluateLock(cfg, act, empty, null, "2026-12-03", midnight).status, { kind: "idle" }, "niente 'fatto' con i numeri di ieri");
  const fresh = { ...act, studySubjects: [subj(1, 60, 0)], studySubjectsDayStart: dayStartOf(midnight) };
  assert.equal(evaluateLock(cfg, fresh, empty, null, "2026-12-03", midnight).status.kind, "blocked");
  assert.equal(evaluateLock({ ...cfg, source: "planner" }, fresh, empty, null, "2026-12-03", midnight).status.kind, "idle", "piano di ieri");
  assert.equal(evaluateLock(cfg, fresh, empty, { day: "2026-12-02", at: 1 }, "2026-12-03", midnight).status.kind, "blocked", "fatto ieri non vale");
});

test("app da bloccare", () => {
  const known = [
    { appKey: "steam", appLabel: "Steam", category: "game" },
    { appKey: "code", appLabel: "VS Code", category: "coding" },
    { appKey: "spotify", appLabel: "Spotify", category: "music" },
    { appKey: SELF_KEY, appLabel: "Dashboard", category: "game" },
    { appKey: "geogebra", appLabel: "GeoGebra", category: "game" },
  ];
  const manual = new Map([["geogebra", "office" as const], ["minecraft", "game" as const]]);
  const apps = lockApps(known, manual, DEFAULT_CLASSES, { blockApps: [{ key: "discord", name: "Discord" }, { key: "spotify", name: "Spotify" }], allowApps: [{ key: "spotify", name: "Spotify" }] });
  assert.deepEqual(apps.map((a) => a.key).sort(), ["discord", "minecraft", "steam"]);
});

test("bersagli per il Rust", () => {
  const goals = [
    { subjectId: 1, name: "A", color: null, goalSeconds: 3600, doneSeconds: 4000, live: false, blocks: null },
    { subjectId: 2, name: "B", color: null, goalSeconds: 1800, doneSeconds: 600, live: false, blocks: null },
  ];
  const [t] = studyTargets([{ key: "steam", name: "Steam" }], goals);
  assert.deepEqual(t, { key: "steam", app: "Steam", limitId: 0, label: "Prima lo studio", kind: "study", usedSeconds: 4200, maxSeconds: 5400, canExtend: false });
});

console.log(`studyLock: ${passed} prove passate`);
