import { linkKey } from "../../../src/widgets/cart/lib/bridge";
import { parsePrice } from "../../../src/widgets/cart/lib/money";
import { CURRENCIES, type Currency } from "../../../src/widgets/cart/lib/types";
import type { Fonte, Lettura, Nodo } from "./tipi";

/* Le fonti che valgono per ogni negozio: dati strutturati (JSON-LD, microdati), meta tag, titolo. */

export const pulisci = (text: string | null | undefined): string => (text ?? "").replace(/[\s\u200e\u200f]+/g, " ").trim();

/** Primo testo non vuoto tra gli elementi trovati. */
export function testo(doc: Nodo, selector: string): string {
  for (const el of doc.querySelectorAll(selector)) {
    const t = pulisci(el.textContent);
    if (t) return t;
  }
  return "";
}

const meta = (doc: Nodo, ...names: string[]): string => {
  for (const n of names) {
    for (const el of doc.querySelectorAll(`meta[property="${n}"], meta[name="${n}"]`)) {
      const v = pulisci(el.getAttribute("content"));
      if (v) return v;
    }
  }
  return "";
};

const valuta = (v: unknown): Currency | null => CURRENCIES.find((c) => c === String(v ?? "").trim().toUpperCase()) ?? null;

/**
 * Prezzo in un formato per macchine ("189.00", 189, "1299"). "1.299" è ambiguo (tre decimali o migliaia?): incerto.
 * Una valuta che l'app non conosce è incerta anche lei, non diventa euro.
 */
export function prezzoMacchina(value: unknown, currency: unknown): Lettura {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const c = valuta(currency);
  if (!c) return "incerto";
  const m = /^(\d+)(?:\.(\d+))?$/.exec(text);
  if (!m) {
    const p = parsePrice(text);
    return p && p.cents > 0 && (p.currency === null || p.currency === c) ? { cents: p.cents, currency: c } : "incerto";
  }
  const dec = (m[2] ?? "").replace(/0+$/, "");
  if (dec.length > 2) return "incerto";
  const cents = Number(m[1]) * 100 + Number(dec.padEnd(2, "0"));
  // zero è "non disponibile", non "gratis"
  return cents > 0 && cents <= 1_000_000_000 ? { cents, currency: c } : null;
}

/** Più letture della stessa cosa: valgono solo se dicono tutte lo stesso prezzo. */
export function concordi(all: readonly Lettura[]): Lettura {
  const seen = all.filter((p) => p !== null);
  if (seen.length === 0) return null;
  const [first] = seen;
  if (first === "incerto") return "incerto";
  return seen.every((p) => p !== "incerto" && p.cents === first.cents && p.currency === first.currency) ? first : "incerto";
}

// ------------------------------------------------------------ JSON-LD

type Json = Record<string, unknown>;
const isJson = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);
const isType = (node: Json, type: string) => list(node["@type"]).some((t) => String(t).replace(/^.*[/#:]/, "") === type);

/** I prodotti dichiarati dalla pagina, non quelli "consigliati" annidati dentro. */
function prodotti(value: unknown, depth = 0): Json[] {
  if (depth > 4) return [];
  if (Array.isArray(value)) return value.flatMap((v) => prodotti(v, depth + 1));
  if (!isJson(value)) return [];
  if (isType(value, "Product") || isType(value, "ProductGroup")) return [value];
  return [value["@graph"], value.mainEntity].flatMap((v) => prodotti(v, depth + 1));
}

/** Prezzo barrato, al chilo o a rate dentro `priceSpecification`: non è il prezzo da pagare. */
const altroPrezzo = (s: Json) => /ListPrice|SRP|MSRP|Strikethrough|Regular/i.test(String(s.priceType ?? "")) || s.referenceQuantity !== undefined || s.billingDuration !== undefined || s.billingIncrement !== undefined;

function offerta(offer: unknown, currency: unknown): Lettura {
  if (!isJson(offer)) return null;
  const c = offer.priceCurrency ?? currency;
  if (isType(offer, "AggregateOffer")) {
    const inner = concordi(list(offer.offers).map((o) => offerta(o, c)));
    if (inner) return inner;
    const low = prezzoMacchina(offer.lowPrice ?? offer.price, c);
    if (offer.highPrice === undefined) return low && Number(offer.offerCount ?? 2) !== 1 && offer.price === undefined ? "incerto" : low;
    return concordi([low, prezzoMacchina(offer.highPrice, c)]);
  }
  if (offer.price !== undefined) return prezzoMacchina(offer.price, c);
  const specs = list(offer.priceSpecification).filter(isJson).filter((s) => !altroPrezzo(s));
  return concordi(specs.map((s) => prezzoMacchina(s.price, s.priceCurrency ?? c)));
}

function immagine(v: unknown): string {
  const [first] = list(v);
  if (typeof first === "string") return first;
  return isJson(first) ? immagine(first.url ?? first.contentUrl) : "";
}

export function daJsonLd(doc: Nodo, url: string): Fonte {
  const found = [...doc.querySelectorAll('script[type="application/ld+json"]')].flatMap((s) => {
    try {
      return prodotti(JSON.parse(s.textContent ?? ""));
    } catch {
      return [];
    }
  });
  // una pagina con più prodotti è un elenco: vale solo quello che dichiara questo indirizzo
  const names = new Set(found.map((p) => pulisci(String(p.name ?? ""))));
  const own = names.size <= 1 ? found : found.filter((p) => [p.url, p["@id"], ...list(p.offers).map((o) => isJson(o) && o.url)].some((u) => typeof u === "string" && stessoLink(u, url)));
  if (own.length === 0) return {};
  const [p] = own;
  const offers = own.flatMap((x) => [...list(x.offers), ...list(x.hasVariant).flatMap((v) => (isJson(v) ? list(v.offers) : []))]);
  return { name: pulisci(typeof p.name === "string" ? p.name : ""), image: immagine(p.image), price: concordi(offers.map((o) => offerta(o, undefined))) };
}

function stessoLink(a: string, b: string): boolean {
  try {
    return linkKey(new URL(a, b).href) === linkKey(b);
  } catch {
    return false;
  }
}

// ------------------------------------------------------------ microdati, meta tag, titolo

export function daMicrodati(doc: Nodo): Fonte {
  const items = [...doc.querySelectorAll('[itemtype*="schema.org/Product"]')];
  if (items.length !== 1) return {};
  const [item] = items;
  const value = (el: Nodo | null) => pulisci(el?.getAttribute("content") ?? el?.textContent);
  const currency = value(item.querySelector('[itemprop="priceCurrency"]'));
  const img = item.querySelector('[itemprop="image"]');
  const range = item.querySelector('[itemprop="lowPrice"]') && item.querySelector('[itemprop="highPrice"]');
  return {
    name: value(item.querySelector('[itemprop="name"]')),
    image: pulisci(img?.getAttribute("content") ?? img?.getAttribute("src") ?? img?.getAttribute("href")),
    price: range ? "incerto" : concordi([...item.querySelectorAll('[itemprop="price"]')].map((el) => prezzoMacchina(value(el), currency))),
  };
}

export function daMeta(doc: Nodo): Fonte {
  return {
    name: meta(doc, "og:title", "twitter:title"),
    image: meta(doc, "og:image:secure_url", "og:image", "twitter:image"),
    price: prezzoMacchina(meta(doc, "product:sale_price:amount", "product:price:amount", "og:price:amount"), meta(doc, "product:sale_price:currency", "product:price:currency", "og:price:currency")),
  };
}

export const daTitolo = (doc: Nodo): Fonte => ({ name: testo(doc, "h1") || testo(doc, "title") });
