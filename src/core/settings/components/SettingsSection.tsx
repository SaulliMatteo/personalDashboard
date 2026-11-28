import { SETTING_DEFS, type SettingDef, type SettingKey, type SettingsGroup } from "../schema";
import { useCompact } from "../../layout/useCompact";
import { screenUsageAvailable, systemSignalsAvailable } from "../../system/systemApi";
import { isAndroid } from "../../system/platform";
import SettingsField from "./SettingsField";

/**
 * Renderizza tutte le impostazioni di un gruppo, in automatico dallo
 * schema, raggruppate per `section` (nell'ordine in cui compaiono).
 * `omit` toglie le chiavi che la pagina mostra con un controllo suo (le `custom` non ci sono mai: le mostra il
 * pannello del widget, `settingsPanel`);
 * `overrides` sostituisce una definizione al suo posto (es. opzioni prese dal registry).
 * Sul telefono le definizioni `desktopOnly` non compaiono, senza segnali di sistema quelle `systemSignals`, dove non si
 * conta il tempo allo schermo quelle `screenUsage`; su Android
 * valgono i testi `android`. Una sezione rimasta vuota sparisce.
 */
function SettingsSection({
  group,
  omit = [],
  overrides = [],
  className = "",
}: {
  group: SettingsGroup;
  omit?: SettingKey[];
  overrides?: SettingDef[];
  className?: string;
}) {
  // sul telefono via le impostazioni che valgono solo per il desktop (griglia, trascinamento, barra laterale…)
  const compact = useCompact();
  const signals = systemSignalsAvailable();
  const screenUsage = screenUsageAvailable();
  const defs = SETTING_DEFS.filter(
    (def) => def.group === group && !def.custom && !omit.includes(def.key) && !(compact && def.desktopOnly) && !(def.systemSignals && !signals) && !(def.screenUsage && !screenUsage)
  ).map((def) => overrides.find((o) => o.key === def.key) ?? (isAndroid() && def.android ? { ...def, ...def.android } : def));
  const sections = [...new Set(defs.map((def) => def.section))];

  return (
    <div className={`settings-sections ${className}`}>
      {sections.map((section) => (
        <div key={section} className="settings-section">
          <h4 className="settings-section-title">{section}</h4>
          <div className="settings-fields">
            {defs
              .filter((def) => def.section === section)
              .map((def) => (
                <SettingsField key={def.key} def={def} />
              ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export default SettingsSection;
