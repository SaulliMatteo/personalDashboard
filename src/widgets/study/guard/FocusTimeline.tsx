import type { DistractionSpan } from "../timer/focusGuard";
import { shortDuration, topDistraction } from "./labels";

const pad = (n: number) => String(n).padStart(2, "0");
const clock = (ms: number) => {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/**
 * La linea del tempo di un pomodoro: tratti di studio e di distrazione in proporzione, con l'ora di inizio e di fine e
 * l'app che ti ha distratto di più.
 */
function FocusTimeline({ spans, durationSeconds, startedAt, endedAt }: { spans: readonly DistractionSpan[]; durationSeconds: number; startedAt: number; endedAt: number }) {
  const total = Math.max(1, durationSeconds);
  const pieces: { kind: "focus" | "distr"; size: number }[] = [];
  let at = 0;
  for (const s of [...spans].sort((a, b) => a.start - b.start)) {
    const start = Math.max(at, s.start);
    if (s.end <= start) continue;
    if (start > at) pieces.push({ kind: "focus", size: start - at });
    pieces.push({ kind: "distr", size: s.end - start });
    at = s.end;
  }
  if (at < total) pieces.push({ kind: "focus", size: total - at });
  const top = topDistraction(spans);
  return (
    <div className="guard-timeline">
      <div className="guard-timeline-line" aria-hidden="true">
        {pieces.map((p, i) => (
          <span key={i} className={`guard-timeline-piece is-${p.kind}`} style={{ flexGrow: p.size }} />
        ))}
      </div>
      <div className="guard-timeline-axis">
        <span>{clock(startedAt)}</span>
        {top && (
          <span className="guard-distr-text">
            {top.name}, {shortDuration(top.seconds)}
          </span>
        )}
        <span>{clock(endedAt)}</span>
      </div>
    </div>
  );
}

export default FocusTimeline;
