import type { ComponentType, ReactNode } from "react";
import type { SettingsGroup } from "../settings/schema";
import type { ChatAction } from "./chatActions";

/** Taglia ammessa, in unità di griglia (colonne × righe), non pixel. */
export interface WidgetSize {
  /** Identificatore stabile, usato come key nelle liste. */
  key: string;
  w: number;
  h: number;
  /** Etichetta mostrata nel catalogo, es. "Piccola (1×1)". */
  label: string;
}

export interface WidgetPlacement {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Props che la dashboard passa a ogni widget: la taglia con cui è disegnato. */
export interface WidgetProps {
  w: number;
  h: number;
}

/**
 * Tutto ciò che serve sapere di un widget, in UN posto. Per aggiungere un
 * widget: crea src/widgets/<nome>/ con un index.ts che esporta una
 * WidgetDefinition e aggiungilo a src/widgets/registry.ts.
 */
export interface WidgetDefinition {
  id: string;
  name: string;
  description: string;
  component: ComponentType<WidgetProps>;
  /** Taglie ammesse. La prima è quella proposta di default nel catalogo. */
  sizes: WidgetSize[];
  /**
   * Taglie in più che esistono solo nella dashboard del telefono (es. Studio e Gruppi 2×1): il catalogo e la griglia
   * del desktop non le vedono. Il componente le riceve come le altre (`sizeKey`).
   */
  phoneSizes?: WidgetSize[];
  /** Se presente, il widget fa parte del layout iniziale (primo avvio / reset). */
  defaultPlacement?: WidgetPlacement;
  /** Pagina a schermo intero aperta cliccando il widget in dashboard. */
  detailComponent?: ComponentType;
  /** Pulsante della pagina nella barra in alto del telefono, accanto al titolo (es. il "+" del Carrello). */
  detailBarAction?: ComponentType;
  /** Gruppo di impostazioni dello schema che appartiene a questo widget (scheda Settings > Widgets). */
  settingsGroup?: SettingsGroup;
  /** Impostazioni con controlli suoi (es. il Guardiano dello Studio), sotto quelle dello schema nella stessa card. */
  settingsPanel?: ComponentType;
  /**
   * Versione da intestazione, scelta negli spazi in alto a destra della dashboard:
   * una riga, alta al massimo ~56px, deve funzionare nei 4 temi.
   */
  mini?: ComponentType;
  /** Comandi da mostrare nell'intestazione della Stanza comune dei Gruppi (es. il timer dello Studio). */
  roomControls?: ComponentType;
  /** Cose che il widget sa mandare nella chat degli amici (video, nota, invito…), vedi chatActions.ts. */
  chatActions?: ChatAction[];
  /** Provider di contesto che il widget richiede (sempre montato, anche se il widget non è in dashboard). */
  provider?: ComponentType<{ children: ReactNode }>;
}
