import { CURRENCIES, type Currency } from "../../../src/widgets/cart/lib/types";
import { parsePrice } from "../../../src/widgets/cart/lib/money";
import { concordi, pulisci, testo } from "./comune";
import type { Fonte, Lettura, Nodo } from "./tipi";

/*
 * Lettore di Amazon. Quando il sito cambia si corregge qui; una pagina di esempio ridotta sta in prove/pagine/.
 * Si legge solo "il prezzo da pagare" (`priceToPay`): fuori il barrato, il prezzo al chilo, le rate, l'abbonamento, i
 * coupon (da applicare, quindi non sicuri) e i venditori alternativi.
 */

/** Riquadri del prezzo, dal più affidabile. Vale il primo che ne contiene uno. */
const RIQUADRI = [
  "#corePriceDisplay_desktop_feature_div",
  "#corePriceDisplay_mobile_feature_div",
  "#corePrice_desktop",
  "#corePrice_feature_div",
  "#apex_desktop",
  "#buybox",
];
/** Pagine vecchie e libri. */
const VECCHI = ["#price_inside_buybox", "#newBuyBoxPrice", "#priceblock_ourprice", "#priceblock_dealprice", "#priceblock_saleprice", "#kindle-price"];

const VALUTA: Record<string, Currency> = { "€": "EUR", $: "USD", "£": "GBP", "¥": "JPY" };

function prezzo(el: Nodo): Lettura {
  // il testo per lettori di schermo è il più pulito, ma a volte è vuoto
  const hidden = pulisci(el.querySelector(".a-offscreen")?.textContent);
  const parsed = hidden ? parsePrice(hidden) : null;
  if (parsed?.currency) return { cents: parsed.cents, currency: parsed.currency };
  const whole = (el.querySelector(".a-price-whole")?.textContent ?? "").replace(/\D/g, "");
  const fraction = (el.querySelector(".a-price-fraction")?.textContent ?? "").replace(/\D/g, "");
  const symbol = pulisci(el.querySelector(".a-price-symbol")?.textContent);
  const currency = VALUTA[symbol] ?? CURRENCIES.find((c) => c === symbol);
  if (!whole || !currency || fraction.length > 2) return hidden || whole ? "incerto" : null;
  return { cents: Number(whole) * 100 + Number(fraction.padEnd(2, "0")), currency };
}

export function amazon(doc: Nodo): Fonte {
  const name = testo(doc, "#productTitle") || testo(doc, "#title");
  if (!name) return {};
  const img = doc.querySelector("#landingImage") ?? doc.querySelector("#imgBlkFront") ?? doc.querySelector("#main-image");
  return { name, image: pulisci(img?.getAttribute("data-old-hires")) || pulisci(img?.getAttribute("src")), price: prezzoDi(doc) };
}

function prezzoDi(doc: Nodo): Lettura {
  for (const id of RIQUADRI) {
    const box = doc.querySelector(id);
    if (!box) continue;
    if (box.querySelector(".a-price-range")) return "incerto";
    const found = concordi([...box.querySelectorAll(".priceToPay, .apexPriceToPay")].map(prezzo));
    if (found) return found;
  }
  for (const id of VECCHI) {
    const text = testo(doc, id);
    if (!text) continue;
    const p = parsePrice(text);
    return p?.currency ? { cents: p.cents, currency: p.currency } : "incerto";
  }
  // la pagina è di un prodotto ma il prezzo non c'è (non disponibile, scegli una variante): le altre fonti sbaglierebbero
  return "incerto";
}

/** Il codice della variante scelta: nell'indirizzo può esserci ancora quella di prima. */
export function asinScelto(doc: Nodo): string {
  const value = pulisci(doc.querySelector("#ASIN")?.getAttribute("value"));
  return /^[A-Z0-9]{10}$/.test(value) ? value : "";
}
