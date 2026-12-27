import { useEffect, useRef, useState } from "react";
import { useLatestRef } from "../../../core/hooks/useLatestRef";
import { parseLink, shopFromLink, hostOf } from "../lib/shop";
import { useCart } from "../useCart";

interface AddFormProps {
  /** Dove finisce il prodotto nuovo. */
  cartId: number | null;
  autoFocus?: boolean;
  /** Il fuoco è stato preso: una richiesta nuova può rimetterlo. */
  onFocused?: () => void;
  onAdded: (id: number) => void;
}

/**
 * Incolla un link e il prodotto nasce con link e negozio: il resto si scrive a mano, la pagina non si scarica mai.
 * Un testo che non è un link non sparisce: si può aggiungere come prodotto senza link.
 */
function AddForm({ cartId, autoFocus = false, onFocused, onAdded }: AddFormProps) {
  const { addItem } = useCart();
  const [text, setText] = useState("");
  const [notLink, setNotLink] = useState(false);
  const [saving, setSaving] = useState(false);
  const input = useRef<HTMLInputElement | null>(null);

  const focusedRef = useLatestRef(onFocused);

  useEffect(() => {
    if (!autoFocus) return;
    input.current?.focus();
    input.current?.scrollIntoView({ block: "nearest" });
    focusedRef.current?.();
  }, [autoFocus, focusedRef]);

  async function add(name: string, url: string) {
    if (saving) return;
    setSaving(true);
    const id = await addItem({ cartId, name, url, shop: url ? shopFromLink(url) : "", priceCents: null, currency: "EUR" });
    setSaving(false);
    if (id === null) return;
    setText("");
    setNotLink(false);
    onAdded(id);
  }

  return (
    <form
      className="cart-add"
      onSubmit={(e) => {
        e.preventDefault();
        if (!text.trim()) {
          input.current?.focus();
          return;
        }
        const url = parseLink(text);
        if (url) void add(`Prodotto da ${hostOf(url)}`, url);
        else setNotLink(true);
      }}
    >
      <div>
        <input
          ref={input}
          className="cart-f"
          aria-label="Link del prodotto"
          placeholder="Incolla il link di un prodotto"
          inputMode="url"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setNotLink(false);
          }}
        />
        <button type="submit" className="cart-btn cart-btn--primary" disabled={saving}>Aggiungi</button>
      </div>
      {notLink && (
        <p className="cart-hint" role="alert">
          Non è un link.{" "}
          <button type="button" className="cart-link" onClick={() => void add(text.trim().slice(0, 300), "")}>Aggiungi lo stesso, senza link</button>
        </p>
      )}
    </form>
  );
}

export default AddForm;
