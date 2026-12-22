import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MdClose } from "react-icons/md";
import { CATEGORY_LABEL } from "../lib/categories";
import { LockIcon } from "../components/parts";
import { funCategories, parseUntil, type LockApp, type StudyLockSource } from "../lib/studyLock";
import type { ClassifyContext } from "../lib/summary";
import type { StudyLockPatch, StudyLockView } from "../useScreenTime";
import InfoTip from "../../../ui/InfoTip";

interface StudyLockDialogProps {
  lock: StudyLockView;
  classify: ClassifyContext;
  onSave: (patch: StudyLockPatch) => void;
  onClose: () => void;
}

const SOURCE_LABEL: Record<StudyLockSource, string> = { subjects: "Materie", planner: "Pianificatore" };
const SOURCE_HELP: Record<StudyLockSource, string> = {
  subjects: "L'obiettivo del giorno di ogni materia che studi oggi (lo imposti nello Studio).",
  planner: "I blocchi di studio di oggi nel Calendario, per materia (senza le pause).",
};

/** Elenco di app a chip con "+ App" (un menu delle app contate su questo computer). */
function AppChips({ label, apps, choices, tone, onChange }: { label: string; apps: LockApp[]; choices: LockApp[]; tone: "block" | "allow"; onChange: (apps: LockApp[]) => void }) {
  const left = choices.filter((c) => !apps.some((a) => a.key === c.key));
  return (
    <div className="psl-chips">
      {apps.map((a) => (
        <span key={a.key} className={`stp-chip is-${tone}`}>
          {a.name}
          <button type="button" aria-label={`Togli ${a.name} da "${label}"`} onClick={() => onChange(apps.filter((x) => x.key !== a.key))}>
            <MdClose aria-hidden="true" />
          </button>
        </span>
      ))}
      {left.length > 0 && (
        <select
          className="psl-add"
          aria-label={`Aggiungi un'app a "${label}"`}
          value=""
          onChange={(e) => {
            const app = left.find((c) => c.key === e.target.value);
            if (app) onChange([...apps, app]);
          }}
        >
          <option value="">+ App</option>
          {left.map((c) => (
            <option key={c.key} value={c.key}>
              {c.name}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

/**
 * Dialog di "Prima lo studio" (docs/mockup/widget/prima-lo-studio.html, parte 2): accesa o spenta, fonte degli
 * obiettivi, orario facoltativo, categorie di svago (da leggere: si cambiano in "Focus o svago") e le due liste di app.
 */
function StudyLockDialog({ lock, classify, onSave, onClose }: StudyLockDialogProps) {
  const cfg = lock.config;
  // aprendo il dialog la si vuole accesa (da "Attiva") o lo è già (da "Modifica")
  const [enabled, setEnabled] = useState(true);
  const [source, setSource] = useState<StudyLockSource>(cfg.source);
  const [withTime, setWithTime] = useState(parseUntil(cfg.until) !== null);
  const [until, setUntil] = useState(parseUntil(cfg.until) !== null ? cfg.until : "19:00");
  const [blockApps, setBlockApps] = useState<LockApp[]>(cfg.blockApps);
  const [allowApps, setAllowApps] = useState<LockApp[]>(cfg.allowApps);
  const ref = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("[role='switch']")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const choices = useMemo(
    () =>
      lock.knownApps
        .map((a) => ({ key: a.appKey, name: a.appLabel }))
        .filter((a) => a.key && !a.key.startsWith("__"))
        .sort((a, b) => a.name.localeCompare(b.name, "it", { sensitivity: "base" })),
    [lock.knownApps]
  );
  const fun = funCategories(classify.classes);
  const timeOk = !withTime || parseUntil(until) !== null;

  function save() {
    if (!timeOk) return;
    onSave({ enabled, source, until: withTime ? until : "", blockApps, allowApps });
  }

  return createPortal(
    <div
      className="std-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={ref} className="std psl-dialog" role="dialog" aria-modal="true" aria-labelledby="psl-title">
        <header className="std-head">
          <h2 id="psl-title">Prima lo studio</h2>
          <p>Blocco lo svago finché non studi quanto previsto oggi. Si azzera a mezzanotte.</p>
        </header>
        <div className="std-body">
          <button type="button" role="switch" aria-checked={enabled} className={`std-block${enabled ? " is-on" : ""}`} onClick={() => setEnabled((v) => !v)}>
            <span className="std-switch" aria-hidden="true" />
            <b>
              <LockIcon className="std-lock" />
              Attiva
            </b>
            <small>Solo su questo computer. Non c'è proroga: per sbloccare prima, spegnila.</small>
          </button>
          <div className="std-field">
            <span className="itip-label">
              Obiettivi da
              <InfoTip label="Obiettivi da">{SOURCE_HELP[source]}</InfoTip>
            </span>
            <div className="stp-tabs" role="group" aria-label="Da dove vengono gli obiettivi">
              {(Object.keys(SOURCE_LABEL) as StudyLockSource[]).map((s) => (
                <button key={s} type="button" aria-pressed={source === s} onClick={() => setSource(s)}>
                  {SOURCE_LABEL[s]}
                </button>
              ))}
            </div>
          </div>
          <div className="std-field">
            Oppure libero alle
            <div className="psl-time">
              <input
                type="time"
                value={until}
                disabled={!withTime}
                aria-label="Orario di sblocco"
                aria-invalid={!timeOk}
                aria-describedby={timeOk ? undefined : "psl-time-err"}
                onChange={(e) => setUntil(e.target.value)}
              />
              <label className="std-check">
                <input type="checkbox" checked={!withTime} onChange={(e) => setWithTime(!e.target.checked)} /> solo dopo lo studio
              </label>
            </div>
            {!timeOk && (
              <p id="psl-time-err" className="psl-help is-err" role="alert">
                Scrivi un orario, oppure scegli "solo dopo lo studio".
              </p>
            )}
          </div>
          <div className="std-field">
            <span className="itip-label">
              Blocca
              <InfoTip label="Blocca">
                Le categorie di svago della scheda "Focus o svago".
                {classify.classes.browser !== "fun" ? " Il browser non si blocca: aggiungilo sotto se vuoi." : ""} Un'app nuova si blocca entro
                mezzo minuto.
              </InfoTip>
            </span>
            <div className="psl-chips">
              {fun.length > 0 ? (
                fun.map((c) => (
                  <span key={c} className="stp-chip is-cat">
                    {CATEGORY_LABEL[c]}
                  </span>
                ))
              ) : (
                <span className="psl-help">Nessuna categoria è di svago.</span>
              )}
            </div>
          </div>
          <div className="std-field">
            Blocca anche
            <AppChips label="Blocca anche" apps={blockApps} choices={choices} tone="block" onChange={setBlockApps} />
          </div>
          <div className="std-field">
            <span className="itip-label">
              Non bloccare mai
              <InfoTip label="Non bloccare mai">Le app di svago che ti servono per studiare.</InfoTip>
            </span>
            <AppChips label="Non bloccare mai" apps={allowApps} choices={choices} tone="allow" onChange={setAllowApps} />
          </div>
        </div>
        <footer className="std-actions">
          <span className="std-spacer" />
          <button type="button" className="std-btn std-btn--ghost" onClick={onClose}>
            Annulla
          </button>
          <button type="button" className="std-btn std-btn--primary" aria-disabled={!timeOk} onClick={save}>
            Salva
          </button>
        </footer>
      </div>
    </div>,
    document.body
  );
}

export default StudyLockDialog;
