import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MdClose, MdExpandMore } from "react-icons/md";
import { reportActionError } from "../../../core/activity/activityBus";
import { useBackHandler } from "../../../core/nav/backHandlers";
import { useSettings } from "../../../core/settings/useSettings";
import { getGuardedSessionsBetween } from "../data/studyRepository";
import { parseAllowedApps, parseDistractionCategories, seenApps, serializeAllowedApps, type AllowedApp, type SeenApp } from "../timer/focusGuard";
import { useTimer } from "../timer/useTimer";
import { categoryText } from "./labels";
import { useAllowedRows, type AllowedRow, type Scope } from "./useAllowedRows";
import "./guard.css";

/** Da quanto indietro si cercano le app viste nei pomodori. */
const SEEN_DAYS = 30;

/**
 * "App consentite durante lo studio" (mockup guardiano-extra.html): le consentite con la loro materia (o tutte) e le
 * app viste nei pomodori degli ultimi 30 giorni, con "Consenti". Solo il nome del programma, mai il titolo.
 */
function AllowedAppsDialog({ onClose }: { onClose: () => void }) {
  const { settings, updateSetting } = useSettings();
  const { subjects, updateSubject } = useTimer();
  const rows = useAllowedRows();
  const [seen, setSeen] = useState<SeenApp[]>([]);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  useBackHandler(true, onClose);

  useEffect(() => {
    closeRef.current?.focus();
    const now = Date.now();
    let cancelled = false;
    getGuardedSessionsBetween(now - SEEN_DAYS * 86_400_000, now + 60_000)
      .then((sessions) => !cancelled && setSeen(seenApps(sessions)))
      .catch((error) => console.error("Studio: app viste non lette", error));
    return () => {
      cancelled = true;
    };
  }, []);

  const distractions = parseDistractionCategories(settings.studyDistractions);
  const allowedKeys = new Set(rows.map((r) => r.app.key));

  async function write(scope: Scope, change: (list: AllowedApp[]) => AllowedApp[]) {
    if (scope === "all") {
      updateSetting("studyAllowedApps", serializeAllowedApps(change(parseAllowedApps(settings.studyAllowedApps))));
      return;
    }
    const subject = subjects.find((s) => s.id === scope);
    if (subject) await updateSubject(subject.id, { allowedApps: serializeAllowedApps(change(parseAllowedApps(subject.allowedApps))) });
  }
  const remove = (row: AllowedRow) => write(row.scope, (list) => list.filter((a) => a.key !== row.app.key));
  const add = (scope: Scope, app: AllowedApp) => write(scope, (list) => (list.some((a) => a.key === app.key) ? list : [...list, app]));
  async function move(row: AllowedRow, scope: Scope) {
    if (scope === row.scope) return;
    await remove(row);
    await add(scope, row.app);
  }
  const run = (p: Promise<void>) => p.catch((error) => reportActionError("Studio: app consentite non salvate", error));

  return createPortal(
    <div className="guard-scrim" onClick={onClose}>
      <div
        className="guard-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="guard-dialog-title"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            onClose();
          }
        }}
      >
        <div className="guard-dialog-head">
          <h2 id="guard-dialog-title" className="guard-title guard-title--dialog">
            App consentite durante lo studio
          </h2>
          <button ref={closeRef} type="button" className="guard-x" aria-label="Chiudi" onClick={onClose}>
            <MdClose />
          </button>
        </div>

        {rows.length === 0 ? (
          <p className="guard-sec">Nessuna app consentita: qui sotto quelle viste nei tuoi pomodori.</p>
        ) : (
          <div className="guard-rows">
            {rows.map((row) => (
              <div key={`${row.scope}:${row.app.key}`} className="guard-row">
                <span className="guard-row-name">{row.app.name}</span>
                <span className="guard-row-side">
                  <span className="guard-select">
                    <select
                      aria-label={`Dove è consentita ${row.app.name}`}
                      value={String(row.scope)}
                      onChange={(e) => void run(move(row, e.target.value === "all" ? "all" : Number(e.target.value)))}
                    >
                      <option value="all">Tutte le materie</option>
                      {subjects.map((s) => (
                        <option key={s.id} value={s.id}>
                          Solo {s.name}
                        </option>
                      ))}
                    </select>
                    <MdExpandMore aria-hidden="true" />
                  </span>
                  <button type="button" className="guard-x" aria-label={`Togli ${row.app.name}`} onClick={() => void run(remove(row))}>
                    <MdClose />
                  </button>
                </span>
              </div>
            ))}
          </div>
        )}

        <h3 className="guard-subtitle">Viste nei tuoi pomodori</h3>
        {seen.filter((a) => !allowedKeys.has(a.key)).length === 0 ? (
          <p className="guard-sec">Ancora nessuna: compaiono qui le app che apri mentre studi col Guardiano acceso.</p>
        ) : (
          <div className="guard-rows">
            {seen
              .filter((a) => !allowedKeys.has(a.key))
              .map((app) => {
                const distracts = distractions.has(app.category);
                return (
                  <div key={app.key} className="guard-row">
                    <span className="guard-row-name">{app.name}</span>
                    <span className="guard-row-side guard-sec">
                      <span>
                        {categoryText(app.category)} · <b className={distracts ? "guard-distr-text" : undefined}>{distracts ? "distrazione" : "non distrae"}</b>
                      </span>
                      <button type="button" className="guard-btn is-small" onClick={() => void run(add("all", { key: app.key, name: app.name }))}>
                        Consenti
                      </button>
                    </span>
                  </div>
                );
              })}
          </div>
        )}

        <p className="guard-sec">
          Solo il nome del programma, mai il titolo della finestra. Per cambiare la categoria di un'app (es. GeoGebra che sembra un gioco) usa la pagina di Pixy.
        </p>
      </div>
    </div>,
    document.body
  );
}

export default AllowedAppsDialog;
