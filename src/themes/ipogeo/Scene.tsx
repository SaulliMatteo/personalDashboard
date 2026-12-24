import { useEffect, useRef } from "react";
import { useCompact } from "../../core/layout/useCompact";
import { useTheme } from "../../core/theme/useTheme";
import { citySvg } from "./city";
import "./scene.css";

/** Il disegno sborda un po' ai lati, come nel mockup. */
const BLEED = 24;
/** Altezza della nebbia, in pixel della pagina. */
const MIST_H = 210;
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

/** Disegna la città alla misura del canvas. Finché non è pronta resta il disegno di prima. */
async function paint(canvas: HTMLCanvasElement, phone: boolean, isCurrent: () => boolean) {
  const { clientWidth, clientHeight } = canvas;
  const g = canvas.getContext("2d");
  if (!g || clientWidth === 0 || clientHeight === 0) return;
  const style = getComputedStyle(document.documentElement);
  const token = (name: string) => style.getPropertyValue(`--cave-${name}`).trim();
  const scale = Math.min(MAX_SCALE, window.devicePixelRatio || 1);
  const width = Math.round((clientWidth + BLEED * 2) * scale);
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
    },
    width,
    height,
    phone
  );
  const [far, town, roots] = await Promise.all([loadSvg(layers.far), loadSvg(layers.town), loadSvg(layers.roots)]);
  if (!isCurrent()) return;

  canvas.width = Math.round(clientWidth * scale);
  canvas.height = height;
  const draw = (image: HTMLImageElement) => g.drawImage(image, -BLEED * scale, 0, width, height);
  // Un banco di nebbia largo più della finestra, sfumato fino al bordo dell'ellisse.
  g.fillStyle = token("mist");
  const mist = g.fillStyle; // riletto, il canvas lo dà sempre come #rrggbb
  const fog = () => {
    const rx = clientWidth * 0.8 * scale;
    const ry = (MIST_H / 2) * scale;
    const gradient = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    gradient.addColorStop(0, `${mist}4D`);
    gradient.addColorStop(1, `${mist}00`);
    g.save();
    g.translate(canvas.width / 2, ry);
    g.scale(rx, ry);
    g.fillStyle = gradient;
    g.fillRect(-1, -1, 2, 2);
    g.restore();
  };
  draw(far);
  fog();
  draw(town);
  fog();
  draw(roots);
}

/**
 * Sfondo di Ipogeo, dentro `.app-wall` (app/ThemeEffects.tsx): cielo e ombre ai bordi li dà il CSS (scene.css), la città
 * si disegna una volta per variante e misura della finestra e poi è solo un'immagine.
 */
function Scene() {
  const { mode } = useTheme();
  const phone = useCompact();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let run = 0;
    let timer: number | undefined;
    let drawn = "";
    const repaint = () => {
      const size = `${canvas.clientWidth}x${canvas.clientHeight}@${window.devicePixelRatio}`;
      if (size === drawn) return;
      drawn = size;
      const mine = ++run;
      paint(canvas, phone, () => mine === run).catch((error) => {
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

  return (
    <div className="ipo-scene">
      <canvas ref={canvasRef} />
    </div>
  );
}

export default Scene;
