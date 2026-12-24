import { useSyncExternalStore } from "react";

/**
 * Bacheca delle ATTIVITÀ dell'app: i widget pubblicano cosa sta succedendo
 * (sto studiando, sto guardando un video, è finito un pomodoro…) e chi è
 * interessato (es. il Companion) ascolta, senza che un widget importi l'altro.
 *
 * Due concetti distinti:
 *  - lo STATO: cosa è vero adesso (si sovrascrive, una chiave per fonte);
 *  - gli EVENTI: momenti puntuali (non restano, chi non ascolta li perde).
 *
 * Solo memoria: niente DB, niente rete.
 */

/** Una sessione di studio conclusa oggi, in millisecondi epoch. */
export interface StudySpan {
  start: number;
  end: number;
}

/**
 * Il timer di Studio così com'è adesso, per chi deve ricostruirlo altrove (i Gruppi lo mandano ai compagni).
 * Tempi in ms dell'orologio LOCALE. Cambia oggetto solo quando cambia lo stato, mai a ogni secondo.
 */
export interface StudyTimerSnapshot {
  phase: "work" | "break";
  mode: "pomodoro" | "stopwatch";
  /** Da quando la fase scorre; null = in pausa. */
  runningSince: number | null;
  /** Durata nominale della fase (0 nel cronometro). */
  phaseTotalSeconds: number;
  /** Secondi già fatti nella fase prima di runningSince. */
  accumulatedSeconds: number;
  /** Quando è cambiato l'ultima volta lo stato (avvio, pausa, ripresa, nuova fase). */
  changedAt: number;
}

/** Una materia dello Studio com'è oggi: la legge "Prima lo studio" di Tempo allo schermo, che non conosce lo Studio. */
export interface StudySubjectToday {
  id: number;
  name: string;
  /** Colore effettivo (scelto dall'utente o di palette). */
  color: string;
  /** Obiettivo del giorno in secondi (0 = nessuno oggi). */
  goalSeconds: number;
  /** Secondi delle sessioni concluse oggi. */
  doneSeconds: number;
  /** Fine dell'ultima sessione conclusa oggi (ms), 0 = nessuna: la fase in corso si conta solo se iniziata dopo. */
  lastEndAt: number;
}

export interface ActivityStatus {
  /** Timer di Studio in fase di lavoro E in corsa. */
  studying: boolean;
  /** Timer di Studio avviato ma in pausa. */
  studyPaused: boolean;
  /** Pausa del pomodoro in corsa. */
  onBreak: boolean;
  /** Un video del widget YouTube in riproduzione. */
  watchingVideo: boolean;
  /** La pagina di un video del widget YouTube è aperta ma il video è fermo. */
  videoPaused: boolean;
  /** Punto del video del widget YouTube, 0..1 (null = nessun video aperto o durata ignota). */
  videoProgress: number | null;
  /** Durata del video del widget YouTube aperto, in secondi (null = ignota). */
  videoDurationSeconds: number | null;
  /** Nome della materia del timer di Studio avviato (null = nessuna). */
  studySubjectName: string | null;
  /** Id della materia del timer di Studio avviato (null = nessuna). Il Calendario lo confronta col pianificato. */
  studySubjectId: number | null;
  /** Temperatura attuale del widget Meteo, in °C (null = meteo spento o non ancora arrivato). */
  weatherTemperature: number | null;
  /** Secondi di studio registrati oggi (sessioni concluse). Li usano intestazione e barra laterale. */
  studyTodaySeconds: number;
  /** Sessioni di studio concluse oggi, in ordine di tempo (linea "La tua giornata"). */
  studyTodaySpans: readonly StudySpan[];
  /** Obiettivo di studio di oggi in secondi (materie di oggi o impostazione generale); 0 = nessun obiettivo. */
  studyTodayGoalSeconds: number;
  /** Materie attive dello Studio con obiettivo e studio di oggi; null finché lo Studio non le ha lette. */
  studySubjects: readonly StudySubjectToday[] | null;
  /** Mezzanotte del giorno a cui si riferiscono `studySubjects` (ms): dopo mezzanotte valgono finché lo Studio non rilegge. */
  studySubjectsDayStart: number;
  /** Timer di Studio avviato (anche in pausa); null = fermo. */
  studyTimer: StudyTimerSnapshot | null;
  /** Guardiano dello Studio: sei su un'app che distrae da un po' ("glare") o è partita la notifica ("alarm"). */
  studyGuard: "glare" | "alarm" | null;
}

/** Dove è successo, in pixel della finestra: il centro di ciò che è stato toccato (`pointOf`). */
export interface ActivityPoint {
  x: number;
  y: number;
}

