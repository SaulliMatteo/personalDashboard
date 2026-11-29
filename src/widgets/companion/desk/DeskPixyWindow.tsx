import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { FaceAnimator, type FaceFrame } from "../../../core/pixy/engine/animator";
import { PERSONALITIES } from "../../../core/pixy/engine/personalities";
import type { BrainSnapshot } from "../../../core/pixy/engine/snapshot";
import PixyFace from "../../../core/pixy/PixyFace";
import { useLatestRef } from "../../../core/hooks/useLatestRef";
import { applySettingsToDocument } from "../../../core/settings/applySettings";
import { DEFAULT_SETTINGS, type AppSettings } from "../../../core/settings/schema";
import { SettingsContext, type SettingsContextValue } from "../../../core/settings/useSettings";
import { resolveMode } from "../../../core/theme/themes";
import { useSystemDark } from "../../../core/theme/useSystemDark";
import {
  EVENT_LAYOUT,
  EVENT_MOTION,
  EVENT_OUTSIDE,
  EVENT_STATE,
  deskAction,
  deskDrag,
  deskPanel,
  deskReady,
  showsBubble,
  type DeskAction,
  type DeskLayout,
  type DeskMotion,
  type DeskState,
} from "./deskApi";
import "./desk.css";

/** Entro questa distanza (px) tra pressione e rilascio è un clic, non un trascinamento. */
const CLICK_SLOP = 4;
/** Attesa del secondo clic prima di aprire la mini schermata (il doppio clic apre la dashboard). */
const DOUBLE_CLICK_MS = 260;

/**
 * La finestra "pixy" di Pixy sul desktop (pixy.html, src-tauri/src/desk_pixy.rs). Non legge il DB: disegna lo
 * snapshot e le impostazioni che manda la principale (`deskpixy:state`) dove dice il Rust (`deskpixy:layout`).
 */
function DeskPixyWindow() {
  const [state, setState] = useState<DeskState | null>(null);
  // quando è arrivato lo stato: il fumetto dura quanto gli resta da lì
  const [receivedAt, setReceivedAt] = useState(0);
  const [layout, setLayout] = useState<DeskLayout | null>(null);
  const [motion, setMotion] = useState<DeskMotion>({ walking: false, dir: -1 });
  const [panelOpen, setPanelOpen] = useState(false);
  // fumetto finito: lo toglie un timer, non la dissolvenza CSS (che con le animazioni spente non c'è)
  const [expiredBubble, setExpiredBubble] = useState(0);
  const bubble = state?.snapshot.bubble ?? null;
  useEffect(() => {
    if (!bubble) return;
    const id = window.setTimeout(() => setExpiredBubble(bubble.id), Math.max(0, bubble.until - Date.now()));
    return () => window.clearTimeout(id);
  }, [bubble]);

  useEffect(() => {
    const offs = [
      listen<DeskState>(EVENT_STATE, (e) => {
        setState(e.payload);
        setReceivedAt(Date.now());
      }),
      listen<DeskLayout>(EVENT_LAYOUT, (e) => setLayout(e.payload)),
      listen<DeskMotion>(EVENT_MOTION, (e) => setMotion(e.payload)),
      listen(EVENT_OUTSIDE, () => setPanelOpen(false)),
    ];
    // in ascolto: la principale e il Rust possono mandare tutto
    void Promise.all(offs).then(() => deskReady().catch(() => {}));
    return () => {
      for (const off of offs) void off.then((f) => f());
    };
  }, []);

  // le impostazioni di disegno, come nella principale: tema, variante, accent, animazioni
  const systemDark = useSystemDark();
  const settings = useMemo<AppSettings>(() => ({ ...DEFAULT_SETTINGS, ...state?.draw }), [state?.draw]);
  useLayoutEffect(() => {
    if (state) applySettingsToDocument(settings, resolveMode(settings.themeMode, systemDark));
  }, [state, settings, systemDark]);
  const ctx = useMemo<SettingsContextValue>(
    () => ({ settings, updateSetting: () => {}, resetSettings: () => {}, importSettings: () => ({ applied: 0, ignored: 0 }) }),
    [settings]
  );

  // la mini schermata si chiude quando cambia qualcosa che la sposta (il Rust la ridisegna da capo)
  const closePanel = useCallback(() => setPanelOpen(false), []);
  const act = useCallback(
    (action: DeskAction, close = false) => {
      void deskAction(action).catch(() => {});
      if (close) closePanel();
    },
    [closePanel]
  );

  if (!state || !layout) return null;
  return (
    <SettingsContext.Provider value={ctx}>
      <div className="dk-root" data-pigment={state.pigment} style={{ width: layout.width, height: layout.height }}>
        <DeskBubble state={state} layout={layout} hidden={panelOpen || expiredBubble === bubble?.id} now={receivedAt} />
        <DeskBody
          state={state}
          layout={layout}
          motion={motion}
          onClick={() => setPanelOpen((o) => !o)}
          onContextMenu={() => setPanelOpen(true)}
          onDoubleClick={() => act({ kind: "openDashboard" }, true)}
        />
        {panelOpen && <DeskPanel state={state} layout={layout} act={act} onClose={closePanel} />}
      </div>
    </SettingsContext.Provider>
  );
}

