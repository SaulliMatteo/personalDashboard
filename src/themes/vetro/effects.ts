import type { ThemeEffects } from "../effectTypes";
import GlassWall from "./GlassWall";
import { startPointerSheen } from "./pointerSheen";

/** Vetro: la stanza sfocata dietro il vetro e il riflesso che segue il puntatore, ognuno con la sua impostazione. */
export const vetroEffects: ThemeEffects = {
  background: { Component: GlassWall, movesWith: "glassAnimatedWall", onPhone: "moving" },
  pointer: { start: startPointerSheen, onlyWith: "glassSheen" },
};
