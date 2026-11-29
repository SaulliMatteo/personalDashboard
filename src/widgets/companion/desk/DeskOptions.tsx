import { useId } from "react";
import { useSettings } from "../../../core/settings/useSettings";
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
 * Le scelte di Pixy sul desktop (tavola "Pixy sul desktop — impostazioni e menu" del mockup pixy-desktop-extra.html):
 * nella scheda "Sul desktop" della pagina di Pixy (DeskSection) e nelle Impostazioni (DeskPixySettings). Si possono
 * cambiare mentre è fuori: il Rust le applica subito. Tutto per dispositivo.
 */
export function DeskOptions() {
  const { settings, updateSetting } = useSettings();
  const onBar = settings.deskPixyPlace === "bar";
  return (
    <>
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

      <DeskSwitch
        title="Cammina da solo"
        sub={onBar ? "va avanti e indietro sulla barra; si ferma se avvicini il mouse" : "solo quando sta sulla barra"}
        checked={settings.deskPixyWalk && onBar}
        disabled={!onBar}
        onChange={(v) => updateSetting("deskPixyWalk", v)}
      />
      <DeskSwitch
        title="Posso trascinarlo"
        sub="tieni premuto e spostalo; lasciato, si appoggia alla barra o all'angolo"
        checked={settings.deskPixyDrag}
        onChange={(v) => updateSetting("deskPixyDrag", v)}
      />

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
        <p className="dk-sec">Per accorgersi delle videochiamate serve «Osserva l'app in primo piano», nelle impostazioni di Pixy.</p>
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
      <p className="dk-sec">
        I clic passano attraverso Pixy, tranne sul suo corpo. Clic per dargli un colpetto, doppio clic per farlo saltare, tieni premuto per spostarlo.
        Non prende mai il focus dalla finestra in cui stai scrivendo.
      </p>
    </>
  );
}

function DeskSwitch({
  title,
  sub,
  checked,
  disabled,
  onChange,
}: {
  title: string;
  sub: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="dk-row">
      <div className="dk-row-text">
        <label htmlFor={id} className="dk-row-title">
          {title}
        </label>
        <span className="dk-sec">{sub}</span>
      </div>
      <input
        id={id}
        type="checkbox"
        role="switch"
        className="settings-switch"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
    </div>
  );
}
