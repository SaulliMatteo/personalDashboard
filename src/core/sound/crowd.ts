import type { ThemeMoment } from "../theme/moments";

/** Quando un suono del tema può partire (regole pure, usate da themeSounds.ts). */

/** Quanti suoni del tema insieme, al massimo. */
export const MAX_SOUNDS = 4;

/** Tempo minimo tra due suoni uguali: i tocchi veloci non fanno una raffica, dieci notifiche ne suonano una. */
export function minGapMs(moment: ThemeMoment): number {
  return moment === "tap" ? 90 : 500;
}

export interface PlayingSound {
  moment: ThemeMoment;
}

/**
 * `false` = non suona; altrimenti suona, togliendo prima `drop` se i posti sono finiti: il più vecchio dello stesso
 * momento o, per tutto tranne il tocco (che rinuncia), il più vecchio in assoluto. `playing` è in ordine di partenza.
 */
export function admit<T extends PlayingSound>(moment: ThemeMoment, sinceSameMs: number, playing: readonly T[]): { drop: T | null } | false {
  if (sinceSameMs < minGapMs(moment)) return false;
  if (playing.length < MAX_SOUNDS) return { drop: null };
  const same = playing.find((p) => p.moment === moment);
  if (same) return { drop: same };
  return moment === "tap" ? false : { drop: playing[0] };
}
