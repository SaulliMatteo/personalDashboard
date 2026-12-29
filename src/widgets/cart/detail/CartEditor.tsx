import { useState } from "react";
import ConfirmButton from "../../../ui/ConfirmButton";
import Dialog from "../components/Dialog";
import { CrossIcon, DownIcon, PlusIcon, UpIcon } from "../components/icons";
import { tintStyle } from "../card/cardText";
import { FIELD_TYPES, fieldsWithValues, newFieldId, optionsFromText, TEMPLATES, type TemplateId } from "../lib/fields";
import { CART_COLORS, type Cart, type CartColor, type CartField, type FieldType } from "../lib/types";
import { useCart } from "../useCart";

/** Le voci di "Scelta" restano testo finché si scrive ("Nero, "), si dividono al salvataggio. */
type DraftField = CartField & { optionsText: string };

const draftField = (f: Omit<CartField, "id"> & { id?: string }): DraftField => ({ ...f, id: f.id ?? newFieldId(), optionsText: (f.options ?? []).join(", ") });
const fromTemplate = (id: TemplateId) => {
  const t = TEMPLATES.find((x) => x.id === id) ?? TEMPLATES[0];
  return { name: t.name, fields: t.fields.map(draftField) };
};

interface CartEditorProps {
  /** null = carrello nuovo. */
  cart: Cart | null;
  onClose: () => void;
  onSaved: (id: number) => void;
  onDeleted: () => void;
}

