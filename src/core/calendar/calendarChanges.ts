/*
 * "Il calendario è cambiato": la pagina, le card, il mini e la Clessidra rileggono i loro dati. Solo memoria.
 * Lo chiama chi scrive (widgets/calendar: occurrenceOps.ts, la pagina, il pannello) dopo ogni modifica, e il
 * controllo del Calendario quando il sync porta elementi da un altro dispositivo.
 */
type Listener = () => void;

const listeners = new Set<Listener>();

export function notifyCalendarChanged(): void {
  for (const l of [...listeners]) l();
}

export function onCalendarChanged(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
