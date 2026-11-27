import { createElement } from "react";
import WidgetFrame from "../../core/widgets/WidgetFrame";
import { sizeKey } from "../../core/widgets/sizes";
import { useThemeVariant } from "../../core/theme/variants";
import { HOURGLASS_CARDS } from "./card/cards";

/** Clessidra delle scadenze in dashboard: la card del tema nella taglia della cella (1×1, 1×2, 2×2). */
function HourglassWidget({ w, h }: { w: number; h: number }) {
  const Card = useThemeVariant(HOURGLASS_CARDS);
  return <WidgetFrame>{createElement(Card, { size: sizeKey(w, h) })}</WidgetFrame>;
}

export default HourglassWidget;
