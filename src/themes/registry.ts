import { fosforo } from "./fosforo/theme.ts";
import { ipogeo } from "./ipogeo/theme.ts";
import { notte } from "./notte/theme.ts";
import { opaco } from "./opaco/theme.ts";
import { quaderno } from "./quaderno/theme.ts";
import type { ThemeDef } from "./types.ts";
import { vetro } from "./vetro/theme.ts";

/**
 * L'unico elenco dei temi, nell'ordine in cui compaiono in Aspetto. Solo dati: lo legge anche `core`, quindi qui non
 * entrano componenti (uno sfondo che usa le impostazioni creerebbe un ciclo di import). Il resto dell'app importa
 * da `core/theme/themes.ts`, non da qui. I token di ogni tema sono in `<id>/tokens.css`, elencati in `tokens.css`.
 * In questa cartella gli import hanno l'estensione .ts: la leggono anche vite.config.ts e gli script con `node`.
 */
const REGISTRY = [notte, opaco, quaderno, fosforo, vetro, ipogeo] as const;

type Theme = (typeof REGISTRY)[number];
/** I temi in costruzione, che dichiarano una `base`. */
type DerivedTheme = Extract<Theme, { base: string }>;

export type ThemeId = Theme["id"];
export type DerivedThemeId = DerivedTheme["id"];
/** I temi completi: devono comparire in ogni mappa `ThemeVariants`. */
export type CompleteThemeId = Exclude<ThemeId, DerivedThemeId>;

type Among<Allowed, T extends Allowed> = T;
/** Se la base di un tema non è un tema completo di questo elenco (per esempio è stata tolta), la build si ferma qui. */
export type ThemeBaseId = Among<CompleteThemeId, DerivedTheme["base"]>;

export const THEME_IDS: readonly ThemeId[] = REGISTRY.map((theme) => theme.id);

export const THEMES = Object.fromEntries(REGISTRY.map((theme) => [theme.id, theme])) as Record<ThemeId, ThemeDef<ThemeId>>;
