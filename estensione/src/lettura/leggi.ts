import { cleanLink } from "../../../src/widgets/cart/lib/bridge";
import { shopFromLink } from "../../../src/widgets/cart/lib/shop";
import { aliexpress, senzaSito } from "./aliexpress";
import { amazon, asinScelto } from "./amazon";
import { daJsonLd, daMeta, daMicrodati, daTitolo } from "./comune";
import type { Fonte, Nodo, Prodotto } from "./tipi";

/** Lettori dedicati, per nome del negozio (lib/shop.ts dell'app). Per aggiungerne uno: un file e una riga qui. */
const DEDICATI: Record<string, (doc: Nodo) => Fonte> = { Amazon: amazon, AliExpress: aliexpress };

function assoluto(src: string, base: string): string {
  try {
    const u = new URL(src, base);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : "";
  } catch {
    return "";
  }
}

/** Il prodotto della pagina: lettore dedicato, poi dati strutturati, meta tag, titolo. Pura. */
export function leggiProdotto(doc: Nodo, pageUrl: string): Prodotto {
  const shop = shopFromLink(pageUrl);
  const fonti = [DEDICATI[shop]?.(doc) ?? {}, daJsonLd(doc, pageUrl), daMicrodati(doc), daMeta(doc), daTitolo(doc)];
  // la prima fonte che parla del prezzo decide, anche se dice "non sono sicura"
  const price = fonti.map((f) => f.price ?? null).find((p) => p !== null) ?? null;
  const name = fonti.map((f) => f.name).find(Boolean) ?? "";
  const asin = shop === "Amazon" ? asinScelto(doc) : "";
  return {
    name: (shop === "AliExpress" ? senzaSito(name) : name).slice(0, 300),
    price: price === "incerto" ? null : price,
    image: fonti.map((f) => (f.image ? assoluto(f.image, pageUrl) : "")).find(Boolean) ?? "",
    url: cleanLink(asin ? new URL(`/dp/${asin}`, pageUrl).href : pageUrl),
  };
}
