import type { ThemeVariants } from "../core/theme/variants";
import type { ThemeEffects } from "./effectTypes";
import { ipogeoEffects } from "./ipogeo/effects";
import { vetroEffects } from "./vetro/effects";

const NONE: ThemeEffects = {};

/**
 * Gli effetti di ogni tema. Separato da `registry.ts` perché i pezzi usano impostazioni e React, che `registry.ts` non
 * può importare. Lo legge solo `app/ThemeEffects.tsx` (e Aspetto, per mostrare le impostazioni giuste).
 */
export const THEME_EFFECTS: ThemeVariants<ThemeEffects> = {
  notte: NONE,
  opaco: NONE,
  quaderno: NONE,
  fosforo: NONE,
  vetro: vetroEffects,
  ipogeo: ipogeoEffects,
};
