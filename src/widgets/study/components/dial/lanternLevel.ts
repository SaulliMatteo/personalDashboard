/**
 * I conti della lanterna di Ipogeo, senza interfaccia (prove: scripts/theme/lantern.test.mts).
 */

/** Corsa del liquido nel disegno: 156 px dal fondo del vetro fin sotto il cappello. */
const TRAVEL = 156;
/** Nel vetro ci stanno quattro lucciole: oltre, il conto è scritto. */
export const MAX_BUGS = 4;
/** Il cronometro non ha una fine: il liquido sale in un'ora e poi resta in cima. */
const STOPWATCH_FULL_SECONDS = 3600;

const clamp = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);

/** Di quanti px il liquido sta sotto il livello pieno. */
export function liquidLevel(level: number): number {
  return Math.round(TRAVEL * (1 - clamp(level)) * 10) / 10;
}

export function litBugs(cycles: number): number {
  return Math.min(MAX_BUGS, Math.max(0, Math.floor(cycles) || 0));
}

/** Livello della lanterna: l'avanzamento della fase, oppure i secondi del cronometro sull'ora. */
export function lanternLevel(t: { isIdle: boolean; isStopwatch: boolean; displaySeconds: number; progress: number }): number {
  if (t.isIdle) return 0;
  return clamp(t.isStopwatch ? t.displaySeconds / STOPWATCH_FULL_SECONDS : t.progress);
}
