import { subscribeActivityEvents, type ActivityEvent, type ActivityPoint } from "../activity/activityBus";

/**
 * I momenti dell'app a cui un tema può legare un'animazione o un suono. L'elenco è chiuso: chi scrive un widget dice
 * solo cosa è successo (`emitActivityEvent`), mai quale effetto far partire.
 */
export const THEME_MOMENTS = [
  "tap",
  "pageChange",
  "timerStarted",
  "timerPaused",
  "taskDone",
  "cycleDone",
  "notification",
  "error",
] as const;
export type ThemeMoment = (typeof THEME_MOMENTS)[number];

/** Il momento che corrisponde a un evento della bacheca, o null. Tocco e cambio pagina non passano di qui (useMoments). */
export function momentOf(event: ActivityEvent): ThemeMoment | null {
  switch (event.type) {
    case "studyStarted":
    case "timerResumed":
      return "timerStarted";
    case "timerPaused":
      return "timerPaused";
    case "taskDone":
    case "goalReached":
      return "taskDone";
    case "pomodoroDone":
      // scoperto in ritardo non è più un momento: niente suoni né animazioni al rientro
      return event.late ? null : "cycleDone";
    case "notificationSent":
      // la fine di un pomodoro è già "fine ciclo": niente due effetti per la stessa cosa (la fine della pausa no)
      return event.kind === "pomodoroDone" ? null : "notification";
    case "actionFailed":
      return "error";
    default:
      return null;
  }
}

/** Ascolta i momenti che arrivano dalla bacheca delle attività. */
export function subscribeActivityMoments(listener: (moment: ThemeMoment, at: ActivityPoint | null) => void): () => void {
  return subscribeActivityEvents((event) => {
    const moment = momentOf(event);
    if (moment) listener(moment, "at" in event ? (event.at ?? null) : null);
  });
}
