import { getDatabase } from "../../../core/db";
import type { SqlDb } from "../../../core/sync/syncRepository";
import { parseFields, parseValues } from "../lib/fields";
import { parseLink } from "../lib/shop";
import {
  CART_COLORS,
  CURRENCIES,
  PRIORITIES,
  type Cart,
  type CartColor,
  type CartField,
  type CartItem,
  type Currency,
  type FieldValues,
  type Priority,
} from "../lib/types";

/*
 * Tutto l'SQL del Carrello (tabelle della migrazione 40). Lavora su un `SqlDb` qualunque: nell'app il DB di
 * plugin-sql, nelle prove (scripts/cart/cart.test.mts) un SQLite di node:sqlite.
 */

interface CartRow {
  id: number;
  name: string;
  color: string;
  position: number;
  created_at: number;
  fields: string;
}

interface ItemRow {
  id: number;
  cart_id: number | null;
  name: string;
  price_cents: number | null;
  currency: string;
  shop: string;
  url: string;
  quantity: number;
  priority: string;
  note: string;
  field_values: string;
  saved_at: number;
  bought_at: number | null;
  saved_price_cents: number | null;
  saved_price_at: number | null;
  price_read_at: number | null;
  photo_at: number | null;
}

export interface CartDraft {
  name: string;
  color: CartColor;
  fields: CartField[];
}

export interface ItemDraft {
  cartId: number | null;
  name: string;
  priceCents: number | null;
  currency: Currency;
  shop: string;
  url: string;
  /** Id della richiesta dell'estensione: la stessa richiesta mandata due volte non crea due prodotti. */
  requestId?: string;
  quantity?: number;
  priority?: Priority;
  note?: string;
  values?: FieldValues;
}

export type ItemPatch = Partial<Omit<CartItem, "id" | "savedAt" | "photoAt">>;

const ITEM_COLUMNS: Record<keyof ItemPatch, string> = {
  cartId: "cart_id",
  name: "name",
  priceCents: "price_cents",
  currency: "currency",
  shop: "shop",
  url: "url",
  quantity: "quantity",
  priority: "priority",
  note: "note",
  values: "field_values",
  boughtAt: "bought_at",
  savedPriceCents: "saved_price_cents",
  savedPriceAt: "saved_price_at",
  priceReadAt: "price_read_at",
};

const oneOf = <T extends string>(list: readonly T[], value: string, fallback: T): T => list.find((x) => x === value) ?? fallback;

function mapCart(r: CartRow): Cart {
  return { id: r.id, name: r.name, color: oneOf(CART_COLORS, r.color, "tinta1"), position: r.position, createdAt: r.created_at, fields: parseFields(r.fields) };
}

function mapItem(r: ItemRow): CartItem {
  return {
    id: r.id,
    cartId: r.cart_id,
    name: r.name,
    priceCents: r.price_cents,
    currency: oneOf<Currency>(CURRENCIES, r.currency, "EUR"),
    shop: r.shop,
    url: parseLink(r.url) ?? "",
    quantity: Math.max(1, r.quantity),
    priority: oneOf<Priority>(PRIORITIES, r.priority, "media"),
    note: r.note,
    values: parseValues(r.field_values),
    savedAt: r.saved_at,
    boughtAt: r.bought_at,
    savedPriceCents: r.saved_price_cents,
    savedPriceAt: r.saved_price_at,
    priceReadAt: r.price_read_at,
    photoAt: r.photo_at,
  };
}

export class CartRepository {
  private readonly db: SqlDb;

  constructor(db: SqlDb) {
    this.db = db;
  }

  static async open(): Promise<CartRepository> {
    return new CartRepository(await getDatabase());
  }

  // ------------------------------------------------------------ carrelli

  async listCarts(): Promise<Cart[]> {
    const rows = await this.db.select<CartRow[]>(`SELECT id, name, color, position, created_at, fields FROM carts ORDER BY position, id`);
    return rows.map(mapCart);
  }

  async createCart(draft: CartDraft, now: number): Promise<number> {
    const result = await this.db.execute(
      `INSERT INTO carts (name, color, position, created_at, fields)
       VALUES (?, ?, (SELECT COALESCE(MAX(position), 0) + 1 FROM carts), ?, ?)`,
      [draft.name, draft.color, now, JSON.stringify(draft.fields)]
    );
    return Number(result.lastInsertId);
  }

  async updateCart(id: number, draft: CartDraft): Promise<void> {
    await this.db.execute(`UPDATE carts SET name = ?, color = ?, fields = ? WHERE id = ?`, [draft.name, draft.color, JSON.stringify(draft.fields), id]);
  }

  /** Elimina il carrello, mai i prodotti: prima passano in "Senza carrello", così un'interruzione a metà non perde niente. */
  async deleteCart(id: number, now: number): Promise<void> {
    await this.db.execute(`UPDATE cart_items SET cart_id = NULL, updated_at = ? WHERE cart_id = ?`, [now, id]);
    await this.db.execute(`DELETE FROM carts WHERE id = ?`, [id]);
  }

