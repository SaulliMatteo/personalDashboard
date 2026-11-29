import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { emitTo, listen } from "@tauri-apps/api/event";
import { getActivity, subscribeActivity } from "../../../core/activity/activityBus";
import { requestWidgetIntent } from "../../../core/nav/intents";
import { requestView } from "../../../core/nav/viewRequests";
import type { BrainSnapshot } from "../../../core/pixy/engine/snapshot";
import type { ForegroundApp } from "../../../core/system/appCategory";
import { useSettings } from "../../../core/settings/useSettings";
import { pigmentFor } from "../../../core/theme/themes";
import {
  DRAW_KEYS,
  EVENT_ACTION,
  EVENT_MOVED,
  EVENT_READY,
  EVENT_STATE,
  deskConfig,
  deskPixySupported,
  parsePosition,
  serializePosition,
  type DeskAction,
  type DeskConfig,
  type DeskPosition,
  type DeskState,
  type DrawSettings,
} from "./deskApi";

const HOUR_MS = 60 * 60 * 1000;
const WINDOW_LABEL = "pixy";

/** Pixy sul desktop visto dalla dashboard: per la card ("è uscito"), il pulsante e la pagina. */
export interface DeskPixyControls {
  /** Windows o macOS: il pulsante e le impostazioni ci sono. */
  supported: boolean;
  /** Acceso: Pixy è fuori, sul desktop. */
  out: boolean;
  sendOut: () => void;
  callBack: () => void;
}

/**
 * Nella finestra principale, dentro il CompanionProvider (sempre montato): tiene in pari la finestra "pixy" di
 * Pixy sul desktop (src-tauri/src/desk_pixy.rs) con le impostazioni, lo snapshot del cervello e il timer, ed esegue
 * le azioni della mini schermata. `foreground` serve per nascondersi in videochiamata (app "call" in primo piano).
 */
