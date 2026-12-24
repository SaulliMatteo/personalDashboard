import { createElement, useEffect, useRef } from "react";
import type { ActivityPoint } from "../core/activity/activityBus";
import { useReducedMotion } from "../core/hooks/useReducedMotion";
import { useWindowVisible } from "../core/hooks/useWindowVisible";
import { useCompact } from "../core/layout/useCompact";
import { useSettings } from "../core/settings/useSettings";
import { useTheme } from "../core/theme/useTheme";
import { useThemeVariant } from "../core/theme/variants";
import type { ThemeAnimation, ThemeBackground, ThemeEffects, ThemePointer } from "../themes/effectTypes";
import { THEME_EFFECTS } from "../themes/effects";
import { backgroundMotion, layerRuns, motionAllowed, type EffectConditions } from "./effectRules";
import ThemeSounds from "./ThemeSounds";
import { useMoments } from "./useMoments";
import "./themeEffects.css";

/**
 * L'ospite degli effetti dei temi: monta ciò che il tema dichiara (src/themes/<id>/effects.ts) e decide lui quando
 * fermarlo, con animazioni spente, `prefers-reduced-motion`, finestra nascosta o ridotta a icona, telefono.
 * Un tema che non dichiara niente non monta niente.
 */

function useConditions(): EffectConditions {
  const { settings } = useSettings();
  return { animations: settings.animationsEnabled, reducedMotion: useReducedMotion(), visible: useWindowVisible(), phone: useCompact() };
}

function Background({ piece }: { piece: ThemeBackground }) {
  const { settings } = useSettings();
  const motion = backgroundMotion(piece.onPhone, piece.movesWith !== undefined && settings[piece.movesWith] === true, useConditions());
  if (motion === null) return null;
  return (
    <div className="app-wall" data-motion={motion} aria-hidden="true">
      {createElement(piece.Component, { motion })}
    </div>
  );
}

/** Lo sfondo del tema: va messo per primo dentro `.app`, dietro barra laterale e pagina. */
export function ThemeBackdrop() {
  const { background } = useThemeVariant(THEME_EFFECTS);
  return background ? <Background piece={background} /> : null;
}

function Pointer({ piece }: { piece: ThemePointer }) {
  const { settings } = useSettings();
  // A finestra nascosta il puntatore non si muove: non serve spegnerlo (e il riflesso non salta al ritorno).
  const allowed = motionAllowed({ animations: settings.animationsEnabled, reducedMotion: useReducedMotion() });
  const on = allowed && (piece.onlyWith === undefined || settings[piece.onlyWith] === true);
  const { start } = piece;
  useEffect(() => (on ? start() : undefined), [on, start]);
  return null;
}

type LayerPieces = Pick<ThemeEffects, "overlay" | "transition" | "reactions">;

/** Interrompe un'animazione: se è rotta non deve impedire di fermare le altre. */
function halt(stop: () => void) {
  try {
    stop();
  } catch (error) {
    console.error("Effetto del tema non fermato:", error);
  }
}

function Layer({ overlay, transition, reactions }: LayerPieces) {
  const host = useRef<HTMLDivElement>(null);
  const conditions = useConditions();
  const awake = layerRuns(true, conditions);
  /** Le animazioni in corso: si tolgono da sole quando finiscono. */
  const running = useRef(new Set<() => void>());
  const pageTransition = useRef<(() => void) | null>(null);

  const play = (animation: ThemeAnimation | undefined, at: ActivityPoint | null): (() => void) | null => {
    if (!animation || !host.current || !layerRuns(animation.onPhone, conditions)) return null;
    const active = running.current;
    let over = false;
    let cancel: (() => void) | null = null;
    const stop = () => {
      if (over) return;
      over = true;
      active.delete(stop);
      if (cancel) halt(cancel);
    };
    active.add(stop);
    try {
      cancel = animation.run(host.current, at, () => {
        over = true;
        active.delete(stop);
      });
    } catch (error) {
      // un effetto rotto non deve fermare l'azione che lo ha fatto partire
      console.error("Effetto del tema non riuscito:", error);
      over = true;
      active.delete(stop);
    }
    return stop;
  };

  useMoments(awake && (transition !== undefined || reactions !== undefined), (moment, at) => {
    if (moment === "pageChange") {
      // una sola transizione alla volta: cambiando pagina in fretta la nuova sostituisce la vecchia
      pageTransition.current?.();
      pageTransition.current = play(transition, null);
    }
    play(reactions?.[moment], at);
  });

  // Spento il movimento (o cambiato tema: `key` in ThemeLayers) si ferma anche ciò che è a metà.
  useEffect(() => {
    if (!awake) return;
    const active = running.current;
    return () => {
      for (const stop of [...active]) stop();
    };
  }, [awake]);

  return (
    <div ref={host} className="app-fx" aria-hidden="true">
      {overlay && layerRuns(overlay.onPhone, conditions) && createElement(overlay.Component)}
    </div>
  );
}

/** Tutto il resto: ciò che segue il puntatore, lo strato sopra l'app, transizioni, reazioni e suoni. In fondo a `.app`. */
export function ThemeLayers() {
  const { pointer, overlay, transition, reactions, sounds, ambient } = useThemeVariant(THEME_EFFECTS);
  const compact = useCompact();
  const { id } = useTheme();
  return (
    <>
      {pointer && !compact && <Pointer piece={pointer} />}
      {(overlay || transition || reactions) && <Layer key={id} overlay={overlay} transition={transition} reactions={reactions} />}
      {(sounds || ambient) && <ThemeSounds sounds={sounds} ambient={ambient} />}
    </>
  );
}