/** Un animatore suo per ogni faccia disegnata, dallo snapshot ricevuto (gli istanti sono Date.now(), come nella principale). */
function useSnapshotSample(snapshot: BrainSnapshot, still: boolean) {
  const [animator] = useState(() => new FaceAnimator());
  const snapRef = useLatestRef(snapshot);
  const stillRef = useLatestRef(still);
  return useCallback(
    (t: number): FaceFrame => {
      const snap = snapRef.current;
      return animator.advance(t, snap, { blinkMs: PERSONALITIES[snap.personality].blinkMs, pointer: null, still: stillRef.current });
    },
    [animator, snapRef, stillRef]
  );
}

function DeskFace({ state, padding }: { state: DeskState; padding?: number }) {
  const sample = useSnapshotSample(state.snapshot, !state.draw.animationsEnabled);
  return (
    <PixyFace
      sample={sample}
      color={state.draw.companionColor === "accent" ? "accent" : "face"}
      showMouth={state.draw.companionShowMouth}
      bubble={null}
      padding={padding}
      className="dk-face"
    />
  );
}

interface BodyProps {
  state: DeskState;
  layout: DeskLayout;
  motion: DeskMotion;
  onClick: () => void;
  onContextMenu: () => void;
  onDoubleClick: () => void;
}

