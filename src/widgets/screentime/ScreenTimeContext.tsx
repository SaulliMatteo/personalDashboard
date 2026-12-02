import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useSettings } from "../../core/settings/useSettings";
import { useLatestRef } from "../../core/hooks/useLatestRef";
import { getMeta, setMeta } from "../../core/db/meta";
import { sendAppNotification } from "../../core/notify/notifier";
import { registerBeforeQuit } from "../../core/system/beforeQuit";
import { setTrayToday } from "../../core/system/appWindowApi";
import { onSyncApplied } from "../../core/sync/syncEvents";
import { parseAppCategories, serializeAppCategories, type AppCategory } from "../../core/system/appCategory";
import { getActivity, useActivityStatus } from "../../core/activity/activityBus";
import { loadPlannedStudyToday } from "../../core/calendar/planReadRepository";
import { onCalendarChanged } from "../../core/calendar/calendarChanges";
import {
  SCREENBLOCK_AVAILABLE,
  SCREENTIME_AVAILABLE,
  SCREENTIME_PHONE,
  SCREENTIME_VIEWABLE,
  THIS_DEVICE,
  onBlockExtended,
  openUsageAccessSettings,
  setBlockTargets,
  startRecorder,
  stopRecorder,
  takeSegments,
  usageAccessGranted,
} from "./data/screentimeApi";
import * as repo from "./data/screentimeRepository";
import { commitPhoneRead, phoneGaps as readPhoneGaps, readPhoneUsage, type PhoneGap } from "./data/phoneUsage";
import { classifySegment, type ClassifiedSegment } from "./lib/classify";
import { countedIntervals, dayKey, segmentsToDeltas, shiftDay } from "./lib/aggregate";
import { BREAK_MS, breakReminderStep, continuousMinutes, extendSessions, type Session } from "./lib/sessions";
import { parseFocusClasses, serializeFocusClasses, type FocusClass } from "./lib/focus";
import {
  blockTargets,
  dueNotices,
  emptyNoticeState,
  extensionEnd,
  isBlocking,
  parseExtensions,
  parseNoticeState,
  type BlockExtensions,
  type ScreenLimit,
} from "./lib/limits";
import { limitApps, limitUsage, summarize, type ClassifyContext, type UsageRow } from "./lib/summary";
import { dayStartOf, evaluateLock, lockApps, parseLockApps, serializeLockApps, studyTargets, type PlannedToday, type StudyLockConfig } from "./lib/studyLock";
import { byDevice, parseDeviceFilter, zeroDevices, type DeviceFilter } from "./lib/devices";
import { formatDuration } from "./lib/format";
import { SCREENTIME_WIDGET_ID, ScreenTimeContext, type LimitStatus, type ScreenTimeContextValue, type StudyLockPatch } from "./useScreenTime";

/** Ogni quanto si ritira dal registratore e si salva (con la finestra nascosta la WebView può allungarlo a ~1 min). */
const FLUSH_MS = 30_000;
const NOTICES_META = "screentime_limit_notices";
const PRUNE_META = "screentime_pruned_day";
/** "Altri 15 minuti" chiesti oggi (lib/limits.ts, BlockExtensions). */
const EXTENSIONS_META = "screentime_block_extensions";
/** Si tengono ~13 mesi di dati: abbastanza per confrontare con l'anno prima, pochi KB al mese. */
const KEEP_DAYS = 400;
/** "Prima lo studio": giorno e ora in cui gli obiettivi sono stati fatti (libero fino a domani). */
const STUDY_LOCK_DONE_META = "screentime_study_lock_done";
/** Da quanti giorni si cercano le app di svago di questo computer per "Prima lo studio". */
const KNOWN_APPS_DAYS = 60;
/** Dove non si conta (telefono, Linux): ogni quanto si rilegge oggi, per il cambio di giorno. */
const VIEW_REFRESH_MS = 60_000;

