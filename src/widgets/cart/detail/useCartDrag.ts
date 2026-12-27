import { useEffect, useRef, useState, type RefObject } from "react";
import { usePointerDrag } from "../../../core/hooks/usePointerDrag";
import type { CartItem } from "../lib/types";

/** Attributo delle zone dove si può lasciare un prodotto: l'id del carrello, o "none" per "Senza carrello". */
export const DROP_ATTR = "data-cart-drop";
export const dropValue = (cartId: number | null): string => (cartId === null ? "none" : String(cartId));

function dropAt(x: number, y: number): string | null {
  return document.elementFromPoint(x, y)?.closest(`[${DROP_ATTR}]`)?.getAttribute(DROP_ATTR) ?? null;
}

/**
 * Trascina un prodotto su un carrello (scheda in alto o gruppo dell'elenco). Con i puntatori e non col drag-and-drop
 * HTML, che la finestra di Tauri usa per i file dall'esterno. Col dito parte dopo una pressione lunga.
 */
export function useCartDrag(page: RefObject<HTMLElement | null>, onDrop: (item: CartItem, cartId: number | null) => void) {
  const [dragged, setDragged] = useState<CartItem | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const ghost = useRef<HTMLDivElement | null>(null);
  const point = useRef({ x: 0, y: 0 });
  const active = useRef(false);

  const place = () => {
    if (ghost.current) ghost.current.style.transform = `translate(${point.current.x + 12}px, ${point.current.y + 10}px)`;
  };
  const finish = () => {
    active.current = false;
    setDragged(null);
    setOver(null);
  };

  const drag = usePointerDrag<CartItem>({
    onStart: (item, x, y) => {
      active.current = true;
      point.current = { x, y };
      setDragged(item);
    },
    onMove: (_, x, y) => {
      point.current = { x, y };
      place();
      setOver(dropAt(x, y));
    },
    onEnd: (item, x, y) => {
      const target = dropAt(x, y);
      finish();
      if (target === null) return;
      const cartId = target === "none" ? null : Number(target);
      if (cartId !== item.cartId) onDrop(item, cartId);
    },
    onCancel: finish,
  });

  // Mentre si trascina col dito la pagina non deve scorrere. L'ascoltatore c'è sempre: aggiunto a tocco iniziato, il
  // browser non lo considererebbe.
  useEffect(() => {
    const el = page.current;
    if (!el) return;
    const hold = (e: TouchEvent) => {
      if (active.current && e.cancelable) e.preventDefault();
    };
    el.addEventListener("touchmove", hold, { passive: false });
    return () => el.removeEventListener("touchmove", hold);
  }, [page]);

  return { dragged, over, ghost, place, active, ...drag };
}
