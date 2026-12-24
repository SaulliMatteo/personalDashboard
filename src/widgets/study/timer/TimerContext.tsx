import { useState, useEffect, useRef, type ReactNode } from "react";
import {
  listSubjects,
  listArchivedSubjects,
  listAllSubjects,
  addSubject as addSubjectDb,
  updateSubject as updateSubjectDb,
  renameSubject as renameSubjectDb,
  archiveSubject as archiveSubjectDb,
  restoreSubject as restoreSubjectDb,
  logSession,
  getSessionsBetween,
  loadTimerState,
  saveTimerState,
  todayRangeMs,
  type Subject,
  type SubjectMode,
  type SubjectSettingsPatch,
  type SessionDistraction,
  type TimerState,
} from "../data/studyRepository";
import { useSettings } from "../../../core/settings/useSettings";
import { useLatestRef } from "../../../core/hooks/useLatestRef";
import { emitActivityEvent, publishActivity, reportActionError } from "../../../core/activity/activityBus";
import { readSystemSnapshot, systemSignalsAvailable } from "../../../core/system/systemApi";
import { onAppReturn, reportsAppReturn } from "../../../core/system/androidAway";
import { onSyncApplied } from "../../../core/sync/syncEvents";
import { postInAppNotification } from "../../../core/notify/inbox";
import {
  canScheduleNotifications,
  scheduleAppNotifications,
  sendActionNotification,
  sendAppNotification,
  withdrawAppNotifications,
  type AppNotification,
  type NotificationOpen,
} from "../../../core/notify/notifier";
import { onNotificationAction } from "../../../core/notify/notifyApi";
import { requestView } from "../../../core/nav/viewRequests";
import { parseAppCategories, type AppCategory } from "../../../core/system/appCategory";
import type { AppSettings } from "../../../core/settings/schema";
import { colorForSubject, pickUnusedColor } from "../lib/colors";
import { formatHoursMinutes } from "../lib/format";
import { isScheduledOn, todayGoalSeconds as computeTodayGoal } from "../lib/schedule";
import { playChime } from "./alerts";
import { AutoStopTracker, type AutoStopResult } from "./autoStop";
import {
  DistractionLog,
  FocusGuard,
  GUARD_MIN_WATCHED_SHARE,
  distractionSeconds,
  focusPercent,
  isDistraction,
  isGuardLevel,
  parseAllowedApps,
  parseDistractionCategories,
  serializeAllowedApps,
  serializeDistraction,
  type GuardApp,
  type GuardConfig,
  type WallSpan,
} from "./focusGuard";
import { guardAppOf } from "./guardApp";
import { IDLE_TIMER, advanceTo, isStopwatch, upcomingEnds, type PhaseEnd } from "./phases";
import { TimerContext, type AddSubjectResult, type FocusReport, type GuardPrompt } from "./useTimer";

const IDLE_STATE: TimerState = IDLE_TIMER;

/** Il tocco su una notifica dello Studio apre la sua pagina. */
const OPEN_STUDY: NotificationOpen = { type: "widget", widgetId: "study" };

/** Quante fine fase pianificare in anticipo (Android), con le fasi che partono da sole: circa 4 pomodori. */
const SCHEDULE_AHEAD = 8;

/** Al rientro, quanto si aspetta l'evento dello stop automatico di Android prima di recuperare le fasi comunque. */
const RETURN_WAIT_MS = 800;

/** Il suono di fine fase solo se è finita da poco: al rientro dopo mezz'ora non serve più. */
const CHIME_FRESH_MS = 60_000;

/*
 * Come sono rappresentati i due modi nello stato salvato (timer_state):
 *  - pomodoro:  phaseTotalSeconds = durata della fase; remainingSeconds =
 *               secondi rimasti AL MOMENTO dell'ultimo avvio/ripresa;
 *               a timer in corsa: rimasti = remainingSeconds - trascorsi da runningSince.
 *  - cronometro: fase "work" con phaseTotalSeconds = 0; remainingSeconds =
 *               secondi già accumulati; trascorsi = remainingSeconds + (adesso - runningSince).
 * Nessuna colonna in più: il DB resta com'era.
 */
function isStopwatchState(s: TimerState): boolean {
  return isStopwatch(s);
}

function elapsedSince(runningSince: number): number {
  return Math.max(0, Math.floor((Date.now() - runningSince) / 1000));
}

/** Ogni quanto si legge il sistema per lo stop automatico. */
const AUTO_STOP_POLL_MS = 5000;

/** Il Guardiano gira solo dove si vede l'app in primo piano e se Pixy può guardarla (mockup guardiano-extra.html). */
function guardOn(cfg: AppSettings): boolean {
  return cfg.studyGuardEnabled && cfg.companionWatchForegroundApp && systemSignalsAvailable();
}

/**
 * Cosa conta come distrazione adesso, per il Guardiano e per lo Stop automatico: le categorie di "Distrazioni durante
 * lo studio" tranne le app consentite (in tutte le materie e in questa).
 */
function guardConfig(cfg: AppSettings, subject: { allowedApps: string } | undefined): GuardConfig {
  const allowed = new Set<string>();
  for (const app of parseAllowedApps(cfg.studyAllowedApps)) allowed.add(app.key);
  for (const app of parseAllowedApps(subject?.allowedApps)) allowed.add(app.key);
  return {
    level: isGuardLevel(cfg.studyGuardLevel) ? cfg.studyGuardLevel : "normal",
    categories: parseDistractionCategories(cfg.studyDistractions),
    allowed,
    quietInCalls: cfg.studyGuardQuietInCalls,
  };
}

/** I pulsanti della notifica del Guardiano (azioni di `handleGuardAction`). */
/** Col cronometro non c'è pausa breve: lo stesso pulsante mette in pausa. */
function guardButtons(canBreak: boolean) {
  return [
    { id: "back", label: "Torno a studiare" },
    { id: "pause", label: canBreak ? "Pausa breve" : "Metti in pausa" },
    { id: "allow", label: "Serve per studiare" },
  ];
}

