import { addNoteLink, getEvent, removeNoteLink, updateEvent } from "./calendarRepository";
import { notifyCalendarChanged } from "./calendarChanges";
import { PlanRepository } from "./planRepository";
import { startOfDay } from "../lib/dates";

/**
 * Collega una nota del Quaderno a un giorno ("YYYY-MM-DD") o a un elemento, e lo annuncia. Una sessione di un piano
 * di preparazione con una nota diventa fissata (come se l'avessi modificata a mano): ridistribuire o riallineare il
 * piano non la toglie più, e il collegamento non si perde.
 */
export async function linkNote(noteId: number, target: { day: string | null; eventId: number | null }): Promise<void> {
  await addNoteLink(noteId, target);
  if (target.eventId !== null) {
    const event = await getEvent(target.eventId);
    if (event && event.planId !== null && !event.planPinned) {
      await updateEvent(event.id, { planPinned: true });
      const now = Date.now();
      await (await PlanRepository.open()).saveSlots(event.planId, startOfDay(now).getTime(), now);
    }
  }
  notifyCalendarChanged();
}
export async function unlinkNote(linkId: number): Promise<void> {
  await removeNoteLink(linkId);
  notifyCalendarChanged();
}
