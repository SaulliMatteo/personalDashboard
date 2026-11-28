import type { NotificationOpen } from "../notify/notifier";

/*
 * Richieste di aprire una vista da chi sta FUORI da NavProvider (i provider dei widget, es. il timer dello Studio
 * al clic sulla notifica del Guardiano). NavProvider ascolta e apre la vista come per una notifica. Una richiesta
 * fatta senza nessuno in ascolto si perde: non serve conservarla (l'app è già avviata).
 */

type Listener = (open: NotificationOpen) => void;

const listeners = new Set<Listener>();

export function requestView(open: NotificationOpen): void {
  for (const listener of listeners) listener(open);
}

/** Restituisce la funzione per smettere di ascoltare. */
export function onViewRequested(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
