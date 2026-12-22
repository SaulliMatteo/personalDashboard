import { useEffect } from "react";

const CARDS = ".border-glow-card";

/**
 * Un solo listener per tutta l'app (non uno per card): al movimento del puntatore, una volta per frame, scrive su
 * ogni card `--lx`/`--ly`, la posizione del puntatore dentro la card, che Vetro usa per il riflesso
 * (Temi Vetro e Ombra.html, `updateFx`). `on` falso = spento (altri temi, animazioni spente, movimento ridotto).
 */
export function usePointerFx(on: boolean) {
  useEffect(() => {
    if (!on) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let x = window.innerWidth * 0.6;
    let y = window.innerHeight * 0.25;
    let frame = 0;

    const update = () => {
      frame = 0;
      document.querySelectorAll<HTMLElement>(CARDS).forEach((card) => {
        const b = card.getBoundingClientRect();
        card.style.setProperty("--lx", `${x - b.left}px`);
        card.style.setProperty("--ly", `${y - b.top}px`);
      });
    };

    const onMove = (e: PointerEvent) => {
      x = e.clientX;
      y = e.clientY;
      if (!frame) frame = requestAnimationFrame(update);
    };
    const onResize = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("resize", onResize);
    update();
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("resize", onResize);
      if (frame) cancelAnimationFrame(frame);
      // via le variabili: il CSS torna ai valori di riposo
      document.querySelectorAll<HTMLElement>(CARDS).forEach((card) => {
        for (const v of ["--lx", "--ly"]) card.style.removeProperty(v);
      });
    };
  }, [on]);
}
