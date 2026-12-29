import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useCompact } from "../../core/layout/useCompact";
import { peekWidgetIntent, takeWidgetIntent } from "../../core/nav/intents";
import { useNav } from "../../core/nav/useNav";
import WidgetFrame from "../../core/widgets/WidgetFrame";
import BackButton from "../../ui/BackButton";
import CartCard from "./card/CartCard";
import { Bars, BigTotal, Legend, Notice } from "./card/CardParts";
import { linePrice, tintStyle } from "./card/cardText";
import { useCartCard } from "./card/useCartCard";
import Dialog from "./components/Dialog";
import { CartIcon, PlusIcon } from "./components/icons";
import Photo from "./components/Photo";
import AddForm from "./detail/AddForm";
import CartEditor from "./detail/CartEditor";
import { ItemActions, ItemFields, PhotoPicker, RemoveItem } from "./detail/ItemFields";
import ItemRow from "./detail/ItemRow";
import { DROP_ATTR, dropValue, useCartDrag } from "./detail/useCartDrag";
import { filterItems, groupItems, inChoice, sortOptions, type CartChoice, type SortKey } from "./lib/groups";
import { formatMoney } from "./lib/money";
import { allShopParts, countText, NO_CART_NAME, otherText, topItems, totalsOf } from "./lib/totals";
import type { Cart, CartItem } from "./lib/types";
import { useCart } from "./useCart";
import "./components/controls.css";
import "./card/cartCard.css";
import "./CartDetail.css";

