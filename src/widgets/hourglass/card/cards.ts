import type { ComponentType } from "react";
import type { SizeKey } from "../../../core/widgets/sizes";
import type { ThemeVariants } from "../../../core/theme/variants";
import HourglassCardNotte from "./HourglassCardNotte";
import HourglassCardFosforo from "./HourglassCardFosforo";
import HourglassCardIpogeo from "./HourglassCardIpogeo";

/**
 * Card della Clessidra per tema (mockup "Clessidra"): stessa forma in Notte, Opaco e Quaderno (le differenze sono
 * nel CSS e nei token --hg-*), Fosforo con la sabbia a puntini, Ipogeo con due bozzoli
 * di vetro nel ferro della lanterna.
 */
export const HOURGLASS_CARDS: ThemeVariants<ComponentType<{ size: SizeKey }>> = {
  notte: HourglassCardNotte,
  opaco: HourglassCardNotte,
  quaderno: HourglassCardNotte,
  fosforo: HourglassCardFosforo,
  // Vetro: per ora la card di Notte coi suoi token (eccezione temporanea di CLAUDE.md)
  vetro: HourglassCardNotte,
  ipogeo: HourglassCardIpogeo,
};