/** Il corpo a monitor con le gambe: clic = mini schermata, doppio clic = dashboard, tieni premuto = trascina. */
function DeskBody({ state, layout, motion, onClick, onContextMenu, onDoubleClick }: BodyProps) {
  const press = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const clickTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(clickTimer.current), []);

  const end = (e: React.PointerEvent) => {
    const p = press.current;
    press.current = null;
    if (!p) return;
    if (state.drag) void deskDrag(false).catch(() => {});
    const moved = p.moved || Math.hypot(e.screenX - p.x, e.screenY - p.y) > CLICK_SLOP;
    if (moved || e.button !== 0) return;
    if (clickTimer.current) {
      window.clearTimeout(clickTimer.current);
      clickTimer.current = 0;
      onDoubleClick();
      return;
    }
    clickTimer.current = window.setTimeout(() => {
      clickTimer.current = 0;
      onClick();
    }, DOUBLE_CLICK_MS);
  };

  return (
    <div
      className="dk-body"
      data-walking={motion.walking ? "true" : undefined}
      data-dir={motion.dir}
      style={{ left: layout.bodyLeft, top: layout.bodyTop, width: layout.bodySize, height: layout.bodySize }}
      role="button"
      aria-label={`${state.name}: clic per la mini schermata, doppio clic per la dashboard`}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        press.current = { x: e.screenX, y: e.screenY, moved: false };
        e.currentTarget.setPointerCapture(e.pointerId);
        if (state.drag && !layout.panel) void deskDrag(true).catch(() => {});
      }}
      onPointerMove={(e) => {
        const p = press.current;
        if (p && Math.hypot(e.screenX - p.x, e.screenY - p.y) > CLICK_SLOP) p.moved = true;
      }}
      onPointerUp={end}
      onPointerCancel={() => {
        press.current = null;
        if (state.drag) void deskDrag(false).catch(() => {});
      }}
      // fuori da Windows il Rust non vede il tasto: se la pagina perde il puntatore il trascinamento finisce qui
      onLostPointerCapture={() => {
        if (!press.current) return;
        press.current = null;
        if (state.drag) void deskDrag(false).catch(() => {});
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        onContextMenu();
      }}
    >
      <span className="dk-leg dk-leg--l" aria-hidden="true" />
      <span className="dk-leg dk-leg--r" aria-hidden="true" />
      <div className="dk-shell">
        <div className="dk-screen">
          <DeskFace state={state} padding={1} />
        </div>
      </div>
    </div>
  );
}

/** Il fumetto sopra il corpo: solo quelli che la scelta "Fumetti sul desktop" lascia passare. */
function DeskBubble({ state, layout, hidden, now }: { state: DeskState; layout: DeskLayout; hidden: boolean; now: number }) {
  const bubble = state.snapshot.bubble;
  if (hidden || !bubble || bubble.until <= now || !showsBubble(state.bubbles, bubble.priority)) return null;
  const center = layout.bodyLeft + layout.bodySize / 2;
  return (
    <span
      key={bubble.id}
      className="dk-bubble"
      role="status"
      style={{
        bottom: layout.height - layout.bodyTop + 6,
        left: Math.max(4, Math.min(center - 100, layout.width - 204)),
        animationDuration: `${Math.max(500, bubble.until - now)}ms`,
      }}
    >
      {bubble.text}
    </span>
  );
}

const PLACES = [
  { value: "bar", label: "Sulla barra" },
  { value: "corner", label: "In un angolo" },
] as const;
const SIZES = [
  { value: "small", label: "Piccolo" },
  { value: "medium", label: "Medio" },
  { value: "large", label: "Grande" },
] as const;
const BUBBLES = [
  { value: "important", label: "Importanti" },
  { value: "all", label: "Tutti" },
  { value: "never", label: "Mai" },
] as const;

interface PanelProps {
  state: DeskState;
  layout: DeskLayout;
  act: (action: DeskAction, close?: boolean) => void;
  onClose: () => void;
}

