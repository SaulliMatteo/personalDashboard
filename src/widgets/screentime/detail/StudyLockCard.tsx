import type { ReactNode } from "react";
import { MdLockOpen, MdOutlineBedtime } from "react-icons/md";
import { LockIcon } from "../components/parts";
import { StudyGoals } from "../components/StudyGoals";
import { formatClock, formatDuration } from "../lib/format";
import type { StudyLockView } from "../useScreenTime";

interface StudyLockCardProps {
  lock: StudyLockView;
  /** Il conteggio è acceso: senza, la regola non blocca. */
  counting: boolean;
  onEdit: () => void;
}

/**
 * Scheda "Prima lo studio" nella pagina di Tempo allo schermo (docs/mockup/widget/prima-lo-studio.html, parte 1): stato
 * in una riga, avanzamento per materia, orario e cosa blocca. Solo oggi e solo su Windows.
 */
function StudyLockCard({ lock, counting, onEdit }: StudyLockCardProps) {
  const { config, goals, status } = lock;
  const planner = config.source === "planner";

  let state: ReactNode = null;
  if (status.kind === "off") {
    // la scheda dice solo cosa fa
  } else if (!counting) {
    state = (
      <div className="psl-state is-idle">
        <LockIcon className="psl-ico" />
        <span>
          <b>Non blocca</b>
          <small>Il conteggio del tempo è spento: accendilo nelle impostazioni del widget.</small>
        </span>
      </div>
    );
  } else if (status.kind === "blocked") {
    state = (
      <div className="psl-state">
        <LockIcon className="psl-ico" />
        <span>
          <b>Svago bloccato</b>
          <small>
            Mancano {formatDuration(status.leftSeconds)} di studio{config.until ? `, oppure è libero alle ${config.until}` : ""}.
          </small>
        </span>
      </div>
    );
  } else if (status.kind === "done") {
    state = (
      <div className="psl-state is-free">
        <MdLockOpen className="psl-ico" aria-hidden="true" />
        <span>
          <b>Svago libero</b>
          <small>Hai fatto tutto alle {formatClock(status.at)}. Si riblocca domani.</small>
        </span>
      </div>
    );
  } else if (status.kind === "time") {
    state = (
      <div className="psl-state is-free">
        <MdLockOpen className="psl-ico" aria-hidden="true" />
        <span>
          <b>Svago libero dalle {config.until}</b>
          <small>Mancavano {formatDuration(status.leftSeconds)}: li ritrovi nello Studio.</small>
        </span>
      </div>
    );
  } else {
    state = (
      <div className="psl-state is-idle">
        <MdOutlineBedtime className="psl-ico" aria-hidden="true" />
        <span>
          <b>Niente da studiare oggi</b>
          <small>{planner ? "Nessun blocco di studio nel Calendario oggi" : "Nessuna materia ha un obiettivo oggi"}: svago libero.</small>
        </span>
      </div>
    );
  }

  return (
    <section className="stp-card psl-card">
      <div className="stp-card-head">
        <h2>Prima lo studio</h2>
        <button type="button" className="stp-btn stp-btn--small" onClick={onEdit}>
          {status.kind === "off" ? "Attiva" : "Modifica"}
        </button>
      </div>
      {status.kind === "off" ? (
        <p className="stp-fine">
          Blocca le app di svago finché non studi quanto previsto oggi (obiettivi delle materie o sessioni del Calendario), oppure fino a un orario.
        </p>
      ) : (
        <>
          {state}
          {goals.length > 0 && status.kind !== "idle" && <StudyGoals goals={goals} full={status.kind === "done"} />}
          {status.kind === "blocked" && config.until && (
            <div className="psl-or">
              <span>oppure libero alle</span>
              <b>{config.until}</b>
            </div>
          )}
          <div className="psl-what">
            Blocca: <span className="stp-chip">app di svago</span>
            {config.blockApps.length > 0 && <span className="stp-chip is-block">+ {config.blockApps.map((a) => a.name).join(", ")}</span>}
            {config.allowApps.length > 0 && <span className="stp-chip is-allow">− {config.allowApps.map((a) => a.name).join(", ")}</span>}
          </div>
        </>
      )}
    </section>
  );
}

export default StudyLockCard;
