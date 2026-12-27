import { formatClock } from "../lib/format";
import { useTimer } from "../timer/useTimer";
import type { FocusReport } from "../timer/useTimer";
import FocusTimeline from "./FocusTimeline";
import GuardFace from "./GuardFace";
import { reportMessage } from "./labels";
import "./guard.css";

/** La vista del resoconto (separata dai dati per le pagine di prova). */
export function FocusReportView({ report, breakLabel, breakLeft, onClose }: { report: FocusReport; breakLabel: string; breakLeft: string; onClose: () => void }) {
  const clean = report.data.spans.length === 0;
  return (
    <section className="guard-box guard-report" aria-label="Resoconto del pomodoro">
      <div className="guard-report-head">
        <h2 className="guard-title">
          Pomodoro {report.cycle} di {report.cycles}
          {report.subjectName ? ` · ${report.subjectName}` : ""}
        </h2>
        <span className="guard-sec guard-nowrap">{Math.round(report.durationSeconds / 60)} min</span>
      </div>
      <div className="guard-big">
        <span className="guard-big-num">{report.percent}%</span>
        <span className="guard-sec">di concentrazione</span>
      </div>
      <FocusTimeline spans={report.data.spans} durationSeconds={report.durationSeconds} startedAt={report.startedAt} endedAt={report.endedAt} />
      <div className="guard-report-pixy">
        <GuardFace pose={clean ? "react_relief" : "guard_glare"} className="guard-face--report" />
        <p>{reportMessage(report.data)}</p>
      </div>
      <div className="guard-report-foot">
        <span className="guard-sec">
          {breakLabel} · {breakLeft}
        </span>
        <button type="button" className="guard-btn is-small" onClick={onClose}>
          Chiudi
        </button>
      </div>
    </section>
  );
}

/** Il resoconto dell'ultimo pomodoro guardato dal Guardiano, durante la sua pausa (mockup guardiano-extra.html). */
function FocusReportCard() {
  const { focusReport, phase, displaySeconds, dismissFocusReport } = useTimer();
  if (!focusReport || (phase !== "short_break" && phase !== "long_break")) return null;
  return (
    <FocusReportView
      report={focusReport}
      breakLabel={phase === "long_break" ? "Pausa lunga" : "Pausa breve"}
      breakLeft={formatClock(displaySeconds).replace(/^0(?=\d:)/, "")}
      onClose={dismissFocusReport}
    />
  );
}

export default FocusReportCard;
