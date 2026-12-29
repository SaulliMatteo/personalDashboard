import { formatMoney } from "./money";
import type { Cart, CartItem, Currency, Priority, Tint } from "./types";

/* Totali e parti (per carrello o per negozio) da disegnare nelle card. Puro. */

export const NO_CART_NAME = "Senza carrello";
/** Quattro colori: oltre, le parti con meno spesa si raccolgono in "Altri". */
const MAX_PARTS = 4;

/** Prezzo × quantità; null se il prezzo manca. */
export function lineCents(item: CartItem): number | null {
  return item.priceCents === null ? null : item.priceCents * item.quantity;
}

export interface Totals {
  /** Somma degli euro. */
  cents: number;
  /** Le altre valute, ciascuna per conto suo (nessuna conversione). */
  others: { currency: Currency; cents: number }[];
  /** Quanti prodotti non hanno il prezzo. */
  missing: number;
  count: number;
}

export function totalsOf(items: readonly CartItem[]): Totals {
  const sums = new Map<Currency, number>();
  let missing = 0;
  for (const item of items) {
    const line = lineCents(item);
    if (line === null) missing++;
    else sums.set(item.currency, (sums.get(item.currency) ?? 0) + line);
  }
  const cents = sums.get("EUR") ?? 0;
  sums.delete("EUR");
  return { cents, others: [...sums].map(([currency, c]) => ({ currency, cents: c })), missing, count: items.length };
}

/** "più 12,00 $ e 3,00 £", o "" se ci sono solo euro. */
export function otherText(others: Totals["others"]): string {
  return others.length === 0 ? "" : `più ${others.map((o) => formatMoney(o.cents, o.currency)).join(" e ")}`;
}

export function missingText(missing: number): string {
  if (missing === 0) return "";
  return missing === 1 ? "Un prodotto non ha il prezzo" : `${missing} prodotti non hanno il prezzo`;
}

export const countText = (n: number): string => (n === 1 ? "1 prodotto" : `${n} prodotti`);

/** Una parte della spesa: un carrello o un negozio. */
export interface Part {
  key: string;
  name: string;
  tint: Tint;
  /** Solo euro. */
  cents: number;
  items: CartItem[];
}

const euro = (items: readonly CartItem[]) => totalsOf(items).cents;

/** I carrelli con almeno un prodotto, nel loro ordine; in fondo "Senza carrello" (anche i prodotti di carrelli spariti). */
export function allCartParts(items: readonly CartItem[], carts: readonly Cart[]): Part[] {
  const known = new Set(carts.map((c) => c.id));
  const parts: Part[] = carts.map((c) => {
    const own = items.filter((i) => i.cartId === c.id);
    return { key: `c${c.id}`, name: c.name, tint: c.color, cents: euro(own), items: own };
  });
  const loose = items.filter((i) => i.cartId === null || !known.has(i.cartId));
  parts.push({ key: "nessuno", name: NO_CART_NAME, tint: "nessuna", cents: euro(loose), items: loose });
  return parts.filter((p) => p.items.length > 0);
}

/** Nome del negozio per i confronti: maiuscole e spazi non contano. */
export const shopKey = (shop: string): string => shop.trim().toLocaleLowerCase("it");

const TINTS: readonly Tint[] = ["tinta1", "tinta2", "tinta3", "tinta4"];

/** I negozi, prima quelli con più spesa; in fondo i prodotti senza negozio. */
export function allShopParts(items: readonly CartItem[]): Part[] {
  const byShop = new Map<string, CartItem[]>();
  for (const item of items) {
    const key = shopKey(item.shop);
    const list = byShop.get(key);
    if (list) list.push(item);
    else byShop.set(key, [item]);
  }
  const loose = byShop.get("") ?? [];
  byShop.delete("");
  const parts: Part[] = [...byShop]
    .map(([key, own]) => ({ key, name: own[0].shop.trim(), tint: "nessuna" as Tint, cents: euro(own), items: own }))
    .sort((a, b) => b.cents - a.cents || (a.key < b.key ? -1 : 1))
    .map((p, k) => ({ ...p, tint: TINTS[k] ?? "nessuna" }));
  if (loose.length > 0) parts.push({ key: "", name: "Senza negozio", tint: "nessuna", cents: euro(loose), items: loose });
  return parts;
}

/** Al massimo quattro parti: restano le tre con più spesa (nel loro ordine), le altre insieme in fondo. */
function atMostFour(parts: Part[], othersName: string): Part[] {
  if (parts.length <= MAX_PARTS) return parts;
  const keep = new Set([...parts].sort((a, b) => b.cents - a.cents).slice(0, MAX_PARTS - 1));
  const rest = parts.filter((p) => !keep.has(p)).flatMap((p) => p.items);
  return [...parts.filter((p) => keep.has(p)), { key: "altri", name: othersName, tint: "nessuna", cents: euro(rest), items: rest }];
}

export const cartParts = (items: readonly CartItem[], carts: readonly Cart[]): Part[] => atMostFour(allCartParts(items, carts), "Altri carrelli");
export const shopParts = (items: readonly CartItem[]): Part[] => atMostFour(allShopParts(items), "Altri negozi");

/** `n` tacche divise tra le parti in proporzione alla spesa; null = tacca spenta (nessuna spesa). */
export function splitTicks(parts: readonly Part[], n: number): (Tint | null)[] {
  const total = parts.reduce((t, p) => t + p.cents, 0);
  const ticks: (Tint | null)[] = [];
  if (total > 0) {
    let acc = 0;
    for (const p of parts) {
      acc += p.cents;
      while (ticks.length < Math.round((acc / total) * n)) ticks.push(p.tint);
    }
  }
  while (ticks.length < n) ticks.push(null);
  return ticks;
}

const RANK: Record<Priority, number> = { alta: 0, media: 1, bassa: 2 };

/** Prima la priorità, poi la riga che costa di più. */
export function topItems(items: readonly CartItem[]): CartItem[] {
  return [...items].sort((a, b) => RANK[a.priority] - RANK[b.priority] || (lineCents(b) ?? 0) - (lineCents(a) ?? 0) || a.id - b.id);
}
