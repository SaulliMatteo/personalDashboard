import { getDatabase, getMeta, setMeta } from "../db";
import { calendarToStudySeconds, dismissedKey, planDeficit, planQuantum, studyToCalendarMinutes, type PlanSubjectTiming } from "./planStatus";

/*
 * Lettura dei piani di preparazione (tabella study_plans del Calendario, migrazione 36) per chi non è il Calendario:
 * lo Studio mostra "Sei indietro" e la Clessidra la preparazione, senza importare il Calendario. Solo SELECT, più il "Lascia così" in `meta`
 * (per dispositivo). Le scritture dei piani stanno in widgets/calendar/data/planRepository.ts.
 */

export interface PlanLateness {
  planId: number;
  examId: number;
  examTitle: string;
  examStart: number;
  subjectId: number;
  subjectName: string;
  subjectColor: string | null;
  targetMinutes: number;
  /** "YYYY-MM-DD": giorno da cui parte il piano (la Clessidra fa partire da lì la sabbia). */
  startDay: string;
  /** Studio fatto da quando parte il piano a ieri, in minuti di calendario. */
  doneMinutes: number;
  plannedFromTodayMinutes: number;
  deficitMinutes: number;
  quantum: number;
  /** Ritardo lasciato con "Lascia così" su questo dispositivo, o null. */
  dismissedMinutes: number | null;
}

interface Row {
  id: number;
  exam_id: number;
  subject_id: number;
  target_minutes: number;
  start_day: string;
  exam_title: string;
  exam_start: number;
  subject_name: string;
  subject_color: string | null;
  mode: string;
  work_minutes: number;
  short_break_minutes: number;
  long_break_minutes: number;
}

/** Mezzanotte locale di "YYYY-MM-DD" (NaN se non valida). */
function dayStart(key: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime() : Number.NaN;
}

/**
 * Lo stato dei piani con l'esame ancora da fare: fatto, in programma da oggi e ritardo (core/calendar/planStatus.ts).
 * `examId` = solo quel piano. `allDayUntilEnd`: tiene anche gli esami di tutto il giorno già iniziati ma non finiti
 * (la Clessidra li mostra fino alle 23:59; lo Studio no).
 */
export async function loadPlanLateness(now: number, examId?: number, allDayUntilEnd = false): Promise<PlanLateness[]> {
  const db = await getDatabase();
  const today = new Date(now);
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const rows = await db.select<Row[]>(
    // la materia è quella dell'esame adesso (come nella pagina del piano); senza, quella del piano
    `SELECT p.id, p.exam_id, s.id AS subject_id, p.target_minutes, p.start_day, e.title AS exam_title, e.start_at AS exam_start,
            s.name AS subject_name, s.color AS subject_color, s.mode, s.work_minutes, s.short_break_minutes, s.long_break_minutes
     FROM study_plans p
     JOIN calendar_events e ON e.id = p.exam_id
     JOIN subjects s ON s.id = COALESCE(e.subject_id, p.subject_id)
     WHERE (e.start_at > ? ${allDayUntilEnd ? "OR (e.all_day = 1 AND e.end_at > ?)" : ""}) ${examId === undefined ? "" : "AND p.exam_id = ?"}
     ORDER BY e.start_at, p.updated_at DESC, p.id DESC`,
    [now, ...(allDayUntilEnd ? [now] : []), ...(examId === undefined ? [] : [examId])]
  );
  const out: PlanLateness[] = [];
  const seenExams = new Set<number>();
  for (const r of rows) {
    // due piani per lo stesso esame (dopo un "Unisci"): vale il più recente
    if (seenExams.has(r.exam_id)) continue;
    seenExams.add(r.exam_id);
    const subject: PlanSubjectTiming = {
      mode: r.mode === "stopwatch" ? "stopwatch" : "pomodoro",
      workMinutes: r.work_minutes,
      shortBreakMinutes: r.short_break_minutes,
      longBreakMinutes: r.long_break_minutes,
    };
    const start = dayStart(r.start_day);
    const [planned] = await db.select<{ ms: number | null }[]>(
      // solo fino all'esame: se l'esame è stato anticipato, le sessioni dopo non contano
      `SELECT SUM(end_at - start_at) AS ms FROM calendar_events WHERE plan_id = ? AND kind = 'study' AND start_at >= ? AND start_at < ?`,
      [r.id, todayStart, r.exam_start]
    );
    const [done] = Number.isFinite(start)
      ? await db.select<{ seconds: number | null }[]>(
          `SELECT SUM(duration_seconds) AS seconds FROM study_sessions WHERE subject_id = ? AND started_at >= ? AND started_at < ?`,
          [r.subject_id, start, todayStart]
        )
      : [{ seconds: 0 }];
    const quantum = planQuantum(subject);
    const doneMinutes = studyToCalendarMinutes(Number(done?.seconds ?? 0), subject);
    const plannedFromTodayMinutes = Number(planned?.ms ?? 0) / 60_000;
    const deficitMinutes = planDeficit({ targetMinutes: r.target_minutes, doneBeforeTodayMinutes: doneMinutes, plannedFromTodayMinutes, quantum });
    let dismissed = Number(await getMeta(dismissedKey(r.id)));
    // tornato in pari: il "Lascia così" non vale più, un ritardo nuovo si propone da 30 min
    if (deficitMinutes === 0 && Number.isFinite(dismissed) && dismissed > 0) {
      await setMeta(dismissedKey(r.id), "0");
      dismissed = 0;
    }
    out.push({
      planId: r.id,
      examId: r.exam_id,
      examTitle: r.exam_title,
      examStart: r.exam_start,
      subjectId: r.subject_id,
      subjectName: r.subject_name,
      subjectColor: r.subject_color,
      targetMinutes: r.target_minutes,
      startDay: r.start_day,
      doneMinutes,
      plannedFromTodayMinutes,
      deficitMinutes,
      quantum,
      dismissedMinutes: Number.isFinite(dismissed) && dismissed > 0 ? dismissed : null,
    });
  }
  return out;
}

