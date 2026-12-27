import { leggiProdotto } from "./leggi";
import type { Nodo, Prodotto } from "./tipi";

/*
 * Entra nella pagina solo quando si preme l'icona (activeTab), in un mondo separato dagli script del sito. Legge e
 * basta: non cambia niente, non parla col ponte e non vede il token.
 */

export interface Letto {
  product: Prodotto;
  /** Dove si vede la foto, in pixel della cattura; null se non è in vista (allora non si può ritagliare). */
  area: { x: number; y: number; w: number; h: number } | null;
}

/** Le immagini grandi in alto nella pagina, in ordine di lettura: la prima di solito è la foto del prodotto. */
function grandi(): { el: HTMLImageElement; r: DOMRect }[] {
  const all = [...document.images]
    .map((el) => ({ el, r: el.getBoundingClientRect() }))
    .filter(({ el, r }) => el.complete && el.naturalWidth >= 200 && r.width >= 120 && r.height >= 120 && r.width / r.height < 3 && r.top + scrollY < innerHeight * 1.5);
  // fuori le miniature: contano solo quelle paragonabili alla più grande
  const max = Math.max(0, ...all.map(({ r }) => r.width * r.height));
  return all.filter(({ r }) => r.width * r.height >= max * 0.2).sort((a, b) => a.r.top - b.r.top || a.r.left - b.r.left);
}

/** Niente sopra: un avviso dei cookie davanti alla foto finirebbe nel ritaglio. */
function scoperta(el: Element, r: DOMRect): boolean {
  // il riquadro della foto: il contenitore più esterno grande più o meno come lei
  let box = el;
  for (let up = el.parentElement; up && up !== document.body; up = up.parentElement) {
    const u = up.getBoundingClientRect();
    if (u.width * u.height > r.width * r.height * 1.4) break;
    box = up;
  }
  return [[0.5, 0.5], [0.15, 0.15], [0.85, 0.15], [0.15, 0.85], [0.85, 0.85]].every(([x, y]) => {
    const top = document.elementFromPoint(r.left + r.width * x, r.top + r.height * y);
    // zone trasparenti dello stesso riquadro (lente, freccette) vanno bene
    return top !== null && box.contains(top);
  });
}

function leggi(): Letto {
  const product = leggiProdotto(document as unknown as Nodo, location.href);
  const images = grandi();
  // alcuni negozi non dichiarano la foto: vale la prima grande
  if (!product.image) product.image = images.map(({ el }) => el.currentSrc).find((s) => s.startsWith("https:")) ?? "";
  const own = images.filter(({ el }) => el.currentSrc === product.image || el.src === product.image);
  // l'indirizzo dichiarato spesso è una versione più grande di quella mostrata: allora si guarda la prima grande in vista
  const seen = (own.length > 0 ? own : images).find(({ el, r }) => r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth && scoperta(el, r));
  const k = devicePixelRatio;
  return { product, area: seen ? { x: seen.r.left * k, y: seen.r.top * k, w: seen.r.width * k, h: seen.r.height * k } : null };
}

(globalThis as typeof globalThis & { __carrelloLeggi?: () => Letto }).__carrelloLeggi = leggi;
