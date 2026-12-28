/** La città si sposta un poco dalla parte opposta al puntatore: scrive `--px` (-1..1) sullo sfondo, una volta per frame. */
export function startParallax(): () => void {
  let x = 0;
  let frame = 0;
  // cercato ogni volta: lo sfondo può smontarsi e rimontarsi
  const scene = () => document.querySelector<HTMLElement>(".ipo-scene");
  const update = () => {
    frame = 0;
    scene()?.style.setProperty("--px", ((x / window.innerWidth - 0.5) * -2).toFixed(3));
  };
  const onMove = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    x = e.clientX;
    if (!frame) frame = requestAnimationFrame(update);
  };
  window.addEventListener("pointermove", onMove, { passive: true });
  return () => {
    window.removeEventListener("pointermove", onMove);
    if (frame) cancelAnimationFrame(frame);
    scene()?.style.removeProperty("--px");
  };
}
