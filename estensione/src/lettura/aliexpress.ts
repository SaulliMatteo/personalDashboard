import { parsePrice } from "../../../src/widgets/cart/lib/money";
import { concordi, pulisci, testo } from "./comune";
import type { Fonte, Lettura, Nodo } from "./tipi";

/*
 * Lettore di AliExpress. Le classi del sito hanno una parte che cambia a ogni pubblicazione ("price--current--I3Zeidd"):
 * si guarda solo l'inizio. Quando il sito cambia si corregge qui.
 */

const PREZZO = ['[class*="price-default--current"]', '[class*="price--currentPriceText"]', '[class*="price--current--"]', ".product-price-current", ".uniform-banner-box-price"];
const TITOLO = ['h1[data-pl="product-title"]', '[class*="title--wrap"] h1', ".product-title-text"];
const FOTO = ['[class*="magnifier--image"]', '[class*="image-view"] img', ".magnifier-image"];
/** Prezzo riservato a chi compra per la prima volta: non è quello che pagherebbe chiunque. */
const PRIMO_ACQUISTO = /nuov[io] (utent|client|acquirent)|primo acquisto|new (user|shopper|customer)|welcome deal/i;

export function aliexpress(doc: Nodo): Fonte {
  const name = TITOLO.map((s) => testo(doc, s)).find(Boolean) ?? "";
  if (!name) return {};
  const img = FOTO.map((s) => doc.querySelector(s)).find((el) => el !== null);
  return { name, image: originale(pulisci(img?.getAttribute("src"))), price: prezzoDi(doc) };
}

/** "foto.png_960x960.png_.avif" → "foto.png": l'app accetta solo JPEG, PNG e WebP. */
const originale = (src: string) => src.replace(/(\.(?:jpe?g|png|webp))_.*$/i, "$1");

/** Il nome nei dati per i motori di ricerca finisce con il nome del sito. */
export const senzaSito = (name: string): string => name.replace(/\s*-\s*AliExpress(\s+\d+)?$/i, "");

function prezzoDi(doc: Nodo): Lettura {
  for (const banner of doc.querySelectorAll('[class*="banner"], [class*="price--"]')) {
    if (PRIMO_ACQUISTO.test(banner.textContent ?? "")) return "incerto";
  }
  for (const selector of PREZZO) {
    const texts = [...doc.querySelectorAll(selector)].map((el) => pulisci(el.textContent)).filter(Boolean);
    if (texts.length === 0) continue;
    // "5,20 - 9,80 €" non è un prezzo: parsePrice lo rifiuta
    return concordi(
      texts.map((t) => {
        const p = parsePrice(t);
        return p?.currency ? { cents: p.cents, currency: p.currency } : "incerto";
      })
    );
  }
  return null;
}
