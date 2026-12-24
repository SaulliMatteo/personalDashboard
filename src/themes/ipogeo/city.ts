/**
 * La città in rovina dietro l'app: volte lontane, torri e cupola, radici in primo piano. Solo forme, niente DOM:
 * restituisce tre SVG da sovrapporre, che Scene.tsx disegna una volta sola su un canvas. Il caso è pseudo-casuale con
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
}

export interface SceneLayers {
  far: string;
  town: string;
  roots: string;
}

/** Misura del disegno: riempie il riquadro ancorato in alto a destra (`slice`), dove sta la città. */
const VIEW_W = 1400;
const VIEW_H = 920;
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

/** `width` e `height`: i pixel veri del canvas, così l'SVG si disegna nitido a quella misura. Sul telefono (`phone`) la barra in alto è bassa: radici più corte e niente lanterne. */
export function citySvg(c: SceneColors, width: number, height: number, phone: boolean): SceneLayers {
  const random = randomFrom(11);
  const ink = `stroke="${c.stroke}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"`;
  let clips = 0;

  const archWindow = (x: number, y: number, s: number) =>
    `<path fill="${c.window}" stroke="${c.windowLine}" stroke-width="1.2" d="M${x - 4 * s} ${y + 11 * s}V${y - 3 * s}Q${x - 3 * s} ${y - 10 * s} ${x} ${y - 15 * s}Q${x + 3 * s} ${y - 10 * s} ${x + 4 * s} ${y - 3 * s}V${y + 11 * s}Z"/>`;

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
    archWindow(x, h + 16 * s, 0.62 * s);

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
  // La polvere del mockup (fase del movimento) usa la stessa sequenza: si salta per avere le stesse torri.
  for (let i = 0; i < 48; i++) random();

  const svg = (content: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${VIEW_W} ${VIEW_H}" preserveAspectRatio="xMaxYMin slice">${content}</svg>`;
  // I bordi tremati dell'incisione: è la parte costosa, per questo la città si disegna una volta sola.
  const tremble = `<filter id="ink" x="-2%" y="-2%" width="104%" height="104%"><feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="2" seed="4"/><feDisplacementMap in="SourceGraphic" scale="4.5"/></filter>`;
  const buildings = tower(742, 262, 50, 150, 1) + tower(1236, 262, 74, 222, 2) + dome(1050, 248, 264, 176) + tower(872, 262, 58, 196, 2) + tower(1352, 270, 66, 176, 2);
  return {
    far: svg(`<path fill="${c.far}" d="${vaults}"/>`),
    town: svg(`<defs>${tremble}</defs><g filter="url(#ink)">${buildings}</g>`),
    roots: svg(
      `<path fill="${c.near}" d="${hanging}"${phone ? ' transform="translate(0 -52)"' : ""}/>${phone ? "" : HANGING_LAMPS.map(([x, h, s]) => hangingLamp(x, h, s)).join("")}<path fill="${c.near}" d="${spikes}"/>`
    ),
  };
}
