import { playSound, type Sound } from "../../../core/sound/engine";
import { claimPhaseEnd, isThemeSoundOn } from "../../../core/sound/themeSounds";
import type { ThemeMoment } from "../../../core/theme/moments";

/**
 * Suono degli avvisi di fine fase. Tenuto fuori dal TimerContext perché non
 * dipende dallo stato del timer. Le notifiche di sistema passano da
 * core/notify/notifier.ts (le firma Pixy).
 */

/** Due note sintetizzate (core/sound/engine.ts), `peak` = ampiezza massima. */
function chime(peak: number): Sound {
  return {
    seconds: 0.6,
    play: ({ ctx, out, at }) => {
      [880, 1108.73].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = freq;
        const start = at + i * 0.15;
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(peak, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.4);
        osc.connect(gain).connect(out);
        osc.start(start);
        osc.stop(start + 0.45);
      });
    },
  };
}

/**
 * `sameAs`: il momento che l'app segnala insieme a questo avviso. Se il tema ha un suono acceso per quel momento si sente
 * quello, mai tutti e due.
 */
export function playChime(volumePercent: number, sameAs: ThemeMoment | null) {
  // 100% = ampiezza massima 0.4 (il vecchio valore fisso 0.2 corrisponde a 50%).
  const peak = 0.4 * (volumePercent / 100);
  if (peak <= 0) return;
  claimPhaseEnd();
  if (!sameAs || !isThemeSoundOn(sameAs)) playSound(chime(peak), 1);
}
