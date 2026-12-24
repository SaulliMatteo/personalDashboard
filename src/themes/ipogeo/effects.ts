import type { ThemeEffects } from "../effectTypes";
import Scene from "./Scene";

/** Ipogeo: la città in rovina dietro l'app, per ora ferma. */
export const ipogeoEffects: ThemeEffects = {
  background: { Component: Scene, onPhone: "still" },
};
