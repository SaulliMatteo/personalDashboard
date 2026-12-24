import type { EmotionId, GlyphId } from "../engine/face";
import { aimPos, kernelPos, planePos, type CostumeId, type PoseId } from "../engine/poses";

/**
 * I pezzi della falena (Pixy di Ipogeo), dal mockup "Tema Ipogeo": espressioni, oggetti e simboli. Solo dati e piccoli
 * movimenti; la pittura sta in mothRenderer.ts. Le misure sono quelle del disegno del mockup: riquadro largo 160, da
 * y = -16 a 180, testa intorno a (80, 59).
 */

/** Colori della falena: token `--pixy-*` del tema. "light" (occhi, brace, luci) è il colore della faccia. */
export const MOTH_TOKENS = ["line", "ink", "soft", "card", "card2", "body", "body2", "head", "lilac", "glow", "mark", "rim", "shadow"] as const;
export type MothColor = (typeof MOTH_TOKENS)[number] | "light";

// ----------------------------------------------------------------- tracciati

/** Un tracciato SVG riempito, contornato o tutti e due. */
export interface Ink {
  d: string;
  fill?: MothColor;
  stroke?: MothColor;
  width?: number;
}

/** Forma piena col contorno. */
const H = (d: string, fill: MothColor = "body2", width = 2): Ink => ({ d, fill, stroke: "line", width });
/** Solo tratto. */
const T = (d: string, stroke: MothColor = "line", width = 1.6): Ink => ({ d, stroke, width });
const circle = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
/** Punto pieno, senza e con contorno. */
const D = (cx: number, cy: number, r: number, fill: MothColor): Ink => ({ d: circle(cx, cy, r), fill });
const O = (cx: number, cy: number, r: number, fill: MothColor, width = 2): Ink => H(circle(cx, cy, r), fill, width);

// ----------------------------------------------------------------- espressioni

export interface EyeSpec {
  /** Forma speciale: arco in su (contento), arco in giù (chiuso), cuore. Senza: un ovale acceso. */
  shape?: "up" | "down" | "heart";
  /** Semiassi dell'ovale. */
  rx?: number;
  ry?: number;
  /** Inclinazione in gradi: negativa = angolo interno più basso (deciso), positiva = triste. */
  tilt?: number;
  /** Quanto è alto l'arco in su. */
  arc?: number;
}

export interface MothExpression extends EyeSpec {
  /** Occhio sinistro e destro (di chi guarda), se diversi. */
  left?: EyeSpec;
  right?: EyeSpec;
  /** Piega delle antenne in gradi: 0 = dritte, oltre 40 = abbassate. `antennaRight` solo se è diversa. */
  antenna?: number;
  antennaRight?: number;
  /** Quanto è accesa la brace nel petto, 0..1. */
  ember?: number;
  /** Chiuso nelle ali. */
  wrap?: boolean;
}

export const DEFAULT_EYE = { rx: 8, ry: 6, tilt: -16, arc: 1 };
export const DEFAULT_EMBER = 0.75;

/** Senza bocca: parlano occhi, antenne e brace. Lo sguardo e i movimenti arrivano dall'animatore. */
export const MOTH_EXPRESSIONS: Record<EmotionId, MothExpression> = {
  neutral: {},
  happy: { shape: "up", ember: 0.95, antenna: -4 },
  laugh: { shape: "up", arc: 1.3, ember: 1, antenna: -14 },
  love: { shape: "heart", ember: 1, antenna: -6 },
  surprised: { rx: 7.5, ry: 10, tilt: 0, antenna: -16 },
  wink: { left: { shape: "up" }, right: { shape: "down" }, antenna: -4 },
  curious: { left: { ry: 8 }, right: { ry: 4.5 }, antenna: -14, antennaRight: 16 },
  confused: { left: { ry: 4, tilt: 14 }, right: { ry: 8, tilt: -6 }, antenna: 48, antennaRight: -10 },
  sad: { ry: 4, tilt: 24, antenna: 62, ember: 0.25 },
  angry: { ry: 4.4, tilt: -32, antenna: 26, ember: 1 },
  sleepy: { ry: 2.4, tilt: 5, antenna: 40, ember: 0.4 },
  sleep: { shape: "down", antenna: 46, ember: 0.35, wrap: true },
  shy: { ry: 4, tilt: 14, antenna: 34, wrap: true, ember: 0.6 },
  excited: { rx: 9.5, ry: 9, tilt: 0, antenna: -16, ember: 1 },
  proud: { shape: "up", arc: 0.8, antenna: -10, ember: 1 },
  focused: { ry: 3.6, tilt: -14 },
  relaxed: { ry: 4, tilt: 8, antenna: 12 },
  watching: { rx: 8.5, ry: 7.5, tilt: -6, antenna: -6 },
  bored: { ry: 2.8, tilt: 0, antenna: 38, ember: 0.45 },
  serious: { ry: 3.8, tilt: -10, antenna: 6 },
  hot: { ry: 3.2, tilt: 12, antenna: 52, ember: 1 },
  cold: { ry: 4.6, tilt: 16, antenna: 34, ember: 0.28, wrap: true },
  determined: { ry: 4.8, tilt: -26, ember: 0.95, antenna: 4 },
  talking: { ry: 5, tilt: -4, antenna: -4, ember: 1 },
  aim: { left: { shape: "down" }, right: { rx: 8.5, ry: 7.5, tilt: -8 }, antenna: 10 },
};

