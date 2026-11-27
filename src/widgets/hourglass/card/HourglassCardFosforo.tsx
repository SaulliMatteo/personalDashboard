import type { SizeKey } from "../../../core/widgets/sizes";
import HourglassCardNotte from "./HourglassCardNotte";

/* Fosforo: la card di base con la sabbia a puntini come i LED del tema (mockup "Clessidra"); il resto è CSS. */
function HourglassCardFosforo({ size }: { size: SizeKey }) {
  return <HourglassCardNotte size={size} dotted />;
}

export default HourglassCardFosforo;
