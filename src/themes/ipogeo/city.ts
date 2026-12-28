/**
 * La città in rovina dietro l'app: volte lontane, torri e cupola, radici in primo piano. Solo forme, niente DOM:
 * restituisce gli SVG da sovrapporre, che Scene.tsx disegna una volta sola ciascuno sul suo canvas. Il caso è pseudo-casuale con
 * un seme fisso, quindi la città è sempre la stessa.
 */
export interface SceneColors {
  far: string;
  mid: string;
  near: string;
  stroke: string;
  rim: string;
  window: string;
  /** contorno delle finestre: di giorno la loro luce da sola non stacca dalle torri */
  windowLine: string;
  /** finestre accese, col timer che corre */
  windowLit: string;
  /** l'alone attorno alle finestre accese */
  light: string;
}

export interface SceneLayers {
  far: string;
  town: string;
  roots: string;
  /** Le luci, a parte perché si accendono e tremolano: solo il riquadro `LIT_BOX`. */
  townLit: string;
  /** Due gruppi, che tremolano con tempi diversi. */
  townHalos: [string, string];
  lampsLit: string;
  lampsHalo: string;
}

/** Misura del disegno: riempie il riquadro ancorato in alto a destra (`slice`), dove sta la città. */
const VIEW_W = 1400;
const VIEW_H = 920;
/** Dove stanno tutte le finestre, aloni compresi: in alto, fino al bordo destro del disegno. */
export const LIT_BOX = { x: 690, y: 0, w: VIEW_W - 690, h: 320 } as const;
/** Le figure finiscono oltre il fondo del disegno. */
const FLOOR = VIEW_H;

/** Le lanterne appese tra le radici: x, y, grandezza. */
const HANGING_LAMPS = [
  [806, 66, 1],
  [1168, 34, 0.85],
  [1296, 58, 1],
] as const;

function randomFrom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

/** Pixel per unità del disegno, in un riquadro di questa misura (`xMaxYMin slice`). */
export function sceneScale(width: number, height: number): number {
  return Math.max(width / VIEW_W, height / VIEW_H);
}

export interface DustSpeck {
  /** posizione di partenza, in % della scena */
  left: number;
  top: number;
  /** secondi già passati del suo giro */
  elapsed: number;
}

/** La polvere che cade, sempre la stessa. */
export function dustSpecks(count = 16): DustSpeck[] {
  const random = randomFrom(23);
  return Array.from({ length: count }, () => ({ left: 30 + random() * 68, top: random() * 34, elapsed: random() * 14 }));
}

