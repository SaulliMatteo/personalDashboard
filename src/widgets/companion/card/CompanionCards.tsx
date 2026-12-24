import type { SizeKey } from "../../../core/widgets/sizes";
import { useSettings } from "../../../core/settings/useSettings";
import { useCompanion } from "../useCompanion";
import CompanionFace from "../components/CompanionFace";
import { DeskOutPanel, DeskSendButton } from "../desk/DeskCardParts";
import "./companionCards.css";

/**
 * Card del Companion, una per tema (temi-dashboard/docs/design/temi/*.html).
 * 1×1: solo la faccia. 2×1: faccia nel suo riquadro, nome e stato a destra.
 * 2×2: faccia, fumetto, nome e stato.
 */
interface CardProps {
  size: SizeKey;
}

function useCompanionCard() {
  const { snapshot, desk } = useCompanion();
  const { settings } = useSettings();
  // Pixy sul desktop (desk/): nella card resta il riquadro "è uscito"
  const out = desk.supported && desk.out;
  return {
    name: settings.companionName || "Pixy",
    status: out ? "sul desktop" : snapshot.status,
    // fuori, il fumetto lo mostra solo il Pixy sul desktop (DeskPixyWindow)
    bubble: out ? null : snapshot.bubble,
    out,
  };
}

/** Il fumetto del momento: compare, resta per la sua durata e svanisce. */
function Bubble({ className }: { className: string }) {
  const { bubble } = useCompanionCard();
  if (!bubble) return null;
  return (
    <span key={bubble.id} className={`cc-bubble ${className}`} style={{ animationDuration: `${bubble.durationMs}ms` }} role="status">
      {bubble.text}
    </span>
  );
}

function Face({ className = "" }: { className?: string }) {
  return <CompanionFace className={`cc-face ${className}`} showBubble={false} />;
}

/** Notte: faccia in un pannello interno con un alone tenue, nome e stato sotto. */
export function CompanionCardNotte({ size }: CardProps) {
  const { name, status, out } = useCompanionCard();
  if (size === "S") {
    return (
      <article className="widget cn cn--S">
        <Face />
      </article>
    );
  }
  return (
    <article className={`widget cn cn--${size}`}>
      {size === "M" && out ? (
        <DeskOutPanel />
      ) : (
        <div className="cn-panel">
          <span className="cn-halo" aria-hidden="true" />
          <Face />
          {size === "M" && <Bubble className="cn-bubble" />}
          {size === "M" && <DeskSendButton />}
        </div>
      )}
      <footer className="cn-foot">
        <div className="cn-name">{name}</div>
        <div className="cn-status">{status}</div>
      </footer>
    </article>
  );
}

/** Opaco: faccia in inchiostro direttamente sul blu polvere, nome grande in alto. */
export function CompanionCardOpaco({ size }: CardProps) {
  const { name, status, out } = useCompanionCard();
  if (size === "S") {
    return (
      <article className="widget co co--S">
        <Face />
      </article>
    );
  }
  if (size === "W") {
    return (
      <article className="widget co co--W">
        <Face className="co-face-box" />
        <div className="co-text">
          <h2>{name}</h2>
          <span className="co-status">{status}</span>
        </div>
      </article>
    );
  }
  return (
    <article className="widget co co--M dk-host">
      <header className="co-head">
        <h2>{name}</h2>
        <span className="co-status">{status}</span>
      </header>
      {out ? (
        <DeskOutPanel />
      ) : (
        <>
          <Face />
          <div className="co-bubble-slot">
            <Bubble className="co-bubble" />
          </div>
          <DeskSendButton />
        </>
      )}
    </article>
  );
}

