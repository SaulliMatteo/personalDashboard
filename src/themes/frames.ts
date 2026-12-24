import type { ComponentType } from "react";
import type { ThemeVariants } from "../core/theme/variants";
import IpogeoFrame from "./ipogeo/Frame";

/**
 * Il fregio che un tema aggiunge alla cornice di ogni widget (null = solo bordo e sfondo dei token). Lo disegna
 * `core/widgets/WidgetFrame`, quindi come `registry.ts` qui non entra niente che importi l'app: solo forme e CSS.
 */
export const CARD_FRAMES: ThemeVariants<ComponentType<{ widget: string }> | null> = {
  notte: null,
  opaco: null,
  quaderno: null,
  fosforo: null,
  vetro: null,
  ipogeo: IpogeoFrame,
};
