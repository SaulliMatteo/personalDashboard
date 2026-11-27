import type { WidgetDefinition } from "../../core/widgets/types";
import { SIZE_M, SIZE_S, SIZE_T } from "../../core/widgets/sizes";
import HourglassWidget from "./HourglassWidget";

export const hourglassWidget: WidgetDefinition = {
  id: "hourglass",
  name: "Clessidra delle scadenze",
  description: "Quanto manca alle scadenze del Calendario (le categorie con la clessidra accesa) e, con un piano, la preparazione.",
  component: HourglassWidget,
  // la prima è quella proposta dal catalogo; sul telefono le stesse (entrano nelle pagine 2×4)
  sizes: [SIZE_T, SIZE_M, SIZE_S],
};
