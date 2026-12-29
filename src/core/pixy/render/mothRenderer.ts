import type { FaceFrame } from "../engine/animator";
import { emotionFace } from "../engine/face";
import { glyphPlacement } from "./faceShape";
import {
  DEFAULT_EMBER,
  DEFAULT_EYE,
  MOTH_EXPRESSIONS,
  MOTH_GLYPHS,
  MOTH_OBJECTS,
  MOTH_POSE_OBJECTS,
  MOTH_POSE_TWEAKS,
  MOTH_TOKENS,
  type EyeSpec,
  type Ink,
  type MothBrush,
  type MothColor,
  type MothObject,
} from "./mothParts";
import type { FigureStance } from "./styles";

/**
 * Il Pixy di Ipogeo (mockup "Tema Ipogeo", `pix()`): una falena intera, senza bocca. Il cervello, le pose e i movimenti
 * sono quelli di sempre; qui l'espressione diventa occhi, piega delle antenne e brace nel petto (mothParts.ts), e i
 * passaggi da una all'altra si avvicinano piano come fa l'animatore con la faccia.
 *
 * Tre misure, scelte dallo spazio: il disegno intero; quello semplificato (testa e occhi più grandi, tratti più spessi,
 * niente trama delle ali) sotto FULL_MIN_WIDTH; solo il busto nei riquadri bassi, dove la figura intera non si legge.
 * I colori vengono dai token `--pixy-*`; occhi, brace e luci sono il colore della faccia.
 */

export interface MothOptions {
  /** Colore di occhi, brace e luci (--face-on, o l'accent se l'utente ha scelto quello). */
  color: string;
  /** Pixel reali per pixel CSS. */
  dpr: number;
  /** Immagine che verrà rimpicciolita (notifiche): sempre il busto semplificato. */
  tiny?: boolean;
  stance?: FigureStance;
}

/** Il riquadro del disegno: 160 × 196, con l'origine 16 unità più in basso del bordo (come il viewBox del mockup). */
const VIEW = { x: 0, y: -16, w: 160, h: 196 };
/** Testa, collo e simboli. */
const BUST = { x: 22, y: -16, w: 138, h: 120 };
/** Sotto questa larghezza (px CSS) il disegno intero si impasta. */
const FULL_MIN_WIDTH = 84;
/** Sotto questa altezza (px CSS) si vede solo il busto. */
const BUST_MAX_HEIGHT = 64;
/** Oltre questa larghezza (px CSS) la falena non cresce. */
const MAX_WIDTH = 230;

/** Nel semplificato la testa cresce intorno a questo punto. */
const HEAD_CENTER: [number, number] = [80, 60];
const HEAD_SCALE = 1.3;

// ----------------------------------------------------------------- colori

type Palette = Record<(typeof MOTH_TOKENS)[number], string>;
const palettes = new WeakMap<HTMLCanvasElement, { key: string; palette: Palette }>();

/** I token della falena, letti dal canvas (o dalla radice, per i canvas fuori pagina) e tenuti finché tema e modo restano. */
function paletteFor(canvas: HTMLCanvasElement): Palette {
  const root = document.documentElement;
  const key = `${root.dataset.theme}|${root.dataset.mode}|${canvas.isConnected}`;
  const cached = palettes.get(canvas);
  if (cached?.key === key) return cached.palette;
  const css = getComputedStyle(canvas.isConnected ? canvas : root);
  const palette = Object.fromEntries(MOTH_TOKENS.map((t) => [t, css.getPropertyValue(`--pixy-${t}`).trim() || "transparent"])) as Palette;
  palettes.set(canvas, { key, palette });
  return palette;
}

const HALO_PX = 64;
const halos = new Map<string, HTMLCanvasElement>();

