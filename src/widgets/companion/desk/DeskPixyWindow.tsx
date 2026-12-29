import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { FaceAnimator, type FaceFrame } from "../../../core/pixy/engine/animator";
import { PERSONALITIES } from "../../../core/pixy/engine/personalities";
import type { BrainSnapshot } from "../../../core/pixy/engine/snapshot";
import PixyFace from "../../../core/pixy/PixyFace";
import { useLatestRef } from "../../../core/hooks/useLatestRef";
import { useReducedMotion } from "../../../core/hooks/useReducedMotion";
import { applySettingsToDocument } from "../../../core/settings/applySettings";
import { DEFAULT_SETTINGS, type AppSettings } from "../../../core/settings/schema";
import { SettingsContext, type SettingsContextValue } from "../../../core/settings/useSettings";
import { resolveMode } from "../../../core/theme/themes";
import { useSystemDark } from "../../../core/theme/useSystemDark";
import {
  EVENT_LAYOUT,
  EVENT_MOTION,
  EVENT_POINTER,
  EVENT_STATE,
  deskAction,
  deskDrag,
  deskReady,
  showsBubble,
  type DeskAction,
  type DeskLayout,
  type DeskMotion,
  type DeskPoint,
  type DeskPointer,
  type DeskPose,
  type DeskState,
} from "./deskApi";
import { DESK_STANCES } from "./stance";
import "./desk.css";

/** Entro questa distanza (px) tra pressione e rilascio è un clic, non un trascinamento. */
const CLICK_SLOP = 4;
/** Una pressione più lunga, anche senza muoversi, non è un colpetto. */
const CLICK_MAX_MS = 600;
/** Un secondo clic entro questo tempo è un doppio clic (il primo ha già dato il colpetto: niente attesa). */
const DOUBLE_CLICK_MS = 320;
/** Quanto dura il saltello del colpetto o del doppio clic (deve combaciare con desk.css). */
const HOP_MS = 450;

/**
 * La finestra "pixy" di Pixy sul desktop (pixy.html, src-tauri/src/desk_pixy/). Non legge il DB: disegna lo
 * snapshot e le impostazioni che manda la principale (`deskpixy:state`) dove dice il Rust (`deskpixy:layout`).
 */
function DeskPixyWindow() {
  const [state, setState] = useState<DeskState | null>(null);
  // quando è arrivato lo stato: il fumetto dura quanto gli resta da lì
  const [receivedAt, setReceivedAt] = useState(0);
  const [layout, setLayout] = useState<DeskLayout | null>(null);
  const [motion, setMotion] = useState<DeskMotion>({ pose: "rest", dir: -1, step: 0, durMs: 0 });
  const [pointer, setPointer] = useState<DeskPointer>(null);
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
      listen<DeskPointer>(EVENT_POINTER, (e) => setPointer(e.payload)),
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

  const act = useCallback((action: DeskAction) => void deskAction(action).catch(() => {}), []);

  if (!state || !layout) return null;
  return (
    <SettingsContext.Provider value={ctx}>
      <div className="dk-root" data-pigment={state.pigment} style={{ width: layout.width, height: layout.height }}>
        {/* le corde dietro al fumetto */}
        {layout.rope && <RopeLine from={layout.rope} to={ropeEnd(layout)} />}
        {layout.toss && <RopeLine from={layout.toss} to={ropeEnd(layout)} toss />}
        <DeskBubble state={state} layout={layout} hidden={expiredBubble === bubble?.id} now={receivedAt} />
        <DeskBody state={state} layout={layout} motion={motion} pointer={pointer} act={act} />
      </div>
    </SettingsContext.Provider>
  );
}

/** Dove la corda tocca il corpo: il centro della cima. */
function ropeEnd(layout: DeskLayout): DeskPoint {
  return { x: layout.bodyLeft + layout.bodySize / 2, y: layout.bodyTop };
}

