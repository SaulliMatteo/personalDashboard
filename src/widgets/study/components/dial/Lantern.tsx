import { useId, type CSSProperties, type ReactNode } from "react";
import { litBugs, liquidLevel } from "./lanternLevel";
import { useWindowVisible } from "../../../../core/hooks/useWindowVisible";
import "./lantern.css";

const GLASS = "M66 58C24 84 14 176 50 214H150C186 176 176 84 134 58Z";
const WAVE = "M-40 58Q-10 50 20 58T80 58T140 58T200 58T260 58";
/** Dove stanno le lucciole nel vetro: tutte sopra il tempo, così le scritte non ne coprono nessuna. */
const SPOTS = [
  [60, 106],
  [141, 98],
  [85, 82],
  [114, 78],
] as const;

export interface LanternProps {
  /** Avanzamento 0..1: il livello del liquido. */
  level: number;
  /** Cicli finiti: una lucciola ciascuno, al massimo quattro. */
  cycles?: number;
  /** Il timer corre: il liquido e le lucciole si muovono (fermi in pausa). */
  running?: boolean;
  /** Tempo e fase, dentro il vetro. */
  children?: ReactNode;
}

/** Ipogeo: la lanterna del timer (Tema Ipogeo.html, `lamp`). La larghezza la dà la card, i testi sono in `cqw`. */
function Lantern({ level, cycles = 0, running = false, children }: LanternProps) {
  // gli id di useId hanno caratteri che dentro url(#...) non vanno bene
  const id = `lan${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  // a finestra nascosta le lucciole non volano per nessuno
  const alive = useWindowVisible() && running;
  return (
    <div className={`lantern${alive ? " is-running" : ""}`}>
      <svg viewBox="0 0 200 246" aria-hidden="true">
        <defs>
          <clipPath id={`${id}c`}>
            <path d={GLASS} />
          </clipPath>
          <radialGradient id={`${id}h`}>
            <stop offset="0" className="lantern-halo-in" />
            <stop offset=".45" className="lantern-halo-mid" />
            <stop offset="1" className="lantern-halo-out" />
          </radialGradient>
        </defs>
        <path className="lantern-iron is-open" d="M100 30C84 30 80 6 100 5S116 30 100 30M88 18C70 8 58 14 60 26M112 18C130 8 142 14 140 26" />
        <path className="lantern-glass" d={GLASS} />
        <g clipPath={`url(#${id}c)`}>
          <g className="lantern-liquid" style={{ "--fall": `${liquidLevel(level)}px` } as CSSProperties}>
            <path className="lantern-lum" d={`${WAVE}V240H-40Z`} />
            <path className="lantern-line" d={WAVE} />
          </g>
        </g>
        {SPOTS.slice(0, litBugs(cycles)).map(([x, y]) => (
          <g key={x} className="lantern-bug">
            <g transform={`translate(${x} ${y})`}>
              <circle r="20" fill={`url(#${id}h)`} />
              <g transform="rotate(-34 -5 -7)">
                <ellipse className="lantern-wing" cx="-5" cy="-7" rx="3.4" ry="7" />
              </g>
              <g transform="rotate(34 5 -7)">
                <ellipse className="lantern-wing" cx="5" cy="-7" rx="3.4" ry="7" />
              </g>
              <ellipse className="lantern-head" cy="-5" rx="3.6" ry="3" />
              <ellipse className="lantern-body" cy="2" rx="4.4" ry="6.4" />
            </g>
          </g>
        ))}
        <path className="lantern-shine" d="M46 104C38 128 37 152 44 174" />
        <path className="lantern-iron" d="M60 58Q64 36 100 32Q136 36 140 58Q100 68 60 58Z" />
        <path className="lantern-iron" d="M42 212H158L150 226H50ZM52 226C46 236 36 240 26 236M148 226C154 236 164 240 174 236" />
      </svg>
      {children && <div className="lantern-read">{children}</div>}
    </div>
  );
}

export default Lantern;
