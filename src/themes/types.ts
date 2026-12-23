/** Variante di un tema: cambiano solo i colori, mai forme, font o componenti. */
export const THEME_MODES = ["giorno", "notte"] as const;
export type ThemeMode = (typeof THEME_MODES)[number];

/** Colori della schermata di avvio, che compare prima del CSS dell'app: gli stessi del blocco `#splash` di index.html. */
export interface SplashColors {
  bg: string;
  accent: string;
  card: string;
  line: string;
  text: string;
  muted: string;
  radius: string;
}

/** Ciò che cambia tra le due varianti dello stesso tema. */
export interface ThemeModeDef {
  scheme: "dark" | "light";
  /** Accent della variante, usato quando l'utente non ne ha scelto uno per questa variante. */
  defaultAccent: string;
  /** Bordo luminoso che segue il mouse: solo Notte in versione notte. */
  glow: boolean;
  splash: SplashColors;
}

/** La definizione di un tema (`src/themes/<id>/theme.ts`): solo dati, niente React né import dell'app. */
export interface ThemeDef<Id extends string = string> {
  id: Id;
  label: string;
  description: string;
  /** La variante con cui il tema è nato (il primo blocco del suo tokens.css). */
  nativeMode: ThemeMode;
  /**
   * Il tema da cui prendere i pezzi non ancora disegnati (le voci mancanti nelle mappe `ThemeVariants`). Serve solo
   * mentre un tema è in costruzione: finito il lavoro si toglie, e il compilatore pretende ogni voce.
   * Riguarda le mappe, non il CSS: i selettori `[data-theme="<base>"]` non valgono per questo tema.
   */
  base?: string;
  modes: Record<ThemeMode, ThemeModeDef>;
}