/** Alone sfumato del colore dato: un'immagine pronta, più leggera di un gradiente nuovo a ogni fotogramma. */
function haloImage(color: string): HTMLCanvasElement {
  const cached = halos.get(color);
  if (cached) return cached;
  const image = document.createElement("canvas");
  image.width = HALO_PX;
  image.height = HALO_PX;
  const g = image.getContext("2d");
  if (g) {
    const r = HALO_PX / 2;
    const fade = g.createRadialGradient(r, r, 0, r, r, r);
    // conta solo la trasparenza: il colore arriva dopo
    fade.addColorStop(0, "rgb(0 0 0 / 0.6)");
    fade.addColorStop(0.45, "rgb(0 0 0 / 0.22)");
    fade.addColorStop(1, "rgb(0 0 0 / 0)");
    g.fillStyle = fade;
    g.fillRect(0, 0, HALO_PX, HALO_PX);
    g.globalCompositeOperation = "source-in";
    g.fillStyle = color;
    g.fillRect(0, 0, HALO_PX, HALO_PX);
  }
  // i colori vivi insieme sono uno o due: oltre, l'utente ne sta provando tanti nel selettore
  if (halos.size > 12) halos.clear();
  halos.set(color, image);
  return image;
}

// ----------------------------------------------------------------- espressione

type EyeState = { rx: number; ry: number; tilt: number; arc: number; open: number; up: number; down: number; heart: number };
type BodyState = { antennaL: number; antennaR: number; ember: number; wrap: number; spread: number };
interface MothState {
  left: EyeState;
  right: EyeState;
  body: BodyState;
  time: number;
}

function eyeState(spec: EyeSpec, side: EyeSpec | undefined): EyeState {
  const e = { ...DEFAULT_EYE, ...spec, ...side };
  const shape = side?.shape ?? spec.shape;
  return {
    rx: e.rx,
    ry: e.ry,
    tilt: e.tilt,
    arc: e.arc,
    open: shape ? 0 : 1,
    up: shape === "up" ? 1 : 0,
    down: shape === "down" ? 1 : 0,
    heart: shape === "heart" ? 1 : 0,
  };
}

function targetState(frame: FaceFrame, stance: FigureStance | undefined): MothState {
  const tweak = frame.pose ? MOTH_POSE_TWEAKS[frame.pose] : undefined;
  // il ritocco vale per l'espressione della posa, non per una che ci passa sopra
  const e = { ...MOTH_EXPRESSIONS[frame.emotion], ...tweak };
  const object = frame.costume ? MOTH_OBJECTS[frame.costume.id] : null;
  const antennaL = stance?.antenna ?? e.antenna ?? 0;
  const antennaR = stance?.antenna ?? e.antennaRight ?? antennaL;
  // sotto un copricapo le antenne stanno basse
  const low = object?.hat ? 52 : -90;
  return {
    left: eyeState(e, e.left),
    right: eyeState(e, e.right),
    body: {
      antennaL: Math.max(antennaL, low),
      antennaR: Math.max(antennaR, low),
      ember: e.ember ?? DEFAULT_EMBER,
      wrap: e.wrap || object?.wrap || stance?.wings === "wrapped" ? 1 : 0,
      spread: stance?.wings === "open" ? 1 : 0,
    },
    time: frame.time,
  };
}

const states = new WeakMap<HTMLCanvasElement, MothState>();

function approach<T extends Record<string, number>>(from: T, to: T, k: number): T {
  const out = { ...from };
  for (const key in to) out[key] = (from[key] + (to[key] - from[key]) * k) as T[typeof key];
  return out;
}

/** Lo stato di questo canvas, avvicinato a quello voluto. Un canvas nuovo (o con le animazioni spente) è già arrivato. */
function stateFor(canvas: HTMLCanvasElement, frame: FaceFrame, stance: FigureStance | undefined): MothState {
  const target = targetState(frame, stance);
  const prev = states.get(canvas);
  let next = target;
  if (prev && !frame.still) {
    const k = 1 - Math.exp(-Math.max(0, Math.min(250, frame.time - prev.time)) * 0.011);
    next = {
      left: approach(prev.left, target.left, k),
      right: approach(prev.right, target.right, k),
      body: approach(prev.body, target.body, k),
      time: frame.time,
    };
  }
  states.set(canvas, next);
  return next;
}

