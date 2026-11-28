import { useEffect, useState } from "react";
import { getGuardedSessionsBetween, type GuardedSession } from "../data/studyRepository";
import { summarizeFocus, type FocusSummary } from "../timer/focusGuard";
import { shortDuration } from "./labels";
import "./guard.css";

const DAY_NAMES = ["lun", "mar", "mer", "gio", "ven", "sab", "dom"];

/** "40 min", "1 h 10". */
function longDuration(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}`;
}

/** I sette giorni locali da `start` (inizio della settimana): mezzanotte per mezzanotte, anche col cambio dell'ora. */
function weekDays(start: number): { start: number; end: number }[] {
  const d = new Date(start);
  return Array.from({ length: 7 }, (_, i) => ({
    start: new Date(d.getFullYear(), d.getMonth(), d.getDate() + i).getTime(),
    end: new Date(d.getFullYear(), d.getMonth(), d.getDate() + i + 1).getTime(),
  }));
}

/** La vista (separata dai dati per le pagine di prova). */
export function FocusWeekView({ summary, when }: { summary: FocusSummary; when: string }) {
  const pomodori = summary.sessions === 1 ? "1 pomodoro" : `${summary.sessions} pomodori`;
  return (
    <section className="guard-box guard-week" aria-label="Concentrazione">
      <div className="guard-report-head">
        <h3 className="guard-title">Concentrazione</h3>
        <span className="guard-sec">{when}</span>
      </div>
      <div className="guard-big">
        <span className="guard-big-num guard-big-num--mid">{summary.percent}%</span>
        <span className="guard-sec">
          {summary.distractionSeconds > 0 ? `${longDuration(summary.distractionSeconds)} di distrazioni in ${pomodori}` : `nessuna distrazione in ${pomodori}`}
        </span>
      </div>
      <div className="guard-week-bars" role="img" aria-label="Concentrazione per giorno">
        {summary.perDay.map((p, i) => (
          <div key={i} className="guard-week-col" title={p === null ? `${DAY_NAMES[i]}: nessun pomodoro col Guardiano` : `${DAY_NAMES[i]}: ${p}%`}>
            <div className="guard-week-track">{p !== null && <div className="guard-week-fill" style={{ height: `${p}%` }} />}</div>
            <span className="guard-sec">{DAY_NAMES[i]}</span>
          </div>
        ))}
      </div>
      {summary.topApps.length > 0 && (
        <p className="guard-sec">
          Più spesso:{" "}
          {summary.topApps.map((a, i) => (
            <span key={a.key}>
              {i > 0 && " · "}
              <b className={i < 2 ? "guard-distr-text" : undefined}>{a.name}</b> {shortDuration(a.seconds)}
            </span>
          ))}
        </p>
      )}
    </section>
  );
}

/**
 * "Concentrazione" nel report dello Studio, sotto le ore della settimana: media, giorni e app più frequenti dei
 * pomodori guardati dal Guardiano (anche quelli arrivati dal PC sul telefono). Niente se non ce n'è nessuno.
 */
function FocusWeek({ start, end, when, version }: { start: number; end: number; when: string; version: unknown }) {
  const [sessions, setSessions] = useState<GuardedSession[]>([]);
  useEffect(() => {
    let cancelled = false;
    getGuardedSessionsBetween(start, end)
      .then((rows) => !cancelled && setSessions(rows))
      .catch((error) => console.error("Studio: concentrazione non letta", error));
    return () => {
      cancelled = true;
    };
  }, [start, end, version]);
  const summary = summarizeFocus(sessions, weekDays(start));
  return summary ? <FocusWeekView summary={summary} when={when} /> : null;
}

export default FocusWeek;
