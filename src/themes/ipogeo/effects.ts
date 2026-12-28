import type { ThemeEffects } from "../effectTypes";
import { dark, firefly, swarm } from "./motion";
import { startParallax } from "./parallax";
import Scene from "./Scene";
import { ipogeoAmbient, ipogeoSounds } from "./sounds";

/** Ipogeo: la città in rovina con nebbia e polvere, il buio tra una pagina e l'altra, le lucciole e i suoni della grotta. */
export const ipogeoEffects: ThemeEffects = {
  background: { Component: Scene, movesWith: "themeAnimatedBackground", onPhone: "still" },
  pointer: { start: startParallax, onlyWith: "themeAnimatedBackground" },
  transition: dark,
  reactions: { taskDone: firefly, cycleDone: swarm },
  sounds: ipogeoSounds,
  ambient: ipogeoAmbient,
};