/** "Lascia così": ricorda il ritardo di adesso (la proposta torna solo se cresce; si azzera tornando in pari). */
export async function dismissLateness(planId: number, deficitMinutes: number): Promise<void> {
  await setMeta(dismissedKey(planId), String(Math.max(0, Math.round(deficitMinutes))));
}

/** Lo studio pianificato oggi per una materia ("Prima lo studio" di Tempo allo schermo). */
export interface PlannedStudyToday {
  subjectId: number;
  subjectName: string;
  subjectColor: string | null;
  /** Secondi di studio da fare (i minuti di calendario senza le pause del pomodoro). */
  studySeconds: number;
  /** Quanti blocchi di studio oggi. */
  blocks: number;
}

/**
 * Le sessioni di studio del Calendario che iniziano oggi, per materia: quelle del Pianificatore e quelle messe a mano,
 * non di tutto il giorno. Quelle che si ripetono non contano (vale la loro occorrenza solo se spostata a mano).
 */
export async function loadPlannedStudyToday(now: number): Promise<PlannedStudyToday[]> {
  const db = await getDatabase();
  const d = new Date(now);
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
  const rows = await db.select<
    { subject_id: number; ms: number | null; blocks: number; name: string; color: string | null; mode: string; work_minutes: number; short_break_minutes: number; long_break_minutes: number }[]
  >(
    `SELECT e.subject_id, SUM(e.end_at - e.start_at) AS ms, COUNT(*) AS blocks, s.name, s.color, s.mode, s.work_minutes,
            s.short_break_minutes, s.long_break_minutes
     FROM calendar_events e JOIN subjects s ON s.id = e.subject_id
     WHERE e.kind = 'study' AND e.all_day = 0 AND s.archived_at IS NULL AND e.repeat IS NULL AND e.start_at >= ? AND e.start_at < ? AND e.end_at > e.start_at
     GROUP BY e.subject_id
     ORDER BY MIN(e.start_at)`,
    [start, end]
  );
  return rows.map((r) => ({
    subjectId: r.subject_id,
    subjectName: r.name,
    subjectColor: r.color,
    studySeconds: calendarToStudySeconds(Number(r.ms ?? 0) / 60_000, {
      mode: r.mode === "stopwatch" ? "stopwatch" : "pomodoro",
      workMinutes: r.work_minutes,
      shortBreakMinutes: r.short_break_minutes,
      longBreakMinutes: r.long_break_minutes,
    }),
    blocks: Number(r.blocks) || 0,
  }));
}