/** Finestra per creare o modificare un carrello: nome, colore e campi dei suoi prodotti. */
function CartEditor({ cart, onClose, onSaved, onDeleted }: CartEditorProps) {
  const { carts, items, createCart, updateCart, deleteCart } = useCart();
  const [template, setTemplate] = useState<TemplateId>("vuoto");
  const [name, setName] = useState(cart?.name ?? "");
  // un carrello nuovo parte da un colore non ancora usato
  const [color, setColor] = useState<CartColor>(cart?.color ?? CART_COLORS.find((c) => !carts.some((x) => x.color === c)) ?? CART_COLORS[carts.length % CART_COLORS.length]);
  const [fields, setFields] = useState<DraftField[]>(() => (cart?.fields ?? []).map(draftField));
  /** Campo con dei valori di cui si sta chiedendo conferma. */
  const [asking, setAsking] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const patch = (id: string, p: Partial<DraftField>) => setFields((list) => list.map((f) => (f.id === id ? { ...f, ...p } : f)));
  const drop = (id: string) => {
    setFields((list) => list.filter((f) => f.id !== id));
    setAsking(null);
  };
  const filled = (id: string) => (cart ? items.filter((i) => i.cartId === cart.id && (i.values[id] ?? "").trim() !== "").length : 0);

  function move(index: number, by: 1 | -1) {
    setFields((list) => {
      const next = [...list];
      [next[index], next[index + by]] = [next[index + by], next[index]];
      return next;
    });
  }

  async function save() {
    const clean = fields
      .filter((f) => f.name.trim() !== "")
      .map((f): CartField => ({ id: f.id, name: f.name.trim(), type: f.type, ...(f.type === "scelta" ? { options: optionsFromText(f.optionsText) } : {}) }));
    // un campo rimasto senza nome non si salva: se aveva dei valori si chiede, come per la X
    const lost = cart ? fieldsWithValues(fields.filter((f) => f.name.trim() === "").map((f) => f.id), items, cart.id) : [];
    if (lost.length > 0) {
      setAsking(lost[0]);
      return;
    }
    const draft = { name: name.trim(), color, fields: clean };
    setSaving(true);
    const id = cart ? ((await updateCart(cart.id, draft)) ? cart.id : null) : await createCart(draft);
    setSaving(false);
    if (id !== null) onSaved(id);
  }

  const title = cart ? "Modifica carrello" : "Nuovo carrello";
  return (
    <Dialog label={title} onClose={onClose}>
      <header className="cart-dialog-head">
        <h2>{title}</h2>
        {!cart && (
          <div className="cart-tabs" role="group" aria-label="Parti da">
            {TEMPLATES.map((t) => (
              <button
                key={t.id}
                type="button"
                aria-pressed={template === t.id}
                onClick={() => {
                  const next = fromTemplate(t.id);
                  setTemplate(t.id);
                  setName(next.name);
                  setFields(next.fields);
                }}
              >
                {t.label}
              </button>
            ))}
          </div>
        )}
      </header>

      <div className="cart-ed-top">
        <label className="cart-fd">
          Nome
          <input className="cart-f" maxLength={30} placeholder="Per esempio: Casa nuova" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="cart-fd">
          Colore
          <div className="cart-colors" role="group" aria-label="Colore">
            {CART_COLORS.map((c, k) => (
              <button key={c} type="button" aria-label={`Colore ${k + 1}`} aria-pressed={color === c} style={tintStyle(c)} onClick={() => setColor(c)} />
            ))}
          </div>
        </div>
      </div>

      <div className="cart-fd">
        <span>Campi di ogni prodotto</span>
        <p className="cart-hint">Nome, foto, prezzo, negozio, quantità, priorità e nota ci sono sempre. Aggiungi quelli che servono a questo carrello.</p>
        {fields.map((f, k) => {
          const count = asking === f.id ? filled(f.id) : 0;
          return (
            <div className="cart-ed-field" key={f.id}>
              <input className="cart-f" aria-label="Nome del campo" placeholder="Nome del campo" maxLength={30} value={f.name} onChange={(e) => patch(f.id, { name: e.target.value })} />
              <select className="cart-f" aria-label={`Tipo del campo ${f.name}`} value={f.type} onChange={(e) => patch(f.id, { type: e.target.value as FieldType })}>
                {FIELD_TYPES.map((t) => (
                  <option key={t.id} value={t.id}>{t.label}</option>
                ))}
              </select>
              <div className="cart-ed-move">
                <button type="button" aria-label={`Sposta su il campo ${f.name}`} disabled={k === 0} onClick={() => move(k, -1)}>
                  <UpIcon size={16} />
                </button>
                <button type="button" aria-label={`Sposta giù il campo ${f.name}`} disabled={k === fields.length - 1} onClick={() => move(k, 1)}>
                  <DownIcon size={16} />
                </button>
              </div>
              <button type="button" className="cart-btn cart-btn--icon" aria-label={`Togli il campo ${f.name}`} onClick={() => (filled(f.id) > 0 ? setAsking(f.id) : drop(f.id))}>
                <CrossIcon size={16} />
              </button>
              {f.type === "scelta" && (
                <input
                  className="cart-f cart-ed-wide"
                  aria-label={`Voci del campo ${f.name}, separate da virgole`}
                  placeholder="Voci separate da virgole"
                  value={f.optionsText}
                  onChange={(e) => patch(f.id, { optionsText: e.target.value })}
                />
              )}
              {count > 0 && (
                <div className="cart-ed-wide cart-ed-ask" role="alert">
                  <span>{count === 1 ? "Un prodotto ha già questo campo compilato." : `${count} prodotti hanno già questo campo compilato.`} Lo tolgo lo stesso?</span>
                  <button
                    type="button"
                    className="cart-btn"
                    onClick={() => {
                      setAsking(null);
                      if (!f.name.trim()) patch(f.id, { name: cart?.fields.find((x) => x.id === f.id)?.name ?? "" });
                    }}
                  >
                    Tienilo
                  </button>
                  <button type="button" className="cart-btn cart-btn--danger" onClick={() => drop(f.id)}>Togli il campo</button>
                </div>
              )}
            </div>
          );
        })}
        <button type="button" className="cart-btn" style={{ alignSelf: "flex-start" }} onClick={() => setFields((list) => [...list, draftField({ name: "", type: "testo" })])}>
          <PlusIcon size={15} stroke={2} />
          Aggiungi un campo
        </button>
      </div>

      {cart && <p className="cart-hint">Se elimini il carrello, i suoi prodotti restano in "Senza carrello".</p>}
      <div className="cart-dialog-actions">
        {cart && (
          <ConfirmButton
            className="cart-btn cart-btn--danger"
            label="Elimina carrello"
            confirmLabel="Sicuro? Elimina"
            onConfirm={async () => {
              if (await deleteCart(cart.id)) onDeleted();
            }}
          />
        )}
        <button type="button" className="cart-btn cart-push" onClick={onClose}>Annulla</button>
        <button type="button" className="cart-btn cart-btn--primary" disabled={!name.trim() || saving} onClick={() => void save()}>
          {cart ? "Salva" : "Crea carrello"}
        </button>
      </div>
    </Dialog>
  );
}

export default CartEditor;
