import { valueText } from "./fields";
import { allCartParts, allShopParts, lineCents, shopKey, topItems } from "./totals";
import type { Cart, CartItem, Tint } from "./types";

/* Filtri e raggruppamenti dell'elenco nella pagina. Puro. */

/** Schede in alto: tutti i carrelli, uno, o i prodotti senza carrello. */
export type CartChoice = "all" | "none" | number;

/** "carrello" | "negozio" | "priorita" | "prezzo" | "f:<id del campo>" */
export type SortKey = string;

export interface Group {
  key: string;
  /** null = elenco unico, senza titolo. */
  name: string | null;
  tint: Tint;
  items: CartItem[];
  /** Solo raggruppando per carrello: gli stessi prodotti divisi per negozio (vuoto se nessuno ha un negozio). */
  shops: Group[];
  /** Solo raggruppando per carrello: dove va un prodotto trascinato qui (null = "Senza carrello"). */
  cartId?: number | null;
}

export function inChoice(items: readonly CartItem[], carts: readonly Cart[], choice: CartChoice): CartItem[] {
  if (choice === "all") return [...items];
  if (choice === "none") return items.filter((i) => i.cartId === null || !carts.some((c) => c.id === i.cartId));
  return items.filter((i) => i.cartId === choice);
}

export function filterItems(
  items: readonly CartItem[],
  carts: readonly Cart[],
  filter: { cart: CartChoice; bought: boolean; shop: string | null }
): CartItem[] {
  return inChoice(items, carts, filter.cart).filter(
    (i) => (i.boughtAt !== null) === filter.bought && (filter.shop === null || shopKey(i.shop) === shopKey(filter.shop))
  );
}

/** Le voci del menu: con un carrello aperto anche i suoi campi (tranne i numeri, che farebbero un gruppo per valore). */
export function sortOptions(cart: Cart | null): { key: SortKey; label: string }[] {
  const first = cart
    ? cart.fields.filter((f) => f.type !== "numero").map((f) => ({ key: `f:${f.id}`, label: f.name }))
    : [{ key: "carrello", label: "Carrello" }];
  return [...first, { key: "negozio", label: "Negozio" }, { key: "priorita", label: "Priorità" }, { key: "prezzo", label: "Prezzo" }];
}

export function groupItems(items: readonly CartItem[], carts: readonly Cart[], cart: Cart | null, sort: SortKey): Group[] {
  if (items.length === 0) return [];
  if (sort === "carrello" || sort === "negozio") {
    const shopGroups = (list: readonly CartItem[]) =>
      allShopParts(list).map((p): Group => ({ key: p.key, name: p.name, tint: p.tint, items: topItems(p.items), shops: [] }));
    if (sort === "negozio") return shopGroups(items);
    return allCartParts(items, carts).map((p) => {
      const known = carts.find((c) => c.id === p.items[0].cartId);
      const shops = p.items.some((i) => shopKey(i.shop) !== "") ? shopGroups(p.items) : [];
      return { key: p.key, name: p.name, tint: p.tint, items: topItems(p.items), shops, cartId: known?.id ?? null };
    });
  }
  const field = cart?.fields.find((f) => sort === `f:${f.id}`);
  if (cart && field) {
    const byValue = new Map<string, CartItem[]>();
    for (const item of items) {
      const value = item.values[field.id]?.trim() ?? "";
      byValue.set(value, [...(byValue.get(value) ?? []), item]);
    }
    // le date "YYYY-MM-DD" si ordinano come testo; chi non ha il valore va in fondo
    return [...byValue]
      .sort(([a], [b]) => Number(a === "") - Number(b === "") || a.localeCompare(b, "it"))
      .map(([value, own]) => {
        const text = valueText(field, value);
        const name = !text ? `${field.name}: da scrivere` : field.type === "sino" ? `${field.name}: ${text}` : text;
        return { key: `v:${value}`, name, tint: cart.color, items: topItems(own), shops: [] };
      });
  }
  const sorted = sort === "prezzo" ? [...items].sort((a, b) => (lineCents(b) ?? -1) - (lineCents(a) ?? -1) || a.id - b.id) : topItems(items);
  return [{ key: "tutti", name: null, tint: "nessuna", items: sorted, shops: [] }];
}
