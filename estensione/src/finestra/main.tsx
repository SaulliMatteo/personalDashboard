import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
// Font e colori dei temi dell'app, dentro il pacchetto: niente arriva da internet.
import "@fontsource-variable/manrope";
import "@fontsource-variable/bricolage-grotesque/opsz.css";
import "@fontsource-variable/figtree";
import "@fontsource-variable/caveat";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/doto";
import "@fontsource-variable/outfit";
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource/spectral/300.css";
import "@fontsource/spectral/400.css";
import "../../../src/styles/tokens.css";
import "../../../src/styles/tokens-varianti.css";
import "../../../src/widgets/cart/components/controls.css";
import "./finestra.css";
import Finestra from "./Finestra";

createRoot(document.getElementById("root") as HTMLElement).render(
  <StrictMode>
    <Finestra />
  </StrictMode>
);