/** Quando gli obiettivi di "Prima lo studio" sono stati fatti oggi, o null. */
function parseLockDone(raw: string | null, today: string): number | null {
  try {
    const v = raw ? (JSON.parse(raw) as { day?: unknown; at?: unknown }) : null;
    return v && v.day === today && typeof v.at === "number" ? v.at : null;
  } catch {
    return null;
  }
}

/** Secondi di `rows` fino all'ora del giorno di `now` (l'ora in corso in proporzione ai minuti passati). */
function untilSameTime(rows: UsageRow[], now: number): number {
  const d = new Date(now);
  const hour = d.getHours();
  const part = (d.getMinutes() * 60 + d.getSeconds()) / 3600;
  return rows.reduce((sum, r) => sum + (r.hour < hour ? r.seconds : r.hour === hour ? r.seconds * part : 0), 0);
}

/**
 * Tempo allo schermo: sempre montato (anche col widget fuori dalla dashboard), conta con `screentimeEnabled`.
 * - Computer (Windows e macOS): ogni 30 s ritira i segmenti dal registratore in Rust, li classifica (app e categoria),
 *   butta il titolo e somma i secondi nel DB; poi controlla limiti e pausa e aggiorna il menu dell'icona.
 * - Telefono: con il permesso "Accesso ai dati di utilizzo", all'avvio, al ritorno sull'app e ogni 30 s ad app aperta
 *   legge la cronologia di Android dall'ultima volta (data/phoneUsage.ts). Niente limiti né promemoria: l'app non gira
 *   in sottofondo e non potrebbe avvisare in tempo.
 * Le righe degli altri dispositivi arrivano col sync (si rileggono dopo ogni giro) e si sommano secondo il filtro;
 * limiti, pause e menu dell'icona contano solo questo dispositivo.
 */
