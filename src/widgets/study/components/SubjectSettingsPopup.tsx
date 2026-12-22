import { useEffect, useState } from "react";
import { MdClose } from "react-icons/md";
import NumberField from "../../../ui/NumberField";
import { DAILY_GOAL_MAX_MINUTES, type Subject, type SubjectSettingsPatch } from "../data/studyRepository";
import { SUBJECT_COLORS } from "../lib/colors";
import { formatGoal } from "../lib/format";
import { WEEKDAYS, daysLabel, daysPerWeek } from "../lib/schedule";
import type { AddSubjectResult } from "../timer/useTimer";
import ModeToggle from "./ModeToggle";
import "./subjectSettingsPopup.css";
import InfoTip from "../../../ui/InfoTip";

interface SubjectSettingsPopupProps {
  subject: Subject;
  /** Colore effettivo mostrato accanto al nome (può derivare dalla palette). */
  color: string;
  /** True per la materia in corso di studio: cambiarne la modalità a metà sessione non avrebbe senso. */
  locked: boolean;
  onChange: (patch: SubjectSettingsPatch) => void;
  onRename: (name: string) => Promise<AddSubjectResult>;
  onClose: () => void;
}

const DURATION_FIELDS = [
  { key: "workMinutes", label: "Lavoro (min)", max: 180 },
  { key: "shortBreakMinutes", label: "Pausa breve (min)", max: 60 },
  { key: "longBreakMinutes", label: "Pausa lunga (min)", max: 120 },
  { key: "cyclesBeforeLongBreak", label: "Cicli per pausa lunga", max: 12 },
] as const;

/** "Compare nel widget solo lun, mer. 1h 30m al giorno, 3h a settimana." */
function planNote(subject: Subject): string {
  const days =
    subject.studyDays === 0
      ? "Nessun giorno scelto: la materia compare ogni giorno."
      : `Compare nel widget solo ${daysLabel(subject.studyDays)}.`;
  if (subject.dailyGoalMinutes <= 0) return days;
  const perDay = subject.dailyGoalMinutes * 60;
  return `${days} ${formatGoal(perDay)} al giorno, ${formatGoal(perDay * daysPerWeek(subject.studyDays))} a settimana.`;
}

/** Mini finestra con le impostazioni di UNA materia: colore, piano settimanale, modalità e durate. */
const RENAME_ERRORS: Partial<Record<AddSubjectResult, string>> = {
  empty: "Il nome non può essere vuoto.",
  duplicate: "Esiste già una materia con questo nome.",
  archived: "Esiste già una materia archiviata con questo nome.",
  error: "Impossibile rinominare la materia.",
};

function SubjectSettingsPopup({ subject, color, locked, onChange, onRename, onClose }: SubjectSettingsPopupProps) {
  const [draft, setDraft] = useState(subject.name);
  const [renameError, setRenameError] = useState<string | null>(null);

  // Salva il nuovo nome (Invio o uscita dal campo). Se non va, il campo torna al nome attuale.
  async function commitName() {
    if (draft.trim() === subject.name) {
      setDraft(subject.name);
      setRenameError(null);
      return;
    }
    const result = await onRename(draft);
    if (result === "ok") {
      setRenameError(null);
    } else {
      setRenameError(RENAME_ERRORS[result] ?? null);
      if (result === "empty") setDraft(subject.name);
    }
  }

  // Esc chiude il pop-up.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="study-popup-overlay" onClick={onClose}>
      <div className="study-popup" role="dialog" aria-label={`Impostazioni ${subject.name}`} onClick={(e) => e.stopPropagation()}>
        <div className="study-popup-header">
          <span className="study-popup-dot" style={{ background: color }} />
          <h3>{subject.name}</h3>
          <button type="button" className="study-popup-close" onClick={onClose} aria-label="Chiudi">
            <MdClose />
          </button>
        </div>

        <div className="study-popup-body">
          <div className="study-setting-line">
            <label className="study-setting-label" htmlFor="study-subject-name">
              Nome
            </label>
            <input
              id="study-subject-name"
              className="study-name-input"
              type="text"
              value={draft}
              maxLength={60}
              onChange={(e) => {
                setDraft(e.target.value);
                setRenameError(null);
              }}
              onBlur={() => void commitName()}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
              }}
              aria-invalid={renameError !== null}
            />
          </div>
          {renameError && <p className="study-form-error" role="alert">{renameError}</p>}

          <div className="study-setting-line">
            <span className="study-setting-label">Colore</span>
            <div className="study-swatches">
              {SUBJECT_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`study-swatch${subject.color === c ? " is-selected" : ""}`}
                  style={{ background: c }}
                  onClick={() => onChange({ color: c })}
                  aria-label={`Colore ${c}`}
                />
              ))}
              <label className="study-swatch study-swatch--custom" title="Colore personalizzato">
                <input type="color" value={subject.color ?? color} onChange={(e) => onChange({ color: e.target.value })} />
              </label>
            </div>
          </div>

          {/* Giorni e obiettivo restano modificabili anche a materia in corso: `locked` riguarda solo la modalità. */}
          <div className="study-plan">
            <div className="study-setting-line">
              <span className="study-setting-label">Giorni</span>
              <div className="study-plan-days" role="group" aria-label="Giorni in cui studiarla">
                {WEEKDAYS.map((day, i) => {
                  const bit = 1 << i;
                  const on = (subject.studyDays & bit) !== 0;
                  return (
                    <button
                      key={day.name}
                      type="button"
                      className={`study-plan-day${on ? " is-on" : ""}`}
                      aria-pressed={on}
                      aria-label={day.name}
                      title={day.name}
                      onClick={() => onChange({ studyDays: subject.studyDays ^ bit })}
                    >
                      {day.initial}
                    </button>
                  );
                })}
              </div>
            </div>
            <label className="study-setting-line">
              <span className="study-setting-label">Obiettivo al giorno</span>
              <span className="study-plan-goal">
                <NumberField
                  value={subject.dailyGoalMinutes}
                  min={0}
                  max={DAILY_GOAL_MAX_MINUTES}
                  onCommit={(dailyGoalMinutes) => onChange({ dailyGoalMinutes })}
                />
                min
              </span>
            </label>
            <p className="study-setting-note">{planNote(subject)}</p>
          </div>

          <div className="study-setting-line">
            <span className="study-setting-label">
              <span className="itip-label">
                Modalità
                <InfoTip label="Modalità">
                  <p>Pomodoro: lavoro e pause a tempo, poi la pausa lunga dopo i cicli scelti.</p>
                  <p>Cronometro: conta da zero senza pause; lo fermi tu e la sessione si salva.</p>
                </InfoTip>
              </span>
            </span>
            <ModeToggle mode={subject.mode} disabled={locked} onChange={(mode) => onChange({ mode })} />
          </div>

          {subject.mode === "pomodoro" ? (
            <div className="study-setting-grid">
              {DURATION_FIELDS.map((field) => (
                <label key={field.key}>
                  <span>{field.label}</span>
                  <NumberField value={subject[field.key]} max={field.max} onCommit={(n) => onChange({ [field.key]: n })} />
                </label>
              ))}
            </div>
          ) : null}
          {locked && <p className="study-setting-note">Modalità bloccata finché questa materia è in corso.</p>}
        </div>
      </div>
    </div>
  );
}

export default SubjectSettingsPopup;
