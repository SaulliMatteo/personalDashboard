import type { ComponentType } from "react";
import type { SettingKey } from "../core/settings/schema";
import type { ActivityPoint } from "../core/activity/activityBus";
import type { ThemeAmbient, ThemeSounds } from "../core/sound/themeSounds";
import type { ThemeMoment } from "../core/theme/moments";

/**
 * Gli effetti che un tema dichiara (`src/themes/<id>/effects.ts`): ogni voce è facoltativa e un tema senza voci non monta
 * niente. Li monta e li spegne un solo posto, `app/ThemeEffects.tsx` (i suoni `app/ThemeSounds.tsx`): un pezzo non guarda mai da sé impostazioni,
 * `prefers-reduced-motion`, finestra nascosta o telefono.
 */

/** moving = si muove; paused = fermo dov'è (finestra nascosta: al ritorno riprende da lì); still = senza movimento. */
export type BackgroundMotion = "moving" | "paused" | "still";

/** Lo sfondo dietro l'app: si vede sempre, il movimento lo decide l'ospite. */
export interface ThemeBackground {
  Component: ComponentType<{ motion: BackgroundMotion }>;
  /** L'impostazione (sì/no) che lo tiene animato: `themeAnimatedBackground`, salvo quella di Vetro che c'era già.
   *  Assente = uno sfondo che non si muove mai. */
  movesWith?: SettingKey;
  onPhone: "moving" | "still" | "none";
}

/** Strato sopra l'app, non prende i clic: è solo movimento, quindi da spento non si monta. */
export interface ThemeOverlay {
  Component: ComponentType;
  onPhone: boolean;
}

/** Ciò che segue il puntatore. Sul telefono non c'è mai. */
export interface ThemePointer {
  /** Accende l'effetto e restituisce come spegnerlo. */
  start: () => () => void;
  /** Impostazione (sì/no) che lo accende; assente = sempre. */
  onlyWith?: SettingKey;
}

/**
 * Animazione breve dentro `host` (uno strato grande come l'app che non prende i clic). La pagina o l'azione è già
 * avvenuta: l'animazione ci sta sopra e non la ritarda mai. Restituisce come interromperla; quando finisce da sé toglie i
 * suoi nodi e chiama `done`.
 */
export interface ThemeAnimation {
  run: (host: HTMLElement, at: ActivityPoint | null, done: () => void) => () => void;
  onPhone: boolean;
}

export interface ThemeEffects {
  background?: ThemeBackground;
  overlay?: ThemeOverlay;
  pointer?: ThemePointer;
  /** Cambio di pagina. */
  transition?: ThemeAnimation;
  /** Animazioni legate a un momento dell'app (core/theme/moments.ts). */
  reactions?: Partial<Record<ThemeMoment, ThemeAnimation>>;
  /** Suoni legati agli stessi momenti: ognuno ha il suo interruttore in Aspetto, spento di default. */
  sounds?: ThemeSounds;
  /** Suono continuo di sottofondo, spento di default. */
  ambient?: ThemeAmbient;
}