/** Pose con un'espressione ritoccata. */
export const MOTH_POSE_TWEAKS: Partial<Record<PoseId, MothExpression>> = {
  // un'antenna su e una giù: ti tiene d'occhio
  guard_glare: { ry: 3, tilt: -9, antenna: 12, antennaRight: 44, ember: 0.7 },
};

// ----------------------------------------------------------------- oggetti

/** Il pennello che gli oggetti ricevono: `ink` dipinge, `at` sposta, ruota o scala quello che si dipinge dentro. */
export interface MothBrush {
  ink: (parts: readonly Ink[], alpha?: number) => void;
  at: (move: { x?: number; y?: number; turn?: number; scaleY?: number; about?: [number, number] }, paint: () => void) => void;
  /** Alone di luce. */
  halo: (cx: number, cy: number, r: number, alpha?: number) => void;
}

/**
 * Fermo (una lista di tracciati) o che si muove: `t` = tempo del costume in secondi, `value` = avanzamento 0..1.
 * Con `t` = 0 (miniature, animazioni spente) si disegna come nel mockup.
 */
type Drawing = readonly Ink[] | ((b: MothBrush, t: number, value: number | null) => void);

export interface MothObject {
  /** Sulla testa: si ingrandisce con lei nel disegno semplificato. */
  head?: Drawing;
  /** Davanti al corpo o di lato. */
  body?: Drawing;
  /** Sotto il collo di pelo (la coperta). */
  under?: Drawing;
  /** Copricapo: tiene basse le antenne. */
  hat?: boolean;
  /** Tiene le ali chiuse. */
  wrap?: boolean;
}

const BOOK = H("M80 134Q62 124 42 130V152Q62 146 80 157Q98 146 118 152V130Q98 124 80 134V157");
const book = (mark: string): MothObject => ({ body: [BOOK, T(mark, "light", 2)] });
const EARS = "M42 52h10v22h-10q-6 -11 0 -22ZM118 52h-10v22h10q6 -11 0 -22Z";
const BAND = T("M48 62Q44 26 80 26T112 62", "ink", 4);

