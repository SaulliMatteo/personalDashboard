import { THEMES, type CompleteThemeId, type DerivedThemeId, type ThemeId } from "./themes";
import { useTheme } from "./useTheme";

/**
 * Una versione per ogni tema: la mappa obbliga a non dimenticarne nessuno. Solo un tema in costruzione, che dichiara
 * una `base` (`src/themes/types.ts`), può mancare: prende la voce della base. Cosa eredita: `npm run theme:report`.
 */
export type ThemeVariants<T> = Record<CompleteThemeId, T> & Partial<Record<DerivedThemeId, T>>;

/** Come `useThemeVariant`, ma fuori da React (canvas, notifiche): il tema si passa a mano. */
export function resolveVariant<T>(variants: ThemeVariants<T>, id: ThemeId): T {
  // `in` e non `??`: null e false sono scelte valide di un tema, non voci mancanti.
  const key = id in variants ? id : THEMES[id].base;
  return (variants as Record<string, T>)[key ?? id];
}

/**
 * Sceglie la versione del tema corrente (un componente, un valore...).
 * È il modo per far cambiare un pezzo di interfaccia col tema senza
 * scrivere `if (theme === ...)` nei widget.
 */
export function useThemeVariant<T>(variants: ThemeVariants<T>): T {
  return resolveVariant(variants, useTheme().id);
}
