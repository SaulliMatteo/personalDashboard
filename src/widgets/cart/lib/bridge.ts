import { hostOf, parseLink, shopFromLink } from "./shop";
import { CURRENCIES, PRIORITIES, type Cart, type CartField, type CartItem, type Currency, type FieldValues, type Priority } from "./types";

/*
 * Ciò che arriva dall'estensione del browser attraverso il ponte (src-tauri/src/cart_bridge/). Il Rust ha già controllato
 * tutto (validate.rs): qui si ricontrolla come se non l'avesse fatto. Puro.
 */

export interface BridgeAdd {
  requestId: string;
  cartId: number | null;
  name: string;
  priceCents: number | null;
  currency: Currency;
  shop: string;
  url: string;
  quantity: number;
  priority: Priority;
  note: string;
  values: FieldValues;
  /** Immagine in base64: si ridisegna sempre prima di salvarla. */
  photo: string | null;
}

export type BridgeRequest = { id: number } & (
  | { op: "carts" }
  | { op: "check"; url: string }
  | { op: "add"; add: BridgeAdd }
  | { op: "price"; url: string; priceCents: number; currency: Currency }
  | { op: "undo"; requestId: string }
);

/** Entro quando si può annullare un'aggiunta. */
export const UNDO_MS = 10 * 60 * 1000;

const MAX_CENTS = 1_000_000_000;
const MAX_PHOTO_CHARS = 1_400_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

type Raw = Record<string, unknown>;
const isRaw = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);
const isInt = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
const isText = (v: unknown, max: number): v is string => typeof v === "string" && [...v].length <= max;
const isCurrency = (v: unknown): v is Currency => CURRENCIES.some((c) => c === v);
const link = (v: unknown): string | null => (typeof v === "string" && /^https?:/i.test(v) ? parseLink(v) : null);

function parseAdd(p: Raw): BridgeAdd | null {
  const { requestId, cartId, name, priceCents, currency, shop, quantity, priority, note, values, photo } = p;
  const url = link(p.url);
  if (typeof requestId !== "string" || !UUID.test(requestId) || url === null) return null;
  if (cartId !== null && !isInt(cartId, 1, Number.MAX_SAFE_INTEGER)) return null;
  if (!isText(name, 300) || !name.trim() || !isText(shop, 80) || !isText(note, 1000)) return null;
  if (priceCents !== null && !isInt(priceCents, 0, MAX_CENTS)) return null;
  if (!isCurrency(currency) || !isInt(quantity, 1, 99)) return null;
  const rank = PRIORITIES.find((x) => x === priority);
  if (!rank || !isRaw(values)) return null;
  const pairs = Object.entries(values);
  if (pairs.length > 30 || !pairs.every((e): e is [string, string] => isText(e[1], 200))) return null;
  if (photo !== null && !isText(photo, MAX_PHOTO_CHARS)) return null;
  return {
    requestId,
    cartId,
    name: name.trim(),
    priceCents,
    currency,
    shop: shop.trim() || shopFromLink(url),
    url,
    quantity,
    priority: rank,
    note: note.trim(),
    values: Object.fromEntries(pairs),
    photo,
  };
}

/** La richiesta da eseguire, o null se qualcosa non torna. */
export function parseBridgeRequest(raw: unknown): BridgeRequest | null {
  if (!isRaw(raw) || !isInt(raw.id, 1, Number.MAX_SAFE_INTEGER) || !isRaw(raw.payload)) return null;
  const { id, op, payload: p } = raw;
  switch (op) {
    case "carts":
      return { id, op };
    case "check": {
      const url = link(p.url);
      return url === null ? null : { id, op, url };
    }
    case "price": {
      const url = link(p.url);
      return url !== null && isInt(p.priceCents, 0, MAX_CENTS) && isCurrency(p.currency) ? { id, op, url, priceCents: p.priceCents, currency: p.currency } : null;
    }
    case "undo":
      return typeof p.requestId === "string" && UUID.test(p.requestId) ? { id, op, requestId: p.requestId } : null;
    case "add": {
      const add = parseAdd(p);
      return add && { id, op, add };
    }
    default:
      return null;
  }
}

