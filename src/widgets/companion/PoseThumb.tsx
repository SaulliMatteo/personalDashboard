import { useEffect, useRef } from "react";
import { FaceAnimator } from "../../core/pixy/engine/animator";
import { PERSONALITIES, type PersonalityId } from "../../core/pixy/engine/personalities";
import type { PoseId } from "../../core/pixy/engine/poses";
import { EMOTIONS, type EmotionId } from "../../core/pixy/engine/face";
import { poseSnapshot } from "../../core/pixy/engine/poseSnapshot";
import { faceColor } from "../../core/pixy/faceColor";
import type { CompanionStyle } from "../../core/pixy/render/styles";
import { useSettings } from "../../core/settings/useSettings";
import { useTheme } from "../../core/theme/useTheme";

interface PoseThumbProps {
  /** La posa, o l'espressione sola (emozioni casuali). */
  pose?: PoseId;
  emotion?: EmotionId;
  personality: PersonalityId;
  style: CompanionStyle;
}

/** Miniatura ferma di una posa nella galleria della pagina di Pixy: un disegno solo, rifatto quando cambia il tema. */
function PoseThumb({ pose, emotion, personality, style }: PoseThumbProps) {
  const { settings } = useSettings();
  const theme = useTheme();
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(canvas.clientWidth * dpr);
    canvas.height = Math.round(canvas.clientHeight * dpr);
    const base = poseSnapshot(pose ?? "idle", personality);
    const snapshot = emotion ? { ...base, mood: emotion, gaze: "face" as const, glyph: EMOTIONS[emotion].glyph ?? null } : base;
    // caso fisso: la stessa posa guarda sempre dalla stessa parte
    const frame = new FaceAnimator(() => 0.5).advance(0, snapshot, { blinkMs: PERSONALITIES[personality].blinkMs, pointer: null, still: true });
    style.draw(canvas, { ...frame, glyph: frame.glyph && { ...frame.glyph, alpha: 1 } }, {
      color: faceColor(canvas, settings.companionColor === "accent"),
      showMouth: settings.companionShowMouth,
      dpr,
      maxPointSize: 3,
    });
  }, [pose, emotion, personality, style, settings.companionColor, settings.companionShowMouth, theme.id, theme.mode, theme.accent]);

  return <canvas ref={ref} className="companion-pose-thumb" aria-hidden="true" />;
}

export default PoseThumb;
