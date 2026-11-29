import { useId, type ReactNode } from "react";
import type { AppSettings } from "../../../core/settings/schema";
import { useSettings } from "../../../core/settings/useSettings";
import { isMac } from "../../../core/system/platform";
import "../../../core/settings/components/settingsFields.css";
import "./desk.css";

const PLACES = [
  { value: "bar", label: "Sulla barra" },
  { value: "corner", label: "In un angolo" },
  { value: "explore", label: "Esplora" },
] as const;
const PLACE_NOTES = {
  bar: "Cammina sopra la barra delle app.",
  corner: "Fermo, lo trascini dove vuoi.",
  explore: "Si arrampica sulle finestre e sui bordi dello schermo, salta, scende col filo. Se scuoti la finestra su cui sta, cade.",
} as const;
const EXPLORE_MAC = "Sul Mac per ora si arrampica solo sui bordi dello schermo e sale sul soffitto.";
const SIZES = [
  { value: "small", label: "Piccolo" },
  { value: "medium", label: "Medio" },
  { value: "large", label: "Grande" },
] as const;
const BUBBLES = [
  { value: "important", label: "Solo importanti" },
  { value: "all", label: "Tutti" },
  { value: "never", label: "Mai" },
] as const;

type BoolKey = "deskPixyWalk" | "deskPixyDrag" | "deskPixyHideFullscreen" | "deskPixyHideInCalls" | "deskPixyHideWithDashboard";

/**
 * Le scelte di Pixy sul desktop, con le stesse righe delle altre impostazioni (testo a sinistra, interruttore o menu
 * a destra, settingsFields.css): nella scheda "Sul desktop" della pagina di Pixy (DeskSection) e nelle Impostazioni
 * (DeskPixySettings). Si possono cambiare mentre è fuori: il Rust le applica subito. Tutto per dispositivo.
 */
export function DeskOptions() {
  const { settings, updateSetting } = useSettings();
  const place = settings.deskPixyPlace;
  const moves = place !== "corner";
  const toggle = (key: BoolKey, label: string, description?: string, disabled = false) => (
    <Row label={label} description={description} disabled={disabled}>
      {(id) => (
        <input
          id={id}
          type="checkbox"
          role="switch"
          className="settings-switch"
          checked={settings[key] && !disabled}
          disabled={disabled}
          onChange={(e) => updateSetting(key, e.target.checked)}
        />
      )}
    </Row>
  );
  const choice = <K extends "deskPixyPlace" | "deskPixySize" | "deskPixyBubbles">(
    key: K,
    label: string,
    items: readonly { value: AppSettings[K]; label: string }[],
    description?: string
  ) => (
    <Row label={label} description={description}>
      {(id) => (
        <select id={id} value={settings[key]} onChange={(e) => updateSetting(key, e.target.value as AppSettings[K])}>
          {items.map((it) => (
            <option key={it.value} value={it.value}>
              {it.label}
            </option>
          ))}
        </select>
      )}
    </Row>
  );

  return (
    <div className="settings-fields">
      {choice("deskPixyPlace", "Dove sta", PLACES, place === "explore" && isMac() ? EXPLORE_MAC : PLACE_NOTES[place])}
      {toggle(
        "deskPixyWalk",
        "Cammina da solo",
        place === "explore"
          ? "Gira da solo per lo schermo; si ferma e ti guarda se avvicini il mouse."
          : moves
            ? "Va avanti e indietro sulla barra; si ferma se avvicini il mouse."
            : "Solo sulla barra o in Esplora.",
        !moves
      )}
      {toggle(
        "deskPixyDrag",
        "Posso trascinarlo",
        moves ? "Tieni premuto e spostalo; lascialo andare in corsa e lo lanci." : "Tieni premuto e spostalo; resta dove lo lasci."
      )}
      {toggle("deskPixyHideFullscreen", "Nascondi a schermo intero", "Quando un'app è a schermo intero (giochi, film, presentazioni).")}
      {toggle(
        "deskPixyHideInCalls",
        "Nascondi in videochiamata",
        settings.companionWatchForegroundApp
          ? "Quando l'app della chiamata è in primo piano (anche mentre condividi lo schermo)."
          : "Serve «Osserva l'app in primo piano», nelle impostazioni di Pixy."
      )}
      {toggle("deskPixyHideWithDashboard", "Nascondi con la dashboard aperta", "Resta solo nel widget.")}
      {choice("deskPixySize", "Grandezza", SIZES)}
      {choice("deskPixyBubbles", "Fumetti sul desktop", BUBBLES)}
      <p className="settings-field-description dk-options-note">
        I clic passano attraverso Pixy, tranne sul suo corpo. Clic per dargli un colpetto, doppio clic per farlo saltare,
        tieni premuto per spostarlo. Non prende mai il focus dalla finestra in cui stai scrivendo.
      </p>
    </div>
  );
}

/** Una riga come quelle di SettingsField: etichetta e descrizione a sinistra, controllo a destra. */
function Row({ label, description, disabled, children }: { label: string; description?: string; disabled?: boolean; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className={`settings-field${disabled ? " is-disabled" : ""}`}>
      <div className="settings-field-text">
        <label htmlFor={id} className="settings-field-label">
          {label}
        </label>
        {description && <p className="settings-field-description">{description}</p>}
      </div>
      <div className="settings-field-control">{children(id)}</div>
    </div>
  );
}