/** La mini schermata (mockup pixy-desktop-extra.html): azioni veloci e le scelte di Pixy sul desktop. */
function DeskPanel({ state, layout, act, onClose }: PanelProps) {
  const ref = useRef<HTMLDivElement>(null);
  // grandezza al Rust, che allarga la finestra e dice dove metterla (sopra il corpo o, se non c'è posto, sotto)
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // scrollHeight: l'altezza vera anche quando il Rust l'ha accorciata (schermo basso) e scorre
    const send = () => void deskPanel(true, el.offsetWidth, el.scrollHeight).catch(() => {});
    send();
    const observer = new ResizeObserver(send);
    observer.observe(el);
    return () => {
      observer.disconnect();
      void deskPanel(false, 0, 0).catch(() => {});
    };
  }, []);

  const place = layout.panel;
  const pomodoro = state.pomodoro;
  const pomodoroLabel = !pomodoro ? "Apri lo Studio" : pomodoro.running ? `Studio · ${pomodoro.label}` : `Pomodoro · ${pomodoro.label}`;
  return (
    <div
      ref={ref}
      className="dk-panel"
      role="dialog"
      aria-label={`${state.name} sul desktop`}
      // finché il Rust non ha fatto posto la si misura fuori vista
      style={place ? { left: place.left, top: place.top, maxHeight: place.height } : { left: 0, top: 0, visibility: "hidden" }}
    >
      <div className="dk-panel-head">
        <span className="dk-panel-face">
          <DeskFace state={state} padding={1} />
        </span>
        <div className="dk-panel-who">
          <b className="dk-panel-name">{state.name}</b>
          <span className="dk-sec">{state.snapshot.status}</span>
        </div>
        <button type="button" className="dk-close" aria-label="Chiudi" onClick={onClose}>
          ✕
        </button>
      </div>
      <div className="dk-panel-actions">
        <button type="button" className="dk-btn dk-btn--primary" onClick={() => act({ kind: "openDashboard" }, true)}>
          Apri la dashboard
        </button>
        <button type="button" className="dk-btn" title={pomodoroLabel} onClick={() => act({ kind: "startPomodoro" }, true)}>
          {pomodoroLabel}
        </button>
      </div>
      <div className="dk-line" />
      <DeskSwitch
        title="Cammina da solo"
        sub={state.place === "bar" ? "va avanti e indietro sulla barra; si ferma se avvicini il mouse" : "solo quando sta sulla barra"}
        on={state.walk && state.place === "bar"}
        disabled={state.place !== "bar"}
        onChange={(value) => act({ kind: "setWalk", value })}
      />
      <DeskSwitch
        title="Posso trascinarlo"
        sub="tieni premuto e spostalo; lasciato, si appoggia alla barra o all'angolo"
        on={state.drag}
        onChange={(value) => act({ kind: "setDrag", value })}
      />
      <DeskSeg label="Dove sta" items={PLACES} value={state.place} onChange={(value) => act({ kind: "setPlace", value })} />
      <DeskSeg label="Grandezza" items={SIZES} value={state.size} onChange={(value) => act({ kind: "setSize", value })} />
      <DeskSeg label="Fumetti" items={BUBBLES} value={state.bubbles} onChange={(value) => act({ kind: "setBubbles", value })} />
      <div className="dk-line" />
      <div className="dk-panel-actions dk-panel-actions--split">
        <button type="button" className="dk-btn" onClick={() => act({ kind: "hideForHour" }, true)}>
          Nascondi per un'ora
        </button>
        <button type="button" className="dk-btn" onClick={() => act({ kind: "backToWidget" }, true)}>
          Torna nel widget
        </button>
      </div>
      <p className="dk-sec dk-panel-note">
        Il resto (quando si nasconde) è nelle{" "}
        <button type="button" className="dk-link" onClick={() => act({ kind: "openSettings" }, true)}>
          Impostazioni di Pixy
        </button>
        .
      </p>
    </div>
  );
}

function DeskSwitch({ title, sub, on, disabled, onChange }: { title: string; sub: string; on: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="dk-row">
      <div className="dk-row-text">
        <span className="dk-row-title">{title}</span>
        <span className="dk-sec">{sub}</span>
      </div>
      <button type="button" role="switch" aria-checked={on} aria-label={title} disabled={disabled} className="dk-switch" onClick={() => onChange(!on)}>
        <span className="dk-knob" />
      </button>
    </div>
  );
}

function DeskSeg<V extends string>({ label, items, value, onChange }: { label: string; items: readonly { value: V; label: string }[]; value: V; onChange: (v: V) => void }) {
  return (
    <div className="dk-field">
      <span className="dk-label">{label}</span>
      <div className="dk-seg" role="radiogroup" aria-label={label}>
        {items.map((it) => (
          <button key={it.value} type="button" role="radio" aria-checked={value === it.value} onClick={() => value !== it.value && onChange(it.value)}>
            {it.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export default DeskPixyWindow;