// ----------------------------------------------------------------- pennello

const paths = new Map<string, Path2D>();
function pathOf(d: string): Path2D {
  let path = paths.get(d);
  if (!path) {
    // i tracciati che cambiano (barra del video, cella del foglio) sono pochi, ma non vanno tenuti tutti
    if (paths.size > 400) paths.clear();
    path = new Path2D(d);
    paths.set(d, path);
  }
  return path;
}

const rad = (deg: number) => (deg * Math.PI) / 180;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

class Brush implements MothBrush {
  readonly ctx: CanvasRenderingContext2D;
  private readonly palette: Palette;
  private readonly light: string;
  /** Quanto ingrossare i tratti (disegno semplificato). */
  private readonly thick: number;

  constructor(ctx: CanvasRenderingContext2D, palette: Palette, light: string, thick: number) {
    this.ctx = ctx;
    this.palette = palette;
    this.light = light;
    this.thick = thick;
  }

  color(c: MothColor): string {
    return c === "light" ? this.light : this.palette[c];
  }

  /** Dipinge `paint` in trasparenza, dentro quella già in corso. */
  fade(alpha: number, paint: () => void): void {
    if (alpha < 0.02) return;
    const before = this.ctx.globalAlpha;
    this.ctx.globalAlpha = before * Math.min(1, alpha);
    paint();
    this.ctx.globalAlpha = before;
  }

  ink(parts: readonly Ink[], alpha = 1): void {
    this.fade(alpha, () => {
      for (const p of parts) this.path(pathOf(p.d), p);
    });
  }

  path(path: Path2D, { fill, stroke, width = 2 }: Omit<Ink, "d">): void {
    const { ctx } = this;
    if (fill) {
      ctx.fillStyle = this.color(fill);
      ctx.fill(path);
    }
    if (stroke) {
      ctx.strokeStyle = this.color(stroke);
      ctx.lineWidth = width * this.thick;
      ctx.stroke(path);
    }
  }

  at({ x = 0, y = 0, turn = 0, scaleY = 1, about = [0, 0] }: Parameters<MothBrush["at"]>[0], paint: () => void): void {
    const { ctx } = this;
    ctx.save();
    ctx.translate(x + about[0], y + about[1]);
    if (turn) ctx.rotate(rad(turn));
    if (scaleY !== 1) ctx.scale(1, scaleY);
    ctx.translate(-about[0], -about[1]);
    paint();
    ctx.restore();
  }

  halo(cx: number, cy: number, r: number, alpha = 1, ry = r): void {
    this.fade(alpha, () => this.ctx.drawImage(haloImage(this.light), cx - r, cy - ry, r * 2, ry * 2));
  }

  /** Specchia: `f` = -1 a sinistra, 1 a destra. */
  side(f: number, x: number, y: number, turn: number, paint: () => void): void {
    const { ctx } = this;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(f, 1);
    ctx.rotate(rad(turn));
    paint();
    ctx.restore();
  }
}

// ----------------------------------------------------------------- corpo

const ANTENNA = "M0 0Q10 -28 38 -38";
/** I peli dell'antenna, a due a due lungo il gambo. */
const ANTENNA_HAIRS = Array.from({ length: 9 }, (_, i) => {
  const t = (i + 1) / 10;
  const x = 34 * t * t + 4 * t;
  const y = -46 * t + 8 * t * t;
  const k = 11 * (1 - Math.abs(t - 0.45));
  return `M${x} ${y}l${-k * 0.8} ${-k * 0.55}M${x} ${y}l${k} ${-k * 0.1}`;
}).join("");
const ANTENNA_PLAIN = "M0 0Q10 -26 36 -36";

