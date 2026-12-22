import { useEffect, useRef, useState } from "react";
import { MdChevronRight, MdClose, MdExpandMore } from "react-icons/md";
import { useSettings } from "../../../core/settings/useSettings";
import { useCompact } from "../../../core/layout/useCompact";
import { TOOLBAR_GROUPS, groupState, parseHidden, serializeHidden, toggleGroup, toggleItem } from "../lib/toolbarConfig";
import "../../../core/settings/components/settingsFields.css";
import "./ToolbarSettings.css";

/** Interruttore di un gruppo: acceso, spento o "in parte" (alcuni comandi nascosti). */
function GroupSwitch({ id, label, state, onChange }: { id: string; label: string; state: "tutto" | "parte" | "niente"; onChange: (on: boolean) => void }) {
  const ref = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = state === "parte";
  }, [state]);
  return (
    <input
      ref={ref}
      id={id}
      type="checkbox"
      role="switch"
      className="settings-switch nq-tbset-switch"
      checked={state !== "niente"}
      aria-checked={state === "parte" ? "mixed" : state === "tutto"}
      aria-label={`Mostra il gruppo ${label}`}
      // "In parte" + clic = di nuovo tutto il gruppo.
      onChange={() => onChange(state !== "tutto")}
    />
  );
}

/**
 * Cosa si vede nella barra degli strumenti delle note (lib/toolbarConfig.ts): un interruttore per gruppo e, aprendo il
 * gruppo, uno per comando. Vale solo su questo dispositivo. Lo usano il riquadro dell'editor e le Impostazioni.
 */
export function ToolbarSettings() {
  const { settings, updateSetting } = useSettings();
  const hidden = parseHidden(settings.notesToolbarHidden);
  const [open, setOpen] = useState<string | null>(null);
  const save = (next: Set<string>) => updateSetting("notesToolbarHidden", serializeHidden(next));

  return (
    <div className="nq-tbset">
      <p className="nq-tbset-hint">
        Scegli cosa vedere nella barra degli strumenti delle note, su questo dispositivo. I comandi nascosti funzionano
        ancora con le scorciatoie e con il menu «/».
      </p>
      <ul className="nq-tbset-groups">
        {TOOLBAR_GROUPS.map((g) => {
          const state = groupState(hidden, g.id);
          const expanded = open === g.id;
          const shown = g.items.filter((i) => !hidden.has(i.id)).length;
          return (
            <li key={g.id} className="nq-tbset-group">
              <div className="nq-tbset-row">
                <button
                  type="button"
                  className="nq-tbset-expand"
                  aria-expanded={expanded}
                  aria-controls={`nq-tbset-${g.id}`}
                  onClick={() => setOpen(expanded ? null : g.id)}
                >
                  {expanded ? <MdExpandMore aria-hidden="true" /> : <MdChevronRight aria-hidden="true" />}
                  <span className="nq-tbset-name">{g.label}</span>
                  <small>{state === "tutto" ? "tutti" : state === "niente" ? "nascosto" : `${shown} di ${g.items.length}`}</small>
                </button>
                <GroupSwitch id={`nq-tbset-sw-${g.id}`} label={g.label} state={state} onChange={(on) => save(toggleGroup(hidden, g.id, on))} />
              </div>
              {expanded && (
                <ul id={`nq-tbset-${g.id}`} className="nq-tbset-items">
                  {g.items.map((item) => (
                    <li key={item.id}>
                      <label className="nq-tbset-item">
                        <input
                          type="checkbox"
                          checked={!hidden.has(item.id)}
                          onChange={(e) => save(toggleItem(hidden, item.id, e.target.checked))}
                        />
                        <span>{item.label}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      <button type="button" className="nq-tbset-reset" disabled={hidden.size === 0} onClick={() => save(new Set())}>
        Mostra tutto
      </button>
    </div>
  );
}

/** Pannello nelle Impostazioni (Widget → Notes): solo sul desktop, dove c'è questa barra. */
export function NotesSettingsPanel() {
  // Sul telefono la barra è un'altra (più corta, fissa): qui solo la riga che lo dice.
  const compact = useCompact();
  if (compact) {
    return (
      <section className="nq-tbset-panel" aria-label="Barra degli strumenti delle note">
        <span className="nq-tbset-title">Barra degli strumenti</span>
        <p className="nq-tbset-hint">Si sceglie sul computer: sul telefono la barra delle note è già ridotta.</p>
      </section>
    );
  }
  return (
    <section className="nq-tbset-panel" aria-label="Barra degli strumenti delle note">
      <span className="nq-tbset-title">Barra degli strumenti</span>
      <ToolbarSettings />
    </section>
  );
}

/** Riquadro aperto dall'editor (menu ⋯ o tasto destro sulla barra). Esc o clic fuori per chiudere. */
export function ToolbarSettingsDialog({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="nq-tbset-overlay" onClick={onClose}>
      <div className="nq-tbset-dialog" role="dialog" aria-label="Personalizza la barra degli strumenti" onClick={(e) => e.stopPropagation()}>
        <header className="nq-tbset-head">
          <h3>Personalizza la barra</h3>
          <button type="button" className="nq-tbset-close" onClick={onClose} aria-label="Chiudi">
            <MdClose aria-hidden="true" />
          </button>
        </header>
        <ToolbarSettings />
      </div>
    </div>
  );
}
