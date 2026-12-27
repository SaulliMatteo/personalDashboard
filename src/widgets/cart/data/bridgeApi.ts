import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { isMac, isWindows } from "../../../core/system/platform";

/** Unico punto in cui il Carrello parla col ponte del browser (src-tauri/src/cart_bridge/). */

/** Su Linux manca l'archivio sicuro, su Android non c'è un'estensione: lì l'impostazione non compare. */
export const BRIDGE_AVAILABLE = isTauri() && (isWindows() || isMac());

export interface BridgeStatus {
  supported: boolean;
  /** null = spento. */
  port: number | null;
  error: "ports" | "store" | null;
  paired: { browser: string; since: number } | null;
  /** Il codice da scrivere nell'estensione. */
  pairing: { code: string; expiresAt: number } | null;
}

export const bridgeStatus = () => invoke<BridgeStatus>("cart_bridge_status");
export const startBridge = (preferred: number | null) => invoke<BridgeStatus>("cart_bridge_start", { preferred });
export const stopBridge = () => invoke<BridgeStatus>("cart_bridge_stop");
export const startPairing = () => invoke<BridgeStatus>("cart_bridge_pair_start");
export const cancelPairing = () => invoke<BridgeStatus>("cart_bridge_pair_cancel");
export const unpairBridge = () => invoke<BridgeStatus>("cart_bridge_unpair");
/** Prepara la cartella dell'estensione arrivata con l'app e la mostra selezionata; ne dà il percorso. */
export const openExtensionFolder = () => invoke<string>("cart_extension_open");
export const replyToBridge = (id: number, ok: boolean, data: unknown) => invoke<void>("cart_bridge_reply", { id, ok, data });

export const onBridgeRequest = (handler: (raw: unknown) => void): Promise<UnlistenFn> => listen<unknown>("cart-bridge:request", (e) => handler(e.payload));
/** Associazione riuscita, codice sbagliato o bloccato. */
export const onBridgeChanged = (handler: () => void): Promise<UnlistenFn> => listen("cart-bridge:changed", handler);
