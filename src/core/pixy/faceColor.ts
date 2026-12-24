/**
 * Il colore della faccia letto dai token dell'elemento: quello del tema (`--face-on`) o l'accent. Un tema può dare
 * all'accent una versione che si legga sulla sua faccia (`--face-accent`, es. Ipogeo di giorno).
 */
export function faceColor(from: Element, useAccent: boolean): string {
  const css = getComputedStyle(from);
  const token = (name: string) => css.getPropertyValue(name).trim();
  return useAccent ? token("--face-accent") || token("--accent") : token("--face-on");
}
