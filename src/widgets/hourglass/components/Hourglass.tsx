import { useId } from "react";
import "./hourglass.css";

/*
 * La clessidra (mockup "Clessidra": viewBox 60×100). La sabbia sopra scende col tempo che resta, sotto cresce il
 * mucchietto; il filo che cade è un tratteggio animato in CSS (hourglass.css), nessuna simulazione di granelli.
 * Colori dai token --hg-*; `urgent` = ultime 24 ore (colore d'avviso, filo più veloce); `dotted` = sabbia a puntini
 * (Fosforo). Il filo si ferma con la finestra nascosta (`data-paused` della card), con le animazioni spente e con
 * prefers-reduced-motion.
 */

const TOP = "M12 8 H48 C48 28 34 40 31 49 H29 C26 40 12 28 12 8 Z";
const BOTTOM = "M29 51 H31 C34 60 48 72 48 92 H12 C12 72 26 60 29 51 Z";

export interface HourglassProps {
  /** Sabbia che resta sopra, 0..1. */
  sand: number;
  /** Il filo cade (la scadenza non è ancora arrivata). */
  flowing: boolean;
  urgent?: boolean;
  dotted?: boolean;
  /** Spessore del vetro nel viewBox (il mockup: 1,4 nella 1×2, 1,8 nella 2×2). */
  stroke?: number;
  /** Nessuna scadenza: solo il contorno tratteggiato. */
  empty?: boolean;
  className?: string;
  label?: string;
}

function Hourglass({ sand, flowing, urgent = false, dotted = false, stroke = 1.4, empty = false, className, label }: HourglassProps) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const f = Math.min(1, Math.max(0, sand));
  const topY = 49 - f * 41;
  const hh = empty ? 0 : (1 - f) * 36;
  const mound = `M12 92 L48 92 L48 ${(92 - hh * 0.55).toFixed(1)} Q30 ${(92 - hh - 5).toFixed(1)} 12 ${(92 - hh * 0.55).toFixed(1)} Z`;
  const fill = dotted ? `url(#hgp${id})` : undefined;
  return (
    <svg
      viewBox="0 0 60 100"
      className={`hg-svg${className ? ` ${className}` : ""}`}
      data-urgent={urgent || undefined}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <defs>
        <clipPath id={`hgt${id}`}>
          <path d={TOP} />
        </clipPath>
        <clipPath id={`hgb${id}`}>
          <path d={BOTTOM} />
        </clipPath>
        {dotted && (
          <pattern id={`hgp${id}`} width="2.4" height="2.4" patternUnits="userSpaceOnUse">
            <circle className="hg-grain" cx="1.2" cy="1.2" r=".85" />
          </pattern>
        )}
      </defs>
      {!empty && f > 0 && <rect className="hg-sand" x="0" y={topY.toFixed(1)} width="60" height={(49 - topY).toFixed(1)} clipPath={`url(#hgt${id})`} style={fill ? { fill } : undefined} />}
      {hh > 0 && <path className="hg-sand" d={mound} clipPath={`url(#hgb${id})`} style={fill ? { fill } : undefined} />}
      {!empty && flowing && f > 0 && <line className="hg-stream" x1="30" y1="49" x2="30" y2={(92 - hh - 2).toFixed(1)} strokeDasharray="2 3" />}
      <path className={`hg-glass${empty ? " hg-glass--dashed" : ""}`} d={`${TOP} ${BOTTOM}`} strokeWidth={stroke} />
      <rect className="hg-cap" x="7" y="3" width="46" height="5" rx="2" />
      <rect className="hg-cap" x="7" y="92" width="46" height="5" rx="2" />
    </svg>
  );
}

export default Hourglass;
