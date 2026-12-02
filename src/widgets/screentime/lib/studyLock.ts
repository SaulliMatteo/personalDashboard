import type { StudySubjectToday, StudyTimerSnapshot } from "../../../core/activity/activityBus";
import type { AppCategory } from "../../../core/system/appCategory";
import { appDisplayName } from "./appName";
import { SELF_KEY, effectiveCategory } from "./classify";
import type { FocusClass } from "./focus";
import type { BlockTarget } from "./limits";

/*
 * "Prima lo studio" (docs/mockup/widget/prima-lo-studio.html): le app di svago restano bloccate finché non hai
 * studiato quanto previsto oggi, oppure fino a un orario. Gli obiettivi vengono da UNA fonte: l'obiettivo del giorno
 * delle materie dello Studio o le sessioni di studio di oggi nel Calendario. Niente proroga.
 * Puro: materie, piano, timer e ora arrivano da fuori (ScreenTimeContext, dal bus delle attività e da core/calendar).
 */

export type StudyLockSource = "subjects" | "planner";

/** Un'app scelta a mano (stesso formato JSON [{k, n}] delle app consentite dello Studio). */
export interface LockApp {
  key: string;
  name: string;
}

export interface StudyLockConfig {
  enabled: boolean;
  source: StudyLockSource;
  /** "HH:MM": da quest'ora lo svago è libero comunque; "" = solo dopo lo studio. */
  until: string;
  blockApps: LockApp[];
  allowApps: LockApp[];
}

/** Una riga di avanzamento: una materia (o "Studio" = qualsiasi materia, con l'obiettivo generale). */
export interface StudyGoal {
  /** null = qualsiasi materia (obiettivo generale dello Studio). */
  subjectId: number | null;
  name: string;
  color: string | null;
  goalSeconds: number;
  doneSeconds: number;
  /** Il timer sta contando proprio adesso per questa materia. */
  live: boolean;
  /** Blocchi del Calendario (solo con la fonte Pianificatore). */
  blocks: number | null;
}

/** Studio pianificato oggi per materia (core/calendar/planReadRepository.ts, loadPlannedStudyToday). */
export interface PlannedToday {
  subjectId: number;
  subjectName: string;
  subjectColor: string | null;
  studySeconds: number;
  blocks: number;
}

export type StudyLockStatus =
  /** Regola spenta. */
  | { kind: "off" }
  /** Oggi non c'è niente da studiare: nessun blocco. */
  | { kind: "idle" }
  | { kind: "blocked"; leftSeconds: number }
  /** Obiettivi fatti (a quell'ora): libero fino a domani. */
  | { kind: "done"; at: number }
  /** È arrivato l'orario: libero, gli obiettivi restano com'erano. */
  | { kind: "time"; leftSeconds: number };

const MAX_APPS = 200;
const MAX_TEXT = 80;

export function parseLockApps(raw: string | null | undefined): LockApp[] {
  if (!raw) return [];
  try {
    const list: unknown = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    const out: LockApp[] = [];
    const seen = new Set<string>();
    for (const item of list) {
      const k = typeof item?.k === "string" ? item.k.trim().toLowerCase().slice(0, 128) : "";
      if (!k || seen.has(k)) continue;
      seen.add(k);
      out.push({ key: k, name: typeof item?.n === "string" && item.n.trim() ? item.n.trim().slice(0, MAX_TEXT) : k });
      if (out.length >= MAX_APPS) break;
    }
    return out;
  } catch {
    return [];
  }
}

export function serializeLockApps(list: readonly LockApp[]): string {
  return list.length === 0 ? "" : JSON.stringify(list.map((a) => ({ k: a.key, n: a.name })));
}