const SWORD = [H("M128 34l7 9l-3 78h-8l-3 -78Z", "lilac"), H("M112 120h32l-3 7h-26ZM125 127h6v20h-6Z"), T("M128 46v68", "head", 1.2)];
const PICKAXE = [H("M122 60l7 3l-26 92l-7 -3Z"), H("M94 58Q126 38 152 74Q126 58 94 58Z", "lilac")];
const FLAME = [
  H("M58 36Q50 20 60 6Q62 18 70 20Q68 2 82 -10Q82 8 92 16Q98 12 98 4Q112 20 102 36Q80 26 58 36Z", "light"),
  T("M74 28q2 -8 8 -12q0 8 6 12", "glow", 2),
];
const FLAKES = T("M20 20v14M13 27h14M15 22l10 10M25 22l-10 10M140 40v12M134 46h12M136 42l8 8M144 42l-8 8M12 96v10M7 101h10M150 104v10M145 109h10", "lilac", 1.8);
const SCARF = H("M50 78Q80 96 110 78L112 90Q80 108 48 90ZM98 92l8 26l-12 2l-6 -26Z", "lilac");
const PLANE = [H("M104 26L152 6L134 46L126 32Z"), T("M152 6L126 32M96 40l-14 8M106 48l-8 8", "mark", 1.8)];
const CROSSHAIR = [T("M112 40a18 18 0 1 0 36 0a18 18 0 1 0 -36 0M130 14v14M130 52v14M104 40h14M142 40h14", "mark", 2.2)];
const TEARS = [H("M62 74q6 10 0 14q-6 -4 0 -14ZM98 74q6 10 0 14q-6 -4 0 -14Z", "lilac")];
const TEARS_LOW = [H("M60 96q4 7 0 10q-4 -3 0 -10ZM100 96q4 7 0 10q-4 -3 0 -10Z", "lilac")];
const BUBBLE = [H("M114 8h38v26h-22l-9 9v-9h-7Z")];
const BUCKET = [H("M58 130h44l-6 30H64Z"), T("M70 130l2 30M80 130v30M90 130l-2 30", "light", 2.4)];
const POPCORN = [[62, 127], [71, 122], [81, 125], [90, 121], [98, 127]].map(([x, y]) => O(x, y, 6, "card", 1.5));
const KERNEL = [O(0, 0, 6, "card", 1.5)];
const STAR = [H("M132 0Q134 18 152 20Q134 22 132 42Q130 22 112 20Q130 18 132 0Z", "light")];
const STAR_SMALL = [T("M150 40v8M146 44h8", "light", 2)];
const SCREEN = [H("M56 128h48v28H56Z")];
const WAVES = [T("M69 134q-6 8 0 16M91 134q6 8 0 16M63 131q-9 11 0 22M97 131q9 11 0 22", "light", 1.8)];
const BAR = "M0 0h7v-10h-7Z";
const CONFETTI: [number, number, MothColor][] = [
  [14, 20, "light"], [30, 2, "lilac"], [54, -6, "light"], [108, -4, "lilac"], [132, 8, "light"],
  [148, 30, "lilac"], [8, 60, "lilac"], [152, 70, "light"], [20, 100, "light"], [142, 104, "lilac"],
];
const CONFETTO: Partial<Record<MothColor, readonly Ink[]>> = {
  light: [{ d: "M0 0l7 2l-2 7l-7 -2Z", fill: "light" }],
  lilac: [{ d: "M0 0l7 2l-2 7l-7 -2Z", fill: "lilac" }],
};
const FIREFLY = [
  H("M-3 -2C-11 -5 -12 -13 -9 -14C-4 -14 -1 -8 -3 -2ZM3 -2C11 -5 12 -13 9 -14C4 -14 1 -8 3 -2Z", "card2", 1.2),
  H("M-3.6 -5a3.6 3 0 1 0 7.2 0a3.6 3 0 1 0 -7.2 0Z", "head", 1.2),
  { d: "M-4.4 2a4.4 6.4 0 1 0 8.8 0a4.4 6.4 0 1 0 -8.8 0Z", fill: "light" } as Ink,
];

/** Da punti della faccia (dove guarda l'animatore) a misure della falena: x intorno a 80, y intorno agli occhi. */
const fromFace = ([x, y]: [number, number], kx: number, ky: number): [number, number] => [80 + (x - 15) * kx, 58 + (y - 8.5) * ky];

