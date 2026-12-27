import { useRef, useState } from "react";
import { useNow } from "../../../core/hooks/useNow";
import ConfirmButton from "../../../ui/ConfirmButton";
import { OpenIcon } from "../components/icons";
import Photo from "../components/Photo";
import TextField from "../components/TextField";
import { currencySymbol, formatNumber, parsePrice } from "../lib/money";
import { changePrice, seenText } from "../lib/price";
import { parseLink, shopFromLink } from "../lib/shop";
import { NO_CART_NAME } from "../lib/totals";
import { CURRENCIES, PRIORITIES, type CartField, type CartItem, type Currency } from "../lib/types";
import { useCart } from "../useCart";

const PRIORITY_LABEL = { alta: "Alta", media: "Media", bassa: "Bassa" } as const;

/** Foto del prodotto con i comandi per sceglierla da un file o toglierla. */
export function PhotoPicker({ item }: { item: CartItem }) {
  const { setPhoto } = useCart();
  const input = useRef<HTMLInputElement | null>(null);
  return (
    <div className="cart-photo-picker">
      <button type="button" onClick={() => input.current?.click()} aria-label={item.photoAt === null ? "Scegli una foto" : "Cambia la foto"}>
        <Photo item={item} />
      </button>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = ""; // così si può riscegliere lo stesso file
          if (file) void setPhoto(item.id, file);
        }}
      />
      <div>
        <button type="button" className="cart-link" onClick={() => input.current?.click()}>{item.photoAt === null ? "Scegli una foto" : "Cambia"}</button>
        {item.photoAt !== null && (
          <button type="button" className="cart-link" onClick={() => void setPhoto(item.id, null)}>Togli foto</button>
        )}
      </div>
    </div>
  );
}

