import { useId, type ReactNode } from "react";
import type { AppSettings } from "../../../core/settings/schema";
import { useSettings } from "../../../core/settings/useSettings";
import { isMac } from "../../../core/system/platform";
import "../../../core/settings/components/settingsFields.css";
import "./desk.css";
import InfoTip from "../../../ui/InfoTip";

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

type BoolKey = {
  [K in keyof AppSettings]: K extends `deskPixy${string}` ? (AppSettings[K] extends boolean ? K : never) : never;
}[keyof AppSettings];

/**
 * Le scelte di Pixy sul desktop, con le stesse righe delle altre impostazioni (testo a sinistra, interruttore o menu
 * a destra, settingsFields.css): nella scheda "Sul desktop" della pagina di Pixy (DeskSection) e nelle Impostazioni
 * (DeskPixySettings). Si possono cambiare mentre è fuori: il Rust le applica subito. Tutto per dispositivo.
 */
export function DeskOptions() {
  const { settings, updateSetting } = useSettings();
  const place = settings.deskPixyPlace;
  const moves = place !== "corner";
  const explore = place === "explore";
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

  const wanders = moves && settings.deskPixyWalk;
  const title = (text: string, info?: string) => (
    <h4 className="settings-section-title dk-options-group">
      <span className="itip-label">
        {text}
        {info && <InfoTip label={text}>{info}</InfoTip>}
      </span>
    </h4>
  );

  return (
    <div className="settings-fields">
      {choice("deskPixyPlace", "Dove sta", PLACES, explore && isMac() ? EXPLORE_MAC : PLACE_NOTES[place])}
      {choice("deskPixySize", "Grandezza", SIZES)}
      {choice("deskPixyBubbles", "Fumetti sul desktop", BUBBLES)}

      {title("Come si muove")}
      {toggle(
        "deskPixyWalk",
        "Cammina da solo",
        explore
          ? "Gira da solo per lo schermo, a saltellini."
          : moves
            ? "Va avanti e indietro sulla barra, a saltellini."
            : "Solo sulla barra o in Esplora.",
        !moves
      )}
      {explore && (
        <>
          {toggle("deskPixyClimb", "Si arrampica sui fianchi", "Sale i lati delle finestre e dello schermo.", !wanders)}
          {toggle("deskPixyJump", "Salta", "Con una capriola tra le finestre; si butta dai bordi e si lancia da appeso.", !wanders)}
          {toggle("deskPixyThread", "Scende con la corda", "Dall'angolo di una finestra, a volte come uno yo-yo, e poi risale.", !wanders)}
          {toggle(
            "deskPixyHang",
            "Si appende e dondola",
            "A testa in giù sotto il bordo alto dello schermo e sotto le finestre, di corda in corda.",
            !wanders || (!settings.deskPixyClimb && !settings.deskPixyThread)
          )}
          {toggle("deskPixyPeek", "Si affaccia dal bordo", "Si sporge a guardare giù dal bordo di una finestra.", !wanders)}
        </>
      )}

      {title("Con il mouse", "I clic passano attraverso Pixy, tranne sul suo corpo. Non prende mai il focus dalla finestra in cui scrivi.")}
      {toggle("deskPixyApproach", "Viene verso di me", "Ogni tanto va incontro al mouse.", !wanders)}
      {toggle("deskPixyLook", "Mi guarda", "Gli occhi seguono il mouse; se passi vicino si ferma e si piega verso di te.")}

      {title("Con te")}
      {toggle("deskPixyDrag", "Posso trascinarlo", moves ? "Tieni premuto e spostalo." : "Tieni premuto e spostalo; resta dove lo lasci.")}
      {moves && toggle("deskPixyThrow", "Posso lanciarlo", "Lascialo andare mentre lo sposti: vola e rimbalza.", !settings.deskPixyDrag)}
      {explore && toggle("deskPixyShake", "Cade se scuoto la finestra", "Scuoti la finestra su cui sta e molla la presa.")}
      {toggle("deskPixyPoke", "Reagisce ai colpetti", "Un clic sul corpo: salta per lo spavento.")}
      {toggle("deskPixyDoubleClick", "Saltello col doppio clic", "Un saltello contento.")}

      {title("Quando si nasconde")}
      {toggle("deskPixyHideFullscreen", "Nascondi a schermo intero", "Quando un'app è a schermo intero (giochi, film, presentazioni).")}
      {toggle(
        "deskPixyHideInCalls",
        "Nascondi in videochiamata",
        settings.companionWatchForegroundApp
          ? "Quando l'app della chiamata è in primo piano (anche mentre condividi lo schermo)."
          : "Serve «Osserva l'app in primo piano», nelle impostazioni di Pixy."
      )}
      {toggle("deskPixyHideWithDashboard", "Nascondi con la dashboard aperta", "Resta solo nel widget.")}
    </div>
  );
}

/** Una riga come quelle di SettingsField: etichetta e descrizione a sinistra, controllo a destra. */
function Row({ label, description, disabled, children }: { label: string; description?: string; disabled?: boolean; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className={`settings-field${disabled ? " is-disabled" : ""}`}>
      <div className="settings-field-text">
        <span className="itip-label">
          <label htmlFor={id} className="settings-field-label">
            {label}
          </label>
          {description && (
            <InfoTip id={`${id}-desc`} label={label}>
              {description}
            </InfoTip>
          )}
        </span>
      </div>
      <div className="settings-field-control">{children(id)}</div>
    </div>
  );
}
