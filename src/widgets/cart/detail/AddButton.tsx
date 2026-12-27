import { PlusIcon } from "../components/icons";
import { useCart } from "../useCart";
import "../components/controls.css";

/** Telefono: il "+" nella barra in alto della pagina, apre il foglio per incollare un link. */
function AddButton() {
  const { setAdding } = useCart();
  return (
    <button type="button" className="cart-btn cart-btn--primary cart-bar-add" data-pigment="senape" aria-label="Aggiungi un prodotto" onClick={() => setAdding(true)}>
      <PlusIcon size={20} />
    </button>
  );
}

export default AddButton;
