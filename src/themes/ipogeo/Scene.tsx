import { useEffect, useRef, useSyncExternalStore, type CSSProperties } from "react";
import { getActivity, subscribeActivity } from "../../core/activity/activityBus";
import { useCompact } from "../../core/layout/useCompact";
import { useTheme } from "../../core/theme/useTheme";
import type { BackgroundMotion } from "../effectTypes";
import { citySvg, dustSpecks, LIT_BOX, sceneScale } from "./city";
import "./scene.css";

const DUST = dustSpecks();
/** I canvas della scena, dal fondo al primo piano; le luci stanno sopra il loro strato. */
const CANVASES = ["far", "town", "townLit", "townHaloA", "townHaloB", "roots", "lampsLit", "lampsHalo"] as const;
type CanvasName = (typeof CANVASES)[number];
type Canvases = Record<CanvasName, HTMLCanvasElement>;
/** Oltre il doppio dei pixel non si vede differenza, ma il disegno pesa. */
const MAX_SCALE = 2;
/** Trascinando il bordo della finestra si ridisegna una volta sola, alla fine. */
const RESIZE_DELAY_MS = 180;

function loadSvg(svg: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("SVG non caricato"));
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
}

/** Disegna la città alla misura dei canvas. Finché non è pronta resta il disegno di prima. */
async function paint(canvases: Canvases, phone: boolean, isCurrent: () => boolean) {
  // con la sporgenza ai lati (scene.css): gli strati si spostano col puntatore senza scoprire il bordo
  const { clientWidth, clientHeight } = canvases.far;
  if (clientWidth === 0 || clientHeight === 0) return;
  const style = getComputedStyle(document.documentElement);
  const token = (name: string) => style.getPropertyValue(`--cave-${name}`).trim();
  const scale = Math.min(MAX_SCALE, window.devicePixelRatio || 1);
  const width = Math.round(clientWidth * scale);
  const height = Math.round(clientHeight * scale);
  const layers = citySvg(
    {
      far: token("far"),
      mid: token("mid"),
      near: token("near"),
      stroke: token("stroke"),
      rim: token("rim"),
      window: token("window"),
      windowLine: token("window-line"),
      windowLit: token("window-lit"),
      light: token("light"),
    },
    width,
    height,
    phone
  );
  const [townHaloA, townHaloB] = layers.townHalos;
  const svgs: Record<CanvasName, string> = { ...layers, townHaloA, townHaloB };
  const images = await Promise.all(CANVASES.map((name) => loadSvg(svgs[name])));
  if (!isCurrent()) return;

  const unit = sceneScale(clientWidth, clientHeight);
  canvases.far.closest<HTMLElement>(".ipo-scene")?.style.removeProperty("--stretch");
  CANVASES.forEach((name, i) => {
    const canvas = canvases[name];
    const full = name === "far" || name === "town" || name === "roots";
    canvas.width = full ? width : Math.ceil(LIT_BOX.w * unit * scale);
    canvas.height = full ? height : Math.ceil(LIT_BOX.h * unit * scale);
    if (!full) {
      canvas.style.width = `${LIT_BOX.w * unit}px`;
      canvas.style.height = `${LIT_BOX.h * unit}px`;
    }
    canvas.getContext("2d")?.drawImage(images[i], 0, 0, canvas.width, canvas.height);
  });
}

/** Il timer dello Studio corre (studio o pausa del pomodoro): le finestre sono accese. */
const timerRuns = () => getActivity().studyTimer?.runningSince != null;

/**
 * Sfondo di Ipogeo, dentro `.app-wall` (app/ThemeEffects.tsx): cielo, nebbia, polvere e ombre ai bordi li dà il CSS
 * (scene.css), la città si disegna una volta per variante e misura della finestra e poi sono solo immagini: a muoverle
 * bastano `transform` e `opacity`. Le finestre si accendono finché il timer corre.
 */
function Scene({ motion }: { motion: BackgroundMotion }) {
  const { mode } = useTheme();
  const phone = useCompact();
  const lit = useSyncExternalStore(subscribeActivity, timerRuns);
  const refs = useRef<Partial<Canvases>>({});

  useEffect(() => {
    const canvases = refs.current as Canvases;
    const canvas = canvases.far;
    let run = 0;
    let timer: number | undefined;
    let drawn = "";
    const repaint = () => {
      const size = `${canvas.clientWidth}x${canvas.clientHeight}@${window.devicePixelRatio}`;
      if (size === drawn) return;
      drawn = size;
      const mine = ++run;
      paint(canvases, phone, () => mine === run).catch((error) => {
        console.error("Sfondo di Ipogeo non disegnato:", error);
        if (mine === run) drawn = ""; // si riprova alla prossima occasione
      });
    };
    // Finestra portata su un monitor con un'altra scala: la misura può restare uguale, i pixel no.
    let density: MediaQueryList | undefined;
    const onDensity = () => {
      density?.removeEventListener("change", onDensity);
      density = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
      density.addEventListener("change", onDensity);
      repaint();
    };
    // un frame dopo: data-mode su <html> è già quello nuovo e i token vanno riletti
    const frame = requestAnimationFrame(onDensity);
    const observer = new ResizeObserver(() => {
      // Finché non è ridisegnata la città si allarga con la finestra (object-fit): le luci la seguono.
      const [w, h] = drawn.split(/[x@]/).map(Number);
      if (w && h) canvas.closest<HTMLElement>(".ipo-scene")?.style.setProperty("--stretch", `${Math.max(canvas.clientWidth / w, canvas.clientHeight / h)}`);
      window.clearTimeout(timer);
      timer = window.setTimeout(repaint, RESIZE_DELAY_MS);
    });
    observer.observe(canvas);
    return () => {
      run++;
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      observer.disconnect();
      density?.removeEventListener("change", onDensity);
    };
  }, [mode, phone]);

  const layer = (name: CanvasName, className?: string) => (
    <canvas
      className={className}
      ref={(el) => {
        if (el) refs.current[name] = el;
      }}
    />
  );
  return (
    <div className="ipo-scene" data-motion={motion} data-lit={lit || undefined}>
      <div className="ipo-layer ipo-layer--far">{layer("far")}</div>
      <div className="ipo-mist" />
      <div className="ipo-layer ipo-layer--town">
        {layer("town")}
        {layer("townLit", "ipo-lit")}
        {layer("townHaloA", "ipo-lit ipo-halo")}
        {layer("townHaloB", "ipo-lit ipo-halo ipo-halo--b")}
      </div>
      <div className="ipo-mist ipo-mist--back" />
      <div className="ipo-layer ipo-layer--roots">
        {layer("roots")}
        {layer("lampsLit", "ipo-lit")}
        {layer("lampsHalo", "ipo-lit ipo-halo")}
      </div>
      {motion !== "still" &&
        DUST.map(({ left, top, elapsed }) => (
          <i key={left} className="ipo-dust" style={{ left: `${left}%`, top: `${top}%`, animationDelay: `${-elapsed}s` } as CSSProperties} />
        ))}
    </div>
  );
}

export default Scene;
