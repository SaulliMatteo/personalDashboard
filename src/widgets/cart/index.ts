import type { WidgetDefinition } from "../../core/widgets/types";
import { SIZE_M, SIZE_S, SIZE_W } from "../../core/widgets/sizes";
import CartBridgeSettings from "./bridge/CartBridgeSettings";
import { BRIDGE_AVAILABLE } from "./data/bridgeApi";
import CartWidget from "./CartWidget";
import CartDetail from "./CartDetail";
import { CartProvider } from "./CartProvider";
import AddButton from "./detail/AddButton";
import CartMini from "./mini/CartMini";

export const cartWidget: WidgetDefinition = {
  id: "cart",
  name: "Carrello",
  description: "Quello che vuoi comprare nei vari negozi, diviso in carrelli con i campi che scegli tu.",
  component: CartWidget,
  // la prima è quella proposta dal catalogo; sul telefono le stesse
  sizes: [SIZE_M, SIZE_W, SIZE_S],
  detailComponent: CartDetail,
  detailBarAction: AddButton,
  mini: CartMini,
  provider: CartProvider,
  settingsPanel: BRIDGE_AVAILABLE ? CartBridgeSettings : undefined,
};
