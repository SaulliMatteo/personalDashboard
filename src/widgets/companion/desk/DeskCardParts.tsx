import { useCompanion } from "../useCompanion";
import { DeskOptions } from "./DeskOptions";
import "./desk.css";
import InfoTip from "../../../ui/InfoTip";

/*
 * Pixy sul desktop nella dashboard (mockup docs/mockup/widget/pixy-desktop-extra.html): il pulsantino della card 2×2,
 * il riquadro "è uscito" al posto della faccia, il pulsante della pagina e la scheda "Sul desktop" della pagina. Fuori
 * da Windows e macOS non compaiono.
 */

export function DeskIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" className="dk-icon">
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M9 20h6M12 16v4" />
      <path d="M14 8l3 2-3 2" />
    </svg>
  );
}

/** Pulsantino in alto a destra del riquadro della faccia (card 2×2). */
export function DeskSendButton() {
  const { desk } = useCompanion();
  if (!desk.supported || desk.out) return null;
  return (
    <button
      type="button"
      className="dk-send"
      aria-label="Mandalo sul desktop"
      title="Mandalo sul desktop"
      onClick={(e) => {
        // la card al clic apre la pagina: qui no
        e.stopPropagation();
        desk.sendOut();
      }}
    >
      <DeskIcon />
    </button>
  );
}

/** Al posto della faccia mentre Pixy è sul desktop. */
export function DeskOutPanel() {
  const { desk } = useCompanion();
  return (
    <div className="dk-out">
      <span className="dk-out-text">Pixy è uscito a fare un giro sul desktop.</span>
      <button
        type="button"
        className="dk-btn dk-btn--primary"
        onClick={(e) => {
          e.stopPropagation();
          desk.callBack();
        }}
      >
        Richiamalo qui
      </button>
    </div>
  );
}

/** Nella pagina di Pixy, sotto Accarezza e Dì qualcosa. Sul telefono e su Linux la riga che lo dice. */
export function DeskPageAction() {
  const { desk } = useCompanion();
  if (!desk.supported) {
    return <p className="dk-page-note">Pixy sul desktop: solo su Windows e macOS.</p>;
  }
  return (
    <div className="dk-page">
      <div className="dk-page-row">
        {desk.out ? (
          <button type="button" className="dk-btn dk-btn--primary dk-btn--tall" onClick={desk.callBack}>
            Richiamalo qui
          </button>
        ) : (
          <button type="button" className="dk-btn dk-btn--primary dk-btn--tall" onClick={desk.sendOut}>
            Vai sul desktop
          </button>
        )}
        <InfoTip label="Pixy sul desktop">
          {desk.out
            ? "Pixy è sul desktop, sopra le altre app. Le sue scelte sono nella scheda «Sul desktop»."
            : "Pixy esce dalla finestra e resta sopra le altre app. Lo richiami da qui."}
        </InfoTip>
      </div>
    </div>
  );
}

/** Fino a che ora resta nascosto ("14:35"). */
function hiddenTill(until: number): string {
  return new Date(until).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
}

/** Scheda "Sul desktop" della pagina di Pixy: mandarlo fuori o richiamarlo, nasconderlo e tutte le scelte. */
export function DeskSection() {
  const { desk } = useCompanion();
  return (
    <div className="dk-section">
      <div className="dk-section-head">
        <span className="dk-row-text">
          <span className="dk-row-title">{desk.out ? "Pixy è sul desktop" : "Pixy è nella dashboard"}</span>
          <span className="dk-sec">
            {!desk.out
              ? "Esce dalla finestra e resta sopra le altre app. Puoi cambiare tutto anche mentre è fuori."
              : desk.hiddenUntil > 0
                ? `Nascosto fino alle ${hiddenTill(desk.hiddenUntil)}.`
                : "Le scelte qui sotto valgono subito."}
          </span>
        </span>
        <div className="dk-section-actions">
          {desk.out ? (
            <>
              {desk.hiddenUntil > 0 ? (
                <button type="button" className="dk-btn" onClick={desk.unhide}>
                  Mostralo di nuovo
                </button>
              ) : (
                <button type="button" className="dk-btn" onClick={desk.hideForHour}>
                  Nascondi per un'ora
                </button>
              )}
              <button type="button" className="dk-btn dk-btn--primary" onClick={desk.callBack}>
                Richiamalo qui
              </button>
            </>
          ) : (
            <button type="button" className="dk-btn dk-btn--primary" onClick={desk.sendOut}>
              Vai sul desktop
            </button>
          )}
        </div>
      </div>
      <DeskOptions />
    </div>
  );
}
