import type { ThemeId } from "./themes";
import { useTheme } from "./useTheme";

/** Una versione per ogni tema: la mappa obbliga a non dimenticarne nessuno. */
export type ThemeVariants<T> = Record<ThemeId, T>;

/** Come `useThemeVariant`, ma fuori da React (canvas, notifiche): il tema si passa a mano. */
export function resolveVariant<T>(variants: ThemeVariants<T>, id: ThemeId): T {
  return variants[id];
}

/**
 * Sceglie la versione del tema corrente (un componente, un valore...).
 * È il modo per far cambiare un pezzo di interfaccia col tema senza
 * scrivere `if (theme === ...)` nei widget.
 */
export function useThemeVariant<T>(variants: ThemeVariants<T>): T {
  return resolveVariant(variants, useTheme().id);
}
