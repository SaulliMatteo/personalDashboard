import { useSettings } from "../../../core/settings/useSettings";
import { deskPixySupported } from "./deskApi";
import { DeskOptions } from "./DeskOptions";
import "./desk.css";

/**
 * "Pixy sul desktop" nelle impostazioni di Pixy (tavola "Pixy sul desktop — impostazioni e menu"): acceso e le
 * stesse scelte della scheda "Sul desktop" della pagina di Pixy (DeskOptions). Tutto per dispositivo. Sul telefono e
 * su Linux solo la riga che lo dice.
 */
function DeskPixySettings() {
  const { settings, updateSetting } = useSettings();
  if (!deskPixySupported()) {
    return (
      <section className="dk-settings" aria-label="Pixy sul desktop">
        <span className="dk-settings-title">Pixy sul desktop</span>
        <p className="dk-sec">Solo su Windows e macOS.</p>
      </section>
    );
  }
  return (
    <section className="dk-settings" aria-label="Pixy sul desktop">
      <div className="dk-settings-head">
        <label htmlFor="desk-enabled" className="dk-settings-title">
          Pixy sul desktop
        </label>
        <input
          id="desk-enabled"
          type="checkbox"
          role="switch"
          className="settings-switch"
          checked={settings.deskPixyEnabled}
          onChange={(e) => {
            if (e.target.checked) updateSetting("deskPixyHiddenUntil", 0);
            updateSetting("deskPixyEnabled", e.target.checked);
          }}
        />
      </div>
      <p className="dk-sec">Windows e macOS. Esce dalla finestra e resta sopra le altre app.</p>

      <DeskOptions />
    </section>
  );
}

export default DeskPixySettings;