/** Angolo (radianti, in senso CSS) di una corda che scende da `from` a `to`: 0 = dritta in giù. */
function ropeAngle(from: DeskPoint, to: DeskPoint): number {
  return -Math.atan2(to.x - from.x, to.y - from.y);
}

/**
 * Una corda (mockup docs/mockup/widget/pixy-desktop-corde.html): una linea sottile che parte dal punto d'attacco e
 * ruota verso il corpo. `toss` = la corda appena lanciata, tratteggiata.
 */
function RopeLine({ from, to, toss = false }: { from: DeskPoint; to: DeskPoint; toss?: boolean }) {
  return (
    <span
      className="dk-thread"
      data-toss={toss ? "true" : undefined}
      aria-hidden="true"
      style={{ left: from.x, top: from.y, height: Math.hypot(to.x - from.x, to.y - from.y), transform: `rotate(${ropeAngle(from, to)}rad)` }}
    />
  );
}

/** Un animatore suo per ogni faccia disegnata, dallo snapshot ricevuto (gli istanti sono Date.now(), come nella principale). */
function useSnapshotSample(snapshot: BrainSnapshot, still: boolean, pointer: DeskPointer) {
  const [animator] = useState(() => new FaceAnimator());
  const snapRef = useLatestRef(snapshot);
  const stillRef = useLatestRef(still);
  const pointerRef = useLatestRef(pointer);
  return useCallback(
    (t: number): FaceFrame => {
      const snap = snapRef.current;
      return animator.advance(t, snap, {
        blinkMs: PERSONALITIES[snap.personality].blinkMs,
        pointer: pointerRef.current,
        still: stillRef.current,
      });
    },
    [animator, snapRef, stillRef, pointerRef]
  );
}

/**
 * Margine intorno alla faccia, in punti: cuffie, cappelli e simboli che salgono (zZ, stelline, gocce) escono dai 30×20
 * punti della faccia di 3-4 punti, e lo schermo del quadratino li taglierebbe.
 */
const FACE_MARGIN = 4;

function DeskFace({ state, pose, pointer }: { state: DeskState; pose: DeskPose; pointer: DeskPointer }) {
  const reduced = useReducedMotion();
  const sample = useSnapshotSample(state.snapshot, reduced || !state.draw.animationsEnabled, pointer);
  return (
    <PixyFace
      sample={sample}
      color={state.draw.companionColor === "accent" ? "accent" : "face"}
      showMouth={state.draw.companionShowMouth}
      bubble={null}
      padding={FACE_MARGIN}
      // Fosforo e Vetro: i punti scendono sotto i 3 px, se no nel quadratino Piccolo la faccia è più larga dello schermo
      minPointSize={1}
      stance={DESK_STANCES[pose]}
      className="dk-face"
    />
  );
}

interface BodyProps {
  state: DeskState;
  layout: DeskLayout;
  motion: DeskMotion;
  pointer: DeskPointer;
  act: (action: DeskAction) => void;
}

/**
 * Il quadratino (mockup docs/mockup/widget/pixy-desktop-vivo.html): niente braccia né gambe, si muove tutto il corpo.
 * La posa la dice il Rust (`data-pose`, desk.css); ogni gradino di salita o salto fa ripartire l'animazione
 * (`data-step` alternato). Clic = colpetto, subito (saltello di spavento, la faccia la decide il cervello), doppio
 * clic = saltello contento, tieni premuto = trascina (lasciato in corsa vola). Le scelte stanno nella pagina di Pixy.
 */
