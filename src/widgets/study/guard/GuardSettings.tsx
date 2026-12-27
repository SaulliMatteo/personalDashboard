import { useState } from "react";
import { useSettings } from "../../../core/settings/useSettings";
import { systemSignalsAvailable } from "../../../core/system/systemApi";
import { DISTRACTION_CHOICES, isGuardLevel, parseDistractionCategories, serializeDistractionCategories, type GuardLevel } from "../timer/focusGuard";
import { useTimer } from "../timer/useTimer";
import AllowedAppsDialog from "./AllowedAppsDialog";
import { useAllowedRows } from "./useAllowedRows";
import { CATEGORY_CHIP, LEVEL_HINT } from "./labels";
import "./guard.css";

const LEVELS: { id: GuardLevel; label: string }[] = [
  { id: "gentle", label: "Gentile" },
  { id: "normal", label: "Normale" },
  { id: "strict", label: "Severo" },
];

/** Quante app consentite si vedono qui; le altre nel dialog. */
const PREVIEW = 3;

/**
 * "Guardiano della concentrazione" nelle impostazioni dello Studio (mockup guardiano-extra.html): acceso o spento,
 * livello, videochiamate, le categorie che distraggono (valgono anche per lo Stop automatico) e le app consentite.
 * Sul telefono e sul web non si vede l'app in primo piano: resta solo la riga che lo dice.
 */
function GuardSettings() {
  const { settings, updateSetting } = useSettings();
  const { subjects } = useTimer();
  const rows = useAllowedRows();
  const [dialog, setDialog] = useState(false);
  const signals = systemSignalsAvailable();

  const head = (
    <div className="guard-set-head">
      <label htmlFor="guard-enabled" className="guard-title guard-title--set">
        Guardiano della concentrazione
      </label>
      <input
        id="guard-enabled"
        type="checkbox"
        role="switch"
        className="settings-switch"
        disabled={!signals}
        checked={signals && settings.studyGuardEnabled}
        onChange={(e) => updateSetting("studyGuardEnabled", e.target.checked)}
      />
    </div>
  );

  if (!signals) {
    return (
      <section className="guard-settings guard-settings--off" aria-label="Guardiano della concentrazione">
        <div className="guard-set-col">
          {head}
          <p className="guard-sec">
            Solo su Windows e macOS: sul telefono non si vede quale app hai aperto. I resoconti dei pomodori fatti sul computer li trovi nello Studio.
          </p>
        </div>
      </section>
    );
  }

  const on = settings.studyGuardEnabled;
  const level: GuardLevel = isGuardLevel(settings.studyGuardLevel) ? settings.studyGuardLevel : "normal";
  const categories = parseDistractionCategories(settings.studyDistractions);
  const toggle = (c: (typeof DISTRACTION_CHOICES)[number]) => {
    const next = new Set(categories);
    if (next.has(c)) next.delete(c);
    else next.add(c);
    updateSetting("studyDistractions", serializeDistractionCategories(next));
  };
  const scopeText = (scope: "all" | number) => (scope === "all" ? "tutte le materie" : `solo ${subjects.find((s) => s.id === scope)?.name ?? "una materia"}`);

  return (
    <section className="guard-settings" aria-label="Guardiano della concentrazione">
      <div className="guard-set-col">
        {head}
        <p className="guard-sec">Solo durante il lavoro del pomodoro. Serve «Osserva l'app in primo piano» di Pixy. Niente arriva ai Gruppi.</p>
        {!settings.companionWatchForegroundApp && (
          <p className="guard-distr-text guard-note">È spento nella pagina di Pixy: finché non lo accendi, il Guardiano non vede le app.</p>
        )}
        <div className="guard-seg" role="radiogroup" aria-label="Livello">
          {LEVELS.map((l) => (
            <button key={l.id} type="button" role="radio" aria-checked={level === l.id} disabled={!on} className={level === l.id ? "is-on" : ""} onClick={() => updateSetting("studyGuardLevel", l.id)}>
              {l.label}
            </button>
          ))}
        </div>
        <p className="guard-sec">{LEVEL_HINT[level]}</p>
        <label className="guard-check">
          <input type="checkbox" disabled={!on} checked={settings.studyGuardQuietInCalls} onChange={(e) => updateSetting("studyGuardQuietInCalls", e.target.checked)} />
          Zitto se sono in una videochiamata
        </label>
      </div>

      <div className="guard-set-col">
        <h4 className="guard-subtitle">Distrazioni durante lo studio</h4>
        <div className="guard-chips">
          {DISTRACTION_CHOICES.map((c) => (
            <button key={c} type="button" className="guard-chip" aria-pressed={categories.has(c)} onClick={() => toggle(c)}>
              {CATEGORY_CHIP[c]}
            </button>
          ))}
        </div>
        <p className="guard-sec">
          Tocca per accendere o spegnere. Valgono per il Guardiano e per lo Stop automatico. Il browser è neutro: non so cosa c'è nelle schede, tranne i siti video conosciuti.
        </p>
      </div>

      <div className="guard-set-col">
        <div className="guard-set-head">
          <h4 className="guard-subtitle">App consentite</h4>
          <button type="button" className="guard-btn is-small" onClick={() => setDialog(true)}>
            Gestisci…
          </button>
        </div>
        {rows.length === 0 ? (
          <p className="guard-sec">Nessuna per ora.</p>
        ) : (
          <div className="guard-rows">
            {rows.slice(0, PREVIEW).map((r) => (
              <div key={`${r.scope}:${r.app.key}`} className="guard-row">
                <span className="guard-row-name">{r.app.name}</span>
                <span className="guard-sec">{scopeText(r.scope)}</span>
              </div>
            ))}
            {rows.length > PREVIEW && <p className="guard-sec">e altre {rows.length - PREVIEW}</p>}
          </div>
        )}
        <p className="guard-sec">Un'app consentita non è mai una distrazione mentre studi, anche se la sua categoria è accesa qui accanto.</p>
      </div>
      {dialog && <AllowedAppsDialog onClose={() => setDialog(false)} />}
    </section>
  );
}

export default GuardSettings;
