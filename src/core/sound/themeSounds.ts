import type { AppSettings, SettingKey } from "../settings/schema";
import type { ThemeMoment } from "../theme/moments";
import { admit } from "./crowd";
import { openVoice, playSound, type Sound, type SoundStage, type Voice } from "./engine";

/**
 * I suoni del tema: uno per momento dell'app (core/theme/moments.ts) più l'ambiente continuo. Il tema li dichiara in
 * `src/themes/<id>/effects.ts`, `app/ThemeSounds.tsx` dice qui quali sono accesi. Un tema che non li dichiara tace.
 */

export interface ThemeSound extends Sound {
  /** Che suono è, per la "i" in Aspetto. */
  description: string;
}

export interface ThemeAmbient {
  description: string;
  /** Fa partire l'ambiente (entrando piano) e restituisce come fermarlo: nodi e timer. */
  start: (stage: SoundStage) => () => void;
}

export type ThemeSounds = Partial<Record<ThemeMoment, ThemeSound>>;

type BooleanSetting = { [K in SettingKey]: AppSettings[K] extends boolean ? K : never }[SettingKey];

/** L'interruttore di ogni suono (Impostazioni > Aspetto). */
export const SOUND_SETTINGS: Record<ThemeMoment, BooleanSetting> = {
  tap: "themeSoundTap",
  pageChange: "themeSoundPageChange",
  timerStarted: "themeSoundTimerStarted",
  timerPaused: "themeSoundTimerPaused",
  taskDone: "themeSoundTaskDone",
  cycleDone: "themeSoundCycleDone",
  notification: "themeSoundNotification",
  error: "themeSoundError",
};

/** Il tocco aspetta un attimo: se lo stesso clic fa succedere altro (cambio pagina, timer), si sente solo quello. */
const TAP_WAIT_MS = 60;
const STEAL_FADE_S = 0.05;
const AMBIENT_FADE_S = 0.6;
/** Il pomodoro che completa l'obiettivo fa due momenti insieme: si sente solo la fine della fase. */
const PHASE_END_MS = 1000;

/** I suoni accesi adesso, col volume 0..1. */
export interface ActiveSounds {
  sounds: ThemeSounds;
  volume: number;
}

const SILENCE: ActiveSounds = { sounds: {}, volume: 0 };
let active = SILENCE;
let playing: { moment: ThemeMoment; since: number; voice: Voice | null }[] = [];
let phaseEndAt = -Infinity;
const lastAt = new Map<ThemeMoment, number>();
let pendingTap: ReturnType<typeof setTimeout> | undefined;

export function setActiveSounds(next: ActiveSounds | null) {
  active = next ?? SILENCE;
}

/** Il suono del tema per questo momento è acceso? Allora il suono dello Studio gli lascia il posto. */
export function isThemeSoundOn(moment: ThemeMoment): boolean {
  return active.sounds[moment] !== undefined;
}

/** È finita una fase dello Studio, e il suo suono (del tema o di sempre) parte adesso: l'attività completata tace. */
export function claimPhaseEnd() {
  phaseEndAt = performance.now();
  for (const p of playing) if (p.moment === "taskDone" && phaseEndAt - p.since < PHASE_END_MS) p.voice?.close(STEAL_FADE_S);
}

function start(moment: ThemeMoment) {
  const sound = active.sounds[moment];
  if (!sound) return;
  const now = performance.now();
  if (moment === "taskDone" && now - phaseEndAt < PHASE_END_MS) return;
  if (moment === "cycleDone") claimPhaseEnd();
  const verdict = admit(moment, now - (lastAt.get(moment) ?? -Infinity), playing);
  if (!verdict) return;
  if (verdict.drop) {
    const dropped = verdict.drop;
    playing = playing.filter((p) => p !== dropped);
    dropped.voice?.close(STEAL_FADE_S);
  }
  lastAt.set(moment, now);
  const entry: (typeof playing)[number] = { moment, since: now, voice: null };
  playing.push(entry);
  entry.voice = playSound(sound, active.volume, () => {
    playing = playing.filter((p) => p !== entry);
  });
  // non riuscito prima ancora di aprire il palco: il posto si libera
  if (!entry.voice) playing = playing.filter((p) => p !== entry);
}

export function playMoment(moment: ThemeMoment) {
  if (!isThemeSoundOn(moment)) return;
  clearTimeout(pendingTap);
  if (moment === "tap") pendingTap = setTimeout(() => start("tap"), TAP_WAIT_MS);
  else start(moment);
}

/** "Ascolta" in Aspetto: suona anche se è spento, al posto dell'ascolto di prima e del tocco del pulsante. */
let preview: Voice | null = null;
export function previewSound(sound: ThemeSound, volume: number) {
  clearTimeout(pendingTap);
  preview?.close(STEAL_FADE_S);
  preview = playSound(sound, volume);
}

export interface AmbientHandle {
  setVolume: (volume: number) => void;
  stop: () => void;
}

/** Fa partire l'ambiente; null se non riesce. Quando si ferma sfuma, poi si smonta. `onLost`: va fatto ripartire. */
export function startAmbient(ambient: ThemeAmbient, volume: number, onLost?: () => void): AmbientHandle | null {
  let silence: (() => void) | null = null;
  let voice: Voice | null = null;
  try {
    voice = openVoice(volume, () => silence?.(), onLost);
    silence = ambient.start(voice.stage);
    const { setGain, close } = voice;
    return { setVolume: setGain, stop: () => close(AMBIENT_FADE_S) };
  } catch (error) {
    console.error("Ambiente del tema non riuscito:", error);
    voice?.close();
    return null;
  }
}
