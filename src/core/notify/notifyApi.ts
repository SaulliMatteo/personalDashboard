import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { Options } from "@tauri-apps/plugin-notification";

/**
 * Notifica di sistema con un'immagine (la faccia di Pixy), mostrata dal comando Rust
 * `notify_with_image` (src-tauri/src/notify.rs): il plugin delle notifiche su Windows
 * ignora le immagini. Ritorna false dove non è supportata (oggi: fuori da Windows,
 * fuori da Tauri) o se fallisce: chi chiama ripiega sulla notifica semplice.
 */
export async function showNotificationWithImage(title: string, lines: string[], imageDataUrl: string): Promise<boolean> {
  try {
    return await invoke<boolean>("notify_with_image", { title, lines, imageDataUrl });
  } catch (error) {
    console.error("Notifica con immagine non riuscita:", error);
    return false;
  }
}

/**
 * Notifica del plugin passando direttamente dal suo comando, per poterla aspettare (il `sendNotification` del plugin
 * non restituisce nulla): serve a pianificare e cancellare in ordine. Sbaglia se il plugin rifiuta.
 */
export async function pluginNotify(options: Options): Promise<void> {
  await invoke("plugin:notification|notify", { options });
}

/** Un pulsante della notifica: `id` torna in `onNotificationAction` (solo lettere minuscole). */
export interface NotificationButton {
  id: string;
  label: string;
}

/**
 * Notifica di sistema con pulsanti (comando `notify_with_actions`, src-tauri/src/notify.rs): solo Windows, ritorna false
 * altrove o se fallisce. Il clic arriva a `onNotificationAction` con `tag`; il clic sul corpo porta in primo piano
 * l'app e arriva come azione "open".
 */
export async function showNotificationWithActions(
  title: string,
  lines: string[],
  imageDataUrl: string,
  buttons: NotificationButton[],
  tag: string
): Promise<boolean> {
  try {
    return await invoke<boolean>("notify_with_actions", { title, lines, imageDataUrl, buttons, tag });
  } catch (error) {
    console.error("Notifica con pulsanti non riuscita:", error);
    return false;
  }
}

/** Ascolta i clic sulle notifiche con pulsanti. Restituisce la funzione per smettere. */
export function onNotificationAction(listener: (tag: string, action: string) => void): () => void {
  let stop: (() => void) | null = null;
  let stopped = false;
  listen<{ tag?: unknown; action?: unknown }>("notify-action", (e) => {
    const { tag, action } = e.payload ?? {};
    if (typeof tag === "string" && typeof action === "string") listener(tag, action);
  })
    .then((fn) => {
      if (stopped) fn();
      else stop = fn;
    })
    .catch(() => {
      // fuori da Tauri: nessun evento
    });
  return () => {
    stopped = true;
    stop?.();
  };
}