export function ScreenTimeProvider({ children }: { children: ReactNode }) {
  const { settings, updateSetting } = useSettings();
  const settingsRef = useLatestRef(settings);
  const canRecord = SCREENTIME_AVAILABLE || SCREENTIME_PHONE;
  /** Telefono: permesso di Android (null = non ancora controllato, o non è un telefono). */
  const [access, setAccess] = useState<boolean | null>(null);
  const enabled = settings.screentimeEnabled && (SCREENTIME_AVAILABLE || (SCREENTIME_PHONE && access === true));
  const enabledRef = useLatestRef(enabled);
  const needsAccess = SCREENTIME_PHONE && settings.screentimeEnabled && access === false;
  const showFilter = settings.syncEnabled;
  const filter: DeviceFilter = showFilter ? parseDeviceFilter(settings.screentimeDeviceFilter) : "all";

  const manual = useMemo(() => parseAppCategories(settings.companionAppCategories), [settings.companionAppCategories]);
  const classes = useMemo(() => parseFocusClasses(settings.screentimeFocusClasses), [settings.screentimeFocusClasses]);
  const classify = useMemo<ClassifyContext>(() => ({ manual, classes }), [manual, classes]);
  const classifyRef = useLatestRef(classify);

  const [loading, setLoading] = useState(SCREENTIME_VIEWABLE);
  const [todayRows, setTodayRows] = useState<UsageRow[]>([]);
  const [yesterdayRows, setYesterdayRows] = useState<UsageRow[]>([]);
  const [limitList, setLimitList] = useState<ScreenLimit[]>([]);
  const [session, setSession] = useState<Session | null>(null);
  const [revision, setRevision] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [gaps, setGaps] = useState<PhoneGap[]>([]);
  const [extensions, setExtensions] = useState<BlockExtensions>(() => parseExtensions(null, dayKey(Date.now())));

  // ---- "Prima lo studio" (solo Windows): configurazione, piano di oggi, app conosciute, obiettivi fatti
  const lockConfig = useMemo<StudyLockConfig>(
    () => ({
      enabled: settings.screentimeStudyLockEnabled,
      source: settings.screentimeStudyLockSource === "planner" ? "planner" : "subjects",
      until: settings.screentimeStudyLockUntil,
      blockApps: parseLockApps(settings.screentimeStudyLockBlockApps),
      allowApps: parseLockApps(settings.screentimeStudyLockAllowApps),
    }),
    [settings.screentimeStudyLockEnabled, settings.screentimeStudyLockSource, settings.screentimeStudyLockUntil, settings.screentimeStudyLockBlockApps, settings.screentimeStudyLockAllowApps]
  );
  const lockConfigRef = useLatestRef(lockConfig);
  /** Sessioni di studio del Calendario del giorno `dayStart` (fonte Pianificatore). */
  const [planned, setPlanned] = useState<{ dayStart: number; items: PlannedToday[] }>({ dayStart: 0, items: [] });
  const plannedRef = useLatestRef(planned);
  const [knownApps, setKnownApps] = useState<repo.KnownApp[]>([]);
  const knownAppsRef = useLatestRef(knownApps);
  const [lockDone, setLockDone] = useState<{ day: string; at: number } | null>(null);
  const lockDoneRef = useLatestRef(lockDone);
  /** Il "fatto oggi" salvato è stato letto: prima non si blocca (si eviterebbe di bloccare chi ha già finito). */
  const lockDoneLoadedRef = useRef(!SCREENBLOCK_AVAILABLE);
  const activity = useActivityStatus();

  const sessionRef = useRef<Session | null>(null);
  const remindedRef = useRef<{ startAt: number; steps: number }>({ startAt: 0, steps: 0 });
  const limitsRef = useRef<ScreenLimit[]>([]);
  /** Righe di ieri e oggi: le app di una categoria da bloccare. */
  const recentRowsRef = useRef<UsageRow[]>([]);
  const extensionsRef = useLatestRef(extensions);
  const queueRef = useRef<Promise<void>>(Promise.resolve());

  /** Rilegge oggi e ieri dal DB. */
  const reload = useCallback(async () => {
    const today = dayKey(Date.now());
    const yesterday = shiftDay(today, -1);
    const rows = await repo.usageBetween(yesterday, today);
    recentRowsRef.current = rows;
    setTodayRows(rows.filter((r) => r.day === today));
    setYesterdayRows(rows.filter((r) => r.day === yesterday));
    setNow(Date.now());
    setRevision((r) => r + 1);
    return rows.filter((r) => r.day === today);
  }, []);

  /** "Prima lo studio" adesso, con gli ultimi valori (per il Rust, dentro le callback). */
  const computeLock = useCallback(
    (now: number) => evaluateLock(lockConfigRef.current, getActivity(), plannedRef.current, lockDoneRef.current, dayKey(now), now),
    [lockConfigRef, plannedRef, lockDoneRef]
  );

  /**
   * Obiettivi fatti con lo studio REGISTRATO (non con la fase in corso, che si può ancora annullare): si ricorda (anche
   * dopo un riavvio) e lo svago resta libero fino a domani.
   */
  const rememberLockDone = useCallback(
    (now: number) => {
      const day = dayKey(now);
      const prev = lockDoneRef.current;
      if (prev && prev.day === day) return;
      const saved = evaluateLock(lockConfigRef.current, { ...getActivity(), studyTimer: null }, plannedRef.current, null, day, now);
      if (saved.status.kind !== "done") return;
      const next = { day, at: now };
      lockDoneRef.current = next;
      setLockDone(next);
      void setMeta(STUDY_LOCK_DONE_META, JSON.stringify(next)).catch(() => undefined);
    },
    [lockDoneRef, lockConfigRef, plannedRef]
  );

  /**
   * Windows: dice al Rust quali app coprire adesso (limiti col blocco finiti, senza proroga in corso). Si chiama a ogni
   * salvataggio e quando cambiano i limiti; il Rust controlla l'app davanti ogni secondo anche a finestra nascosta.
   */
  const pushBlock = useCallback(async () => {
    if (!SCREENBLOCK_AVAILABLE) return;
    const today = dayKey(Date.now());
    const rows = recentRowsRef.current;
    const todayLocal = rows.filter((r) => r.day === today);
    const manual = classifyRef.current.manual;
    const limits = limitsRef.current.map((limit) => ({ limit, usedSeconds: limitUsage(todayLocal, limit, manual) }));
    const now = Date.now();
    let targets = enabledRef.current ? blockTargets(limits, (l) => limitApps(l, rows, manual), extensionsRef.current, today, now) : [];
    // "Prima lo studio": le sue app vincono sui limiti (niente proroga che la scavalchi)
    if (lockDoneLoadedRef.current) rememberLockDone(now);
    const lock = computeLock(now);
    let study = null;
    if (enabledRef.current && lockDoneLoadedRef.current && lock.status.kind === "blocked" && lock.goals) {
      const known = [...knownAppsRef.current, ...todayLocal.filter((r) => r.local)];
      const apps = lockApps(known, manual, classifyRef.current.classes, lockConfigRef.current);
      const mine = studyTargets(apps, lock.goals);
      const keys = new Set(mine.map((t) => t.key));
      targets = [...targets.filter((t) => !keys.has(t.key)), ...mine];
      study = {
        goals: lock.goals.map((g) => ({ subjectId: g.subjectId, name: g.name, color: g.color, doneSeconds: Math.floor(g.doneSeconds), goalSeconds: g.goalSeconds })),
        until: lockConfigRef.current.until,
      };
    }
    const root = document.documentElement;
    await setBlockTargets(today, targets, { theme: root.dataset.theme ?? "notte", mode: root.dataset.mode ?? "notte" }, study);
  }, [classifyRef, extensionsRef, enabledRef, computeLock, rememberLockDone, knownAppsRef, lockConfigRef]);

  /** Limiti superati e pausa: notifiche (firmate da Pixy, vedi companion/notify/pixyNotifications.ts). */
  const checkNotices = useCallback(
    async (rows: UsageRow[]) => {
      const cfg = settingsRef.current;
      const ctx = classifyRef.current;
      const today = dayKey(Date.now());
      if (limitsRef.current.length > 0) {
        const saved = parseNoticeState(await getMeta(NOTICES_META)) ?? emptyNoticeState(today);
        const { notices, state } = dueNotices(limitsRef.current, (l) => limitUsage(rows, l, ctx.manual), saved, today);
        if (notices.length > 0 || state.day !== saved.day) await setMeta(NOTICES_META, JSON.stringify(state));
        for (const n of notices) {
          const left = Math.max(0, n.limit.minutes * 60 - n.usedSeconds);
          await sendAppNotification(
            n.level === "near"
              ? {
                  kind: "screenLimitNear",
                  title: `${n.limit.label}: mancano ${formatDuration(left)}`,
                  body: `Oggi sei a ${formatDuration(n.usedSeconds)} dei ${formatDuration(n.limit.minutes * 60)} che ti sei dato.`,
                  open: { type: "widget", widgetId: SCREENTIME_WIDGET_ID },
                }
              : {
                  kind: "screenLimitReached",
                  title: `Limite raggiunto: ${n.limit.label}`,
                  body: `Oggi hai passato ${formatDuration(n.usedSeconds)} su ${n.limit.label}.`,
                  open: { type: "widget", widgetId: SCREENTIME_WIDGET_ID },
                }
          );
        }
      }
      const cur = sessionRef.current;
      const minutes = continuousMinutes(cur, Date.now());
      if (cur && remindedRef.current.startAt !== cur.startAt) remindedRef.current = { startAt: cur.startAt, steps: 0 };
      const step = breakReminderStep(minutes, cfg.screentimeBreakMinutes, remindedRef.current.steps);
      if (cur && step !== null) {
        remindedRef.current = { startAt: cur.startAt, steps: step };
        await sendAppNotification({
          kind: "screenBreak",
          title: `Sei al PC da ${formatDuration(minutes * 60)}`,
          body: "Alzati cinque minuti e guarda lontano.",
          open: { type: "widget", widgetId: SCREENTIME_WIDGET_ID },
          inbox: false,
        });
      }
      const total = rows.reduce((sum, r) => sum + (r.local ? r.seconds : 0), 0);
      void setTrayToday(`Tempo al PC oggi: ${formatDuration(total)}`).catch(() => {});
      await pushBlock().catch((error) => console.error("Tempo allo schermo: blocco non aggiornato", error));
    },
    [settingsRef, classifyRef, pushBlock]
  );

  /** Per l'avvio, che gira prima che pushBlock sia nelle sue dipendenze. */
  const pushBlockRef = useLatestRef(pushBlock);

  /** Segmenti → DB (righe per ora e sessioni). */
  const record = useCallback(async (segments: ClassifiedSegment[]) => {
    if (segments.length === 0) return;
    await repo.addUsage(THIS_DEVICE, segmentsToDeltas(segments));
    const { current, closed } = extendSessions(sessionRef.current, countedIntervals(segments));
    sessionRef.current = current;
    setSession(current);
    await repo.saveSessions(current ? [...closed, current] : closed);
  }, []);

  /** Un salvataggio alla volta: quelli chiesti nel frattempo si accodano. */
  const flush = useCallback(() => {
    const run = async () => {
      if (!enabledRef.current) return;
      try {
        if (SCREENTIME_PHONE) {
          const read = await readPhoneUsage(Date.now());
          await record(read.segments);
          await commitPhoneRead(read);
          if (read.gap) setGaps(await readPhoneGaps());
          await reload();
        } else {
          await record((await takeSegments()).map(classifySegment));
          const rows = await reload();
          await checkNotices(rows);
        }
      } catch (error) {
        console.error("Tempo allo schermo: salvataggio non riuscito", error);
      }
    };
    queueRef.current = queueRef.current.then(run, run);
    return queueRef.current;
  }, [enabledRef, record, reload, checkNotices]);

  // Avvio: pulizia dei dati vecchi (una volta al giorno), sessione da continuare, limiti, primi dati.
  useEffect(() => {
    if (!SCREENTIME_VIEWABLE) return;
    let cancelled = false;
    void (async () => {
      try {
        const today = dayKey(Date.now());
        if ((await getMeta(PRUNE_META)) !== today) {
          await repo.pruneBefore(shiftDay(today, -KEEP_DAYS), Date.now() - KEEP_DAYS * 86_400_000);
          await setMeta(PRUNE_META, today);
        }
        const last = await repo.lastSession();
        // Sul telefono i tratti arrivano dopo, in blocco: la sessione da continuare si decide con quelli.
        if (last && (SCREENTIME_PHONE || Date.now() - last.endAt < BREAK_MS) && !sessionRef.current) {
          sessionRef.current = last;
          setSession(last);
        }
        const limits = await repo.listLimits();
        const lost = SCREENTIME_PHONE ? await readPhoneGaps() : [];
        const ext = SCREENBLOCK_AVAILABLE ? parseExtensions(await getMeta(EXTENSIONS_META), today) : null;
        const doneAt = SCREENBLOCK_AVAILABLE ? parseLockDone(await getMeta(STUDY_LOCK_DONE_META), today) : null;
        if (cancelled) return;
        if (doneAt !== null) {
          lockDoneRef.current = { day: today, at: doneAt };
          setLockDone({ day: today, at: doneAt });
        }
        lockDoneLoadedRef.current = true;
        void pushBlockRef.current().catch(() => undefined);
        setGaps(lost);
        if (ext) setExtensions(ext);
        limitsRef.current = limits;
        setLimitList(limits);
        await reload();
      } catch (error) {
        console.error("Tempo allo schermo: lettura non riuscita", error);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reload, lockDoneRef, pushBlockRef]);

  // Registratore acceso finché il conteggio è attivo; spegnendolo si salva l'ultimo pezzo. Avvio e arresto passano
  // dalla stessa coda: smontaggio e rimontaggio ravvicinati (StrictMode, soglia cambiata) non devono arrivare al Rust
  // come avvio, avvio, stop, che lascerebbe il registratore spento.
  const idleSeconds = settings.screentimeIdleMinutes * 60;
  const recorderOn = enabled && SCREENTIME_AVAILABLE;
  useEffect(() => {
    if (!recorderOn) return;
    queueRef.current = queueRef.current.then(async () => {
      try {
        await startRecorder(idleSeconds);
      } catch (error) {
        console.error("Tempo allo schermo: avvio non riuscito", error);
      }
    });
    return () => {
      queueRef.current = queueRef.current.then(async () => {
        try {
          await record((await stopRecorder()).map(classifySegment));
          await reload();
        } catch {
          // niente: al prossimo avvio si riparte
        }
      });
    };
  }, [recorderOn, idleSeconds, record, reload]);

  // Telefono: il permesso si controlla all'avvio e al ritorno sull'app (anche dalla pagina di Android). Appena c'è,
  // `enabled` diventa vero e il salvataggio periodico legge subito la cronologia.
  useEffect(() => {
    if (!SCREENTIME_PHONE) return;
    const check = () => void usageAccessGranted().then(setAccess, () => setAccess(false));
    check();
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  // Salvataggio periodico, al ritorno sulla finestra e prima di uscire da "Esci". Sul telefono anche subito.
  useEffect(() => {
    if (!enabled) return;
    if (SCREENTIME_PHONE) void flush();
    const interval = window.setInterval(() => void flush(), FLUSH_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void flush();
    };
    document.addEventListener("visibilitychange", onVisible);
    const unregister = registerBeforeQuit(flush);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
      unregister();
    };
  }, [enabled, flush]);

  // Righe arrivate dagli altri dispositivi: si rilegge oggi (e la pagina, con `revision`).
  useEffect(() => {
    if (!SCREENTIME_VIEWABLE) return;
    return onSyncApplied((applied) => {
      if (applied.kinds.has("screen_usage")) void reload().catch(() => undefined);
    });
  }, [reload]);

  // Dove non si conta niente lo fa il salvataggio ogni 30 s: si rilegge ogni tanto e al ritorno sull'app (cambio di giorno).
  useEffect(() => {
    if (!SCREENTIME_VIEWABLE || enabled) return;
    const refresh = () => void reload().catch(() => undefined);
    const interval = window.setInterval(refresh, VIEW_REFRESH_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled, reload]);

  // Windows: "Altri 15 minuti" dalla schermata di blocco. Il Rust ha già tolto il blocco; qui si ricorda (una volta al
  // giorno per limite) anche dopo un riavvio dell'app.
  useEffect(() => {
    if (!SCREENBLOCK_AVAILABLE) return;
    let unlisten: (() => void) | null = null;
    let cancelled = false;
    void onBlockExtended(({ limitId, until, day }) => {
      void (async () => {
        const today = dayKey(Date.now());
        if (day !== today) return;
        const saved = parseExtensions(await getMeta(EXTENSIONS_META), today);
        const next: BlockExtensions = { day: today, until: { ...saved.until, [limitId]: until } };
        await setMeta(EXTENSIONS_META, JSON.stringify(next));
        extensionsRef.current = next;
        setExtensions(next);
      })().catch((error) => console.error("Tempo allo schermo: proroga non salvata", error));
    }).then((fn) => {
      if (cancelled) fn();
      else unlisten = fn;
    });
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [extensionsRef]);

  // Conteggio spento: niente più blocchi.
  useEffect(() => {
    if (!SCREENBLOCK_AVAILABLE || enabled) return;
    void pushBlock().catch(() => undefined);
  }, [enabled, pushBlock]);

  // "Prima lo studio": piano di oggi (fonte Pianificatore) e app di svago conosciute, riletti al cambio di giorno, quando
  // cambia il Calendario e dopo il sync.
  const lockDay = dayKey(now);
  const lockOn = SCREENBLOCK_AVAILABLE && lockConfig.enabled;
  const lockSource = lockConfig.source;
  useEffect(() => {
    if (!lockOn) return;
    let cancelled = false;
    const load = () => {
      const t = Date.now();
      void Promise.all([lockSource === "planner" ? loadPlannedStudyToday(t) : Promise.resolve([]), repo.localAppsSince(shiftDay(dayKey(t), -KNOWN_APPS_DAYS))])
        .then(([items, apps]) => {
          if (cancelled) return;
          const p = { dayStart: dayStartOf(t), items };
          plannedRef.current = p;
          knownAppsRef.current = apps;
          setPlanned(p);
          setKnownApps(apps);
          void pushBlock().catch(() => undefined);
        })
        .catch((error) => console.error("Prima lo studio: lettura non riuscita", error));
    };
    load();
    const offCalendar = onCalendarChanged(load);
    const offSync = onSyncApplied((a) => {
      if (a.kinds.has("calendar_event") || a.kinds.has("subject")) load();
    });
    return () => {
      cancelled = true;
      offCalendar();
      offSync();
    };
  }, [lockOn, lockSource, lockDay, pushBlock, plannedRef, knownAppsRef]);

  // Regola cambiata, sessione registrata o timer avviato/fermato: il Rust lo sa subito (non al prossimo salvataggio).
  useEffect(() => {
    if (!SCREENBLOCK_AVAILABLE) return;
    void pushBlock().catch(() => undefined);
  }, [lockConfig, activity.studySubjects, activity.studyTimer, activity.studyTodayGoalSeconds, pushBlock]);

  // Col timer che corre l'obiettivo si raggiunge senza nessun evento: si avvisa il Rust proprio in quel momento.
  const timerRunning = SCREENBLOCK_AVAILABLE && activity.studyTimer?.runningSince != null;
  useEffect(() => {
    if (!timerRunning) return;
    const t = Date.now();
    const lock = computeLock(t);
    if (lock.status.kind !== "blocked" || lock.status.leftSeconds > 6 * 3600) return;
    const id = window.setTimeout(() => void pushBlock().catch(() => undefined), lock.status.leftSeconds * 1000 + 1500);
    return () => window.clearTimeout(id);
  }, [timerRunning, activity.studyTimer, activity.studySubjects, lockConfig, planned, computeLock, pushBlock]);

  const setStudyLock = useCallback(
    (patch: StudyLockPatch) => {
      if (patch.enabled !== undefined) updateSetting("screentimeStudyLockEnabled", patch.enabled);
      if (patch.source !== undefined) updateSetting("screentimeStudyLockSource", patch.source);
      if (patch.until !== undefined) updateSetting("screentimeStudyLockUntil", patch.until);
      if (patch.blockApps !== undefined) updateSetting("screentimeStudyLockBlockApps", serializeLockApps(patch.blockApps));
      if (patch.allowApps !== undefined) updateSetting("screentimeStudyLockAllowApps", serializeLockApps(patch.allowApps));
    },
    [updateSetting]
  );

  // Chiusura della pagina (ricarica, X con l'icona spenta): si prova a salvare, può non finire in tempo.
  useEffect(() => {
    if (!enabled) return;
    const onHide = () => void flush();
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, [enabled, flush]);

  const setCategory = useCallback(
    (key: string, category: AppCategory | null) => {
      const next = new Map(parseAppCategories(settingsRef.current.companionAppCategories));
      if (category) next.set(key, category);
      else next.delete(key);
      updateSetting("companionAppCategories", serializeAppCategories(next));
    },
    [settingsRef, updateSetting]
  );

  const setFocusClass = useCallback(
    (category: AppCategory, cls: FocusClass) => {
      const next = { ...parseFocusClasses(settingsRef.current.screentimeFocusClasses), [category]: cls };
      updateSetting("screentimeFocusClasses", serializeFocusClasses(next));
    },
    [settingsRef, updateSetting]
  );

  /** Telefono: accende il conteggio e apre la pagina di Android del permesso (al ritorno si ricontrolla). */
  const grantAccess = useCallback(() => {
    updateSetting("screentimeEnabled", true);
    void openUsageAccessSettings().catch((error) => console.error("Tempo allo schermo: impostazioni non aperte", error));
  }, [updateSetting]);

  const setFilter = useCallback((next: DeviceFilter) => updateSetting("screentimeDeviceFilter", next), [updateSetting]);

  const refreshLimits = useCallback(async () => {
    const limits = await repo.listLimits();
    limitsRef.current = limits;
    setLimitList(limits);
    setRevision((r) => r + 1);
    await pushBlock().catch((error) => console.error("Tempo allo schermo: blocco non aggiornato", error));
  }, [pushBlock]);

  const saveLimit = useCallback(
    async (limit: Omit<ScreenLimit, "id">) => {
      await repo.saveLimit(limit, Date.now());
      await refreshLimits();
    },
    [refreshLimits]
  );

  const deleteLimit = useCallback(
    async (id: number) => {
      await repo.deleteLimit(id);
      await refreshLimits();
    },
    [refreshLimits]
  );

  const today = useMemo(() => summarize(byDevice(todayRows, filter), classify), [todayRows, filter, classify]);
  const todayByDevice = useMemo(() => {
    const out = zeroDevices();
    for (const r of todayRows) out[r.device] += r.seconds;
    return out;
  }, [todayRows]);
  const othersUpdatedAt = useMemo(
    () => todayRows.reduce<number | null>((max, r) => (r.local ? max : Math.max(max ?? 0, r.lastAt)), null),
    [todayRows]
  );
  const limits = useMemo<LimitStatus[]>(
    () =>
      limitList.map((limit) => {
        const usedSeconds = limitUsage(todayRows, limit, manual);
        const day = dayKey(now);
        return {
          limit,
          usedSeconds,
          blocked: SCREENBLOCK_AVAILABLE && isBlocking(limit, usedSeconds, extensions, day, now),
          extendedUntil: SCREENBLOCK_AVAILABLE && limit.block ? extensionEnd(extensions, limit.id, day, now) : null,
        };
      }),
    [limitList, todayRows, manual, extensions, now]
  );

  const studyLock = useMemo(() => {
    const { goals, status } = evaluateLock(lockConfig, activity, planned, lockDone, dayKey(now), now);
    return { available: SCREENBLOCK_AVAILABLE, config: lockConfig, goals: goals ?? [], status, knownApps };
  }, [now, lockConfig, activity, planned, lockDone, knownApps]);

  const yesterdayShown = useMemo(() => byDevice(yesterdayRows, filter), [yesterdayRows, filter]);
  const yesterdayTotal = useMemo(() => yesterdayShown.reduce((sum, r) => sum + r.seconds, 0), [yesterdayShown]);
  const yesterdaySoFar = useMemo(() => Math.round(untilSameTime(yesterdayShown, now)), [yesterdayShown, now]);

  const value = useMemo<ScreenTimeContextValue>(
    () => ({
      viewable: SCREENTIME_VIEWABLE,
      canRecord,
      hasLimits: SCREENTIME_AVAILABLE,
      canBlock: SCREENBLOCK_AVAILABLE,
      switchedOff: canRecord && !settings.screentimeEnabled,
      needsAccess,
      grantAccess,
      phoneGaps: gaps,
      enabled,
      device: THIS_DEVICE,
      loading,
      now,
      todayRows,
      today,
      todayByDevice,
      filter,
      showFilter,
      setFilter,
      othersUpdatedAt,
      yesterdayTotal,
      yesterdaySoFar,
      limits,
      continuousMinutes: continuousMinutes(session, now),
      classify,
      revision,
      flush,
      setCategory,
      setFocusClass,
      saveLimit,
      deleteLimit,
      studyLock,
      setStudyLock,
    }),
    [canRecord, settings.screentimeEnabled, needsAccess, grantAccess, gaps, enabled, loading, todayRows, today, todayByDevice, filter, showFilter, setFilter, othersUpdatedAt, yesterdayTotal, yesterdaySoFar, limits, session, now, classify, revision, flush, setCategory, setFocusClass, saveLimit, deleteLimit, studyLock, setStudyLock]
  );
  return <ScreenTimeContext.Provider value={value}>{children}</ScreenTimeContext.Provider>;
}
