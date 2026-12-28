import type { ActivityPoint } from "../../core/activity/activityBus";
import type { ThemeAnimation } from "../effectTypes";
import "./motion.css";

/** Le animazioni brevi di Ipogeo: il buio al cambio di pagina, la lucciola che vola alla lanterna, lo sciame a fine ciclo. */

/**
 * Il buio del mockup dura 760 ms e la pagina cambia quando è chiuso. Qui la pagina è già cambiata: resta la seconda
 * metà, il buio che si riapre.
 */
const DARK_MS = 440;
const FLY_MS = 1100;
const SWARM = 22;

/** Il raggio della luce (px) quando il buio si è riaperto di `k` (0..1); sotto zero è tutto chiuso. */
export function darkRadius(k: number, max: number): number {
  return max * k ** 1.7 - 90 * Math.max(0, 1 - k);
}

export type Point = Pick<ActivityPoint, "x" | "y">;

/** I punti del volo dalla cosa fatta alla lanterna: un arco che ondeggia sempre meno. */
export function flightPath(from: Point, to: Point): Point[] {
  return [0, 0.25, 0.5, 0.75, 1].map((t) => ({
    x: from.x + (to.x - from.x) * t + Math.sin(t * 9) * 26 * (1 - t),
    y: from.y + (to.y - from.y) * t - Math.sin(t * Math.PI) * 110,
  }));
}

/** Il centro della lanterna dello Studio, se si vede davvero: in finestra e non coperta da un'altra cosa. */
function visibleLantern(): Point | null {
  for (const lantern of document.querySelectorAll(".lantern")) {
    const r = lantern.getBoundingClientRect();
    if (r.width === 0) continue;
    const at = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    const top = document.elementFromPoint(at.x, at.y);
    // una card può stare sopra la sua lanterna: conta anche chi la contiene
    if (top && (lantern.contains(top) || top.contains(lantern))) return at;
  }
  return null;
}

const MOTE =
  '<svg viewBox="-14 -16 28 32">' +
  '<g transform="rotate(-34 -5 -7)"><ellipse class="ipo-mote-wing" cx="-5" cy="-7" rx="3.4" ry="7"/></g>' +
  '<g transform="rotate(34 5 -7)"><ellipse class="ipo-mote-wing" cx="5" cy="-7" rx="3.4" ry="7"/></g>' +
  '<ellipse class="ipo-mote-head" cy="-5" rx="3.6" ry="3"/><ellipse class="ipo-mote-body" cy="2" rx="4.4" ry="6.4"/></svg>';

/** Fa volare delle lucciole e chiama `done` quando sono sparite tutte. Restituisce come fermarle. */
function release(host: HTMLElement, flights: { frames: Keyframe[]; options: KeyframeAnimationOptions }[], done: () => void) {
  let left = flights.length;
  const animations = flights.map(({ frames, options }) => {
    const mote = document.createElement("div");
    mote.className = "ipo-mote";
    mote.innerHTML = MOTE;
    host.append(mote);
    // "backwards": chi parte dopo aspetta invisibile
    const animation = mote.animate(frames, { ...options, fill: "backwards" });
    animation.onfinish = () => {
      mote.remove();
      if (--left === 0) done();
    };
    return { animation, mote };
  });
  return () => {
    for (const { animation, mote } of animations) {
      animation.onfinish = null;
      animation.cancel();
      mote.remove();
    }
  };
}

const nothing = () => undefined;
const place = ({ x, y }: Point, scale: number) => `translate(${x}px, ${y}px) scale(${scale})`;

/** Cambio di pagina: la pagina nuova esce dal buio. */
export const dark: ThemeAnimation = {
  onPhone: true,
  run: (host, _at, done) => {
    const veil = document.createElement("div");
    veil.className = "ipo-dark";
    host.append(veil);
    const max = Math.hypot(host.clientWidth, host.clientHeight) * 0.62;
    const paint = (k: number) => {
      const r = darkRadius(k, max);
      veil.style.background = `radial-gradient(circle at 50% 42%, transparent ${r}px, currentColor ${r + 90}px)`;
    };
    let start: number | null = null;
    let frame = 0;
    const step = (now: number) => {
      start ??= now;
      const k = Math.min(1, (now - start) / DARK_MS);
      if (k === 1) {
        veil.remove();
        return done();
      }
      paint(k);
      frame = requestAnimationFrame(step);
    };
    paint(0);
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      veil.remove();
    };
  },
};

/** Attività completata: una lucciola vola alla lanterna, se si vede. Senza un punto di partenza (obiettivo raggiunto) sale dal basso. */
export const firefly: ThemeAnimation = {
  onPhone: true,
  run: (host, at, done) => {
    const lantern = visibleLantern();
    if (!lantern) {
      done();
      return nothing;
    }
    const path = flightPath(at ?? { x: host.clientWidth / 2, y: host.clientHeight }, lantern);
    const frames = path.map((p, i) => {
      const t = i / (path.length - 1);
      return { transform: place(p, 1.5 - t * 0.5), opacity: t === 1 ? 0.2 : 1 };
    });
    return release(host, [{ frames, options: { duration: FLY_MS, easing: "ease-in-out" } }], done);
  },
};

/** Fine ciclo: lo sciame esce dalla lanterna (o dal centro, se la lanterna non si vede) e si sparge. */
export const swarm: ThemeAnimation = {
  onPhone: false,
  run: (host, _at, done) => {
    const { clientWidth: w, clientHeight: h } = host;
    const from = visibleLantern() ?? { x: w / 2, y: h / 2 };
    const flights = Array.from({ length: SWARM }, (_, i) => {
      const to = { x: Math.random() * w, y: Math.random() * h * 0.7 };
      const middle = { x: (from.x + to.x) / 2 + Math.random() * 120 - 60, y: (from.y + to.y) / 2 - 60 };
      return {
        frames: [
          { transform: place(from, 0.3), opacity: 0 },
          { opacity: 1, offset: 0.12 },
          { transform: place(middle, 1.3), opacity: 1, offset: 0.5 },
          { transform: place({ x: to.x, y: to.y - 60 }, 0.7), opacity: 0 },
        ],
        options: { duration: 2000 + Math.random() * 600, delay: i * 26, easing: "ease-out" },
      };
    });
    return release(host, flights, done);
  },
};
