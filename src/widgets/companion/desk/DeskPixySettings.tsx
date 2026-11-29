import { useSettings } from "../../../core/settings/useSettings";
import { deskPixySupported } from "./deskApi";
import "./desk.css";

const PLACES = [
  { value: "bar", title: "Sulla barra", sub: "cammina sopra la barra delle app" },
  { value: "corner", title: "In un angolo", sub: "fermo, lo trascini dove vuoi" },
] as const;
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

/**
 * "Pixy sul desktop" nelle impostazioni di Pixy (tavola "Pixy sul desktop — impostazioni e menu"): acceso, dove sta,
 * quando si nasconde, grandezza e fumetti. Tutto per dispositivo. Sul telefono e su Linux solo la riga che lo dice.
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
  const on = settings.deskPixyEnabled;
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
          checked={on}
          onChange={(e) => {
            if (e.target.checked) updateSetting("deskPixyHiddenUntil", 0);
            updateSetting("deskPixyEnabled", e.target.checked);
          }}
        />
      </div>
      <p className="dk-sec">Windows e macOS. Esce dalla finestra e resta sopra le altre app.</p>

      <span className="dk-label">Dove sta</span>
      <div className="dk-places" role="radiogroup" aria-label="Dove sta">
        {PLACES.map((p) => (
          <button
            key={p.value}
            type="button"
            role="radio"
            aria-checked={settings.deskPixyPlace === p.value}
            className="dk-place"
            onClick={() => updateSetting("deskPixyPlace", p.value)}
          >
            <span className="dk-row-title">{p.title}</span>
            <span className="dk-sec">{p.sub}</span>
          </button>
        ))}
      </div>

      <span className="dk-label">Si nasconde quando</span>
      <div className="dk-checks">
        <label className="dk-check">
          <input type="checkbox" checked={settings.deskPixyHideFullscreen} onChange={(e) => updateSetting("deskPixyHideFullscreen", e.target.checked)} />
          un'app è a schermo intero (giochi, film, presentazioni)
        </label>
        <label className="dk-check">
          <input type="checkbox" checked={settings.deskPixyHideInCalls} onChange={(e) => updateSetting("deskPixyHideInCalls", e.target.checked)} />
          condivido lo schermo o sono in videochiamata (l'app della chiamata è in primo piano)
        </label>
        <label className="dk-check">
          <input type="checkbox" checked={settings.deskPixyHideWithDashboard} onChange={(e) => updateSetting("deskPixyHideWithDashboard", e.target.checked)} />
          la dashboard è aperta (resta solo nel widget)
        </label>
      </div>
      {settings.deskPixyHideInCalls && !settings.companionWatchForegroundApp && (
        <p className="dk-sec">Per accorgersi delle videochiamate serve «Osserva l'app in primo piano», qui sopra.</p>
      )}

      <div className="dk-field">
        <span className="dk-label">Grandezza</span>
        <div className="dk-seg" role="radiogroup" aria-label="Grandezza">
          {SIZES.map((s) => (
            <button key={s.value} type="button" role="radio" aria-checked={settings.deskPixySize === s.value} onClick={() => updateSetting("deskPixySize", s.value)}>
              {s.label}
            </button>
          ))}
        </div>
      </div>
      <div className="dk-field">
        <span className="dk-label">Fumetti sul desktop</span>
        <div className="dk-seg" role="radiogroup" aria-label="Fumetti sul desktop">
          {BUBBLES.map((b) => (
            <button key={b.value} type="button" role="radio" aria-checked={settings.deskPixyBubbles === b.value} onClick={() => updateSetting("deskPixyBubbles", b.value)}>
              {b.label}
            </button>
          ))}
        </div>
      </div>
      <p className="dk-sec">I clic passano attraverso Pixy, tranne sul suo corpo. Trascinalo per spostarlo, doppio clic apre la dashboard, clic (o clic destro) per la mini schermata. Non prende mai il focus dalla finestra in cui stai scrivendo.</p>
    </section>
  );
}

export default DeskPixySettings;