/** Solo i valori che il campo ammette davvero; gli altri campi (e quelli di altri carrelli) si buttano. */
export function valuesForFields(fields: readonly CartField[], values: FieldValues): FieldValues {
  const good = (f: CartField, v: string) => {
    switch (f.type) {
      case "data":
        return /^\d{4}-\d{2}-\d{2}$/.test(v);
      case "numero":
        return Number.isFinite(Number(v));
      case "scelta":
        return f.options?.includes(v) ?? false;
      case "sino":
        return v === "si" || v === "no";
      default:
        return true;
    }
  };
  return Object.fromEntries(
    fields.flatMap((f) => {
      const v = (Object.hasOwn(values, f.id) ? values[f.id] : "").trim();
      return v && good(f, v) ? [[f.id, v]] : [];
    })
  );
}

/** Parametri che dicono da dove si arriva o chi prende la provvigione, non cosa si guarda. */
const TRACKING =
  /^(utm_.*|(fb|g|ms|tt|dc|y|tw)clid|gbraid|wbraid|gad_.*|_ga.*|_gl|mc_.*|mkt_.*|ref|ref_|referrer|tag|linkcode|linkid|ascsubtag|spm|scm|pvid|aff.*|algo_.*|srsltid|awc|awaid|irclickid|irgwc|cjevent|ranmid|raneaid|ransiteid|clickid|campaign(id)?|cmpid|partner(id)?|subid.*|igshid|sscid|epik|wt_mc|mtm_.*|pk_.*|hsa_.*)$/i;

/**
 * Il link da salvare: senza tracciamento né codici di affiliazione, con ciò che identifica prodotto e variante. Amazon e
 * AliExpress si riducono al codice del prodotto.
 */
export function cleanLink(url: string): string {
  const key = linkKey(url);
  if (!key) return url;
  const u = new URL(url);
  const [shop, , code] = key.split(":");
  if (shop === "amazon" && code) return `${u.origin}/dp/${code}`;
  if (shop === "aliexpress") {
    const sku = u.searchParams.get("sku_id");
    return `${u.origin}/item/${key.split(":")[1]}.html${sku ? `?sku_id=${encodeURIComponent(sku)}` : ""}`;
  }
  for (const k of [...u.searchParams.keys()]) if (TRACKING.test(k)) u.searchParams.delete(k);
  // alcuni siti tengono la pagina dopo il cancelletto
  if (!/^#[!/]/.test(u.hash)) u.hash = "";
  return u.href;
}

/**
 * Chiave per riconoscere lo stesso prodotto da link scritti in modi diversi: per Amazon e AliExpress il codice del
 * prodotto, per gli altri il link senza www, tracciamento e ancora.
 */
export function linkKey(url: string): string {
  const host = hostOf(url);
  if (!host) return "";
  const u = new URL(url);
  const shop = shopFromLink(url);
  if (shop === "Amazon") {
    const code = /\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})(?:[/?]|$)/i.exec(u.pathname + u.search)?.[1];
    if (code) return `amazon:${host.replace(/^.*?amazon\./, "")}:${code.toUpperCase()}`;
  }
  if (shop === "AliExpress") {
    const code = /\/item\/(?:.*\/)?(\d+)\.html/.exec(u.pathname)?.[1];
    if (code) return `aliexpress:${code}:${u.searchParams.get("sku_id") ?? ""}`;
  }
  const query = [...u.searchParams].filter(([k]) => !TRACKING.test(k)).map(([k, v]) => `${k}=${v}`).sort();
  return `${host}${u.pathname.replace(/\/+$/, "")}?${query.join("&")}`;
}

/** Il prodotto già salvato con quel link: prima quelli da comprare, poi il più recente. */
export function findByLink(items: readonly CartItem[], url: string): CartItem | null {
  const key = linkKey(url);
  if (!key) return null;
  const same = items.filter((i) => i.url !== "" && linkKey(i.url) === key);
  same.sort((a, b) => Number(a.boughtAt !== null) - Number(b.boughtAt !== null) || b.id - a.id);
  return same[0] ?? null;
}

export const cartNameOf = (carts: readonly Cart[], cartId: number | null): string | null => carts.find((c) => c.id === cartId)?.name ?? null;
