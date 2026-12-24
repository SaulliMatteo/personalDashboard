import type { CSSProperties, MouseEvent } from "react";
import type { SizeKey } from "../../../core/widgets/sizes";
import ProgressBar from "../../../ui/ProgressBar";
import Lantern from "../components/dial/Lantern";
import { MAX_BUGS, lanternLevel } from "../components/dial/lanternLevel";
import { MODE_LABEL, formatHoursMinutes } from "../lib/format";
import OthersToggle from "./OthersToggle";
import StudyCell from "./StudyCell";
import StudyControls from "./StudyControls";
import StudyWide from "./StudyWide";
import { useStudyCard, type StudyCardData } from "./useStudyCard";
import "./StudyCardIpogeo.css";

/** Tema Ipogeo: il timer è una lanterna, le materie sono radici, gli ultimi 7 giorni sono cupole. */
function StudyCardIpogeo({ size }: { size: SizeKey }) {
  const data = useStudyCard({ withWeek: size === "XL" });
  const level = lanternLevel(data);

  if (size === "S") {
    return (
      <article className="widget si si--S">
        <StudyCell data={data} className="si-cell">
          <Lantern level={level} />
          <span className="si-cell-time">{data.clockText}</span>
        </StudyCell>
      </article>
    );
  }

  // 2×1, solo sul telefono
  if (size === "W") {
    return (
      <article className="widget si si--W">
        <Lantern level={level} />
        <StudyWide data={data} prefix="si" line={<ProgressBar value={data.progress} />} />
      </article>
    );
  }

  const cycles = data.cycles;
  const timer = (
    <div className="si-timer">
      <div className="si-lantern">
        <Lantern level={level} cycles={cycles?.done} running={data.isRunning}>
          <span className="si-time" style={{ "--chars": data.clockText.length } as CSSProperties}>{data.clockText}</span>
          <span className="si-phase">{data.phaseLabel}</span>
          {data.currentSubject && <span className="si-subject">{data.currentSubject.name}</span>}
          {/* le lucciole sono al massimo quattro: oltre, il conto è scritto (nella 3×3 lo dice già l'intestazione) */}
          {cycles && cycles.total > MAX_BUGS && size !== "XL" && (
            <span className="si-count">
              {cycles.done} di {cycles.total} cicli
            </span>
          )}
        </Lantern>
      </div>
      <StudyControls data={data} className="si-controls" iconSize={[17, 14]} />
    </div>
  );

  if (size === "M") return <article className="widget si si--M">{timer}</article>;

  const body = (
    <div className="si-body">
      {timer}
      <Subjects data={data} max={5} withTotal={size === "L"} withNextPhase={size === "XL"} />
    </div>
  );

  if (size === "L") return <article className="widget si si--L">{body}</article>;

  return (
    <article className="widget si si--XL">
      <header className="si-head">
        <h2>Studio</h2>
        {data.currentSubject && <span className="si-mode">{MODE_LABEL[data.currentSubject.mode]}</span>}
        {cycles && <span className="si-cycles">{cycles.label}</span>}
      </header>
      {body}
      <section className="si-week">
        <div className="si-week-head">
          <span>Ultimi 7 giorni</span>
          <span className="si-week-total">{formatHoursMinutes(data.weekSeconds)}</span>
        </div>
        <div className="si-week-bars">
          {data.week.map((day, i) => (
            <span key={i} className={`si-week-day${day.isToday ? " is-today" : ""}`}>
              <span className="si-week-area">
                <span className="si-week-bar" style={{ height: `${day.share * 100}%` }} />
              </span>
              <span>{day.initial}</span>
            </span>
          ))}
        </div>
      </section>
    </article>
  );
}

function Subjects({ data, max, withTotal, withNextPhase }: { data: StudyCardData; max: number; withTotal: boolean; withNextPhase: boolean }) {
  const rows = data.fitRows(max);
  return (
    <div className="si-subjects">
      <div className="si-subjects-head">
        <span>Materie di {data.todayName}</span>
        {withTotal && (
          <span className="si-subjects-total">
            {data.todayText}
            {data.goalText && <span className="si-muted"> / {data.goalText}</span>}
          </span>
        )}
      </div>
      {rows.length === 0 && <p className="si-empty">{data.emptyText}</p>}
      {rows.map((row) => (
        <button
          key={row.subject.id}
          type="button"
          className={`si-row${row.isActive ? " is-active" : ""}`}
          style={{ "--subject-color": row.color } as CSSProperties}
          disabled={row.isActive && data.isWork}
          title={row.isActive && data.isWork ? "Materia in corso" : `Studia ${row.subject.name}`}
          onClick={(e: MouseEvent) => {
            e.stopPropagation();
            void data.switchSubject(row.subject.id);
          }}
        >
          <span className="si-row-line">
            <span className="si-row-dot" aria-hidden="true" />
            <span className="si-row-name">{row.subject.name}</span>
            <span className="si-row-time">
              {formatHoursMinutes(row.seconds)}
              {row.goalSeconds > 0 && <span className="si-muted"> / {formatHoursMinutes(row.goalSeconds)}</span>}
            </span>
          </span>
          <ProgressBar value={row.share} />
        </button>
      ))}
      <OthersToggle data={data} className="si-others" label={`Altre materie (${data.otherRows.length})`} />
      {withNextPhase && data.nextPhaseText && <span className="si-next">{data.nextPhaseText}</span>}
    </div>
  );
}

export default StudyCardIpogeo;