function DeskBody({ state, layout, motion, pointer, act }: BodyProps) {
  const press = useRef<{ x: number; y: number; at: number; moved: boolean } | null>(null);
  const lastClick = useRef(0);
  const [hop, setHop] = useState<{ kind: "poke" | "joy"; n: number } | null>(null);
  useEffect(() => {
    if (!hop) return;
    const id = window.setTimeout(() => setHop(null), HOP_MS);
    return () => window.clearTimeout(id);
  }, [hop]);

  const endDrag = () => {
    if (state.drag) void deskDrag(false).catch(() => {});
  };
  const end = (e: React.PointerEvent) => {
    const p = press.current;
    press.current = null;
    if (!p) return;
    endDrag();
    const moved = p.moved || Math.hypot(e.screenX - p.x, e.screenY - p.y) > CLICK_SLOP;
    const t = e.timeStamp;
    if (moved || e.button !== 0 || t - p.at > CLICK_MAX_MS) return;
    // "Saltello col doppio clic" spento: ogni clic è un colpetto; "Reagisce ai colpetti" spento: il clic singolo non fa niente
    const double = state.doubleClick && lastClick.current > 0 && t - lastClick.current < DOUBLE_CLICK_MS;
    lastClick.current = double ? 0 : t;
    if (!double && !state.poke) return;
    act({ kind: double ? "doubleClick" : "poke" });
    setHop((h) => ({ kind: double ? "joy" : "poke", n: (h?.n ?? 0) + 1 }));
  };

  // appeso a testa in giù: il corpo segue la corda (il pendolo lo calcola il Rust, qui solo l'angolo)
  const tilt = layout.rope && motion.pose === "hang" ? ropeAngle(layout.rope, ropeEnd(layout)) : 0;

  return (
    <div
      className="dk-body"
      data-pose={motion.pose}
      data-rope={layout.rope ? "" : undefined}
      data-dir={motion.dir}
      data-step={motion.step % 2}
      style={
        {
          left: layout.bodyLeft,
          top: layout.bodyTop,
          width: layout.bodySize,
          height: layout.bodySize,
          "--dk-step": `${Math.max(1, motion.durMs)}ms`,
          "--dk-k": layout.bodySize / 84,
          "--dk-tilt": `${tilt.toFixed(3)}rad`,
        } as React.CSSProperties
      }
      role="button"
      aria-label={`${state.name}: clic per dargli un colpetto${state.drag ? ", tieni premuto per spostarlo" : ""}`}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        press.current = { x: e.screenX, y: e.screenY, at: e.timeStamp, moved: false };
        e.currentTarget.setPointerCapture(e.pointerId);
        if (state.drag) void deskDrag(true).catch(() => {});
      }}
      onPointerMove={(e) => {
        const p = press.current;
        if (p && Math.hypot(e.screenX - p.x, e.screenY - p.y) > CLICK_SLOP) p.moved = true;
      }}
      onPointerUp={end}
      onPointerCancel={() => {
        press.current = null;
        endDrag();
      }}
      // fuori da Windows il Rust non vede il tasto: se la pagina perde il puntatore il trascinamento finisce qui
      onLostPointerCapture={() => {
        if (!press.current) return;
        press.current = null;
        endDrag();
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* la posa muove .dk-move; due nomi di animazione alternati fanno ripartire il saltello senza rimontare la faccia */}
      <div className="dk-move">
        <div className="dk-hop" data-hop={hop?.kind} data-hop-alt={hop ? hop.n % 2 : undefined}>
          <div className="dk-shell">
            <div className="dk-screen">
              <DeskFace state={state} pose={motion.pose} pointer={pointer} />
            </div>
          </div>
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
  // sopra il corpo, o sotto quando è appeso o vicino al bordo alto dello schermo
  const place = layout.bubbleBelow ? { top: layout.bodyTop + layout.bodySize + 8 } : { bottom: layout.height - layout.bodyTop + 6 };
  return (
    <span
      key={bubble.id}
      className="dk-bubble"
      data-below={layout.bubbleBelow ? "true" : undefined}
      role="status"
      style={{
        ...place,
        left: Math.max(4, Math.min(center - 100, layout.width - 204)),
        animationDuration: `${Math.max(500, bubble.until - now)}ms`,
      }}
    >
      {bubble.text}
    </span>
  );
}

export default DeskPixyWindow;