const HATCH = `${Array.from({ length: 9 }, (_, i) => {
  const y = 88 + i * 8;
  return `M${54 - i * 3.2} ${y}l${-9 - i * 0.6} 9M${106 + i * 3.2} ${y}l${9 + i * 0.6} 9`;
}).join("")}M66 92Q54 124 52 166M94 92Q106 124 108 166`;

const FUR = `M46 82${Array.from({ length: 13 }, (_, i) => {
  const x = 50 + i * 5;
  return `L${x - 2.5} ${i % 2 ? 88 : 94}L${x} 82`;
}).join("")}L114 82Q104 70 80 70T46 82Z`;

const FULL = {
  legs: "M70 156l-4 14l-7 1M90 156l4 14l7 1",
  trunk: "M58 84H102L108 162H52Z",
  ember: "M80 108Q92 126 88 142Q80 152 72 142Q68 126 80 108Z",
  rings: "M71 126h18M71 135h18M73 144h14",
  head: "M80 32C58 32 48 46 50 62C52 76 68 84 80 86C92 84 108 76 110 62C112 46 102 32 80 32Z",
  brow: "M72 36l2 7M80 34v9M88 36l-2 7M56 72l6 3M104 72l-6 3",
  spots: "M42 124q8 -11 15 -1q-7 11 -15 1ZM118 124q-8 -11 -15 -1q7 11 15 1Z",
  spotEyes: "M46.9 123a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0 -5.2 0ZM107.9 123a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0 -5.2 0Z",
};

const TINY = {
  trunk: "M62 84H98L98 158H62Z",
  ember: "M80 104Q98 126 92 146Q80 158 68 146Q62 126 80 104Z",
  fur: "M44 92Q80 112 116 92Q106 76 80 76T44 92Z",
  head: "M80 26C52 26 38 44 40 64C42 82 62 92 80 94C98 92 118 82 120 64C122 44 108 26 80 26Z",
};

/** Un'ala chiusa (quella sinistra), col bordo interno che copre la brace quando si stringe (`wrap`). */
function wing(small: boolean, wrap: number): Path2D {
  const p = new Path2D();
  if (small) {
    p.moveTo(76, 84);
    p.bezierCurveTo(42, 84, 26, 116, 14, 166);
    p.lineTo(40, 160);
    p.lineTo(64, 164);
    p.quadraticCurveTo(mix(72, 80, wrap), mix(122, 130, wrap), mix(76, 82, wrap), mix(84, 90, wrap));
  } else {
    p.moveTo(78, 78);
    p.bezierCurveTo(46, 80, 28, 112, 16, 164);
    for (const [x, y] of [[27, 158], [33, 168], [43, 158], [52, 168], [60, 156], [67, 163]]) p.lineTo(x, y);
    p.quadraticCurveTo(mix(74, 80, wrap), mix(122, 130, wrap), mix(78, 82, wrap), 90);
  }
  p.closePath();
  return p;
}

/** L'ala aperta (quella sinistra): sporge dal riquadro del disegno, chi la mostra lascia spazio ai lati. */
const OPEN_WING = "M78 80C52 56 18 54 -14 74L0 86L-6 100L14 104L10 122L32 122L36 140L54 130Q74 112 78 92Z";
const OPEN_WING_MARKS: readonly Ink[] = [
  { d: "M70 86Q40 72 6 78M70 92Q42 88 14 100M70 98Q50 102 32 118", stroke: "line", width: 1.2 },
  { d: "M20 86q9 -10 17 1q-9 10 -17 -1Z", fill: "head", stroke: "line", width: 2 },
  { d: "M26.2 87a2.8 2.8 0 1 0 5.6 0a2.8 2.8 0 1 0 -5.6 0Z", fill: "lilac" },
];
/** Da ali alzate a ali abbassate, in ms. */
const FLAP_MS = 160;

