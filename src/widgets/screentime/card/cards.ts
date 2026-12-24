import type { ComponentType } from "react";
import type { ThemeVariants } from "../../../core/theme/variants";
import { RingFosforo, RingIpogeo, RingNotte, RingOpaco, RingQuaderno, RingVetro, type RingProps } from "./rings";

/**
 * Le parti di Tempo allo schermo che cambiano forma col tema (docs/mockup/widget/tempo-allo-schermo.html). Barre,
 * blocchi della giornata e pallini cambiano solo col CSS (ScreenTimeWidget.css).
 */
export const SCREENTIME_RINGS: ThemeVariants<ComponentType<RingProps>> = {
  notte: RingNotte,
  opaco: RingOpaco,
  quaderno: RingQuaderno,
  fosforo: RingFosforo,
  vetro: RingVetro,
  ipogeo: RingIpogeo,
};