export function useDeskPixyBridge(snapshot: BrainSnapshot, foreground: ForegroundApp | null): DeskPixyControls {
  const { settings, updateSetting } = useSettings();
  const supported = deskPixySupported();
  const enabled = supported && settings.deskPixyEnabled;

  // "Nascondi per un'ora": quando scade si ricalcola
  const [now, setNow] = useState(() => Date.now());
  const hiddenUntil = settings.deskPixyHiddenUntil;
  useEffect(() => {
    if (!enabled || hiddenUntil <= Date.now()) return;
    const id = window.setTimeout(() => setNow(Date.now()), Math.min(hiddenUntil - Date.now() + 500, 2 ** 31 - 1));
    return () => window.clearTimeout(id);
  }, [enabled, hiddenUntil, now]);

  const inCall = settings.deskPixyHideInCalls && foreground?.appId === "call";
  const position = useMemo(() => parsePosition(settings.deskPixyPosition), [settings.deskPixyPosition]);
  const config: DeskConfig = useMemo(
    () => ({
      enabled,
      hidden: hiddenUntil > now || inCall,
      place: settings.deskPixyPlace,
      walk: settings.deskPixyWalk,
      drag: settings.deskPixyDrag,
      size: settings.deskPixySize,
      hideFullscreen: settings.deskPixyHideFullscreen,
      hideWithDashboard: settings.deskPixyHideWithDashboard,
      position,
    }),
    [
      enabled,
      hiddenUntil,
      now,
      inCall,
      settings.deskPixyPlace,
      settings.deskPixyWalk,
      settings.deskPixyDrag,
      settings.deskPixySize,
      settings.deskPixyHideFullscreen,
      settings.deskPixyHideWithDashboard,
      position,
    ]
  );
  // anche spento, una volta: chiude la finestra se l'impostazione si spegne (es. dall'altra pagina)
  useEffect(() => {
    if (!supported) return;
    void deskConfig(config).catch(() => {});
  }, [supported, config]);

  // stato per la finestra "pixy": solo quando cambia qualcosa (lo snapshot cambia oggetto solo se cambia l'aspetto)
  const activity = useSyncExternalStore(subscribeActivity, getActivity);
  const subject = activity.studyLastSubject;
  const running = activity.studyTimer !== null;
  const pomodoroLabel = running ? (activity.studySubjectName ?? subject?.name ?? null) : (subject?.name ?? null);
  const [readyTick, setReadyTick] = useState(0);
  // le impostazioni cambiano oggetto a ogni modifica: un oggetto nuovo solo se cambiano quelle del disegno
  const drawJson = JSON.stringify(DRAW_KEYS.map((k) => settings[k]));
  const draw = useMemo(() => {
    const values = JSON.parse(drawJson) as unknown[];
    return Object.fromEntries(DRAW_KEYS.map((k, i) => [k, values[i]])) as DrawSettings;
  }, [drawJson]);
  useEffect(() => {
    if (!enabled) return;
    const state: DeskState = {
      snapshot,
      draw,
      pigment: pigmentFor("companion", 0),
      name: settings.companionName || "Pixy",
      place: settings.deskPixyPlace,
      walk: settings.deskPixyWalk,
      drag: settings.deskPixyDrag,
      size: settings.deskPixySize,
      bubbles: settings.deskPixyBubbles,
      pomodoro: pomodoroLabel ? { label: pomodoroLabel, running } : null,
    };
    void emitTo(WINDOW_LABEL, EVENT_STATE, state).catch(() => {});
  }, [
    enabled,
    snapshot,
    draw,
    settings.companionName,
    settings.deskPixyPlace,
    settings.deskPixyWalk,
    settings.deskPixyDrag,
    settings.deskPixySize,
    settings.deskPixyBubbles,
    pomodoroLabel,
    running,
    readyTick,
  ]);

  // eventi dal Rust: pronta, spostato, azioni della mini schermata
  useEffect(() => {
    if (!supported) return;
    const offs = [
      listen(EVENT_READY, () => setReadyTick((n) => n + 1)),
      listen<DeskPosition>(EVENT_MOVED, (e) => updateSetting("deskPixyPosition", serializePosition(e.payload))),
      listen<DeskAction>(EVENT_ACTION, (e) => runAction(e.payload)),
    ];
    return () => {
      for (const off of offs) void off.then((f) => f());
    };

    function runAction(action: DeskAction): void {
      switch (action.kind) {
        case "openDashboard":
          // la finestra la mostra già il Rust (anche dal tray), sulla vista in cui era
          return;
        case "startPomodoro": {
          const a = getActivity();
          const id = a.studyLastSubject?.id ?? null;
          if (a.studyTimer === null && id !== null) requestWidgetIntent("study", { type: "openTimer", subjectId: id, start: true });
          requestView({ type: "widget", widgetId: "study" });
          return;
        }
        case "hideForHour":
          updateSetting("deskPixyHiddenUntil", Date.now() + HOUR_MS);
          return;
        case "backToWidget":
          updateSetting("deskPixyEnabled", false);
          return;
        case "openSettings":
          requestView({ type: "settings", section: "widgets" });
          return;
        case "setWalk":
          updateSetting("deskPixyWalk", action.value);
          return;
        case "setDrag":
          updateSetting("deskPixyDrag", action.value);
          return;
        case "setPlace":
          updateSetting("deskPixyPlace", action.value);
          return;
        case "setSize":
          updateSetting("deskPixySize", action.value);
          return;
        case "setBubbles":
          updateSetting("deskPixyBubbles", action.value);
          return;
      }
    }
  }, [supported, updateSetting]);

  return useMemo(
    () => ({
      supported,
      out: enabled,
      sendOut: () => {
        updateSetting("deskPixyHiddenUntil", 0);
        updateSetting("deskPixyEnabled", true);
      },
      callBack: () => updateSetting("deskPixyEnabled", false),
    }),
    [supported, enabled, updateSetting]
  );
}