/** Le ali aperte: battono intorno all'attaccatura e si allargano mentre si aprono. */
function drawOpenWings(b: Brush, spread: number, frame: FaceFrame, small: boolean): void {
  const { ctx } = b;
  const beat = frame.still ? 0 : 0.5 - 0.5 * Math.cos((frame.time / FLAP_MS) * Math.PI);
  const reach = (0.3 + 0.7 * spread) * (1 - 0.18 * beat);
  for (const f of [1, -1]) {
    ctx.save();
    ctx.translate(80 - f * 2, 88);
    ctx.scale(f * reach, 1);
    ctx.rotate(rad(-4 * beat));
    ctx.translate(-78, -88);
    b.ink([{ d: OPEN_WING, fill: "body", stroke: "line", width: small ? 2.4 : 2 }]);
    if (!small) b.ink(OPEN_WING_MARKS);
    ctx.restore();
  }
}

function drawEye(b: Brush, f: -1 | 1, eye: EyeState, frame: FaceFrame, small: boolean): void {
  const { ctx } = b;
  const face = f < 0 ? frame.face.left : frame.face.right;
  const plain = f < 0 ? emotionFace(frame.emotion).left : emotionFace(frame.emotion).right;
  // dell'animatore qui contano palpebre e risvegli: quanto l'occhio è chiuso rispetto alla sua espressione
  const lid = clamp(face.open / plain.open, 0.06, 1);
  const wide = clamp(face.scaleY / plain.scaleY, 0.9, 1.3);
  const grow = small ? 1.6 : 1;
  const reach = small ? 1.2 : 1;
  const x = 80 + f * (small ? 17 : 13) + frame.gazeX * 5 * reach;
  const y = (small ? 60 : 58) + frame.gazeY * 7 * reach;
  const { lidTop = 0, lidBottom = 0, tilt = 0 } = frame.tweak;

  // il riflesso dello schermo che scorre: gli aloni respirano al suo passaggio
  const band = Math.exp(-((x / VIEW.w - frame.glowPos) ** 2) / 0.02);
  const shine = frame.still ? 1 : 1 - frame.glow * 0.45 * (1 - band);

  const line = (d: Path2D, width: number, alpha: number) =>
    b.fade(alpha, () => {
      ctx.strokeStyle = b.color("light");
      ctx.lineWidth = width;
      ctx.stroke(d);
    });

  if (eye.open > 0.02) {
    const rx = eye.rx * grow * (face.scaleX / plain.scaleX);
    const ry = Math.max(eye.ry * grow * (1 - lidTop * 1.4) * (1 - lidBottom), small ? 4.4 : 1.6) * wide * lid;
    b.fade(eye.open, () => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rad(f * (eye.tilt - tilt * 45) * (small ? 1.15 : 1)));
      if (!small) b.halo(0, 0, 19, shine * lid, 17);
      ctx.fillStyle = b.color("light");
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, Math.max(ry, 0.8), 0, 0, Math.PI * 2);
      ctx.fill();
      if (!small && lid > 0.4) {
        ctx.fillStyle = b.color("rim");
        ctx.beginPath();
        ctx.ellipse(-f * 1.5, -1, 2.6, Math.min(2.6, ry * 0.4), 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    });
  }
  if (eye.up > 0.02) {
    const p = new Path2D();
    if (small) {
      p.moveTo(x - 11, y + 5);
      p.quadraticCurveTo(x, y + 5 - 17 * eye.arc, x + 11, y + 5);
    } else {
      b.halo(x, y, 17, eye.up * shine, 14);
      p.moveTo(x - 8, y + 4);
      p.quadraticCurveTo(x, y + 4 - 11 * eye.arc, x + 8, y + 4);
    }
    line(p, small ? 6 : 3.4, eye.up);
  }
  if (eye.down > 0.02) {
    const p = new Path2D();
    if (small) {
      p.moveTo(x - 11, y + 1);
      p.quadraticCurveTo(x, y + 9, x + 11, y + 1);
    } else {
      p.moveTo(x - 8, y + 2);
      p.quadraticCurveTo(x, y + 7, x + 8, y + 2);
    }
    line(p, small ? 5 : 2.6, eye.down);
  }
  if (eye.heart > 0.02) {
    if (!small) b.halo(x, y, 18, eye.heart * shine, 16);
    b.fade(eye.heart, () => {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(grow * eye.heart, grow * eye.heart * lid);
      ctx.fillStyle = b.color("light");
      ctx.fill(pathOf("M0 9c-14 -9 -8 -20 0 -13c8 -7 14 4 0 13Z"));
      ctx.restore();
    });
  }
}