export const MOTH_OBJECTS: Record<CostumeId, MothObject> = {
  // --- Meteo
  flame: {
    hat: true,
    head: (b, t) => b.at({ scaleY: 1 + Math.sin(t * 8) * 0.06, turn: Math.sin(t * 5.3) * 2, about: [80, 36] }, () => b.ink(FLAME)),
  },
  snow: {
    body: (b, t) => {
      b.at({ y: Math.sin(t * 1.4) * 3, x: Math.sin(t * 0.9) * 1.5 }, () => b.ink([FLAKES]));
      b.ink([SCARF]);
    },
  },

  // --- Notte
  nightcap: {
    hat: true,
    head: [H("M50 46Q58 6 104 14Q132 22 130 52Q118 38 108 44Q80 32 50 46Z", "lilac"), O(130, 56, 6, "card"), T("M60 34q22 -10 44 0M72 20q14 -4 26 2", "head", 1.4)],
  },
  blanket: {
    wrap: true,
    under: [H("M10 170Q8 112 44 96Q80 110 116 96Q152 112 150 170Z", "lilac"), T("M22 128q58 16 116 0M16 148q64 16 128 0M52 104l-8 64M80 108v62M108 104l8 64", "head", 1.4)],
  },

  // --- Studio
  book: { body: [BOOK, T("M50 136q12 -2 22 3M50 142q12 -2 22 3M110 136q-12 -2 -22 3M110 142q-12 -2 -22 3", "line", 1.3)] },
  book_math: book("M52 139h12M58 133v12M96 135l10 9M106 135l-10 9"),
  book_science: book("M55 131h7M57 131v5l-5 9h13l-5 -9v-5M96 140a7 4 0 1 0 14 0a7 4 0 1 0 -14 0M103 133v14"),
  book_lang: book("M51 146l6 -13l6 13M53 142h8M97 136q8 -2 8 9M105 140q-9 -2 -9 3q2 4 9 0"),
  book_history: book("M50 133h15M52 136v9M57 136v9M62 136v9M50 147h15M97 145q0 -12 7 -12t7 10"),
  book_art: book("M51 146l9 -9M60 137q0 -5 6 -5q0 6 -6 5M98 141a5 5 0 1 0 10 0a5 5 0 1 0 -10 0"),
  book_code: book("M57 134l-6 5l6 6M63 134l5 5M98 145l6 -12M108 134l5 5l-5 6"),

  // --- App per tipo
  headphones: { head: [BAND, H(EARS, "light")] },
  headset: { head: [BAND, H(EARS), T("M46 74q2 14 20 14", "ink", 2.4), D(68, 88, 4, "light")] },
  chat: {
    body: (b, t) => {
      b.ink(BUBBLE);
      const step = Math.floor(t * 2.5) % 4;
      [124, 133, 142].forEach((x, i) => b.ink([D(x, 21, 2.6, "light")], i < step || t === 0 ? 1 : 0.3));
    },
  },
  glasses: { head: [T("M55 60a12 11 0 1 0 24 0a12 11 0 1 0 -24 0M81 60a12 11 0 1 0 24 0a12 11 0 1 0 -24 0M79 59h2M55 58l-6 -3M105 58l6 -3", "ink", 2.4)] },
  beret: {
    hat: true,
    head: [H("M46 42Q40 18 78 18Q124 16 116 40Q82 30 46 42Z", "lilac"), T("M82 18l3 -8", "ink", 3)],
    body: [H("M116 138l22 -26l6 5l-22 26q-8 5 -10 -1q0 -2 4 -4Z", "light")],
  },
  gamepad: {
    body: (b, t) => {
      b.ink([H("M52 134Q80 126 108 134Q122 152 112 157Q104 156 98 148H62Q56 156 48 157Q38 152 52 134Z"), T("M58 141h10M63 136v10", "light", 2.4)]);
      const press = t === 0 ? 2 : Math.floor(t * 3) % 3;
      b.ink([D(98, 137, 2.6, "light")], press === 0 ? 0.35 : 1);
      b.ink([D(104, 143, 2.6, "light")], press === 1 ? 0.35 : 1);
    },
  },
  scroll: { body: [H("M46 126h68v32H46Z"), H("M42 122h76v8H42ZM42 154h76v8H42Z", "card2"), T("M54 137h50M54 143h42M54 149h48", "line", 1.4)] },

  // --- App specifiche
  sword: { body: (b, t) => b.at({ turn: Math.sin(t * 1.6) * 5, about: [128, 124] }, () => b.ink(SWORD)) },
  opera: { body: [H("M80 124a17 17 0 1 0 .1 0Z"), H("M80 129l5 12l-5 12l-5 -12Z", "light"), T("M80 126v2M80 154v2M65 141h2M93 141h2", "ink", 1.8)] },
  pickaxe: { body: (b, t) => b.at({ turn: Math.sin(t * 3) * 9, about: [100, 152] }, () => b.ink(PICKAXE)) },
  crosshair: {
    body: (b, t) => {
      if (t === 0) return b.ink(CROSSHAIR);
      const [x, y] = fromFace(aimPos(t), 4, 4);
      b.at({ x: x - 130, y: y - 40 }, () => b.ink(CROSSHAIR));
    },
  },
  popcorn: {
    body: (b, t) => {
      b.ink(BUCKET);
      const [x, y] = kernelPos(t);
      b.at({ x: 80 + (x - 15) * 3, y: 122 - (12 - y) * 5 }, () => b.ink(KERNEL));
      b.ink(POPCORN);
    },
  },
  play: { body: [H("M54 126h52v34H54Z"), H("M73 133l18 10l-18 10Z", "light")] },
  live: {
    body: (b, t) => {
      b.ink(SCREEN);
      b.ink([D(80, 142, 6, "light")], Math.sin(t * 4) >= 0 ? 1 : 0.4);
      b.ink(WAVES, 1 - ((t * 0.8) % 1) * 0.7);
    },
  },
  webcam: {
    head: [H("M66 6h28v20H66Z"), O(80, 16, 6, "light"), T("M80 26v6", "line", 3)],
    body: [H("M44 132h72v26H44Z"), T("M80 158v6M66 165h28", "line", 2.4)],
  },
  plane: {
    body: (b, t) => {
      if (t === 0) return b.ink(PLANE);
      const [px, py] = planePos(t);
      const p = (px + 6) / 46;
      // attraversa il riquadro, sfumato all'ingresso e all'uscita
      const alpha = Math.min(1, p * 8, (1 - p) * 8);
      b.at({ x: (p - 0.5) * 100 - 48, y: (py + 5) * 3 }, () => b.ink(PLANE, alpha));
    },
  },
  sheet: {
    body: (b, t) => {
      b.ink([H("M52 124h56v36H52Z", "card2")]);
      const cell = Math.floor(t * 1.5) % 12;
      const [x0, x1] = [[52, 66], [66, 88], [88, 108]][cell % 3];
      b.ink([{ d: `M${x0} ${124 + Math.floor(cell / 3) * 9}h${x1 - x0}v9h${x0 - x1}Z`, fill: "light" }]);
      b.ink([T("M52 133h56M52 142h56M52 151h56M66 124v36M88 124v36", "line", 1.4)]);
    },
  },
  slides: {
    body: [H("M108 2h48v32h-48Z", "card2"), T("M132 34v8M122 46l10 -5l10 5", "line", 2), T("M118 27v-8M128 27v-16M138 27v-11M148 27v-19", "light", 3.4)],
  },
  cube: {
    body: (b, t) =>
      b.at({ y: Math.sin(t * 1.2) * 2 }, () => b.ink([H("M134 2l18 10v20l-18 10l-18 -10V12Z"), H("M134 2l18 10l-18 10l-18 -10Z", "light"), T("M134 22v20", "line", 2)])),
  },
  equalizer: {
    body: (b, t) =>
      [14, 26, 20, 32, 18, 24].forEach((h, i) => {
        const k = t === 0 ? 1 : 0.7 + 0.3 * Math.sin(t * 6.3 + i * 1.45);
        b.at({ x: 50 + i * 10.5, y: 160, scaleY: (h / 10) * k, about: [0, 0] }, () => b.ink([{ d: BAR, fill: "light" }]));
      }),
  },
  ai: {
    body: (b, t) => {
      b.ink(STAR, 0.65 + 0.35 * Math.cos(t * 1.6));
      b.ink(STAR_SMALL, 0.65 - 0.35 * Math.cos(t * 1.6));
    },
  },
  folder: { body: [H("M50 128h22l5 6h34v26H50Z"), H("M46 140h60l6 20H52Z", "card2")] },

  // --- Video
  scared: { body: [T("M28 30l-10 -10M20 46H6M132 30l10 -10M140 46h14", "mark", 2.6)] },
  tears: {
    head: (b, t) => b.at({ y: ((t * 0.7) % 1) * 8 }, () => b.ink(TEARS, t === 0 ? 1 : 1 - ((t * 0.7) % 1) * 0.8)),
    body: (b, t) => b.at({ y: ((t * 0.7 + 0.5) % 1) * 8 - (t === 0 ? 4 : 0) }, () => b.ink(TEARS_LOW, t === 0 ? 1 : 1 - ((t * 0.7 + 0.5) % 1) * 0.8)),
  },
  glasses3d: { head: [H("M50 50h60v20H86l-6 -8l-6 8H50Z", "card2"), H("M54 54h20v12H54Z", "glow"), H("M86 54h20v12H86Z", "lilac")] },
  progress: {
    body: (b, t, value) => {
      const p = Math.max(0, Math.min(1, value ?? (t === 0 ? 0.6 : (t % 24) / 24)));
      b.ink([H("M38 142h84v12H38Z", "card2")]);
      if (p > 0.01) b.ink([H(`M40 144h${(80 * p).toFixed(1)}v8H40Z`, "light")]);
    },
  },
  pause: { body: [H("M58 124h44v36H58Z"), H("M70 131h6v22h-6ZM84 131h6v22h-6Z", "light")] },
  hourglass: {
    body: (b, t) => {
      b.ink([H("M119 88h30v5h-30ZM119 134h30v5h-30Z"), H("M122 93h24q0 12 -10 20q10 8 10 21h-24q0 -13 10 -21q-10 -8 -10 -20Z", "card2")]);
      const p = (t % 6) / 6;
      b.at({ scaleY: 0.35 + 0.65 * p, about: [134, 134] }, () => b.ink([H("M126 134q8 -12 16 0Z", "light")]));
      b.at({ scaleY: 1 - 0.65 * p, about: [134, 110] }, () => b.ink([H("M128 101h12q-2 6 -6 9q-4 -3 -6 -9Z", "light")]));
      b.ink([T("M134 112v14", "light", 1.6)]);
    },
  },
  confetti: {
    body: (b, t) =>
      CONFETTI.forEach(([x, y, color], i) => {
        // fermi quando le animazioni sono spente
        const p = t === 0 ? 0.3 : (t / 1.8 + i / 6) % 1;
        b.at({ x, y: y - 14 + p * 54 }, () => b.ink(CONFETTO[color] ?? [], p < 0.8 ? 1 : (1 - p) / 0.2));
      }),
  },
};

