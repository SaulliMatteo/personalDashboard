import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { getActivity, subscribeActivity } from "../core/activity/activityBus";
import { useWindowVisible } from "../core/hooks/useWindowVisible";
import { useSettings } from "../core/settings/useSettings";
import {
  playMoment,
  setActiveSounds,
  SOUND_SETTINGS,
  startAmbient,
  type AmbientHandle,
  type ThemeAmbient,
  type ThemeSounds as Sounds,
} from "../core/sound/themeSounds";
import { THEME_MOMENTS } from "../core/theme/moments";
import type { ThemeEffects } from "../themes/effectTypes";
import { useMoments } from "./useMoments";

const NO_SOUNDS: Sounds = {};
/** Prima di partire: all'avvio nel tray la finestra risulta visibile finché Tauri non risponde. */
const AMBIENT_DELAY_MS = 300;
/** Audio bloccato (PC sospeso, cuffie staccate): si riprova dopo un po', non di continuo. */
const AMBIENT_RETRY_MS = 10_000;
const watchingVideo = () => getActivity().watchingVideo;

function Ambient({ ambient, volume }: { ambient: ThemeAmbient; volume: number }) {
  const handle = useRef<AmbientHandle | null>(null);
  const latestVolume = useRef(volume);

  useEffect(() => {
    let timer = 0;
    const begin = () => {
      handle.current?.stop();
      handle.current = startAmbient(ambient, latestVolume.current, () => {
        timer = window.setTimeout(begin, AMBIENT_RETRY_MS);
      });
    };
    timer = window.setTimeout(begin, AMBIENT_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
      handle.current?.stop();
      handle.current = null;
    };
  }, [ambient]);

  // Il volume cambia mentre suona, senza farlo ripartire.
  useEffect(() => {
    latestVolume.current = volume;
    handle.current?.setVolume(volume);
  }, [volume]);

  return null;
}

/**
 * L'ospite dei suoni del tema: decide lui quali sono accesi e quando l'ambiente tace (finestra nascosta o ridotta a icona,
 * video del widget YouTube in riproduzione). I suoni dei momenti invece si sentono anche a finestra nascosta, come quello
 * dello Studio. Non dipendono dalle animazioni.
 */
function ThemeSounds({ sounds = NO_SOUNDS, ambient }: Pick<ThemeEffects, "sounds" | "ambient">) {
  const { settings } = useSettings();
  const visible = useWindowVisible();
  const video = useSyncExternalStore(subscribeActivity, watchingVideo);
  const volume = settings.themeSoundVolume / 100;

  const on = THEME_MOMENTS.filter((moment) => sounds[moment] && settings[SOUND_SETTINGS[moment]]).join();
  const active = useMemo(
    () => Object.fromEntries(THEME_MOMENTS.filter((m) => on.split(",").includes(m)).map((m) => [m, sounds[m]])) as Sounds,
    [on, sounds]
  );
  useEffect(() => {
    setActiveSounds({ sounds: active, volume });
    return () => setActiveSounds(null);
  }, [active, volume]);

  useMoments(on !== "", playMoment);

  return ambient && settings.themeAmbient && visible && !video ? <Ambient ambient={ambient} volume={volume} /> : null;
}

export default ThemeSounds;