/** Il movimento di tutto il corpo: gli spostamenti dell'animatore diventano salti, inchini e dondolii sui piedi. */
function moveBody(ctx: CanvasRenderingContext2D, frame: FaceFrame): void {
  const { offsetX, offsetY, motion } = frame;
  let turn = 0;
  let squash = 0;
  let x = 0;
  let y = 0;
  if (motion === "sway") turn = offsetX * 3.4;
  else x = offsetX * 3.3;
  if (motion === "nod") {
    turn = offsetY * 2;
    squash = offsetY * 0.035;
  } else if (motion === "beat") squash = -offsetY * 0.041;
  else y = offsetY * 8;
  ctx.translate(80 + x, 166 + y);
  if (turn) ctx.rotate(rad(turn));
  if (squash) ctx.scale(1, 1 - squash);
  ctx.translate(-80, -166);
}

function drawObject(b: Brush, object: MothObject | undefined, layer: "head" | "body" | "under", t: number, value: number | null, small: boolean): void {
  const drawing = object?.[layer];
  if (!drawing) return;
  const { ctx } = b;
  ctx.save();
  if (small && layer === "head") {
    ctx.translate(...HEAD_CENTER);
    ctx.scale(HEAD_SCALE, HEAD_SCALE);
    ctx.translate(-HEAD_CENTER[0], -HEAD_CENTER[1]);
  }
  if (typeof drawing === "function") drawing(b, t, value);
  else b.ink(drawing);
  ctx.restore();
}

// ----------------------------------------------------------------- fotogramma

