import { useEffect, useState, type CSSProperties } from "react";
import { getStudySpansBetween, type SubjectRef } from "../../../core/study/studyReadRepository";
import { listLinkedSessions } from "../data/calendarRepository";
import { PlanRepository } from "../data/planRepository";
import { onCalendarChanged } from "../data/calendarChanges";
import { clock, durationText } from "../lib/dates";
import { WEEKDAYS_SHORT } from "../lib/format";
import { STUDY_MARGIN_MS, matchStudy } from "../lib/studyProgress";
import type { CalendarEvent } from "../lib/types";
import KindMark from "../components/KindMark";

/*
 * "Sessioni di studio collegate" (mockup): le sessioni pianificate per questo evento (parent_id), con lo studio fatto
 * in ciascuna e il totale; "+ Pianifica una sessione" ne crea una nuova collegata. "Pianifica la preparazione" apre
 * il Pianificatore a ritroso (plan/PlanPage): le sessioni del piano non si elencano una per una, si contano.
 */

interface LinkedSessionsProps {
  eventId: number;
  /** La materia dell'evento: senza, il piano non si può fare. */
  subjectId: number | null;
  /** L'inizio dell'evento: a esame passato il pulsante del piano non c'è. */
  startAt: number;
  subjects: ReadonlyMap<number, SubjectRef>;
  now: number;
  onOpen: (session: CalendarEvent) => void;
  onPlan: (anchor: HTMLElement) => void;
  onOpenPlan: () => void;
}

function LinkedSessions({ eventId, subjectId, startAt, subjects, now, onOpen, onPlan, onOpenPlan }: LinkedSessionsProps) {
  const [rows, setRows] = useState<{ session: CalendarEvent; done: number }[]>([]);
  const [planned, setPlanned] = useState<{ hasPlan: boolean; count: number }>({ hasPlan: false, count: 0 });
  const [version, setVersion] = useState(0);

  useEffect(() => onCalendarChanged(() => setVersion((v) => v + 1)), []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const linked = (await listLinkedSessions(eventId)).filter((s) => s.kind === "study" && s.subjectId !== null);
      const plan = await (await PlanRepository.open()).planForExam(eventId);
      if (!cancelled) setPlanned({ hasPlan: plan !== null, count: linked.filter((s) => s.planId !== null).length });
      const sessions = linked.filter((s) => s.planId === null);
      if (sessions.length === 0) {
        if (!cancelled) setRows([]);
        return;
      }
      const from = Math.min(...sessions.map((s) => s.startAt)) - STUDY_MARGIN_MS;
      const to = Math.max(...sessions.map((s) => s.endAt)) + STUDY_MARGIN_MS;
      const spans = await getStudySpansBetween(from, to);
      const done = matchStudy(
        sessions.map((s) => ({ key: String(s.id), subjectId: s.subjectId as number, start: s.startAt, end: s.endAt })),
        spans
      );
      if (!cancelled) setRows(sessions.map((session) => ({ session, done: done.get(String(session.id)) ?? 0 })));
    })().catch((error) => console.error("Calendario: sessioni collegate non lette", error));
    return () => {
      cancelled = true;
    };
  }, [eventId, version]);

  const total = rows.reduce((sum, r) => sum + r.done, 0);
  return (
    <div className="cal-linked">
      <div className="cal-linked-head">
        <h2 className="cal-panel-h2">Sessioni di studio collegate</h2>
        {total > 0 && <span className="cal-linked-total">{durationText(total)} fatte</span>}
      </div>
      {rows.map(({ session, done }) => {
        const subject = session.subjectId === null ? undefined : subjects.get(session.subjectId);
        const planned = (session.endAt - session.startAt) / 1000;
        const d = new Date(session.startAt);
        return (
          <button
            key={session.id}
            type="button"
            className="cal-linked-row"
            style={subject ? ({ "--item": subject.color } as CSSProperties) : undefined}
            onClick={() => onOpen(session)}
          >
            <span>
              <KindMark kind="study" filled={done >= 60} />
              {WEEKDAYS_SHORT[(d.getDay() + 6) % 7]} {d.getDate()} · {clock(session.startAt)}
              {subject ? ` · ${subject.name}` : ""}
            </span>
            <span className="cal-linked-sub">
              {done > 0 ? `${durationText(done)} su ${durationText(planned)}` : session.endAt < now ? "Non fatta" : `In programma · ${durationText(planned)}`}
            </span>
          </button>
        );
      })}
      {planned.count > 0 && (
        <button type="button" className="cal-linked-row" onClick={onOpenPlan}>
          <span>
            <KindMark kind="study" filled={false} />
            {planned.count === 1 ? "1 blocco" : `${planned.count} blocchi`} del piano di preparazione
          </span>
          <span className="cal-linked-sub">Apri il piano per vederli giorno per giorno</span>
        </button>
      )}
      <div className="cal-linked-actions">
        <button type="button" className="cal-btn-ghost cal-linked-plan" onClick={(e) => onPlan(e.currentTarget)}>
          + Pianifica una sessione
        </button>
        {(planned.hasPlan || startAt > now) && (
          <button type="button" className="cal-btn-ghost cal-linked-plan" disabled={subjectId === null && !planned.hasPlan} onClick={onOpenPlan}>
            {planned.hasPlan ? "Apri il piano" : "Pianifica la preparazione"}
          </button>
        )}
      </div>
      {subjectId === null && !planned.hasPlan && startAt > now && <p className="cal-linked-hint">Scegli una materia qui sopra per pianificare.</p>}
    </div>
  );
}

export default LinkedSessions;