/** Un campo personalizzato, col controllo adatto al tipo. */
function CustomField({ field, item }: { field: CartField; item: CartItem }) {
  const { updateItem } = useCart();
  const value = item.values[field.id] ?? "";
  const save = (text: string) => {
    const rest = Object.fromEntries(Object.entries(item.values).filter(([id]) => id !== field.id));
    void updateItem(item.id, { values: text.trim() ? { ...rest, [field.id]: text.trim() } : rest });
  };
  if (field.type === "scelta" || field.type === "sino") {
    const options = field.type === "sino" ? [["si", "Sì"], ["no", "No"]] : (field.options ?? []).map((o) => [o, o]);
    // una voce tolta dal carrello resta scelta finché non se ne prende un'altra
    if (value && !options.some(([v]) => v === value)) options.push([value, value]);
    return (
      <label className="cart-fd">
        {field.name}
        <select className="cart-f" value={value} onChange={(e) => save(e.target.value)}>
          <option value="">Da scegliere</option>
          {options.map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </select>
      </label>
    );
  }
  return <TextField label={field.name} value={value} onSave={save} type={field.type === "data" ? "date" : field.type === "numero" ? "number" : "text"} maxLength={200} />;
}

/** Tutti i campi di un prodotto: carrello e suoi campi, poi quelli comuni. */
export function ItemFields({ item, onMoved }: { item: CartItem; onMoved: (cartId: number | null) => void }) {
  const { carts, updateItem } = useCart();
  const now = useNow().getTime();
  const [priceError, setPriceError] = useState(false);
  const cart = carts.find((c) => c.id === item.cartId) ?? null;

  function savePrice(text: string): boolean {
    if (!text.trim()) {
      setPriceError(false);
      void updateItem(item.id, changePrice(item, null, item.currency, Date.now()));
      return true;
    }
    const price = parsePrice(text);
    setPriceError(price === null);
    if (!price) return false;
    void updateItem(item.id, changePrice(item, price.cents, price.currency ?? item.currency, Date.now()));
    return true;
  }

  return (
    <>
      <div className="cart-custom">
        <label className="cart-fd">
          Carrello
          <select
            className="cart-f"
            value={cart?.id ?? ""}
            onChange={(e) => {
              const id = e.target.value === "" ? null : Number(e.target.value);
              void updateItem(item.id, { cartId: id });
              onMoved(id);
            }}
          >
            {carts.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
            <option value="">{NO_CART_NAME}</option>
          </select>
        </label>
        {cart?.fields.map((f) => <CustomField key={f.id} field={f} item={item} />)}
      </div>

      <div className="cart-fields">
        <TextField className="cart-wide" label="Nome" value={item.name} maxLength={300} onSave={(t) => (t.trim() ? void updateItem(item.id, { name: t.trim() }) : false)} />
        <TextField label="Prezzo" value={item.priceCents === null ? "" : formatNumber(item.priceCents)} inputMode="decimal" placeholder="Scrivilo tu" maxLength={24} onSave={savePrice} />
        <label className="cart-fd">
          Valuta
          <select
            className="cart-f"
            value={item.currency}
            onChange={(e) => void updateItem(item.id, changePrice(item, item.priceCents, e.target.value as Currency, Date.now()))}
          >
            {CURRENCIES.map((c) => (
              <option key={c} value={c}>{currencySymbol(c)}</option>
            ))}
          </select>
        </label>
        <TextField
          label="Quantità"
          value={String(item.quantity)}
          type="number"
          min={1}
          max={99}
          onSave={(t) => {
            const n = Math.round(Number(t));
            if (!Number.isFinite(n) || n < 1 || n > 99) return false;
            void updateItem(item.id, { quantity: n });
          }}
        />
        <div className="cart-fd cart-prio">
          Priorità
          <div className="cart-tabs" role="group" aria-label="Priorità">
            {PRIORITIES.map((p) => (
              <button key={p} type="button" aria-pressed={item.priority === p} onClick={() => void updateItem(item.id, { priority: p })}>{PRIORITY_LABEL[p]}</button>
            ))}
          </div>
        </div>
        {priceError && <p className="cart-warn cart-wide" role="alert">Non capisco questo prezzo, ho tenuto quello di prima. Scrivilo come 1.299,00.</p>}
        <TextField className="cart-wide" label="Nota" value={item.note} maxLength={1000} placeholder="Taglia, colore, quando comprarlo" onSave={(t) => void updateItem(item.id, { note: t.trim() })} />
        <div className="cart-wide cart-where">
          <TextField label="Negozio" value={item.shop} maxLength={80} onSave={(t) => void updateItem(item.id, { shop: t.trim() })} />
          <TextField
            label="Link"
            value={item.url}
            inputMode="url"
            placeholder="https://"
            maxLength={2000}
            onSave={(t) => {
              const url = t.trim() ? parseLink(t) : "";
              if (url === null) return false;
              void updateItem(item.id, { url, ...(url && !item.shop ? { shop: shopFromLink(url) } : {}) });
            }}
          />
        </div>
      </div>
      <p className="cart-hint">{seenText(item, now)}</p>
    </>
  );
}

/** Comprato e apri il sito. */
export function ItemActions({ item, onGone }: { item: CartItem; onGone: () => void }) {
  const { setBought } = useCart();
  // il link è già passato da parseLink (solo http e https); lo apre core/system/externalLinks.ts
  const link = parseLink(item.url);
  return (
    <>
      <button
        type="button"
        className="cart-btn cart-btn--primary"
        onClick={() => {
          onGone();
          void setBought(item.id, item.boughtAt === null);
        }}
      >
        {item.boughtAt === null ? "Segna come comprato" : "Rimetti nel carrello"}
      </button>
      {link && (
        <a className="cart-btn" href={link} title={link}>
          <OpenIcon size={16} />
          <span className="cart-el">Apri su {item.shop || shopFromLink(link)}</span>
        </a>
      )}
    </>
  );
}

/** Toglie il prodotto per sempre, con conferma. */
export function RemoveItem({ item, onGone }: { item: CartItem; onGone: () => void }) {
  const { deleteItem } = useCart();
  return (
    <ConfirmButton
      className="cart-btn cart-btn--danger cart-push"
      label="Togli"
      confirmLabel="Sicuro? Togli"
      onConfirm={async () => {
        if (await deleteItem(item.id)) onGone();
      }}
    />
  );
}