/** Quaderno: la card è un post-it ruotato; il fumetto è scritto a mano. */
export function CompanionCardQuaderno({ size }: CardProps) {
  const { name, status, out } = useCompanionCard();
  if (size === "S") {
    return (
      <article className="widget cq cq--S">
        <Face />
      </article>
    );
  }
  if (size === "W") {
    return (
      <article className="widget cq cq--W">
        <Face className="cq-face-box" />
        <div className="cq-text">
          <span className="cq-name">{name}</span>
          <span className="cq-status">{status}</span>
        </div>
      </article>
    );
  }
  return (
    <article className="widget cq cq--M dk-host">
      {out ? (
        <DeskOutPanel />
      ) : (
        <>
          <div className="cq-bubble-slot">
            <Bubble className="cq-bubble" />
          </div>
          <Face />
          <DeskSendButton />
        </>
      )}
      <footer className="cq-foot">
        <span className="cq-name">{name}</span>
        <span className="cq-status">{status}</span>
      </footer>
    </article>
  );
}

/**
 * Vetro (Temi Vetro e Ombra.html, card di Pixy): faccia a punti in un riquadro di vetro lucido; a destra il
 * fumetto di vetro e, sotto, nome e stato. 1×1: solo il riquadro.
 */
export function CompanionCardVetro({ size }: CardProps) {
  const { name, status, out } = useCompanionCard();
  if (size === "S") {
    return (
      <article className="widget cv cv--S">
        <div className="cv-box">
          <Face />
        </div>
      </article>
    );
  }
  return (
    <article className={`widget cv cv--${size}`}>
      {size === "M" && out ? (
        <DeskOutPanel />
      ) : (
        <div className="cv-box">
          <Face />
          {size === "M" && <DeskSendButton />}
        </div>
      )}
      <div className="cv-text">
        <div className="cv-bubble-slot">
          <Bubble className="cv-bubble" />
        </div>
        <span className="cv-name">{name}</span>
        <span className="cv-status">{status}</span>
      </div>
    </article>
  );
}

/** Fosforo: faccia a punti dentro una "lente" sul display. */
export function CompanionCardFosforo({ size }: CardProps) {
  const { name, status, out } = useCompanionCard();
  if (size === "S") {
    return (
      <article className="widget cf cf--S">
        <Face />
      </article>
    );
  }
  if (size === "W") {
    return (
      <article className="widget cf cf--W">
        <div className="cf-screen">
          <Face />
        </div>
        <div className="cf-text">
          <span>{name}</span>
          <span className="cf-status">{status}</span>
        </div>
      </article>
    );
  }
  return (
    <article className="widget cf cf--M">
      <header className="cf-head">
        <span>{name}</span>
        <span className="cf-status">{status}</span>
      </header>
      {out ? (
        <DeskOutPanel />
      ) : (
        <div className="cf-screen">
          <span className="cf-lens-ring" aria-hidden="true" />
          <span className="cf-lens" aria-hidden="true" />
          <Face />
          <Bubble className="cf-bubble" />
          <DeskSendButton />
        </div>
      )}
    </article>
  );
}

/**
 * Ipogeo (Tema Ipogeo.html, card "Pixy"): la falena intera direttamente sulla card. 2×2: sotto, cosa sta facendo e la
 * frase del momento (quando tace, il nome). 2×1: a destra nome, stato e frase. 1×1: solo la falena.
 */
export function CompanionCardIpogeo({ size }: CardProps) {
  const { name, status, bubble, out } = useCompanionCard();
  if (size === "S") {
    return (
      <article className="widget ci ci--S">
        <Face />
      </article>
    );
  }
  if (size === "W") {
    return (
      <article className="widget ci ci--W">
        <Face className="ci-face-box" />
        <div className="ci-text">
          <h2 className="ci-title">{name}</h2>
          <span className="ci-status">{status}</span>
          <Bubble className="ci-say" />
        </div>
      </article>
    );
  }
  return (
    <article className="widget ci ci--M dk-host">
      {out ? (
        <DeskOutPanel />
      ) : (
        <>
          <Face />
          <DeskSendButton />
        </>
      )}
      <footer className="ci-text">
        <h2 className="ci-title">{status}</h2>
        <div className="ci-say-slot">{bubble ? <Bubble className="ci-say" /> : <span className="ci-status">{name}</span>}</div>
      </footer>
    </article>
  );
}
