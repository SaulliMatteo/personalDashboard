import { useEffect, useState } from "react";
import { CartRepository } from "../data/cartRepository";
import type { CartItem } from "../lib/types";

/** Foto già lette: chiave = prodotto e istante di salvataggio, così una foto nuova non usa quella vecchia. */
const cache = new Map<string, string>();
const MAX_CACHED = 120;

/** La foto del prodotto come data URL, letta solo quando serve; null finché non c'è. */
export function usePhoto(item: CartItem): string | null {
  const key = item.photoAt === null ? null : `${item.id}:${item.photoAt}`;
  const [loaded, setLoaded] = useState<{ key: string; url: string } | null>(null);
  const id = item.id;

  useEffect(() => {
    if (key === null || cache.has(key)) return;
    let cancelled = false;
    CartRepository.open()
      .then((repo) => repo.getPhoto(id))
      .then((url) => {
        if (!url) return;
        if (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value as string);
        cache.set(key, url);
        if (!cancelled) setLoaded({ key, url });
      })
      .catch((error) => console.error("Carrello: foto non letta", error));
    return () => {
      cancelled = true;
    };
  }, [key, id]);

  if (key === null) return null;
  return loaded?.key === key ? loaded.url : (cache.get(key) ?? null);
}