/** Pose che nel mockup hanno un oggetto ma nell'app non hanno un costume. `t` = secondi. */
export const MOTH_POSE_OBJECTS: Partial<Record<PoseId, MothObject>> = {
  react_greet: {
    body: (b, t) =>
      b.at({ turn: t === 0 ? 0 : -6 + Math.sin(t * 9) * 6, about: [116, 116] }, () =>
        b.ink([H("M112 104Q126 80 140 50L145 62L153 60L150 72L158 76Q146 104 126 124Z", "body"), T("M118 104Q134 84 146 62M124 110Q140 94 151 76", "line", 1.2)])
      ),
  },
  react_welcome: {
    body: (b, t) => {
      b.ink([T("M130 72v14", "line", 2), H("M120 92L130 84L140 92L137 114L130 120L123 114Z"), H("M126 96h8v12h-8Z", "light")]);
      b.halo(130, 102, 24, 0.85 + 0.15 * Math.sin(t * 3));
    },
  },
  react_pomodoro: {
    body: (b, t) =>
      [[14, 52], [146, 60], [22, 104], [140, 100]].forEach(([x, y], i) => {
        const move = { x: x + Math.sin(t * 1.7 + i * 2) * 3, y: y + Math.cos(t * 2.3 + i) * 3 };
        b.halo(move.x, move.y, 16);
        b.at(move, () => b.ink(FIREFLY));
      }),
  },
};

