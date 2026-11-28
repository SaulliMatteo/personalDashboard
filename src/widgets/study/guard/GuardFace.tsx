import { useCallback, useState } from "react";
import { useLatestRef } from "../../../core/hooks/useLatestRef";
import { FaceAnimator, type FaceFrame } from "../../../core/pixy/engine/animator";
import { PERSONALITIES } from "../../../core/pixy/engine/personalities";
import type { PoseId } from "../../../core/pixy/engine/poses";
import { poseSnapshot } from "../../../core/pixy/engine/poseSnapshot";
import { useThemePersonality } from "../../../core/pixy/themePersonality";
import PixyFace from "../../../core/pixy/PixyFace";
import { useSettings } from "../../../core/settings/useSettings";

/**
 * Una piccola faccia di Pixy in una posa fissa (barra del Guardiano, resoconto del pomodoro), con l'aspetto scelto
 * per il Companion. Ferma (niente battiti di ciglia) con le animazioni spente o con `prefers-reduced-motion`.
 */
function reducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

function GuardFace({ pose, className = "" }: { pose: PoseId; className?: string }) {
  const { settings } = useSettings();
  const [animator] = useState(() => new FaceAnimator());
  const personality = useThemePersonality(settings.companionPersonality);
  const snapshotRef = useLatestRef(poseSnapshot(pose, personality));
  const stillRef = useLatestRef(!settings.animationsEnabled || reducedMotion());
  const sample = useCallback(
    (t: number): FaceFrame => {
      const snap = snapshotRef.current;
      return animator.advance(t, snap, { blinkMs: PERSONALITIES[snap.personality].blinkMs, pointer: null, still: stillRef.current });
    },
    [animator, snapshotRef, stillRef]
  );
  return (
    <PixyFace
      sample={sample}
      color={settings.companionColor === "accent" ? "accent" : "face"}
      showMouth={settings.companionShowMouth}
      padding={2}
      className={`guard-face ${className}`}
    />
  );
}

export default GuardFace;