export function pointOf(element: Element): ActivityPoint {
  const r = element.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

export type ActivityEvent =
  | { type: "studyStarted" }
  /** Il timer (studio o pausa del pomodoro) messo in pausa e fatto ripartire. */
  | { type: "timerPaused" }
  | { type: "timerResumed" }
  /** Una cosa spuntata come fatta (promemoria del Calendario, Da fare della Stanza comune). */
  | { type: "taskDone"; at?: ActivityPoint }
  /** Una notifica è partita (`kind` di core/notify/notifier.ts). */
  | { type: "notificationSent"; kind: string }
  /** È fallito qualcosa che l'utente ha appena chiesto (mai lavori in background): lo manda `reportActionError`. */
  | { type: "actionFailed" }
  | { type: "studyStopped"; seconds: number }
  /** `late`: finito da un pezzo (PC sospeso, app chiusa), lo si scopre adesso. */
  | { type: "pomodoroDone"; late?: boolean }
  | { type: "breakOver"; late?: boolean }
  | { type: "goalReached" }
  | { type: "videoEnded" }
  | { type: "fileReceived"; count: number }
  /** Calendario: un impegno inizia tra `minutes` minuti. */
  | { type: "calendarSoon"; title: string; minutes: number }
  /** Calendario: una sessione di studio pianificata è iniziata da un po' e il timer non parte. */
  | { type: "plannedStudyMissed"; title: string }
  /** Calendario: fatto almeno quanto pianificato (`minutes` di studio). */
  | { type: "plannedStudyDone"; title: string; minutes: number }
  /** Calendario: è suonato un promemoria (oltre alla notifica, Pixy lo dice). */
  | { type: "calendarReminder"; title: string }
  /** Clessidra delle scadenze: una scadenza è entrata nelle ultime 24 ore (`left` = "7 h 40", come nella card). */
  | { type: "deadlineNear"; title: string; left: string }
  /** Guardiano dello Studio: sei tornato a studiare dopo lo sguardo storto (o la notifica). */
  | { type: "guardRelief" }
  /** Pixy sul desktop: un colpetto (clic sul corpo) o un doppio clic (saltello contento). */
  | { type: "deskPoke" }
  | { type: "deskHop" }
  /** Pixy sul desktop: lanciato, caduto (finestra sparita o scossa), atterrato forte, finestra scossa. */
  | { type: "deskTumble"; kind: "thrown" | "fell" | "dizzy" | "shaken" };

const IDLE: ActivityStatus = {
  studying: false,
  studyPaused: false,
  onBreak: false,
  watchingVideo: false,
  videoPaused: false,
  videoProgress: null,
  videoDurationSeconds: null,
  studySubjectName: null,
  studySubjectId: null,
  weatherTemperature: null,
  studyTodaySeconds: 0,
  studyTodaySpans: [],
  studyTodayGoalSeconds: 0,
  studySubjects: null,
  studySubjectsDayStart: 0,
  studyTimer: null,
  studyGuard: null,
};

let status: ActivityStatus = IDLE;
const statusListeners = new Set<() => void>();
const eventListeners = new Set<(event: ActivityEvent) => void>();

/** Aggiorna una parte dello stato. Se non cambia nulla non notifica nessuno. */
export function publishActivity(patch: Partial<ActivityStatus>): void {
  let changed = false;
  for (const key of Object.keys(patch) as (keyof ActivityStatus)[]) {
    if (patch[key] !== undefined && patch[key] !== status[key]) changed = true;
  }
  if (!changed) return;
  status = { ...status, ...patch };
  for (const listener of statusListeners) listener();
}

export function getActivity(): ActivityStatus {
  return status;
}

export function subscribeActivity(listener: () => void): () => void {
  statusListeners.add(listener);
  return () => statusListeners.delete(listener);
}

export function emitActivityEvent(event: ActivityEvent): void {
  for (const listener of eventListeners) {
    try {
      listener(event);
    } catch (error) {
      // Un ascoltatore rotto non deve impedire agli altri di ricevere l'evento.
      console.error("Errore in un ascoltatore di attività:", error);
    }
  }
}

/** Per i `catch` di un'azione dell'utente che mostrano già l'errore. */
export function emitActionFailed(): void {
  emitActivityEvent({ type: "actionFailed" });
}

/** Come `emitActionFailed`, e scrive l'errore in console. */
export function reportActionError(what: string, error: unknown): void {
  console.error(what, error);
  emitActionFailed();
}

export function subscribeActivityEvents(listener: (event: ActivityEvent) => void): () => void {
  eventListeners.add(listener);
  return () => eventListeners.delete(listener);
}

/** Stato corrente come hook React (si ri-renderizza solo quando cambia). */
export function useActivityStatus(): ActivityStatus {
  return useSyncExternalStore(subscribeActivity, getActivity, getActivity);
}
