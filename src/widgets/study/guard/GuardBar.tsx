import { useTimer } from "../timer/useTimer";
import GuardFace from "./GuardFace";
import "./guard.css";

/**
 * Le tre scelte del Guardiano dopo la notifica, in cima alla pagina dello Studio (mockup guardiano-extra.html):
 * ci arrivi col clic sulla notifica, e su macOS (notifiche senza pulsanti) le trovi qui tornando all'app.
 * Restano finché scegli o finisce la fase di lavoro.
 */
function GuardBar() {
  const { guardPrompt, guardAction } = useTimer();
  if (!guardPrompt) return null;
  return (
    <section className="guard-box guard-bar" role="status" aria-live="polite">
      <div className="guard-bar-text">
        <GuardFace pose="guard_alarm" className="guard-face--bar" />
        <div className="guard-bar-lines">
          <h2 className="guard-title">{guardPrompt.title}</h2>
          <p className="guard-sec">{guardPrompt.body}</p>
        </div>
      </div>
      <div className="guard-actions">
        <button type="button" className="guard-btn is-primary" onClick={() => guardAction("back")}>
          Torno a studiare
        </button>
        <button type="button" className="guard-btn" onClick={() => guardAction("pause")} title={guardPrompt.canBreak ? undefined : "Il cronometro non ha pause: lo metto in pausa"}>
          Pausa breve
        </button>
        <button type="button" className="guard-btn" onClick={() => guardAction("allow")}>
          Serve per studiare
        </button>
      </div>
    </section>
  );
}

export default GuardBar;
