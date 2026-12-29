import { useSyncExternalStore } from "react";
import { listAnchors, type AnchorRow } from "../data/notesRepository";

/**
 * Cache in memoria dell'indice delle frasi collegabili (note_anchors, lib/anchors.ts), condivisa da tutti gli
 * editor aperti (anche nello schermo diviso): menu "@", etichette dei collegamenti. Si ricarica poco dopo ogni
 * salvataggio di una pagina (`reloadAnchorsSoon`) e quando cambiano le note (cestino, ripristino).
 */

export interface AnchorsState {
  loaded: boolean;
  anchors: AnchorRow[];
  byId: Map<string, AnchorRow>;
}

let state: AnchorsState = { loaded: false, anchors: [], byId: new Map() };
const listeners = new Set<() => void>();
let loading: Promise<void> | null = null;
let again = false;
let timer: number | undefined;

export function subscribeAnchors(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getAnchorsState(): AnchorsState {
  return state;
}

export function useAnchors(): AnchorsState {
  return useSyncExternalStore(subscribeAnchors, getAnchorsState);
}

/** Rilegge l'indice. Chiamate durante una lettura in corso ne fanno partire una sola dopo. */
export function loadAnchors(): Promise<void> {
  if (loading) {
    again = true;
    return loading;
  }
  loading = (async () => {
    try {
      const anchors = await listAnchors();
      state = { loaded: true, anchors, byId: new Map(anchors.map((a) => [a.id, a])) };
      for (const l of listeners) l();
    } catch (error) {
      console.error("Indice delle frasi collegabili non letto:", error);
    } finally {
      loading = null;
      if (again) {
        again = false;
        void loadAnchors();
      }
    }
  })();
  return loading;
}

/** Dopo un salvataggio: una sola rilettura anche per tanti salvataggi vicini. */
export function reloadAnchorsSoon(delay = 250) {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void loadAnchors(), delay);
}