/** "HH:MM" valido → minuti dalla mezzanotte, altrimenti null. */
export function parseUntil(until: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(until.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

/** L'orario di sblocco di oggi in ms (ora locale), o null. */
export function untilToday(until: string, now: number): number | null {
  const minutes = parseUntil(until);
  if (minutes === null) return null;
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(minutes / 60), minutes % 60).getTime();
}

/**
 * Secondi della fase di lavoro in corso per questa materia, non ancora registrati. La fase si conta solo se è iniziata
 * dopo l'ultima sessione registrata della materia: appena chiusa, la sessione è già in `doneSeconds`.
 */
export function liveSeconds(timer: StudyTimerSnapshot | null, timerSubjectId: number | null, subject: { id: number; lastEndAt: number }, now: number): number {
  if (!timer || timer.phase !== "work" || timerSubjectId !== subject.id) return 0;
  const running = timer.runningSince === null ? 0 : Math.max(0, (now - timer.runningSince) / 1000);
  let seconds = timer.accumulatedSeconds + running;
  if (timer.phaseTotalSeconds > 0) seconds = Math.min(seconds, timer.phaseTotalSeconds);
  // una fase iniziata ieri conta solo da mezzanotte (la sessione intera finirà comunque in un giorno solo)
  seconds = Math.min(seconds, Math.max(0, (now - dayStartOf(now)) / 1000));
  const phaseStart = (timer.runningSince ?? now) - timer.accumulatedSeconds * 1000;
  // un secondo di margine: la sessione chiusa finisce esattamente dove sarebbe partita la fase
  if (subject.lastEndAt > 0 && subject.lastEndAt >= phaseStart - 1000) return 0;
  return Math.max(0, Math.floor(seconds));
}

/** Mezzanotte locale del giorno di `now`. */
export function dayStartOf(now: number): number {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export interface GoalsInput {
  source: StudyLockSource;
  /** Materie attive dallo Studio (null = non ancora lette, o di un altro giorno). */
  subjects: readonly StudySubjectToday[] | null;
  /** Obiettivo generale di oggi dello Studio (vale quando nessuna materia ha un obiettivo). */
  generalGoalSeconds: number;
  planned: readonly PlannedToday[];
  timer: StudyTimerSnapshot | null;
  timerSubjectId: number | null;
  now: number;
}

/** Le righe da fare oggi (vuoto = niente da studiare). null = lo Studio non ha ancora caricato le materie. */
export function studyGoals(input: GoalsInput): StudyGoal[] | null {
  const { subjects, now } = input;
  if (!subjects) return null;
  const live = (id: number) => {
    const s = subjects.find((x) => x.id === id);
    return s ? liveSeconds(input.timer, input.timerSubjectId, s, now) : 0;
  };
  const timerOn = (id: number) => input.timer?.phase === "work" && input.timer.runningSince !== null && input.timerSubjectId === id;

  if (input.source === "planner") {
    // solo le materie attive: lo studio di un'archiviata lo Studio non lo conta e l'obiettivo non si chiuderebbe mai
    return input.planned
      .filter((p) => p.studySeconds > 0 && subjects.some((x) => x.id === p.subjectId))
      .map((p) => {
        const s = subjects.find((x) => x.id === p.subjectId);
        return {
          subjectId: p.subjectId,
          name: s?.name ?? p.subjectName,
          color: s?.color ?? p.subjectColor,
          goalSeconds: p.studySeconds,
          doneSeconds: (s?.doneSeconds ?? 0) + live(p.subjectId),
          live: timerOn(p.subjectId),
          blocks: p.blocks,
        };
      });
  }

  const withGoal = subjects.filter((s) => s.goalSeconds > 0);
  if (withGoal.length > 0) {
    return withGoal.map((s) => ({
      subjectId: s.id,
      name: s.name,
      color: s.color,
      goalSeconds: s.goalSeconds,
      doneSeconds: s.doneSeconds + live(s.id),
      live: timerOn(s.id),
      blocks: null,
    }));
  }
  if (input.generalGoalSeconds <= 0) return [];
  // Nessuna materia con un obiettivo: vale l'obiettivo generale, con qualsiasi materia.
  const done = subjects.reduce((sum, s) => sum + s.doneSeconds + live(s.id), 0);
  return [
    {
      subjectId: null,
      name: "Studio",
      color: null,
      goalSeconds: input.generalGoalSeconds,
      doneSeconds: done,
      live: input.timer?.phase === "work" && input.timer.runningSince !== null,
      blocks: null,
    },
  ];
}

/** Quanto manca, sommato su tutte le righe. */
export function leftSeconds(goals: readonly StudyGoal[]): number {
  return goals.reduce((sum, g) => sum + Math.max(0, g.goalSeconds - g.doneSeconds), 0);
}

/**
 * Lo stato di oggi. `doneAt` = quando gli obiettivi sono stati fatti oggi (si ricorda: fatto una volta, libero fino a
 * domani, anche se poi cambiano), null se non ancora. `goals` null = lo Studio non ha ancora le materie: non si
 * blocca finché non le ha (pochi secondi all'avvio).
 */
export function lockStatus(cfg: StudyLockConfig, goals: readonly StudyGoal[] | null, doneAt: number | null, now: number): StudyLockStatus {
  if (!cfg.enabled) return { kind: "off" };
  if (doneAt !== null) return { kind: "done", at: doneAt };
  if (!goals) return { kind: "idle" };
  if (goals.length === 0) return { kind: "idle" };
  const left = leftSeconds(goals);
  if (left <= 0) return { kind: "done", at: now };
  const until = untilToday(cfg.until, now);
  if (until !== null && now >= until) return { kind: "time", leftSeconds: left };
  return { kind: "blocked", leftSeconds: left };
}

/** Le categorie della classe svago (quelle che la regola blocca). */
export function funCategories(classes: Record<AppCategory, FocusClass>): AppCategory[] {
  return (Object.keys(classes) as AppCategory[]).filter((c) => classes[c] === "fun");
}

/**
 * Le app da bloccare: quelle di svago viste su questo computer (`known`, con la loro categoria), le scelte a mano
 * nelle categorie di svago, più "Blocca anche", meno "Non bloccare mai". La dashboard mai.
 */
export function lockApps(
  known: readonly { appKey: string; appLabel: string; category: string }[],
  manual: ReadonlyMap<string, AppCategory>,
  classes: Record<AppCategory, FocusClass>,
  cfg: Pick<StudyLockConfig, "blockApps" | "allowApps">
): LockApp[] {
  const allow = new Set(cfg.allowApps.map((a) => a.key));
  const out = new Map<string, string>();
  const add = (key: string, name: string) => {
    if (!key || key === SELF_KEY || allow.has(key) || out.has(key)) return;
    out.set(key, name);
  };
  for (const row of known) if (classes[effectiveCategory(row, manual)] === "fun") add(row.appKey, row.appLabel);
  for (const [key, category] of manual) if (classes[category] === "fun") add(key, appDisplayName(key, ""));
  for (const app of cfg.blockApps) add(app.key, app.name);
  return [...out].map(([key, name]) => ({ key, name }));
}

/** L'id finto dei bersagli della regola (i limiti veri partono da 1). */
export const STUDY_LOCK_ID = 0;

/** I bersagli per il Rust: kind "study", senza proroga. */
export function studyTargets(apps: readonly LockApp[], goals: readonly StudyGoal[]): BlockTarget[] {
  const done = goals.reduce((sum, g) => sum + Math.min(g.doneSeconds, g.goalSeconds), 0);
  const max = goals.reduce((sum, g) => sum + g.goalSeconds, 0);
  return apps.map((a) => ({
    key: a.key,
    app: a.name,
    limitId: STUDY_LOCK_ID,
    label: "Prima lo studio",
    kind: "study",
    usedSeconds: Math.round(done),
    maxSeconds: Math.round(max),
    canExtend: false,
  }));
}

/** Quello che serve a `evaluateLock`, dal bus delle attività. */
export interface LockActivity {
  studySubjects: readonly StudySubjectToday[] | null;
  studySubjectsDayStart: number;
  studyTodayGoalSeconds: number;
  studyTimer: StudyTimerSnapshot | null;
  studySubjectId: number | null;
}

/**
 * "Prima lo studio" adesso: righe e stato. Materie dello Studio o piano di un altro giorno (appena passata mezzanotte,
 * prima che vengano rilette) = nessuna riga: si aspetta, senza bloccare e senza dare per fatto il giorno nuovo.
 */
export function evaluateLock(
  cfg: StudyLockConfig,
  act: LockActivity,
  planned: { dayStart: number; items: readonly PlannedToday[] },
  done: { day: string; at: number } | null,
  today: string,
  now: number
): { goals: StudyGoal[] | null; status: StudyLockStatus } {
  const start = dayStartOf(now);
  const fresh = act.studySubjectsDayStart === start && (cfg.source !== "planner" || planned.dayStart === start);
  const goals = fresh
    ? studyGoals({
        source: cfg.source,
        subjects: act.studySubjects,
        generalGoalSeconds: act.studyTodayGoalSeconds,
        planned: planned.items,
        timer: act.studyTimer,
        timerSubjectId: act.studySubjectId,
        now,
      })
    : null;
  const doneAt = done && done.day === today ? done.at : null;
  return { goals, status: lockStatus(cfg, goals, doneAt, now) };
}