/** Etichetta a caso di una notifica del Guardiano: il clic su una vecchia non tocca l'episodio di adesso. */
function guardTag(): string {
  return `g${Math.random().toString(36).slice(2, 12)}`;
}

/** "a Fisica", "ad Analisi 1". */
function toSubject(name: string): string {
  return /^[aeiouàèéìòù]/i.test(name) ? `ad ${name}` : `a ${name}`;
}

function minutesText(minutes: number): string {
  return minutes === 1 ? "1 minuto" : `${minutes} minuti`;
}

const AUTO_STOP_REASON: Record<AppCategory, string> = {
  game: "Stai giocando",
  video: "Stai guardando video",
  chat: "Sei in chat",
  social: "Sei sui social",
  music: "Stai ascoltando musica",
  browser: "Sei nel browser",
  design: "Sei in un programma di grafica",
  coding: "Sei in un'altra app",
  office: "Sei in un'altra app",
  other: "Sei in un'altra app",
};

/** Il perché dello stop automatico, per avviso e notifica. */
function autoStopWhat(reason: AutoStopResult["reason"], category: AppCategory | null): string {
  if (reason === "away") return "Sei in altre app";
  return (reason === "app" && category !== null && AUTO_STOP_REASON[category]) || "Sei inattivo";
}

function computeDisplaySeconds(s: TimerState): number {
  if (isStopwatchState(s)) {
    return s.runningSince === null ? s.remainingSeconds : s.remainingSeconds + elapsedSince(s.runningSince);
  }
  if (s.runningSince === null) return s.remainingSeconds;
  return Math.max(0, s.remainingSeconds - elapsedSince(s.runningSince));
}

