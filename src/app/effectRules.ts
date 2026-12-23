import type { BackgroundMotion, ThemeBackground } from "../themes/effectTypes";

/** Quando gli effetti dei temi si muovono (regole pure, usate da ThemeEffects.tsx). */
export interface EffectConditions {
  /** Impostazione "Animazioni". */
  animations: boolean;
  /** Il sistema chiede meno movimento. */
  reducedMotion: boolean;
  /** La finestra si vede (non è nascosta né ridotta a icona). */
  visible: boolean;
  /** Layout del telefono. */
  phone: boolean;
}

export function motionAllowed({ animations, reducedMotion }: Pick<EffectConditions, "animations" | "reducedMotion">): boolean {
  return animations && !reducedMotion;
}

/** Come si muove lo sfondo; null = non si monta. `wanted` è la sua impostazione ("Sfondo animato"). */
export function backgroundMotion(onPhone: ThemeBackground["onPhone"], wanted: boolean, c: EffectConditions): BackgroundMotion | null {
  if (c.phone && onPhone === "none") return null;
  if (!wanted || !motionAllowed(c) || (c.phone && onPhone === "still")) return "still";
  return c.visible ? "moving" : "paused";
}

/** Strato sopra, transizioni e reazioni: solo con movimento permesso, finestra visibile e, sul telefono, se ammessi. */
export function layerRuns(onPhone: boolean, c: EffectConditions): boolean {
  return motionAllowed(c) && c.visible && (!c.phone || onPhone);
}
