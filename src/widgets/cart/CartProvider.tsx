import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { onSyncApplied } from "../../core/sync/syncEvents";
import { useCartBridge } from "./bridge/useCartBridge";
import { CartRepository, type ItemPatch } from "./data/cartRepository";
import { PhotoError, preparePhoto } from "./data/photo";
import type { Cart, CartItem } from "./lib/types";
import { CartContext, type CartContextValue } from "./useCart";

async function readAll(): Promise<[Cart[], CartItem[]]> {
  const repo = await CartRepository.open();
  return Promise.all([repo.listCarts(), repo.listItems()]);
}

/** Carrelli e prodotti in memoria per card, mini e pagina: ogni modifica passa dal DB e poi si rilegge. */
export function CartProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [carts, setCarts] = useState<Cart[]>([]);
  const [items, setItems] = useState<CartItem[]>([]);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  // le scritture vanno in fila: due modifiche svelte non si rileggono in ordine sparso
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const reload = useCallback(
    () =>
      readAll().then(([nextCarts, nextItems]) => {
        setCarts(nextCarts);
        setItems(nextItems);
        setReady(true);
      }),
    []
  );

  /** Esegue una scrittura e rilegge; null se è fallita (il motivo va in `error`). */
  const write = useCallback(
    <T,>(what: string, run: (repo: CartRepository) => Promise<T>): Promise<T | null> => {
      const job = queue.current.then(async () => {
        let result: T | null = null;
        try {
          result = await run(await CartRepository.open());
          setError("");
        } catch (cause) {
          console.error(`Carrello: ${what}`, cause);
          setError(cause instanceof PhotoError ? cause.message : `${what}. Riprova.`);
        }
        await reload().catch((cause) => console.error("Carrello: rilettura non riuscita", cause));
        return result;
      });
      queue.current = job;
      return job;
    },
    [reload]
  );

  useEffect(() => {
    reload().catch((cause) => {
      console.error("Carrello: dati non letti", cause);
      setError("Non riesco a leggere i carrelli.");
    });
  }, [reload]);

  // modifiche arrivate da un altro dispositivo: in fila con le scritture di qui, che poi rileggono tutto
  useEffect(
    () =>
      onSyncApplied(({ kinds, deleted }) => {
        if (!kinds.has("cart") && !kinds.has("cart_item") && !kinds.has("cart_photo")) return;
        void write("Carrelli non aggiornati dal sync", async (repo) => {
          if (deleted.has("cart_item")) await repo.pruneOrphanPhotos();
          return true;
        });
      }),
    [write]
  );

  useCartBridge(write);

  const value = useMemo<CartContextValue>(() => {
    const done = (result: Promise<true | null>) => result.then((r) => r === true);
    const patchItem = (id: number, patch: ItemPatch) => {
      // subito a schermo, senza aspettare il DB
      setItems((list) => list.map((i) => (i.id === id ? { ...i, ...patch } : i)));
      return done(write("Modifica non salvata", (repo) => repo.updateItem(id, patch, Date.now()).then(() => true as const)));
    };
    return {
      ready,
      carts,
      items,
      error,
      clearError: () => setError(""),
      createCart: (draft) => write("Carrello non creato", (repo) => repo.createCart(draft, Date.now())),
      updateCart: (id, draft) => done(write("Carrello non salvato", (repo) => repo.updateCart(id, draft).then(() => true as const))),
      deleteCart: (id) => done(write("Carrello non eliminato", (repo) => repo.deleteCart(id, Date.now()).then(() => true as const))),
      addItem: (draft) => write("Prodotto non aggiunto", (repo) => repo.createItem(draft, Date.now())),
      updateItem: patchItem,
      setBought: (id, bought) => patchItem(id, { boughtAt: bought ? Date.now() : null }),
      deleteItem: (id) => done(write("Prodotto non tolto", (repo) => repo.deleteItem(id).then(() => true as const))),
      setPhoto: (id, file) =>
        done(
          write("Foto non salvata", async (repo) => {
            if (file) await repo.setPhoto(id, await preparePhoto(file), Date.now());
            else await repo.removePhoto(id);
            return true as const;
          })
        ),
      adding,
      setAdding,
    };
  }, [ready, carts, items, error, adding, write]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}