/** Disegna un fotogramma. `canvas` ha già dimensioni in pixel reali. */
export function drawMoth(canvas: HTMLCanvasElement, frame: FaceFrame, options: MothOptions): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  if (W < 4 || H < 4) return;

  const cssH = H / options.dpr;
  const bust = options.tiny || (cssH < BUST_MAX_HEIGHT && W > H);
  const view = bust ? BUST : VIEW;
  const scale = Math.min(W / view.w, H / view.h, (MAX_WIDTH * options.dpr) / VIEW.w);
  const small = bust || (VIEW.w * scale) / options.dpr < FULL_MIN_WIDTH;

  const state = stateFor(canvas, frame, options.stance);
  const { antennaL, antennaR, wrap, spread } = state.body;
  // chi parla accende e abbassa la brace a ogni sillaba
  const ember = state.body.ember * (frame.motion === "talk" ? 1 - clamp(frame.face.mouthOpen, 0, 0.6) : 1);
  const seconds = frame.still ? 0 : frame.time / 1000;
  const b = new Brush(ctx, paletteFor(canvas), options.color, small ? 1.7 : 1);

  ctx.save();
  ctx.translate((W - view.w * scale) / 2 - view.x * scale, (H - view.h * scale) / 2 - view.y * scale);
  ctx.scale(scale, scale);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  if (!small && !options.stance?.aloft) {
    b.fade(0.4, () => {
      ctx.fillStyle = b.color("shadow");
      ctx.beginPath();
      ctx.ellipse(80, 171, 52, 5, 0, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  ctx.save();
  moveBody(ctx, frame);

  // antenne: ondeggiano appena
  const sway = frame.still ? 0 : 0.5 - 3.5 * Math.cos((seconds * Math.PI) / 4);
  for (const [f, bend] of [[-1, antennaL], [1, antennaR]] as const) {
    if (small) b.side(f, 80 + f * 12, 34, bend + sway, () => b.ink([{ d: ANTENNA_PLAIN, stroke: "line", width: 3.8 }]));
    else
      b.side(f, 80 + f * 9, 40, bend + sway, () =>
        b.ink([
          { d: ANTENNA_HAIRS, stroke: "line", width: 1.5 },
          { d: ANTENNA, stroke: "line", width: 2.4 },
        ])
      );
  }

  // petto con la brace
  const shape = small ? TINY : FULL;
  if (!small) b.ink([{ d: FULL.legs, stroke: "line", width: 3 }]);
  b.ink([{ d: shape.trunk, fill: "head" }]);
  b.halo(80, small ? 134 : 132, small ? 48 : 46, ember, 42);
  b.ink([{ d: shape.ember, fill: "light" }], ember);
  if (!small) b.ink([{ d: FULL.rings, stroke: "head", width: 2 }]);

  // ali
  if (spread > 0.5) drawOpenWings(b, spread, frame, small);
  else {
    const left = wing(small, wrap);
    const outline = { fill: "body", stroke: "line", width: small ? 2.4 : 2 } as const;
    b.path(left, outline);
    b.side(-1, 160, 0, 0, () => b.path(left, outline));
    if (!small) {
      b.ink([
        { d: HATCH, stroke: "line", width: 1.2 },
        { d: FULL.spots, fill: "head", stroke: "line", width: 2 },
        { d: FULL.spotEyes, fill: "lilac" },
      ]);
    }
  }

  const costume = frame.costume;
  const object = costume ? MOTH_OBJECTS[costume.id] : undefined;
  const layer = (name: "head" | "body" | "under") => {
    if (costume) b.fade(costume.alpha, () => drawObject(b, object, name, costume.t, costume.value, small));
  };
  layer("under");

  // collo di pelo e testa
  if (small) b.ink([{ d: TINY.fur, fill: "body2", stroke: "line", width: 2.4 }]);
  else b.ink([{ d: FUR, fill: "body2", stroke: "line", width: 1.5 }]);
  b.ink([{ d: shape.head, fill: "head", stroke: "line", width: small ? 2.4 : 2 }]);
  if (!small) b.ink([{ d: FULL.brow, stroke: "line", width: 1.2 }]);
  drawEye(b, -1, state.left, frame, small);
  drawEye(b, 1, state.right, frame, small);

  layer("head");
  layer("body");
  if (!costume && frame.pose) drawObject(b, MOTH_POSE_OBJECTS[frame.pose], "body", seconds, null, small);
  ctx.restore();

  if (frame.glyph && options.stance?.glyph !== false) drawGlyph(b, frame.glyph, antennaR, small, frame.still);
  ctx.restore();
}

/** Il simbolo accanto alla testa: sale e svanisce come negli altri stili, più in alto se l'antenna è abbassata. */
function drawGlyph(b: Brush, glyph: NonNullable<FaceFrame["glyph"]>, antennaR: number, small: boolean, still: boolean): void {
  const { ctx } = b;
  const start = glyphPlacement(glyph.id, 0);
  const place = still ? start : glyphPlacement(glyph.id, glyph.age);
  const lift = glyph.id === "sweat" ? 0 : -20 * clamp((antennaR - 20) / 15, 0, 1);
  b.fade((still ? 1 : place.alpha) * glyph.alpha, () => {
    ctx.save();
    ctx.translate((place.x - start.x) * 2.2, (place.y - start.y) * 2.2 + lift);
    if (small) {
      // più grande, e fuori dalla testa ingrandita
      const [cx, cy] = glyph.id === "sweat" ? [118, 46] : [134, 26];
      ctx.translate(cx + (glyph.id === "sweat" ? 10 : 2), cy + (lift ? 8 : 0));
      ctx.scale(1.25, 1.25);
      ctx.translate(-cx, -cy);
    }
    b.ink(MOTH_GLYPHS[glyph.id]);
    ctx.restore();
  });
}
