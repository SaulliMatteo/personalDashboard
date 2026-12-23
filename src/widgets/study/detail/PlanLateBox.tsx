import { useEffect, useState } from "react";
import "./PlanLateBox.css";
import { reportActionError } from "../../../core/activity/activityBus";
import { requestWidgetIntent } from "../../../core/nav/intents";
import { useNav } from "../../../core/nav/useNav";
import { dismissLateness, loadPlanLateness, type PlanLateness } from "../../../core/calendar/planReadRepository";
import { hoursText, loweredTarget, shouldPropose } from "../../../core/calendar/planStatus";
import { onSyncApplied } from "../../../core/sync/syncEvents";

/*
 * "Sei indietro di X su <esame>": i piani di preparazione del Calendario (Pianificatore a ritroso) in ritardo di
 * almeno 30 minuti. "Ridistribuisci" e "Abbassa" aprono la pagina del piano nel Calendario (lì si vede cosa cambia),
 * "Lascia così" vale subito su questo dispositivo. Legge solo da core/calendar: lo Studio non importa il Calendario.
 * Si ricalcola all'apertura, al cambio di giorno e dopo un sync.
 */

const dayOf = (t: number) => new Date(t).toDateString();

function PlanLateBox() {
  const { openWidgetDetail } = useNav();
  const [late, setLate] = useState<PlanLateness[]>([]);
  const [version, setVersion] = useState(0);
  const [day, setDay] = useState(() => dayOf(Date.now()));

  useEffect(() => {
    const timer = window.setInterval(() => setDay(dayOf(Date.now())), 60_000);
    const off = onSyncApplied((a) => {
      if (a.kinds.has("study_plan") || a.kinds.has("calendar_event") || a.kinds.has("session")) setVersion((v) => v + 1);
    });
    return () => {
      window.clearInterval(timer);
      off();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadPlanLateness(Date.now())
      .then((all) => !cancelled && setLate(all.filter((p) => shouldPropose(p.deficitMinutes, p.dismissedMinutes))))
      .catch((error) => console.error("Studio: piani non letti", error));
    return () => {
      cancelled = true;
    };
  }, [version, day]);

  if (late.length === 0) return null;

  const openPlan = (examId: number) => {
    requestWidgetIntent("calendar", { type: "openPlan", examId });
    openWidgetDetail("calendar");
  };
  const dismiss = (p: PlanLateness) =>
    dismissLateness(p.planId, p.deficitMinutes)
      .then(() => setVersion((v) => v + 1))
      .catch((error) => reportActionError("Studio: scelta non salvata", error));

  return <PlanLateRows late={late} onOpen={openPlan} onDismiss={dismiss} />;
}

/** Le righe del riquadro (solo vista: separata dai dati per le pagine di prova). */
export function PlanLateRows({ late, onOpen, onDismiss }: { late: readonly PlanLateness[]; onOpen: (examId: number) => void; onDismiss: (p: PlanLateness) => void }) {
  return (
    <div className="study-plan-late" role="status">
      {late.slice(0, 2).map((p) => (
        <div key={p.planId} className="study-plan-late-row">
          <span className="study-plan-late-text">
            <b>
              Sei indietro di {hoursText(p.deficitMinutes)} su {p.examTitle || "l'esame"}
            </b>
            <span> · {p.subjectName}, piano di preparazione</span>
          </span>
          <span className="study-plan-late-actions">
            <button type="button" className="study-plan-late-btn is-primary" onClick={() => onOpen(p.examId)}>
              Ridistribuisci {hoursText(p.deficitMinutes)}
            </button>
            <button type="button" className="study-plan-late-btn" onClick={() => onOpen(p.examId)}>
              Abbassa a {hoursText(loweredTarget(p.targetMinutes, p.deficitMinutes))}
            </button>
            <button
              type="button"
              className="study-plan-late-btn"
              onClick={() => onDismiss(p)}
            >
              Lascia così
            </button>
          </span>
        </div>
      ))}
    </div>
  );
}

export default PlanLateBox;
