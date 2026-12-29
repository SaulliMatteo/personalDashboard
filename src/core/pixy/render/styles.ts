import type { ThemeVariants } from "../../theme/variants";
import type { FaceFrame } from "../engine/animator";
import { drawLedFace } from "./ledRenderer";
import { drawMoth } from "./mothRenderer";
import { drawSolidFace } from "./solidRenderer";

/**
 * Stili grafici della faccia. Ogni tema ne sceglie uno (CompanionFace.tsx):
 * il comportamento è lo stesso, cambia solo come vengono disegnate le
 * forme di faceShape.ts. Per aggiungerne uno basta un renderer con questa
 * firma e una voce qui.
 */
/** Come si tiene il corpo, deciso da fuori (Pixy sul desktop): conta solo per gli stili con una figura intera. */
export interface FigureStance {
  /** Ali aperte che battono, o strette addosso. Assente = come vuole l'espressione. */
  wings?: "open" | "wrapped";
  /** Quanto sono abbassate le antenne, in gradi. */
  antenna?: number;
  /** Non poggia per terra: niente ombra sotto. */
  aloft?: boolean;
  /** false = niente simbolo accanto alla testa. */
  glyph?: boolean;
}

export interface StyleDrawOptions {
  color: string;
  showMouth: boolean;
  /** Pixel reali per pixel CSS. */
  dpr: number;
  /** Grandezza massima di un punto della faccia, in pixel CSS. */
  maxPointSize: number;
  /** Grandezza minima di un punto LED, in pixel CSS (assente = quella di sempre). */
  minPointSize?: number;
  /** Margine intorno alla faccia, in punti (default FACE_PADDING). */
  padding?: number;
  /** Immagine che verrà rimpicciolita (notifiche): chi ha un disegno semplificato usa quello. */
  tiny?: boolean;
  stance?: FigureStance;
}

export interface CompanionStyle {
  id: string;
  label: string;
  /** Disegna una figura intera e non solo la faccia: la galleria delle pose mostra le miniature. */
  figure?: boolean;
  draw: (canvas: HTMLCanvasElement, frame: FaceFrame, options: StyleDrawOptions) => void;
}

/** Margine intorno alla faccia, in punti: tiene gli occhi proporzionati alla card come nei mockup. */
export const FACE_PADDING = 8;

function solid(id: string, label: string, roundness: number): CompanionStyle {
  return {
    id,
    label,
    draw: (canvas, frame, o) =>
      drawSolidFace(canvas, frame, { color: o.color, showMouth: o.showMouth, roundness, padding: o.padding ?? FACE_PADDING, maxScale: o.maxPointSize * o.dpr }),
  };
}

export const COMPANION_STYLES = {
  /** Notte: occhi pieni con gli angoli morbidi (l'alone è nel CSS della card). */
  soft: solid("soft", "Forme morbide", 0.78),
  /** Opaco e Quaderno: occhi a pillola, come macchie d'inchiostro. */
  pill: solid("pill", "Pillole", 1),
  /** Fosforo: matrice di punti; i punti spenti li disegna la texture del display. */
  led: {
    id: "led",
    label: "Matrice LED",
    draw: (canvas, frame, o) =>
      drawLedFace(canvas, frame, {
        color: o.color,
        offAlpha: 0,
        showMouth: o.showMouth,
        padding: o.padding ?? FACE_PADDING,
        maxPitch: o.maxPointSize * o.dpr,
        minPitch: o.minPointSize === undefined ? undefined : o.minPointSize * o.dpr,
      }),
  },
  /** Vetro: matrice di punti tondi; quelli spenti si vedono appena, dentro il riquadro lucido della card. */
  glass: {
    id: "glass",
    label: "Punti di vetro",
    draw: (canvas, frame, o) =>
      drawLedFace(canvas, frame, {
        color: o.color,
        offAlpha: 0.18,
        showMouth: o.showMouth,
        padding: o.padding ?? FACE_PADDING,
        maxPitch: o.maxPointSize * o.dpr,
        minPitch: o.minPointSize === undefined ? undefined : o.minPointSize * o.dpr,
      }),
  },
  /** Ipogeo: una falena intera e senza bocca (`showMouth` non conta), a colori (`--pixy-*`). */
  moth: {
    id: "moth",
    label: "Falena",
    figure: true,
    draw: (canvas, frame, o) => drawMoth(canvas, frame, { color: o.color, dpr: o.dpr, tiny: o.tiny, stance: o.stance }),
  },
} satisfies Record<string, CompanionStyle>;

/** Come viene disegnata la faccia in ogni tema (mockup: card del Companion). Usato dal canvas e dalle notifiche. */
export const FACE_STYLES: ThemeVariants<CompanionStyle> = {
  notte: COMPANION_STYLES.soft,
  opaco: COMPANION_STYLES.pill,
  quaderno: COMPANION_STYLES.pill,
  fosforo: COMPANION_STYLES.led,
  vetro: COMPANION_STYLES.glass,
  ipogeo: COMPANION_STYLES.moth,
};
