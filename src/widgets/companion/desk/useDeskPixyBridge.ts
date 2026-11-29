import { useEffect, useMemo, useState } from "react";
import { emitTo, listen } from "@tauri-apps/api/event";
import { emitActivityEvent } from "../../../core/activity/activityBus";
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
  EVENT_TUMBLE,
  MOVE_KEYS,
  deskConfig,
  deskPixySupported,
  parsePosition,
  serializePosition,
  type DeskAction,
  type DeskConfig,
  type DeskMoves,
  type DeskPosition,
  type DeskState,
  type DeskTumble,
  type DrawSettings,
} from "./deskApi";

const HOUR_MS = 60 * 60 * 1000;
const HIDDEN_CHECK_MS = 30_000;
const WINDOW_LABEL = "pixy";

/** Pixy sul desktop visto dalla dashboard: per la card ("è uscito"), il pulsante e la pagina. */
export interface DeskPixyControls {
  /** Windows o macOS: il pulsante e le impostazioni ci sono. */
  supported: boolean;
  /** Acceso: Pixy è fuori, sul desktop. */
  out: boolean;
  /** Fuori ma nascosto per un'ora: fino a quando (ms), altrimenti 0. */
  hiddenUntil: number;
  sendOut: () => void;
  callBack: () => void;
  hideForHour: () => void;
  /** Torna subito visibile (annulla "Nascondi per un'ora"). */
  unhide: () => void;
}

/**
 * Nella finestra principale, dentro il CompanionProvider (sempre montato): tiene in pari la finestra "pixy" di
 * Pixy sul desktop (src-tauri/src/desk_pixy/) con le impostazioni e lo snapshot del cervello, e passa al cervello
 * colpetti e doppi clic sul corpo. `foreground` serve per nascondersi in videochiamata (app "call" in primo piano).
 */
export function useDeskPixyBridge(snapshot: BrainSnapshot, foreground: ForegroundApp | null): DeskPixyControls {
  const { settings, updateSetting } = useSettings();
  const supported = deskPixySupported();
  const enabled = supported && settings.deskPixyEnabled;

  // "Nascondi per un'ora": quando scade si ricalcola. Al massimo ogni 30 s, non un timer solo fino alla scadenza:
  // dopo una sospensione del PC i timer del WebView possono scattare con ore di ritardo.
  const [now, setNow] = useState(() => Date.now());
  const hiddenUntil = settings.deskPixyHiddenUntil;
  useEffect(() => {
    if (!enabled || hiddenUntil <= Date.now()) return;
    const id = window.setTimeout(() => setNow(Date.now()), Math.min(hiddenUntil - Date.now() + 500, HIDDEN_CHECK_MS));
    return () => window.clearTimeout(id);
  }, [enabled, hiddenUntil, now]);

  const inCall = settings.deskPixyHideInCalls && foreground?.appId === "call";
  const position = useMemo(() => parsePosition(settings.deskPixyPosition), [settings.deskPixyPosition]);
  // un oggetto nuovo solo quando cambia un interruttore delle azioni
  const movesJson = JSON.stringify(Object.values(MOVE_KEYS).map((k) => settings[k]));
  const moves = useMemo(() => {
    const values = JSON.parse(movesJson) as boolean[];
    return Object.fromEntries(Object.keys(MOVE_KEYS).map((k, i) => [k, values[i]])) as unknown as DeskMoves;
  }, [movesJson]);
  const config: DeskConfig = useMemo(
    () => ({
      enabled,
      hidden: hiddenUntil > now || inCall,
      place: settings.deskPixyPlace,
      walk: settings.deskPixyWalk,
      drag: settings.deskPixyDrag,
      moves,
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
      moves,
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
      poke: settings.deskPixyPoke,
      doubleClick: settings.deskPixyDoubleClick,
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
    settings.deskPixyPoke,
    settings.deskPixyDoubleClick,
    readyTick,
  ]);

  // eventi dal Rust: pronta, spostato, colpetti e doppi clic, lanci e cadute (li fa reagire il cervello)
  useEffect(() => {
    if (!supported) return;
    const offs = [
      listen(EVENT_READY, () => setReadyTick((n) => n + 1)),
      listen<DeskPosition>(EVENT_MOVED, (e) => updateSetting("deskPixyPosition", serializePosition(e.payload))),
      listen<DeskAction>(EVENT_ACTION, (e) => {
        if (e.payload.kind === "poke") emitActivityEvent({ type: "deskPoke" });
        else if (e.payload.kind === "doubleClick") emitActivityEvent({ type: "deskHop" });
      }),
      listen<DeskTumble>(EVENT_TUMBLE, (e) => {
        if (e.payload === "thrown" || e.payload === "fell" || e.payload === "dizzy" || e.payload === "shaken") {
          emitActivityEvent({ type: "deskTumble", kind: e.payload });
        }
      }),
    ];
    return () => {
      for (const off of offs) void off.then((f) => f());
    };
  }, [supported, updateSetting]);

  return useMemo(
    () => ({
      supported,
      out: enabled,
      hiddenUntil: hiddenUntil > now ? hiddenUntil : 0,
      sendOut: () => {
        updateSetting("deskPixyHiddenUntil", 0);
        updateSetting("deskPixyEnabled", true);
      },
      callBack: () => updateSetting("deskPixyEnabled", false),
      hideForHour: () => updateSetting("deskPixyHiddenUntil", Date.now() + HOUR_MS),
      unhide: () => updateSetting("deskPixyHiddenUntil", 0),
    }),
    [supported, enabled, hiddenUntil, now, updateSetting]
  );
}