export function TimerProvider({ children }: { children: ReactNode }) {
  const { settings } = useSettings();

  const [ready, setReady] = useState(false);
  const [state, setState] = useState<TimerState>(IDLE_STATE);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [todayBySubject, setTodayBySubject] = useState<Record<number, number>>({});
  /** Fine dell'ultima sessione di oggi per materia (ms): "Prima lo studio" non conta due volte la fase appena chiusa. */
  const [todayLastEnd, setTodayLastEnd] = useState<Record<number, number>>({});
  const [dayStart, setDayStart] = useState(() => todayRangeMs().start);
  const [, forceTick] = useState(0);
  /** Le tre scelte del Guardiano dopo la notifica (barra dello Studio); null = nessuna. */
  const [guardPrompt, setGuardPrompt] = useState<GuardPrompt | null>(null);
  /** Il resoconto dell'ultimo pomodoro, mostrato durante la pausa; null = nessuno. */
  const [focusReport, setFocusReport] = useState<FocusReport | null>(null);

  // Ref sempre allineati all'ultimo valore: servono dentro il setInterval e
  // nelle callback async, senza richiudere gli effect a ogni cambio.
  const stateRef = useLatestRef(state);
  const subjectsRef = useLatestRef(subjects);
  const settingsRef = useLatestRef(settings);
  const guardPromptRef = useLatestRef(guardPrompt);

  /*
   * Guardiano (focusGuard.ts). `guardLogRef`: i tratti di distrazione della fase di lavoro in corso, anche tra una
   * pausa e l'altra (null = il Guardiano non l'ha guardata). `guardSegRef`: la scala del tratto in cui il timer corre e
   * come trasformare i suoi ms in secondi di studio (secondi già fatti all'avvio + tempo da `runningSince`).
   */
  const guardLogRef = useRef<DistractionLog | null>(null);
  const guardSegRef = useRef<{ guard: FocusGuard; runningSince: number; baseSeconds: number } | null>(null);

  function addGuardSpans(spans: WallSpan[]) {
    const seg = guardSegRef.current;
    const log = guardLogRef.current;
    if (!seg || !log) return;
    const at = (ms: number) => seg.baseSeconds + (ms - seg.runningSince) / 1000;
    for (const span of spans) log.add(at(span.from), at(span.to), span.app);
  }

  /** Chiude il tratto in corso della scala (fine fase, pausa breve, stop) e la butta. */
  function flushGuard(at: number) {
    const seg = guardSegRef.current;
    if (seg) addGuardSpans(seg.guard.flush(at));
    guardSegRef.current = null;
    publishActivity({ studyGuard: null });
  }

  /**
   * I dati del Guardiano per la sessione che si chiude a `endAt`, lunga `durationSeconds` (null = non guardata).
   * Da chiamare a ogni chiusura di una fase di lavoro, anche se la sessione è troppo corta per registrarla.
   */
  function takeDistraction(endAt: number, durationSeconds: number): (SessionDistraction & { report: FocusReport["data"] }) | null {
    flushGuard(Math.min(endAt, Date.now()));
    // la fase di lavoro è finita: le tre scelte non valgono più
    setGuardPrompt(null);
    const log = guardLogRef.current;
    guardLogRef.current = null;
    if (!log) return null;
    // guardata solo in parte (app riaperta, Guardiano acceso a metà, PC sospeso): niente resoconto né dati
    if (log.watchedSeconds < durationSeconds * GUARD_MIN_WATCHED_SHARE) return null;
    const data = log.finish(durationSeconds);
    const drawn = distractionSeconds(data.spans);
    const seconds = Math.min(durationSeconds, drawn + log.droppedSeconds);
    return { seconds, json: serializeDistraction(data), report: data };
  }

  function timingsOf(subjectId: number | null) {
    const sub = subjectsRef.current.find((x) => x.id === subjectId);
    return {
      workSeconds: Math.max(1, sub?.workMinutes ?? 25) * 60,
      shortBreakSeconds: Math.max(1, sub?.shortBreakMinutes ?? 5) * 60,
      longBreakSeconds: Math.max(1, sub?.longBreakMinutes ?? 15) * 60,
      cyclesBeforeLongBreak: Math.max(1, sub?.cyclesBeforeLongBreak ?? 4),
    };
  }

  async function refreshToday() {
    const { start, end } = todayRangeMs();
    const sessions = await getSessionsBetween(start, end);
    const totals: Record<number, number> = {};
    const lastEnd: Record<number, number> = {};
    let total = 0;
    for (const session of sessions) {
      totals[session.subjectId] = (totals[session.subjectId] ?? 0) + session.durationSeconds;
      lastEnd[session.subjectId] = Math.max(lastEnd[session.subjectId] ?? 0, session.endedAt);
      total += session.durationSeconds;
    }
    setTodayBySubject(totals);
    setTodayLastEnd(lastEnd);
    // Stesso numero = nessun nuovo render; a mezzanotte cambia e con lui materie di oggi e obiettivo.
    setDayStart(start);
    // Per intestazione e barra laterale della dashboard, che non conoscono lo Studio.
    publishActivity({
      studyTodaySeconds: total,
      studyTodaySpans: sessions
        .map((session) => ({ start: session.startedAt, end: session.endedAt }))
        .sort((a, b) => a.start - b.start),
    });
  }

  // Caricamento iniziale. Il DB è già pronto: DatabaseGate (app/) non
  // monta nessun provider finché le migrazioni non sono terminate.
  useEffect(() => {
    let cancelled = false;
    async function init() {
      try {
        const [loadedState, loadedSubjects] = await Promise.all([loadTimerState(), listSubjects()]);
        if (cancelled) return;
        setState(loadedState);
        setSubjects(loadedSubjects);
        await refreshToday();
        if (!cancelled) setReady(true);
      } catch (error) {
        console.error("Errore nel caricamento del timer:", error);
      }
    }
    init();
    return () => {
      cancelled = true;
    };
  }, []);

  // Pubblica lo stato del timer per chi ascolta (es. il Companion), senza conoscerlo.
  useEffect(() => {
    const running = state.runningSince !== null;
    const isBreak = state.phase === "short_break" || state.phase === "long_break";
    const subject = state.phase === "idle" ? null : (subjects.find((x) => x.id === state.subjectId)?.name ?? null);
    publishActivity({
      studying: state.phase === "work" && running,
      onBreak: isBreak && running,
      studyPaused: state.phase !== "idle" && !running,
      studySubjectName: subject,
      studySubjectId: state.phase === "idle" ? null : state.subjectId,
    });
  }, [state.phase, state.runningSince, state.subjectId, subjects]);

  // Il timer per chi deve ricostruirlo altrove (i Gruppi): un oggetto nuovo solo quando cambia lo stato.
  useEffect(() => {
    if (state.phase === "idle") {
      publishActivity({ studyTimer: null });
      return;
    }
    const stopwatch = state.phase === "work" && state.phaseTotalSeconds === 0;
    publishActivity({
      studyTimer: {
        phase: state.phase === "work" ? "work" : "break",
        mode: stopwatch ? "stopwatch" : "pomodoro",
        runningSince: state.runningSince,
        phaseTotalSeconds: state.phaseTotalSeconds,
        // cronometro: remainingSeconds sono i secondi già fatti; pomodoro: quelli che mancano
        accumulatedSeconds: stopwatch ? state.remainingSeconds : Math.max(0, state.phaseTotalSeconds - state.remainingSeconds),
        changedAt: Date.now(),
      },
    });
  }, [state.phase, state.runningSince, state.phaseTotalSeconds, state.remainingSeconds]);

  // L'unico posto dove si calcola l'obiettivo di oggi: lo leggono le card, il dettaglio e (dal bus) la barra laterale.
  const todayGoalSeconds = computeTodayGoal(subjects, new Date(dayStart), settings.studyDailyGoalMinutes);
  useEffect(() => {
    publishActivity({ studyTodayGoalSeconds: todayGoalSeconds });
  }, [todayGoalSeconds]);

  // Materie di oggi per "Prima lo studio" di Tempo allo schermo (sul bus: non conosce lo Studio).
  useEffect(() => {
    if (!ready) return;
    const day = new Date(dayStart);
    publishActivity({
      studySubjects: subjects.map((s, i) => ({
        id: s.id,
        name: s.name,
        color: colorForSubject(s, i),
        goalSeconds: isScheduledOn(s, day) ? Math.max(0, s.dailyGoalMinutes) * 60 : 0,
        doneSeconds: todayBySubject[s.id] ?? 0,
        lastEndAt: todayLastEnd[s.id] ?? 0,
      })),
      studySubjectsDayStart: dayStart,
    });
  }, [ready, subjects, todayBySubject, todayLastEnd, dayStart]);

  // Obiettivo giornaliero superato: evento UNA volta, nel momento in cui si passa la soglia
  // (non al caricamento se era già superato).
  const prevTodayTotalRef = useRef<number | null>(null);
  useEffect(() => {
    if (!ready) return;
    const total = Object.values(todayBySubject).reduce((sum, v) => sum + v, 0);
    const prev = prevTodayTotalRef.current;
    prevTodayTotalRef.current = total;
    if (prev !== null && todayGoalSeconds > 0 && prev < todayGoalSeconds && total >= todayGoalSeconds) {
      emitActivityEvent({ type: "goalReached" });
    }
  }, [ready, todayBySubject, todayGoalSeconds]);

  // Materie e sessioni arrivate dagli altri dispositivi (core/sync/): si rileggono.
  useEffect(
    () =>
      onSyncApplied(({ kinds }) => {
        if (!kinds.has("subject") && !kinds.has("session")) return;
        void (async () => {
          try {
            setSubjects(await listSubjects());
            await refreshToday();
          } catch (error) {
            console.error("Errore nel ricaricamento dello studio:", error);
          }
        })();
      }),
    []
  );

  // Refresh periodico di "studiato oggi": copre anche l'app aperta a cavallo della mezzanotte.
  useEffect(() => {
    const interval = setInterval(refreshToday, 60_000);
    return () => clearInterval(interval);
  }, []);

  function alertPhaseChange(notification: AppNotification) {
    const s = settingsRef.current;
    if (s.studySoundEnabled) playChime(s.studyVolume, s.studyNotificationsEnabled ? "notification" : null);
    if (s.studyNotificationsEnabled) void sendAppNotification({ open: OPEN_STUDY, ...notification });
  }

  /** Testo della notifica di fine fase (subito o pianificata). */
  function phaseEndNotification(end: PhaseEnd): AppNotification {
    const subjectName = subjectsRef.current.find((x) => x.id === end.from.subjectId)?.name ?? null;
    if (end.kind === "pomodoroDone") {
      const breakLabel = end.to.phase === "long_break" ? "una pausa lunga" : "una pausa breve";
      return {
        kind: "pomodoroDone",
        title: "Pomodoro completato",
        body: subjectName ? `Hai studiato ${subjectName}. Inizia ${breakLabel}.` : `Inizia ${breakLabel}.`,
        open: OPEN_STUDY,
      };
    }
    return {
      kind: "breakOver",
      title: "Pausa finita",
      body: subjectName ? `Si riprende a studiare ${subjectName}.` : "Si riprende a studiare.",
      open: OPEN_STUDY,
    };
  }

  /**
   * Chiude le fasi finite fino ad adesso (phases.ts): dal tick, al rientro nell'app e all'avvio. Con l'app congelata
   * (schermo spento, sospensione) possono essere più d'una: ogni pomodoro si registra all'ora in cui è finito e la fase
   * nuova parte dalla fine di quella prima, non da adesso. Si avvisa solo per l'ultima; su Android la notifica di
   * sistema è già pianificata (vedi l'effect più sotto), qui resta il suono se è appena finita.
   */
  const completingRef = useRef(false);
  /** Uscita dall'app in corso: al rientro prima lo stop automatico (`pd-away`), poi il recupero delle fasi. */
  const awaitingReturnRef = useRef(false);
  async function catchUp() {
    if (completingRef.current || awaitingReturnRef.current) return;
    completingRef.current = true;
    try {
      const s = stateRef.current;
      const now = Date.now();
      const cfg = settingsRef.current;
      const { state: next, ends } = advanceTo(s, timingsOf(s.subjectId), cfg.studyAutoStartNext, now);
      if (next === s) return;
      let logged = false;
      let report: FocusReport | null = null;
      for (const end of ends) {
        if (end.kind !== "pomodoroDone") continue;
        // i dati del Guardiano valgono solo per il primo pomodoro chiuso qui (i seguenti, con l'app congelata, nessuno li ha guardati)
        const distraction = takeDistraction(end.at, end.from.phaseTotalSeconds);
        if (end.from.subjectId !== null && end.from.phaseTotalSeconds >= cfg.studyMinLoggableSeconds) {
          await logSession(end.from.subjectId, end.at, end.from.phaseTotalSeconds, distraction);
          logged = true;
          const cycles = timingsOf(end.from.subjectId).cyclesBeforeLongBreak;
          report = distraction
            ? {
                subjectName: subjectsRef.current.find((x) => x.id === end.from.subjectId)?.name ?? null,
                cycle: ((Math.max(1, end.to.cycleCount) - 1) % cycles) + 1,
                cycles,
                startedAt: end.at - end.from.phaseTotalSeconds * 1000,
                endedAt: end.at,
                durationSeconds: end.from.phaseTotalSeconds,
                percent: focusPercent(end.from.phaseTotalSeconds, distraction.seconds),
                distractionSeconds: distraction.seconds,
                data: distraction.report,
              }
            : null;
        }
      }
      // il resoconto solo dell'ultimo pomodoro, e solo se dopo c'è la sua pausa
      if (ends.at(-1)?.kind === "pomodoroDone") setFocusReport(report);
      // Fase "work" senza materia (es. materia cancellata): si torna a riposo senza registrare né avvisare.
      setState(next);
      await saveTimerState(next);
      if (logged) await refreshToday();
      const last = ends.at(-1);
      if (!last) return;
      const late = now - last.at >= CHIME_FRESH_MS;
      emitActivityEvent({ type: last.kind, late });
      if (cfg.studySoundEnabled && !late) {
        // la fine della pausa per il tema è una notifica: su Android qui non parte (era già pianificata)
        const notified = cfg.studyNotificationsEnabled && !canScheduleNotifications();
        playChime(cfg.studyVolume, last.kind === "pomodoroDone" ? "cycleDone" : notified ? "notification" : null);
      }
      if (cfg.studyNotificationsEnabled) {
        // su Android quella di sistema era già pianificata: nella campanella va all'ora in cui la fase è finita
        if (canScheduleNotifications()) void postInAppNotification(phaseEndNotification(last), last.at);
        else void sendAppNotification(phaseEndNotification(last));
      }
    } finally {
      completingRef.current = false;
    }
  }

  // L'interval chiama SEMPRE l'ultima versione della funzione (via ref):
  // le impostazioni cambiate a timer in corso valgono dalla fase successiva.
  const completeRef = useLatestRef(catchUp);

  // Tick di visualizzazione (ogni secondo, solo mentre il timer corre) +
  // rilevamento del momento in cui una fase finisce da sola. Il cronometro
  // non finisce mai da solo.
  useEffect(() => {
    if (state.runningSince === null) return;
    const interval = setInterval(() => {
      const current = stateRef.current;
      if (!isStopwatchState(current) && computeDisplaySeconds(current) <= 0) {
        void completeRef.current();
      } else {
        forceTick((t) => t + 1);
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [state.runningSince, state.phase]);

  // Al rientro (app tornata in primo piano, schermo riacceso, portatile risvegliato) e all'avvio: subito, senza
  // aspettare il prossimo tick, così il numero mostrato e le sessioni sono giusti dal primo fotogramma.
  // Su Android al rientro arriva anche `pd-away` (stop automatico) e deve passare per primo: se mentre eri in altre app
  // è finito un pomodoro, lo stop lo chiude all'uscita invece di registrarlo intero. Il recupero aspetta quell'evento
  // (al massimo RETURN_WAIT_MS). Sul desktop non si aspetta nulla: lì il tick gira anche a finestra ridotta.
  useEffect(() => {
    if (!ready) return;
    void completeRef.current();
    let timeout = 0;
    const resumeCatchUp = () => {
      window.clearTimeout(timeout);
      awaitingReturnRef.current = false;
      void completeRef.current();
      forceTick((t) => t + 1);
    };
    const onVisibility = () => {
      if (document.hidden) {
        window.clearTimeout(timeout);
        awaitingReturnRef.current = reportsAppReturn() && settingsRef.current.studyAutoStopEnabled;
      } else if (awaitingReturnRef.current) {
        timeout = window.setTimeout(resumeCatchUp, RETURN_WAIT_MS);
      } else resumeCatchUp();
    };
    const onFocus = () => {
      if (!awaitingReturnRef.current) resumeCatchUp();
    };
    const offReturn = onAppReturn(() => {
      // dopo il controllo dello stop automatico (effect più sotto, registrato prima di questo evento)
      window.setTimeout(resumeCatchUp, 0);
    });
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearTimeout(timeout);
      offReturn();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
    };
  }, [ready, completeRef, settingsRef]);

  // Android: le prossime fine fase si pianificano come notifiche di sistema, così arrivano all'ora giusta anche con
  // l'app congelata o chiusa. Si ripianifica a ogni cambio (avvio, pausa, ripresa, stop, salto, fase nuova):
  // fermo o in pausa = nessuna pianificata. Sul desktop non fa nulla (lì avvisa catchUp).
  const rescheduleRef = useLatestRef(() => {
    const s = stateRef.current;
    const cfg = settingsRef.current;
    const ends = cfg.studyNotificationsEnabled ? upcomingEnds(s, timingsOf(s.subjectId), cfg.studyAutoStartNext, SCHEDULE_AHEAD) : [];
    void scheduleAppNotifications(
      "study",
      ends.map((end) => ({ at: end.at, notification: phaseEndNotification(end) }))
    );
  });
  const { studyNotificationsEnabled, studyAutoStartNext } = settings;
  useEffect(() => {
    if (canScheduleNotifications() && ready) rescheduleRef.current();
    // si ripianifica quando cambia ciò che decide le fine fase e i loro testi (le materie: durate e nomi)
  }, [ready, state, subjects, studyNotificationsEnabled, studyAutoStartNext, rescheduleRef]);

  async function startWork(subjectId: number) {
    // Un solo timer alla volta: per cambiare materia a timer attivo c'è switchSubject.
    if (stateRef.current.phase !== "idle") return;
    await beginWork(subjectId);
  }

  // Chiude la sessione in corso (registrandola se è studio) e avvia subito
  // l'altra materia: un solo gesto, senza passare dalla pagina di dettaglio.
  async function switchSubject(subjectId: number) {
    const s = stateRef.current;
    if (s.phase === "idle") return beginWork(subjectId);
    if (s.phase === "work" && s.subjectId === subjectId) return;
    if (s.phase === "work") await stopOrSkip(); // logga il tempo studiato
    await beginWork(subjectId);
  }

  async function beginWork(subjectId: number) {
    const sub = subjectsRef.current.find((x) => x.id === subjectId);
    // Cronometro: parte da zero, durata nominale 0 (vedi isStopwatchState).
    const seconds = sub?.mode === "stopwatch" ? 0 : timingsOf(subjectId).workSeconds;
    const newState: TimerState = {
      subjectId,
      phase: "work",
      remainingSeconds: seconds,
      phaseTotalSeconds: seconds,
      runningSince: Date.now(),
      cycleCount: stateRef.current.cycleCount,
    };
    // fase di lavoro nuova: il Guardiano riparte da zero (e il resoconto di prima non serve più)
    flushGuard(Date.now());
    guardLogRef.current = null;
    setGuardPrompt(null);
    setFocusReport(null);
    setState(newState);
    await saveTimerState(newState);
    emitActivityEvent({ type: "studyStarted" });
  }

  function pause() {
    const s = stateRef.current;
    if (s.phase === "idle" || s.runningSince === null) return;
    const newState: TimerState = { ...s, remainingSeconds: computeDisplaySeconds(s), runningSince: null };
    setState(newState);
    void saveTimerState(newState);
    emitActivityEvent({ type: "timerPaused" });
  }

  function resume() {
    const s = stateRef.current;
    if (s.phase === "idle" || s.runningSince !== null) return;
    const newState: TimerState = { ...s, runningSince: Date.now() };
    setState(newState);
    void saveTimerState(newState);
    emitActivityEvent({ type: "timerResumed" });
  }

  // Chiude la fase "work" registrando lo studio fatto fino a `endAt` (stop automatico: l'inizio dell'assenza; mai prima
  // dell'ultima ripresa, il tempo accumulato prima di una pausa è studio vero; un pomodoro conta al massimo la sua
  // durata). Ritorna i secondi registrati (0 = nessuna sessione).
  /** Fin dove e quanto si è studiato nella fase di lavoro se si chiude a `endAt` (vedi finishWork). */
  function studiedUntil(s: TimerState, endAt: number): { until: number; studied: number } {
    const until = s.runningSince === null ? endAt : Math.max(s.runningSince, endAt);
    const ran = s.runningSince === null ? 0 : Math.max(0, Math.floor((until - s.runningSince) / 1000));
    const studied = isStopwatchState(s) ? s.remainingSeconds + ran : s.phaseTotalSeconds - Math.max(0, s.remainingSeconds - ran);
    return { until, studied };
  }

  async function finishWork(endAt = Date.now()): Promise<number> {
    const s = stateRef.current;
    const { until, studied } = studiedUntil(s, endAt);
    const distraction = takeDistraction(until, studied);
    let logged = 0;
    if (s.subjectId !== null && studied >= settingsRef.current.studyMinLoggableSeconds) {
      await logSession(s.subjectId, until, studied, distraction);
      await refreshToday();
      logged = studied;
    }
    setState(IDLE_STATE);
    await saveTimerState(IDLE_STATE);
    emitActivityEvent({ type: "studyStopped", seconds: studied });
    return logged;
  }

  async function stopOrSkip() {
    const s = stateRef.current;
    if (s.phase === "idle") return;
    const now = Date.now();

    if (s.phase === "work") {
      await finishWork();
    } else {
      // Salta pausa: nessun log (le pause non sono tempo di studio),
      // si riparte subito con un nuovo "work" sulla stessa materia.
      const workSeconds = timingsOf(s.subjectId).workSeconds;
      const newState: TimerState = {
        subjectId: s.subjectId,
        phase: "work",
        remainingSeconds: workSeconds,
        phaseTotalSeconds: workSeconds,
        runningSince: now,
        cycleCount: s.cycleCount,
      };
      setState(newState);
      await saveTimerState(newState);
    }
  }

  // Stop automatico: in studio si registra fino a `stoppedAt` (mai oltre l'ultima ripresa,
  // il tempo accumulato prima di una pausa è studio vero); in pausa pomodoro si torna a zero.
  // Preavviso: manca il 10% della soglia. Solo un avviso, il timer continua.
  function warnAutoStop({ reason, category, awaySeconds, secondsLeft }: Extract<AutoStopResult, { type: "warn" }>) {
    const what = autoStopWhat(reason, category);
    const left = secondsLeft < 60 ? `${secondsLeft} secondi` : formatHoursMinutes(secondsLeft);
    alertPhaseChange({
      kind: "autoStopWarning",
      title: "Attento al tempo",
      body: `${what} da ${formatHoursMinutes(awaySeconds)}: tra ${left} fermo il timer.`,
      reason,
      category,
    });
  }

  async function autoStop({ reason, category, stoppedAt }: Extract<AutoStopResult, { type: "stop" }>) {
    const s = stateRef.current;
    if (s.phase === "idle" || s.runningSince === null || completingRef.current) return;
    completingRef.current = true;
    try {
      const now = Date.now();
      const awaySeconds = Math.max(0, Math.floor((now - stoppedAt) / 1000));
      const what = autoStopWhat(reason, category);
      const why = `${what} da ${formatHoursMinutes(awaySeconds)}`;
      // le fine fase comparse mentre eri via non sono più vere: il timer si è fermato all'uscita
      void withdrawAppNotifications("study", stoppedAt);
      if (s.phase === "work") {
        const subjectName = subjectsRef.current.find((x) => x.id === s.subjectId)?.name ?? null;
        const logged = await finishWork(stoppedAt);
        const outcome =
          logged > 0
            ? `registrati ${formatHoursMinutes(logged)}${subjectName ? ` di ${subjectName}` : ""}`
            : "nessuna sessione registrata";
        alertPhaseChange({ kind: "autoStopped", title: "Timer fermato", body: `${why}: ${outcome}.`, reason, category });
      } else {
        setState(IDLE_STATE);
        await saveTimerState(IDLE_STATE);
        alertPhaseChange({ kind: "autoStopped", title: "Timer fermato", body: `${why}: pausa interrotta.`, reason, category });
      }
    } finally {
      completingRef.current = false;
    }
  }

  const autoStopRef = useLatestRef(autoStop);
  const warnAutoStopRef = useLatestRef(warnAutoStop);

  /** Il Guardiano ha chiamato: notifica (con i pulsanti su Windows) e barra con le tre scelte nello Studio. */
  function notifyGuard(app: GuardApp, distractedMs: number): boolean {
    const s = stateRef.current;
    if (s.phase !== "work" || s.subjectId === null) return false;
    const subjectName = subjectsRef.current.find((x) => x.id === s.subjectId)?.name ?? null;
    const minutes = Math.max(1, Math.round(distractedMs / 60_000));
    const since = distractedMs < 60_000 ? `${Math.max(1, Math.round(distractedMs / 1000))} secondi` : minutesText(minutes);
    const left = isStopwatchState(s) ? null : Math.max(1, Math.ceil(computeDisplaySeconds(s) / 60));
    const back = subjectName ? `Torniamo ${toSubject(subjectName)}?` : "Torniamo a studiare?";
    const prompt: GuardPrompt = {
      tag: guardTag(),
      appKey: app.key,
      appName: app.name,
      title: `Sei su ${app.name} da ${since}`,
      body: left === null ? back : `${back} Il pomodoro finisce tra ${minutesText(left)}.`,
      canBreak: !isStopwatchState(s),
    };
    setGuardPrompt(prompt);
    void sendActionNotification({ kind: "focusGuard", title: prompt.title, body: prompt.body, open: OPEN_STUDY }, guardButtons(prompt.canBreak), prompt.tag);
    return true;
  }
  const notifyGuardRef = useLatestRef(notifyGuard);

  // Controllo dello stop automatico e del Guardiano, solo mentre il timer corre: UNA lettura del sistema ogni 5 s per
  // tutti e due. Un tracker e una scala nuovi a ogni avvio, ripresa o cambio di fase. Le app si guardano solo in
  // studio: in pausa si gioca. Fuori da Tauri o su sistemi non supportati lo snapshot è null e non succede nulla.
  const guarding = guardOn(settings);
  useEffect(() => {
    const autoStopOn = settings.studyAutoStopEnabled;
    const running = state.runningSince;
    if ((!autoStopOn && !guarding) || running === null || state.phase === "idle") return;
    const tracker = new AutoStopTracker();
    const working = state.phase === "work";
    const watch = working && guarding;
    const seg = watch
      ? (() => {
          const s = stateRef.current;
          const baseSeconds = isStopwatchState(s) ? s.remainingSeconds : Math.max(0, s.phaseTotalSeconds - s.remainingSeconds);
          return { guard: new FocusGuard(), runningSince: running, baseSeconds };
        })()
      : null;
    if (seg) {
      guardSegRef.current = seg;
      guardLogRef.current ??= new DistractionLog();
    }
    let shown: "glare" | "alarm" | null = null;
    let busy = false;
    const interval = setInterval(async () => {
      if (busy) return;
      busy = true;
      try {
        const cfg = settingsRef.current;
        const now = Date.now();
        const subject = subjectsRef.current.find((x) => x.id === stateRef.current.subjectId);
        const gcfg = guardConfig(cfg, subject);
        const categories = working && autoStopOn ? gcfg.categories : new Set<AppCategory>();
        const snapshot = await readSystemSnapshot(watch || categories.size > 0);
        if (snapshot === null) return;
        const fg = snapshot.foreground;
        // la dashboard stessa (anche la sua schermata di blocco) non è mai una distrazione
        const app = working && fg !== null && !fg.isSelf ? guardAppOf(fg, parseAppCategories(cfg.companionAppCategories)) : null;
        const category = isDistraction(app, gcfg) ? app!.category : null;
        const hit = autoStopOn ? tracker.check(now, { idleSeconds: snapshot.idleSeconds, category }, { minutes: cfg.studyAutoStopMinutes, categories }) : null;
        if (hit?.type === "stop") {
          // lo Stop automatico vince: niente notifica del Guardiano (il timer si ferma)
          await autoStopRef.current(hit);
          return;
        }
        // scala ancora questa (non buttata da una chiusura di fase nel frattempo)
        if (seg && guardSegRef.current === seg) {
          if (app) guardLogRef.current?.see({ key: app.key, name: app.name, category: app.category });
          const step = seg.guard.check(now, app, gcfg);
          addGuardSpans(step.spans);
          const log = guardLogRef.current;
          if (log) log.watchedSeconds += step.watchedMs / 1000;
          if (step.event?.type === "glare" && log) log.glares++;
          // contata solo se è partita davvero (senza materia non parte)
          if (step.event?.type === "notify" && notifyGuardRef.current(step.event.app, step.event.distractedMs) && log) log.notifies++;
          if (step.event?.type === "relief") emitActivityEvent({ type: "guardRelief" });
          const next = step.state === "calm" ? null : step.state;
          if (next !== shown) {
            shown = next;
            publishActivity({ studyGuard: next });
          }
        }
        // un solo avviso per episodio: se il Guardiano ha già chiamato per un'app, niente preavviso dello stop per la stessa
        if (hit?.type === "warn" && !(hit.reason === "app" && seg?.guard.current === "alarm")) warnAutoStopRef.current(hit);
      } finally {
        busy = false;
      }
    }, AUTO_STOP_POLL_MS);
    return () => {
      clearInterval(interval);
      // pausa o cambio di fase: il tratto in corso si chiude adesso (se nessuno l'ha già chiuso)
      if (seg && guardSegRef.current === seg) flushGuard(Date.now());
    };
  }, [settings.studyAutoStopEnabled, guarding, state.runningSince, state.phase]);

  /** "Pausa breve": registra lo studio fatto e fa partire subito la pausa breve della materia (il cronometro si mette in pausa). */
  async function takeShortBreak() {
    const s = stateRef.current;
    setGuardPrompt(null);
    if (s.phase !== "work" || s.subjectId === null) return;
    if (isStopwatchState(s)) {
      pause();
      return;
    }
    // pomodoro già scaduto (toast cliccato al risveglio): la pausa la fa partire catchUp, col ciclo giusto
    if (completingRef.current || computeDisplaySeconds(s) <= 0) return;
    completingRef.current = true;
    try {
      const now = Date.now();
      const { until, studied } = studiedUntil(s, now);
      const distraction = takeDistraction(until, studied);
      if (studied >= settingsRef.current.studyMinLoggableSeconds) {
        await logSession(s.subjectId, until, studied, distraction);
        await refreshToday();
      }
      const seconds = timingsOf(s.subjectId).shortBreakSeconds;
      // pomodoro interrotto: nessun resoconto (ce l'hanno solo quelli finiti)
      setFocusReport(null);
      const next: TimerState = { subjectId: s.subjectId, phase: "short_break", remainingSeconds: seconds, phaseTotalSeconds: seconds, runningSince: now, cycleCount: s.cycleCount };
      setState(next);
      await saveTimerState(next);
    } finally {
      completingRef.current = false;
    }
  }

  /** "Serve per studiare": l'app diventa consentita per questa materia e i suoi tratti di oggi non contano più. */
  async function allowGuardApp() {
    const prompt = guardPromptRef.current;
    const s = stateRef.current;
    setGuardPrompt(null);
    if (!prompt || s.subjectId === null) return;
    const subject = subjectsRef.current.find((x) => x.id === s.subjectId);
    if (!subject) return;
    const list = parseAllowedApps(subject.allowedApps);
    if (!list.some((a) => a.key === prompt.appKey)) {
      const text = serializeAllowedApps([...list, { key: prompt.appKey, name: prompt.appName }]);
      // elenco pieno: l'app non entra, e allora i suoi tratti restano distrazioni
      if (!parseAllowedApps(text).some((a) => a.key === prompt.appKey)) return;
      try {
        await updateSubjectDb(subject.id, { allowedApps: text });
      } catch (error) {
        reportActionError("Studio: app consentita non salvata", error);
        return;
      }
    }
    guardLogRef.current?.forget(prompt.appKey);
    // anche il tratto ancora aperto: altrimenti al giro dopo si chiuderebbe come distrazione
    guardSegRef.current?.guard.forget(prompt.appKey);
    setSubjects(await listSubjects());
  }

  function handleGuardAction(action: string) {
    if (action === "back") setGuardPrompt(null);
    else if (action === "pause") void takeShortBreak();
    else if (action === "allow") void allowGuardApp();
    else if (action === "open") requestView(OPEN_STUDY);
  }
  const guardActionRef = useLatestRef(handleGuardAction);

  // Clic sui pulsanti della notifica del Guardiano (Windows): vale solo per l'episodio di adesso.
  useEffect(
    () =>
      onNotificationAction((tag, action) => {
        if (guardPromptRef.current?.tag === tag) guardActionRef.current(action);
      }),
    [guardPromptRef, guardActionRef]
  );

  // Android (niente segnali di sistema): al rientro nell'app, se mentre si studiava il telefono è stato usato in altre
  // app per più della soglia, il timer si ferma all'uscita. Lo schermo spento conta come studio.
  useEffect(() => {
    if (!settings.studyAutoStopEnabled) return;
    return onAppReturn(({ leftAt, usedMs }) => {
      const s = stateRef.current;
      if (s.phase !== "work" || s.runningSince === null || s.runningSince > leftAt) return;
      if (usedMs < settingsRef.current.studyAutoStopMinutes * 60_000) return;
      void autoStopRef.current({ type: "stop", reason: "away", category: null, stoppedAt: leftAt });
    });
  }, [settings.studyAutoStopEnabled, stateRef, settingsRef, autoStopRef]);

  async function addSubjectHandler(name: string, mode?: SubjectMode): Promise<AddSubjectResult> {
    const trimmed = name.trim();
    if (!trimmed) return "empty";
    if (subjectsRef.current.some((s) => s.name.toLowerCase() === trimmed.toLowerCase())) return "duplicate";
    const cfg = settingsRef.current;
    try {
      // Il nome è univoco anche tra le archiviate: meglio dirlo che fallire sul vincolo UNIQUE.
      const archived = await listArchivedSubjects();
      if (archived.some((s) => s.name.toLowerCase() === trimmed.toLowerCase())) return "archived";
      // Una nuova materia nasce con i valori predefiniti delle impostazioni
      // e con un colore non ancora usato; poi si personalizza una per una.
      await addSubjectDb({
        name: trimmed,
        color: pickUnusedColor(subjectsRef.current),
        mode: mode ?? cfg.studyDefaultMode,
        workMinutes: cfg.pomodoroWorkMinutes,
        shortBreakMinutes: cfg.pomodoroShortBreakMinutes,
        longBreakMinutes: cfg.pomodoroLongBreakMinutes,
        cyclesBeforeLongBreak: cfg.pomodoroCyclesBeforeLongBreak,
      });
      setSubjects(await listSubjects());
      return "ok";
    } catch (error) {
      reportActionError("Errore nell'aggiunta della materia:", error);
      return "error";
    }
  }

  async function updateSubjectHandler(id: number, patch: SubjectSettingsPatch) {
    await updateSubjectDb(id, patch);
    setSubjects(await listSubjects());
  }

  async function renameSubjectHandler(id: number, name: string): Promise<AddSubjectResult> {
    const trimmed = name.trim();
    if (!trimmed) return "empty";
    try {
      // Il nome è univoco tra TUTTE le materie (anche archiviate); la materia stessa è esclusa, così si può cambiare solo una maiuscola.
      const clash = (await listAllSubjects()).find((s) => s.id !== id && s.name.toLowerCase() === trimmed.toLowerCase());
      if (clash) return clash.archivedAt === null ? "duplicate" : "archived";
      await renameSubjectDb(id, trimmed);
      setSubjects(await listSubjects());
      return "ok";
    } catch (error) {
      reportActionError("Errore nella rinomina della materia:", error);
      return "error";
    }
  }

  async function archiveSubjectHandler(id: number) {
    const index = subjectsRef.current.findIndex((s) => s.id === id);
    if (index < 0) return;
    // Il colore mostrato ora viene fissato, così nel report resta lo stesso.
    await archiveSubjectDb(id, colorForSubject(subjectsRef.current[index], index));
    setSubjects(await listSubjects());
    await refreshToday();
  }

  async function restoreSubjectHandler(id: number) {
    await restoreSubjectDb(id);
    setSubjects(await listSubjects());
  }

  return (
    <TimerContext.Provider
      value={{
        ready,
        phase: state.phase,
        subjectId: state.subjectId,
        displaySeconds: computeDisplaySeconds(state),
        phaseTotalSeconds: state.phaseTotalSeconds,
        isRunning: state.runningSince !== null,
        isStopwatch: isStopwatchState(state),
        cycleCount: state.cycleCount,
        subjects,
        todayBySubject,
        dayStart,
        todayGoalSeconds,
        guardPrompt,
        guardAction: (action) => handleGuardAction(action),
        focusReport,
        dismissFocusReport: () => setFocusReport(null),
        startWork,
        switchSubject,
        pause,
        resume,
        stopOrSkip,
        addSubject: addSubjectHandler,
        updateSubject: updateSubjectHandler,
        renameSubject: renameSubjectHandler,
        archiveSubject: archiveSubjectHandler,
        restoreSubject: restoreSubjectHandler,
      }}
    >
      {children}
    </TimerContext.Provider>
  );
}
