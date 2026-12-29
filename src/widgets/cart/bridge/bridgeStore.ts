import { useSyncExternalStore } from "react";
import { bridgeStatus, type BridgeStatus } from "../data/bridgeApi";

/* Stato del ponte per il pannello delle impostazioni, a livello di modulo: lo aggiorna anche l'ascolto nel provider. */

let current: BridgeStatus | null = null;
const listeners = new Set<() => void>();

export function setBridgeStatus(next: BridgeStatus): void {
  current = next;
  for (const l of listeners) l();
}

export function refreshBridgeStatus(): void {
  bridgeStatus()
    .then(setBridgeStatus)
    .catch((error) => console.error("Carrello: stato del ponte non letto", error));
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useBridgeStatus(): BridgeStatus | null {
  return useSyncExternalStore(subscribe, () => current);
}