/** `width` e `height`: i pixel veri del canvas, così l'SVG si disegna nitido a quella misura. Sul telefono (`phone`) la barra in alto è bassa: radici più corte e niente lanterne. */
export function citySvg(c: SceneColors, width: number, height: number, phone: boolean): SceneLayers {
  const random = randomFrom(11);
  const ink = `stroke="${c.stroke}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"`;
  let clips = 0;

  const lit = { town: [] as string[], lamps: [] as string[] };
  const halos = { town: [] as string[], lamps: [] as string[] };
  /** Una finestra spenta nel disegno, la stessa accesa e il suo alone tra le luci. */
  const archWindow = (x: number, y: number, s: number, where: "town" | "lamps" = "town") => {
    const shape = `stroke="${c.windowLine}" stroke-width="1.2" d="M${x - 4 * s} ${y + 11 * s}V${y - 3 * s}Q${x - 3 * s} ${y - 10 * s} ${x} ${y - 15 * s}Q${x + 3 * s} ${y - 10 * s} ${x + 4 * s} ${y - 3 * s}V${y + 11 * s}Z"`;
    lit[where].push(`<path fill="${c.windowLit}" ${shape}/>`);
    halos[where].push(`<circle cx="${x}" cy="${y}" r="${34 * s}" fill="url(#halo)"/>`);
    return `<path fill="${c.window}" ${shape}/>`;
  };

  /** Una sagoma incisa: tratteggio sul lato in ombra, piccoli colpi di luce sull'altro, contorno a inchiostro. */
  const engraved = (d: string, x: number, y: number, w: number, h: number) => {
    const id = `h${clips++}`;
    let shade = "";
    for (let i = 0; i < h / 7; i++) {
      const k = w * (0.28 + random() * 0.3);
      shade += `M${x + w} ${y + i * 7}q${-k * 0.5} ${6 + random() * 4} ${-k} ${3 + random() * 5}`;
    }
    let edge = "";
    for (let i = 0; i < h / 22; i++) edge += `M${x + w * 0.04} ${y + i * 22 + random() * 9}l${w * (0.06 + random() * 0.1)} ${2 + random() * 3}`;
    return (
      `<clipPath id="${id}"><path d="${d}"/></clipPath><path fill="${c.mid}" d="${d}"/>` +
      `<g clip-path="url(#${id})"><path fill="none" stroke="${c.stroke}" stroke-width="1.5" d="${shade}"/><path fill="none" stroke="${c.rim}" stroke-width="1.3" opacity=".5" d="${edge}"/></g>` +
      `<path fill="none" ${ink} d="${d}"/>`
    );
  };

  /** Torre: guglia storta, costole sporgenti, finestre strette. `base` è dove poggia, `n` le finestre. */
  const tower = (x: number, base: number, w: number, h: number, n: number) => {
    const t = base - h;
    let g = engraved(
      `M${x - w / 2} ${FLOOR}L${x - w * 0.42} ${t + h * 0.36}L${x - w * 0.6} ${t + h * 0.31}L${x - w * 0.24} ${t + h * 0.2}Q${x - w * 0.08} ${t + h * 0.1} ${x + w * 0.05} ${t}Q${x + w * 0.1} ${t + h * 0.12} ${x + w * 0.27} ${t + h * 0.2}L${x + w * 0.6} ${t + h * 0.3}L${x + w * 0.42} ${t + h * 0.36}L${x + w / 2} ${FLOOR}Z`,
      x - w * 0.6,
      t,
      w * 1.2,
      FLOOR - t
    );
    for (let i = 1; i < 4; i++) {
      const y = t + h * (0.36 + i * 0.2);
      g += `<path fill="${c.mid}" ${ink} d="M${x - w * 0.44} ${y}q${-w * 0.3} -4 ${-w * 0.42} ${-h * 0.13}q${w * 0.06} ${h * 0.16} ${w * 0.42} ${h * 0.17}M${x + w * 0.44} ${y}q${w * 0.3} -4 ${w * 0.42} ${-h * 0.13}q${-w * 0.06} ${h * 0.16} ${-w * 0.42} ${h * 0.17}"/>`;
    }
    for (let i = 0; i < n; i++) g += archWindow(x + (i % 2 ? w * 0.12 : -w * 0.14), t + h * (0.46 + i * 0.2), 0.72);
    return g;
  };

  /** Cupola: un guscio enorme, spaccato, con le costole a vista. */
  const dome = (x: number, base: number, w: number, h: number) => {
    const t = base - h;
    let ribs = "";
    for (let i = 0; i < 6; i++) {
      const a = x + w * (0.1 + i * 0.07);
      ribs += `M${a} ${t + 8 + i * i * 2.6}Q${a + w * 0.1} ${t + h * 0.4} ${a + w * 0.07} ${base}`;
    }
    const shell = engraved(
      `M${x - w / 2} ${FLOOR}V${base}Q${x - w * 0.52} ${t + h * 0.2} ${x - w * 0.06} ${t}L${x + w * 0.02} ${t + h * 0.13}L${x - w * 0.02} ${t + h * 0.24}L${x + w * 0.12} ${t + h * 0.36}L${x + w * 0.07} ${t + h * 0.52}L${x + w * 0.22} ${t + h * 0.66}L${x + w * 0.2} ${t + h * 0.8}L${x + w * 0.5} ${base}V${FLOOR}Z`,
      x - w / 2,
      t,
      w,
      FLOOR - t
    );
    return (
      `<path fill="none" stroke="${c.mid}" stroke-width="9" stroke-linecap="round" d="${ribs}"/>${shell}` +
      `<path fill="none" ${ink} d="M${x - w * 0.4} ${base - h * 0.34}Q${x - w * 0.2} ${base - h * 0.5} ${x + w * 0.09} ${base - h * 0.44}M${x - w * 0.3} ${base - h * 0.64}Q${x - w * 0.16} ${base - h * 0.76} ${x} ${base - h * 0.72}"/>` +
      archWindow(x - w * 0.3, base - h * 0.2, 0.95) +
      archWindow(x - w * 0.14, base - h * 0.23, 0.95) +
      archWindow(x + w * 0.03, base - h * 0.2, 0.95) +
      archWindow(x - w * 0.17, base - h * 0.57, 0.7)
    );
  };

  const hangingLamp = (x: number, h: number, s: number) =>
    `<path fill="none" ${ink} stroke-dasharray="7 5" d="M${x} -6V${h}"/><path fill="${c.near}" d="M${x - 10 * s} ${h + 5 * s}L${x} ${h - 9 * s}L${x + 10 * s} ${h + 5 * s}L${x + 7 * s} ${h + 27 * s}L${x} ${h + 36 * s}L${x - 7 * s} ${h + 27 * s}Z"/>` +
    archWindow(x, h + 16 * s, 0.62 * s, "lamps");

  let vaults = "";
  for (let i = 0; i < 8; i++) {
    const x = i * 200 - 30;
    const k = 20 + random() * 60;
    vaults += `M${x - 13} ${FLOOR}V${190 + k}Q${x - 10} ${70 + k} ${x + 100} ${-10 + k}Q${x + 210} ${70 + k} ${x + 187} ${190 + k}V${FLOOR}H${x + 171}V${210 + k}Q${x + 176} ${110 + k} ${x + 100} ${34 + k}Q${x + 22} ${110 + k} ${x + 17} ${210 + k}V${FLOOR}Z`;
  }
  let hanging = "";
  for (let i = 0; i < 26; i++) {
    const x = i * 56 + random() * 30;
    const h = 16 + random() * random() * (i > 10 ? 120 : 46);
    const b = random() * 24 - 12;
    hanging += `M${x - 15} -6Q${x - 4} ${h * 0.5} ${x + b} ${h}Q${x + 7} ${h * 0.4} ${x + 17} -6Z`;
  }
  let spikes = "";
  for (let i = 0; i < 46; i++) {
    const x = i * 31 + random() * 18;
    const h = 30 + random() * 90;
    const b = random() * 50 - 25;
    spikes += `M${x - 4} ${FLOOR}Q${x} ${FLOOR - h * 0.6} ${x + b} ${FLOOR - 20 - h}Q${x + 6} ${FLOOR - h * 0.5} ${x + 5} ${FLOOR}Z`;
  }
  // Nel mockup qui la stessa sequenza disegna la polvere: si salta per avere le stesse torri.
  for (let i = 0; i < 48; i++) random();

  const svg = (content: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${VIEW_W} ${VIEW_H}" preserveAspectRatio="xMaxYMin slice">${content}</svg>`;
  // I bordi tremati dell'incisione: è la parte costosa, per questo la città si disegna una volta sola.
  const tremble = `<filter id="ink" x="-2%" y="-2%" width="104%" height="104%"><feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="2" seed="4"/><feDisplacementMap in="SourceGraphic" scale="4.5"/></filter>`;
  const buildings = tower(742, 262, 50, 150, 1) + tower(1236, 262, 74, 222, 2) + dome(1050, 248, 264, 176) + tower(872, 262, 58, 196, 2) + tower(1352, 270, 66, 176, 2);
  const lamps = phone ? "" : HANGING_LAMPS.map(([x, h, s]) => hangingLamp(x, h, s)).join("");
  // Le luci coprono solo il loro riquadro, alla stessa scala del resto.
  const scale = sceneScale(width, height);
  const box = LIT_BOX;
  const lights = (content: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="${box.w * scale}" height="${box.h * scale}" viewBox="${box.x} ${box.y} ${box.w} ${box.h}">${content}</svg>`;
  const gradient = `<defs><radialGradient id="halo"><stop offset="0" stop-color="${c.light}" stop-opacity=".6"/><stop offset=".45" stop-color="${c.light}" stop-opacity=".22"/><stop offset="1" stop-color="${c.light}" stop-opacity="0"/></radialGradient></defs>`;
  const every2nd = (from: number) => lights(gradient + halos.town.filter((_, i) => i % 2 === from).join(""));
  return {
    townLit: lights(`<defs>${tremble}</defs><g filter="url(#ink)">${lit.town.join("")}</g>`),
    townHalos: [every2nd(0), every2nd(1)],
    lampsLit: lights(lit.lamps.join("")),
    lampsHalo: lights(gradient + halos.lamps.join("")),
    far: svg(`<path fill="${c.far}" d="${vaults}"/>`),
    town: svg(`<defs>${tremble}</defs><g filter="url(#ink)">${buildings}</g>`),
    roots: svg(
      `<path fill="${c.near}" d="${hanging}"${phone ? ' transform="translate(0 -52)"' : ""}/>${lamps}<path fill="${c.near}" d="${spikes}"/>`
    ),
  };
}