  // ------------------------------------------------------------ prodotti

  /** Tutti i prodotti, senza le foto (solo quando sono state salvate). */
  async listItems(): Promise<CartItem[]> {
    const rows = await this.db.select<ItemRow[]>(
      `SELECT i.id, i.cart_id, i.name, i.price_cents, i.currency, i.shop, i.url, i.quantity, i.priority, i.note, i.field_values,
              i.saved_at, i.bought_at, i.saved_price_cents, i.saved_price_at, i.price_read_at,
              (SELECT MAX(p.updated_at) FROM cart_photos p WHERE p.item_id = i.id) AS photo_at
       FROM cart_items i ORDER BY i.id`
    );
    return rows.map(mapItem);
  }

  /** Crea il prodotto e ne dà l'id; con un `requestId` già visto dà quello che c'è. */
  async createItem(draft: ItemDraft, now: number): Promise<number> {
    const requestId = draft.requestId ?? null;
    const result = await this.db.execute(
      `INSERT INTO cart_items (cart_id, name, price_cents, currency, shop, url, quantity, priority, note, field_values,
                               saved_at, saved_price_cents, saved_price_at, request_id, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (request_id) DO NOTHING`,
      [
        draft.cartId,
        draft.name,
        draft.priceCents,
        draft.currency,
        draft.shop,
        draft.url,
        draft.quantity ?? 1,
        draft.priority ?? "media",
        draft.note ?? "",
        JSON.stringify(draft.values ?? {}),
        now,
        draft.priceCents,
        draft.priceCents === null ? null : now,
        requestId,
        now,
      ]
    );
    if (result.rowsAffected > 0) return Number(result.lastInsertId);
    const rows = await this.db.select<{ id: number }[]>(`SELECT id FROM cart_items WHERE request_id = ?`, [requestId]);
    if (!rows[0]) throw new Error("Prodotto non creato");
    return rows[0].id;
  }

  /** Il prodotto nato da una richiesta dell'estensione (per annullarla). */
  async itemByRequest(requestId: string): Promise<{ id: number; savedAt: number } | null> {
    const rows = await this.db.select<{ id: number; saved_at: number }[]>(`SELECT id, saved_at FROM cart_items WHERE request_id = ?`, [requestId]);
    return rows[0] ? { id: rows[0].id, savedAt: rows[0].saved_at } : null;
  }

  async updateItem(id: number, patch: ItemPatch, now: number): Promise<void> {
    const entries = Object.entries(patch) as [keyof ItemPatch, unknown][];
    if (entries.length === 0) return;
    const sets = entries.map(([key]) => `${ITEM_COLUMNS[key]} = ?`);
    const values = entries.map(([key, value]) => (key === "values" ? JSON.stringify(value) : value));
    await this.db.execute(`UPDATE cart_items SET ${sets.join(", ")}, updated_at = ? WHERE id = ?`, [...values, now, id]);
  }

  async deleteItem(id: number): Promise<void> {
    await this.db.execute(`DELETE FROM cart_photos WHERE item_id = ?`, [id]);
    await this.db.execute(`DELETE FROM cart_items WHERE id = ?`, [id]);
  }

  // ------------------------------------------------------------ foto

  async getPhoto(itemId: number): Promise<string | null> {
    const rows = await this.db.select<{ data: string }[]>(`SELECT data FROM cart_photos WHERE item_id = ? ORDER BY updated_at DESC, id DESC LIMIT 1`, [itemId]);
    return rows[0]?.data ?? null;
  }

  /** Solo immagini già ridotte come data URL (data/photo.ts), mai un indirizzo remoto. */
  async setPhoto(itemId: number, data: string, now: number): Promise<void> {
    if (!data.startsWith("data:image/jpeg;base64,")) throw new Error("Foto non valida");
    // la riga resta la stessa: per il sync è una modifica, non una foto cancellata e una nuova
    const rows = await this.db.select<{ id: number }[]>(`SELECT id FROM cart_photos WHERE item_id = ? ORDER BY updated_at DESC, id DESC`, [itemId]);
    if (rows[0]) {
      await this.db.execute(`UPDATE cart_photos SET data = ?, updated_at = ? WHERE id = ?`, [data, now, rows[0].id]);
      // due foto messe offline su due dispositivi: resta questa
      if (rows.length > 1) await this.db.execute(`DELETE FROM cart_photos WHERE item_id = ? AND id <> ?`, [itemId, rows[0].id]);
      return;
    }
    await this.db.execute(`INSERT INTO cart_photos (item_id, data, updated_at) VALUES (?, ?, ?)`, [itemId, data, now]);
  }

  /** Foto rimaste di prodotti cancellati da un altro dispositivo. */
  async pruneOrphanPhotos(): Promise<void> {
    await this.db.execute(`DELETE FROM cart_photos WHERE item_id NOT IN (SELECT id FROM cart_items)`);
  }

  async removePhoto(itemId: number): Promise<void> {
    await this.db.execute(`DELETE FROM cart_photos WHERE item_id = ?`, [itemId]);
  }
}
