import { useEffect, useRef, type PointerEvent } from "react";
import { Flag } from "../card/CardParts";
import { linePrice } from "../card/cardText";
import { CheckIcon } from "../components/icons";
import Photo from "../components/Photo";
import { briefText, metaText } from "../lib/fields";
import { formatMoney } from "../lib/money";
import { variation } from "../lib/price";
import type { CartItem } from "../lib/types";
import { useCart } from "../useCart";
import { ItemActions, ItemFields, PhotoPicker, RemoveItem } from "./ItemFields";

interface ItemRowProps {
  item: CartItem;
  open: boolean;
  /** Telefono: solo la riga, la modifica si apre in un foglio. */
  compact: boolean;
  onToggle: () => void;
  onClose: () => void;
  onMoved: (cartId: number | null) => void;
  /** Inizio di un possibile trascinamento su un altro carrello. */
  onGrab: (e: PointerEvent<Element>) => void;
  dragging: boolean;
}

/** Riga dell'elenco: spunta, foto, nome coi campi del carrello, prezzo; si apre per modificare tutto. */
function ItemRow({ item, open, compact, onToggle, onClose, onMoved, onGrab, dragging }: ItemRowProps) {
  const { carts, setBought } = useCart();
  const ref = useRef<HTMLDivElement | null>(null);
  const fields = carts.find((c) => c.id === item.cartId)?.fields ?? [];
  const under = (compact ? briefText : metaText)(fields, item.values) || item.note || item.shop;
  const change = variation(item);
  const expanded = open && !compact;

  // una riga appena creata può essere fuori dalla vista
  useEffect(() => {
    if (expanded) ref.current?.scrollIntoView({ block: "nearest" });
  }, [expanded]);

  return (
    <div className={`cart-row-box${dragging ? " cart-row-box--dragged" : ""}`} ref={ref}>
      <div className="cart-row">
        <button
          type="button"
          className="cart-check"
          role="checkbox"
          aria-checked={item.boughtAt !== null}
          aria-label={`Comprato: ${item.name}`}
          onClick={() => void setBought(item.id, item.boughtAt === null)}
        >
          <CheckIcon size={15} stroke={3} />
        </button>
        <button
          type="button"
          className="cart-row-open"
          aria-expanded={open}
          title={carts.length > 0 ? "Trascina su un carrello per spostarlo" : undefined}
          onClick={onToggle}
          onPointerDown={onGrab}
        >
          <Photo item={item} />
          <span className="cart-row-name">
            <span>
              <span className="cart-el">{item.name}</span>
              <Flag item={item} />
            </span>
            <small className="cart-el">{under}</small>
          </span>
          <span className="cart-row-price">
            {linePrice(item)}
            {item.quantity > 1 && item.priceCents !== null ? (
              <small>{item.quantity} × {formatMoney(item.priceCents, item.currency)}</small>
            ) : (
              change && <small className={change.down ? "cart-down" : "cart-up"}>{formatMoney(change.cents, item.currency)} in {change.down ? "meno" : "più"}</small>
            )}
          </span>
        </button>
      </div>
      {expanded && (
        <div className="cart-edit">
          <PhotoPicker item={item} />
          <div className="cart-edit-body">
            <ItemFields item={item} onMoved={onMoved} />
            <div className="cart-edit-actions">
              <ItemActions item={item} onGone={onClose} />
              <RemoveItem item={item} onGone={onClose} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default ItemRow;