/** Pagina del Carrello: schede dei carrelli, prodotti da comprare e comprati, modifica. */
function CartDetail() {
  const { goToDashboard } = useNav();
  const { ready, carts, items, error, clearError, adding, setAdding, updateItem } = useCart();
  const compact = useCompact();
  // la card vuota chiede di aggiungere: il campo del link (o il suo foglio, sul telefono) è già pronto
  const [wantsAdd] = useState(() => peekWidgetIntent("cart")?.type === "add");
  const [chosen, setChosen] = useState<CartChoice>("all");
  const [bought, setBoughtTab] = useState(false);
  const [shop, setShop] = useState<string | null>(null);
  const [sort, setSort] = useState<SortKey>("carrello");
  const [openId, setOpenId] = useState<number | null>(null);
  const [editing, setEditing] = useState<Cart | "new" | null>(null);
  /** L'ultimo spostamento col trascinamento, da poter annullare. */
  const [dropped, setDropped] = useState<{ item: CartItem; to: string } | null>(null);
  const page = useRef<HTMLDivElement | null>(null);
  const drag = useCartDrag(page, (item, cartId) => {
    void updateItem(item.id, { cartId });
    setDropped({ item, to: carts.find((c) => c.id === cartId)?.name ?? NO_CART_NAME });
  });

  useEffect(() => {
    if (!dropped) return;
    const t = window.setTimeout(() => setDropped(null), 7000);
    return () => window.clearTimeout(t);
  }, [dropped]);

  // l'etichetta trascinata nasce già sotto il puntatore
  const { dragged, place } = drag;
  useLayoutEffect(() => {
    if (dragged) place();
  });

  useEffect(() => {
    takeWidgetIntent("cart");
    if (wantsAdd) setAdding(true);
    return () => setAdding(false);
    // solo all'apertura
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // un carrello eliminato, o l'ultimo prodotto senza carrello spostato: si torna a "Tutti"
  const looseCount = inChoice(items, carts, "none").length;
  const valid = chosen === "all" || (chosen === "none" ? looseCount > 0 : carts.some((c) => c.id === chosen));
  const choice: CartChoice = valid ? chosen : "all";
  const cart = carts.find((c) => c.id === choice) ?? null;

  const inCart = useMemo(() => inChoice(items, carts, choice), [items, carts, choice]);
  const shops = useMemo(() => allShopParts(inCart).filter((s) => s.key !== ""), [inCart]);
  // il negozio scelto può non esserci in un altro carrello
  const shopFilter = shops.some((s) => s.key === shop) && !compact ? shop : null;
  const sorts = sortOptions(cart);
  const sortKey = sorts.some((s) => s.key === sort) ? sort : sorts[0].key;
  const shown = filterItems(items, carts, { cart: choice, bought, shop: shopFilter });
  const groups = groupItems(shown, carts, cart, compact ? "priorita" : sortKey);
  const boughtItems = inCart.filter((i) => i.boughtAt !== null);
  const openItem = items.find((i) => i.id === openId) ?? null;

  function choose(next: CartChoice) {
    setChosen(next);
    setOpenId(null);
  }

  function added(id: number) {
    setBoughtTab(false);
    setShop(null);
    setAdding(false);
    setOpenId(id);
  }

  const close = () => setOpenId(null);
  // spostato in un altro carrello mentre se ne guarda uno: la pagina lo segue
  const moved = (cartId: number | null) => {
    if (choice !== "all") setChosen(cartId ?? "none");
  };
  const target = choice === "all" ? (carts[0]?.id ?? null) : choice === "none" ? null : choice;

  const row = (i: CartItem) => (
    <ItemRow
      key={i.id}
      item={i}
      open={i.id === openId}
      compact={compact}
      onToggle={() => {
        if (!drag.shouldIgnoreClick()) setOpenId(i.id === openId ? null : i.id);
      }}
      onClose={close}
      onMoved={moved}
      onGrab={(e) => {
        if (carts.length > 0) drag.onPointerDown(i, e);
      }}
      dragging={drag.dragged?.id === i.id}
    />
  );

  return (
    <div
      ref={page}
      className={`cart-page${drag.dragged ? " cart-page--dragging" : ""}`}
      aria-busy={!ready}
      onContextMenu={(e) => {
        // la pressione lunga col dito non deve aprire anche il menu
        if (drag.active.current) e.preventDefault();
      }}
    >
      {ready && content()}
      {!ready && error && <p className="cart-warn">{error}</p>}
      {drag.dragged &&
        createPortal(
          <div ref={drag.ghost} className="cart-ghost" data-pigment="senape" aria-hidden="true">
            <Photo item={drag.dragged} />
            <span className="cart-el">{drag.dragged.name}</span>
          </div>,
          document.body
        )}
      {dropped &&
        createPortal(
          <div className="cart-toast" data-pigment="senape" role="status">
            <span>
              {dropped.item.name}: spostato in {dropped.to}.
            </span>
            <button
              type="button"
              className="cart-link"
              onClick={() => {
                void updateItem(dropped.item.id, { cartId: dropped.item.cartId });
                setDropped(null);
              }}
            >
              Annulla
            </button>
          </div>,
          document.body
        )}
    </div>
  );

  function content() {
    return (
      <>
        {!compact && (
          <header className="cart-head">
            <BackButton onClick={goToDashboard} label="Dashboard" />
            <h1>Carrello</h1>
            <AddForm cartId={target} autoFocus={adding} onFocused={() => setAdding(false)} onAdded={added} />
          </header>
        )}

        {error && (
          <p className="cart-warn" role="alert">
            {error} <button type="button" className="cart-link" onClick={clearError}>Ho capito</button>
          </p>
        )}

        <div className="cart-strip">
          <CartTabs choice={choice} onChoose={choose} onNew={() => setEditing("new")} dragged={drag.dragged} over={drag.over} />
          {cart && <button type="button" className="cart-btn" onClick={() => setEditing(cart)}>Modifica carrello</button>}
        </div>

        <div className="cart-cols">
          <section className="cart-main" aria-label="Prodotti">
            {compact && <PhoneSummary choice={choice} />}
            <div className="cart-tools">
              <div className="cart-tabs">
                <button type="button" aria-pressed={!bought} onClick={() => setBoughtTab(false)}>Da comprare {inCart.length - boughtItems.length}</button>
                <button type="button" aria-pressed={bought} onClick={() => setBoughtTab(true)}>Comprati {boughtItems.length}</button>
              </div>
              {!compact && (
                <>
                  <select className="cart-f" aria-label="Negozio" value={shopFilter ?? ""} onChange={(e) => setShop(e.target.value || null)}>
                    <option value="">Tutti i negozi</option>
                    {shops.map((s) => (
                      <option key={s.key} value={s.key}>{s.name}</option>
                    ))}
                  </select>
                  <select className="cart-f" aria-label="Raggruppa o ordina" title="Raggruppa o ordina" value={sortKey} onChange={(e) => setSort(e.target.value)}>
                    {sorts.map((s) => (
                      <option key={s.key} value={s.key}>{s.label}</option>
                    ))}
                  </select>
                </>
              )}
            </div>
            <WidgetFrame enabled={false} className="cart-panel">
              <div className="cart-panel-body">
                {groups.length === 0 && <EmptyList bought={bought} />}
                {groups.map((g) => (
                  <div
                    key={g.key}
                    className={drag.dragged && g.cartId !== undefined && drag.over === dropValue(g.cartId) && g.cartId !== drag.dragged.cartId ? "cart-drop-over" : undefined}
                    {...(g.cartId === undefined ? {} : { [DROP_ATTR]: dropValue(g.cartId) })}
                  >
                    {g.name !== null && (
                      <h2 className="cart-group">
                        <i className="cart-dot" style={tintStyle(g.tint)} />
                        <span className="cart-el">{g.name}</span>
                        <span className="cart-price">{sumText(g.items)}</span>
                      </h2>
                    )}
                    {g.shops.length === 0
                      ? g.items.map(row)
                      : g.shops.map((s) => (
                          <Fragment key={s.key}>
                            <h3 className="cart-subgroup">
                              <span className="cart-el">{s.name}</span>
                              <span className="cart-price">{sumText(s.items)}</span>
                            </h3>
                            {s.items.map(row)}
                          </Fragment>
                        ))}
                  </div>
                ))}
              </div>
            </WidgetFrame>
          </section>

          {!compact && (
            <aside className="cart-side">
              <div className="cart-side-card">
                <WidgetFrame enabled={false}>
                  <CartCard size="M" fixed={choice} />
                </WidgetFrame>
              </div>
              <WidgetFrame enabled={false} className="cart-panel">
                <div className="cart-bought">
                  <h2>
                    Comprati <span>{sumText(boughtItems)}</span>
                  </h2>
                  {boughtItems.length === 0 && <p className="cart-hint">I prodotti spuntati finiscono qui.</p>}
                  {topItems(boughtItems).slice(0, MAX_BOUGHT).map((i) => (
                    <div className="cart-item" key={i.id}>
                      <Photo item={i} />
                      <span className="cart-el">{i.name}</span>
                      <span className="cart-price">{linePrice(i)}</span>
                    </div>
                  ))}
                  {boughtItems.length > MAX_BOUGHT && (
                    <button type="button" className="cart-link cart-hint" onClick={() => setBoughtTab(true)}>e altri {boughtItems.length - MAX_BOUGHT}</button>
                  )}
                </div>
              </WidgetFrame>
            </aside>
          )}
        </div>

        {compact && openItem && (
          <Dialog label={openItem.name} onClose={close}>
            <div className="cart-sheet">
              <div className="cart-sheet-head">
                <Photo item={openItem} />
                <div>
                  <div className="cart-el">{openItem.name}</div>
                  <div className="cart-num">{linePrice(openItem)}</div>
                  <div className="cart-hint">{openItem.shop}</div>
                </div>
              </div>
              <div className="cart-sheet-body">
                <ItemFields item={openItem} onMoved={moved} />
                <PhotoPicker item={openItem} />
                <RemoveItem item={openItem} onGone={close} />
              </div>
              <div className="cart-sheet-actions">
                <ItemActions item={openItem} onGone={close} />
              </div>
            </div>
          </Dialog>
        )}

        {compact && adding && (
          <Dialog label="Aggiungi un prodotto" onClose={() => setAdding(false)}>
            <h2>Aggiungi un prodotto</h2>
            <AddForm cartId={target} autoFocus onAdded={added} />
          </Dialog>
        )}

        {editing && (
          <CartEditor
            key={editing === "new" ? "new" : editing.id}
            cart={editing === "new" ? null : editing}
            onClose={() => setEditing(null)}
            onSaved={(id) => {
              setEditing(null);
              choose(id);
            }}
            onDeleted={() => {
              setEditing(null);
              choose("all");
            }}
          />
        )}
      </>
    );
  }
}

const MAX_BOUGHT = 8;

/** Somma di un gruppo: euro, più le altre valute se ci sono. */
function sumText(items: readonly CartItem[]): string {
  const t = totalsOf(items);
  if (items.length > 0 && t.missing === items.length) return "manca";
  if (t.cents === 0 && t.others.length > 0) return t.others.map((o) => formatMoney(o.cents, o.currency)).join(" + ");
  const others = otherText(t.others);
  return `${formatMoney(t.cents, "EUR")}${others ? ` ${others}` : ""}`;
}

/** Schede dei carrelli, coi prodotti ancora da comprare. */
interface CartTabsProps {
  choice: CartChoice;
  onChoose: (c: CartChoice) => void;
  onNew: () => void;
  /** Il prodotto che si sta trascinando e la zona che ha sotto. */
  dragged: CartItem | null;
  over: string | null;
}

function CartTabs({ choice, onChoose, onNew, dragged, over }: CartTabsProps) {
  const { carts, items } = useCart();
  const todo = items.filter((i) => i.boughtAt === null);
  const count = (c: CartChoice) => inChoice(todo, carts, c).length;
  // mentre si trascina "Senza carrello" c'è sempre: è uno dei posti dove lasciare il prodotto
  const hasLoose = dragged !== null || inChoice(items, carts, "none").length > 0;
  /** Una scheda è una zona dove lasciare il prodotto, tranne quella del carrello in cui è già. */
  const drop = (cartId: number | null) => {
    const target = dragged !== null && dragged.cartId !== cartId;
    return { [DROP_ATTR]: dropValue(cartId), "data-drop": target ? (over === dropValue(cartId) ? "over" : "ready") : undefined };
  };
  return (
    <div className="cart-chips" role="group" aria-label="Carrelli">
      <button type="button" className="cart-chip" aria-pressed={choice === "all"} onClick={() => onChoose("all")}>
        Tutti <span>{todo.length}</span>
      </button>
      {carts.map((c) => (
        <button key={c.id} type="button" className="cart-chip" aria-pressed={choice === c.id} onClick={() => onChoose(c.id)} {...drop(c.id)}>
          <i className="cart-dot" style={tintStyle(c.color)} />
          {c.name} <span>{count(c.id)}</span>
        </button>
      ))}
      {hasLoose && (
        <button type="button" className="cart-chip" aria-pressed={choice === "none"} onClick={() => onChoose("none")} {...drop(null)}>
          <i className="cart-dot" style={tintStyle("nessuna")} />
          {NO_CART_NAME} <span>{count("none")}</span>
        </button>
      )}
      <button type="button" className="cart-chip cart-chip--new" onClick={onNew}>
        <PlusIcon size={15} stroke={2} />
        Nuovo carrello
      </button>
    </div>
  );
}

/** Telefono: il totale in cima alla pagina, al posto della card di destra. */
function PhoneSummary({ choice }: { choice: CartChoice }) {
  const m = useCartCard(choice);
  return (
    <WidgetFrame enabled={false} className="cart-panel">
      <div className="cart-summary">
        <div className="cart-card-head">
          <b className="cart-el">{m.name ?? "Da comprare"}</b>
          <span>{countText(m.items.length)}</span>
        </div>
        <BigTotal m={m} />
        {m.items.length > 0 && (
          <>
            <Bars m={m} />
            <Legend m={m} />
            <Notice m={m} />
          </>
        )}
      </div>
    </WidgetFrame>
  );
}

function EmptyList({ bought }: { bought: boolean }) {
  return (
    <div className="cart-empty cart-empty--list">
      <CartIcon size={40} stroke={1.3} />
      <div>
        <b>{bought ? "Ancora niente di comprato" : "Niente da comprare"}</b>
        <span>{bought ? "I prodotti spuntati finiscono qui." : "Incolla un link per aggiungere il primo prodotto."}</span>
      </div>
    </div>
  );
}

export default CartDetail;
