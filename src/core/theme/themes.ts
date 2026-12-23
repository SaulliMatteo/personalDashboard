/**
 * I temi visti dal resto dell'app. Ogni tema ha la sua cartella in `src/themes/<id>/` (definizione e token delle due
 * varianti) e l'elenco è `src/themes/registry.ts`: qui si riesportano e c'è la logica per usarli.
 */
import { THEME_IDS, THEMES, type ThemeId } from "../../themes/registry.ts";
import type { ThemeMode } from "../../themes/types.ts";

export { THEME_IDS, THEMES, type ThemeId };
export type { CompleteThemeId, DerivedThemeId } from "../../themes/registry.ts";
export { THEME_MODES, type ThemeDef, type ThemeMode, type ThemeModeDef } from "../../themes/types.ts";
export { PIGMENTS, pigmentFor, type Pigment } from "../../themes/opaco/pigments.ts";

/** Variante effettiva: "auto" segue il sistema (`prefers-color-scheme`), senza mai cambiare tema. */
export function resolveMode(themeMode: ThemeMode | "auto", systemDark: boolean): ThemeMode {
  if (themeMode === "auto") return systemDark ? "notte" : "giorno";
  return themeMode;
}

/** Accent proposti nella scheda Aspetto (dal mockup impostazioni-aspetto.html); "+" apre il selettore libero. */
export const ACCENT_PRESETS = [
  { label: "Lunare", color: "#8EA6FF" },
  { label: "Menta", color: "#7DD3B0" },
  { label: "Ambra", color: "#F0B47A" },
  { label: "Rosa", color: "#F29BC0" },
] as const;

export function isThemeId(value: unknown): value is ThemeId {
  return typeof value === "string" && (THEME_IDS as readonly string[]).includes(value);
}
