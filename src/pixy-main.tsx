import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

// Font dei temi, inclusi nel bundle (nessuna risorsa scaricata a runtime): si caricano solo quelli usati.
import "@fontsource-variable/manrope";
import "@fontsource-variable/bricolage-grotesque/opsz.css";
import "@fontsource-variable/figtree";
import "@fontsource-variable/caveat";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/outfit";
import "@fontsource-variable/plus-jakarta-sans";

import "./styles/tokens.css";
import "./styles/tokens-varianti.css";

import DeskPixyWindow from "./widgets/companion/desk/DeskPixyWindow";

// Pixy sul desktop (pixy.html): la finestra "pixy" di src-tauri/src/desk_pixy.rs. Riceve tutto dalla principale.
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <DeskPixyWindow />
  </StrictMode>
);
