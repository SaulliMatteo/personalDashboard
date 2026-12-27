import type { ComponentType } from "react";
import { perMode, type ThemeVariants } from "../../../core/theme/variants";
import type { EmptyTexts } from "./CardEmpty";
import { CardMFiamma, CardMFosforo, CardMNotte, CardMOmbra, CardMOpaco, CardMQuaderno, CardMVetro, type CardProps } from "./CardsM";
import { CardSFosforo, CardSNotte, CardSOmbra, CardSOpaco, CardSQuaderno, CardSVetro, CardW, CardWQuaderno } from "./CardsS";

export interface CartCards {
  M: ComponentType<CardProps>;
  S: ComponentType<CardProps>;
  W: ComponentType<CardProps>;
  empty: EmptyTexts;
}

const EMPTY: EmptyTexts = { title: "Il carrello è vuoto", text: "Aggiungi un link e scrivi il prezzo." };

/** Card del Carrello per tema: ogni tema ha una forma sua nella 2×2 e nella 1×1. */
export const CART_CARDS: ThemeVariants<CartCards> = {
  notte: { M: CardMNotte, S: CardSNotte, W: CardW, empty: EMPTY },
  opaco: { M: CardMOpaco, S: CardSOpaco, W: CardW, empty: EMPTY },
  quaderno: { M: CardMQuaderno, S: CardSQuaderno, W: CardWQuaderno, empty: { title: "Lista vuota", text: "Scrivi la prima cosa da comprare." } },
  fosforo: { M: CardMFosforo, S: CardSFosforo, W: CardW, empty: EMPTY },
  vetro: { M: CardMVetro, S: CardSVetro, W: CardW, empty: EMPTY },
  ombra: perMode({
    notte: { M: CardMOmbra, S: CardSOmbra, W: CardW, empty: { title: "Nessun desiderio", text: "Qui è tutto quieto." } },
    giorno: { M: CardMFiamma, S: CardSOmbra, W: CardW, empty: { title: "Nessun desiderio", text: "La prima scintilla la accendi tu." } },
  }),
};