// ----------------------------------------------------------------- simboli

export const MOTH_GLYPHS: Record<GlyphId, readonly Ink[]> = {
  z: [T("M124 34h10l-10 12h10M140 14h8l-8 10h8", "ink", 2)],
  dots: [124, 134, 144].map((x) => D(x, 34, 2.8, "soft")),
  heart: [H("M134 40C116 28 124 14 134 22C144 14 152 28 134 40Z", "light")],
  exclaim: [T("M134 10v17M134 36v.5", "mark", 4)],
  question: [T("M126 18q1 -9 9 -8q9 2 6 10q-3 4 -7 7v4M134 40v.5", "mark", 3.2)],
  sweat: [H("M118 38Q126 50 118 54Q110 50 118 38Z", "lilac")],
  anger: [T("M126 20q8 1 8 -8M146 20q-8 1 -8 -8M126 26q8 -1 8 8M146 26q-8 -1 -8 8", "mark", 2.6)],
  star: [H("M134 8l4 10l10 1l-8 7l3 11l-9 -6l-9 6l3 -11l-8 -7l10 -1Z", "light")],
  spark: [T("M134 8v10M134 30v10M118 24h10M140 24h10M124 14l4 4M144 34l-4 -4M144 14l-4 4M124 34l4 -4", "mark", 2.2)],
  note: [H("M128 40a5 4 0 1 1 0 -.1V16l16 -4v22a5 4 0 1 1 0 -.1V18l-16 4Z", "light")],
};
