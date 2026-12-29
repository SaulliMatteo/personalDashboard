import type { SizeKey } from "../../../core/widgets/sizes";
import Cocoon from "../components/Cocoon";
import HourglassCardNotte from "./HourglassCardNotte";

/* Ipogeo: la card di base con la clessidra di bozzoli, che si vede anche nella 1×1 urgente (la crepa e la lucciola
   sono lì); il resto è CSS. */
function HourglassCardIpogeo({ size }: { size: SizeKey }) {
  return <HourglassCardNotte size={size} Glass={Cocoon} glassWhenUrgent />;
}

export default HourglassCardIpogeo;
