import { useEffect, useState } from "react";
import { loadPlanLateness, type PlanLateness } from "../../../core/calendar/planReadRepository";
import { getStudySpansBetween, getSubjectPlanInfo, type SubjectPlanInfo, type StudySpan } from "../../../core/study/studyReadRepository";
import { onSyncApplied } from "../../../core/sync/syncEvents";
import { studyToCalendarMinutes } from "../../../core/calendar/planStatus";
import { getEvent, listEventsInRange, listPastSubjectEvents } from "../data/calendarRepository";
import { onCalendarChanged } from "../data/calendarChanges";
import { PlanRepository, type StudyPlan } from "../data/planRepository";
import { addDays, parseDayKey, startOfDay } from "../lib/dates";
import { loggedBefore, pickReferenceExam, REFERENCE_DAYS, type PlanSession } from "../lib/planner";
import type { CalendarEvent } from "../lib/types";

/*
 * Tutto quello che serve alla pagina del piano di un esame: l'esame, la materia (pomodoro e giorni), il piano se c'è
 * con le sue sessioni, gli elementi del Calendario fino all'esame, lo studio fatto, il ritardo e il riferimento dallo
 * storico. Si ricarica quando cambia il Calendario, quando arriva un sync e ogni minuto (cambio di giorno).
 */

export interface PlanReference {
  subjectName: string;
  /** Minuti di calendario registrati nelle 3 settimane prima di quell'esame. */
  minutes: number;
}

export interface PlanData {
  exam: CalendarEvent;
  subject: SubjectPlanInfo;
  plan: StudyPlan | null;
  sessions: PlanSession[];
  /** Elementi del Calendario da domani all'esame (serie comprese), per gli orari occupati. */
  events: CalendarEvent[];
  /** Studio della materia da quando parte il piano (o da domani) a ora. */
  spans: StudySpan[];
  lateness: PlanLateness | null;
  reference: PlanReference | null;
}

export type PlanLoad = { state: "loading" } | { state: "missing" } | { state: "noSubject"; exam: CalendarEvent; planId: number | null } | ({ state: "ready" } & PlanData);

async function loadReference(exam: CalendarEvent, subjectId: number, now: number): Promise<PlanReference | null> {
  const candidates = (await listPastSubjectEvents(now)).map((e) => ({
    id: e.id,
    subjectId: e.subjectId as number,
    start: e.startAt,
    end: e.endAt,
    repeats: e.repeat !== null || e.seriesId !== null,
  }));
  const ref = pickReferenceExam(candidates, subjectId, now, exam.id);
  if (!ref) return null;
  const [info] = await getSubjectPlanInfo([ref.subjectId]);
  if (!info) return null;
  const spans = await getStudySpansBetween(addDays(ref.start, -REFERENCE_DAYS).getTime(), ref.start);
  const seconds = loggedBefore(spans, ref.subjectId, ref.start);
  if (seconds < 60) return null;
  return { subjectName: info.name, minutes: studyToCalendarMinutes(seconds, info) };
}

async function load(examId: number, now: number): Promise<PlanLoad> {
  const exam = await getEvent(examId);
  if (!exam) return { state: "missing" };
  const repo = await PlanRepository.open();
  const plan = await repo.planForExam(examId);
  // senza materia (tolta o cancellata) il piano non si calcola, ma si può ancora eliminare
  if (exam.subjectId === null) return { state: "noSubject", exam, planId: plan?.id ?? null };
  const [subject] = await getSubjectPlanInfo([exam.subjectId]);
  if (!subject) return { state: "noSubject", exam, planId: plan?.id ?? null };
  const sessions = plan ? await repo.sessions(plan.id) : [];
  const tomorrow = addDays(startOfDay(now), 1).getTime();
  const examEnd = addDays(startOfDay(exam.startAt), 1).getTime();
  const events = tomorrow < examEnd ? await listEventsInRange(tomorrow, examEnd) : [];
  const from = plan ? (parseDayKey(plan.startDay)?.getTime() ?? tomorrow) : tomorrow;
  const spans = from < now ? await getStudySpansBetween(from, now) : [];
  const lateness = plan ? ((await loadPlanLateness(now, examId))[0] ?? null) : null;
  const reference = await loadReference(exam, exam.subjectId, now);
  return { state: "ready", exam, subject, plan, sessions, events, spans, lateness, reference };
}

/** I dati della pagina e "adesso" (si aggiorna ogni minuto). */
export function usePlanData(examId: number): { data: PlanLoad; now: number; reload: () => void } {
  const [data, setData] = useState<PlanLoad>({ state: "loading" });
  const [version, setVersion] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const bump = () => setVersion((v) => v + 1);
    const offCalendar = onCalendarChanged(bump);
    const offSync = onSyncApplied((a) => {
      if (a.kinds.has("calendar_event") || a.kinds.has("study_plan") || a.kinds.has("session") || a.kinds.has("subject")) bump();
    });
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => {
      offCalendar();
      offSync();
      window.clearInterval(timer);
    };
  }, []);

  // il giorno conta, non il minuto: si ricarica solo quando cambia
  const day = startOfDay(now).getTime();
  useEffect(() => {
    let cancelled = false;
    load(examId, Date.now())
      .then((d) => !cancelled && setData(d))
      .catch((error) => console.error("Calendario: piano non letto", error));
    return () => {
      cancelled = true;
    };
  }, [examId, version, day]);

  return { data, now, reload: () => setVersion((v) => v + 1) };
}
