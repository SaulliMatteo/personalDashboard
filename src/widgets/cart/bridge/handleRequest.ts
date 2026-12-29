import type { CartRepository } from "../data/cartRepository";
import { cartNameOf, findByLink, UNDO_MS, valuesForFields, type BridgeAdd, type BridgeRequest } from "../lib/bridge";
import { changePrice } from "../lib/price";
import { totalsOf } from "../lib/totals";

/** Ciò che serve oltre al DB; nelle prove (scripts/cart/bridge.test.mts) è finto. */
export interface BridgeContext {
  now: number;
  theme: string;
  mode: string;
  /** Ridisegna e riduce la foto (data/photo.ts); lancia un errore se non è un'immagine valida. */
  preparePhoto: (base64: string) => Promise<string>;
}

/**
 * Esegue una richiesta dell'estensione. All'estensione torna il minimo: i carrelli coi loro campi e, per il solo link
 * chiesto, dove sta e a che prezzo. Mai l'elenco dei prodotti.
 */
export async function handleBridgeRequest(repo: CartRepository, request: BridgeRequest, ctx: BridgeContext): Promise<unknown> {
  switch (request.op) {
    case "carts": {
      const carts = await repo.listCarts();
      return { theme: ctx.theme, mode: ctx.mode, carts: carts.map(({ id, name, color, fields }) => ({ id, name, color, fields })) };
    }
    case "check": {
      const [carts, items] = await Promise.all([repo.listCarts(), repo.listItems()]);
      const found = findByLink(items, request.url);
      return {
        found: found && { cart: cartNameOf(carts, found.cartId), priceCents: found.priceCents, currency: found.currency, bought: found.boughtAt !== null },
      };
    }
    case "price": {
      const found = findByLink(await repo.listItems(), request.url);
      if (!found) return { updated: false };
      await repo.updateItem(found.id, changePrice(found, request.priceCents, request.currency, ctx.now), ctx.now);
      return { updated: true };
    }
    case "undo": {
      const made = await repo.itemByRequest(request.requestId);
      if (!made || ctx.now - made.savedAt > UNDO_MS) return { undone: false };
      await repo.deleteItem(made.id);
      return { undone: true };
    }
    case "add":
      return add(repo, request.add, ctx);
  }
}

async function add(repo: CartRepository, draft: BridgeAdd, ctx: BridgeContext) {
  // il carrello può essere stato eliminato mentre il prodotto aspettava in coda: finisce in "Senza carrello"
  const cart = (await repo.listCarts()).find((c) => c.id === draft.cartId) ?? null;
  const { photo, ...fields } = draft;
  const id = await repo.createItem({ ...fields, cartId: cart?.id ?? null, values: valuesForFields(cart?.fields ?? [], draft.values) }, ctx.now);
  // la stessa richiesta ripetuta non rimette una foto che l'utente ha cambiato
  if (photo && (await repo.getPhoto(id)) === null) {
    try {
      await repo.setPhoto(id, await ctx.preparePhoto(photo), ctx.now);
    } catch (error) {
      console.error("Carrello: foto dell'estensione non salvata", error);
    }
  }
  const saved = (await repo.listItems()).filter((i) => i.boughtAt === null && i.cartId === (cart?.id ?? null));
  return { cart: cart?.name ?? null, totalCents: totalsOf(saved).cents };
}
