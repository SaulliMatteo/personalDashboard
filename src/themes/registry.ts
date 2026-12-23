import { fosforo } from "./fosforo/theme";
import { notte } from "./notte/theme";
import { opaco } from "./opaco/theme";
import { quaderno } from "./quaderno/theme";
import type { ThemeDef } from "./types";
import { vetro } from "./vetro/theme";

/**
 * L'unico elenco dei temi, nell'ordine in cui compaiono in Aspetto. Solo dati: lo legge anche `core`, quindi qui non
 * entrano componenti (uno sfondo che usa le impostazioni creerebbe un ciclo di import). Il resto dell'app importa
 * da `core/theme/themes.ts`, non da qui. I token di ogni tema sono in `<id>/tokens.css`, elencati in `tokens.css`.
 */
const REGISTRY = [notte, opaco, quaderno, fosforo, vetro] as const;

export type ThemeId = (typeof REGISTRY)[number]["id"];

export const THEME_IDS: readonly ThemeId[] = REGISTRY.map((theme) => theme.id);

export const THEMES = Object.fromEntries(REGISTRY.map((theme) => [theme.id, theme])) as Record<ThemeId, ThemeDef<ThemeId>>;
