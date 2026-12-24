import { useEffect, useRef, useState } from "react";
import SettingsField from "../../../core/settings/components/SettingsField";
import { SETTING_DEFS, type SettingDef, type SettingKey } from "../../../core/settings/schema";
import { useSettings } from "../../../core/settings/useSettings";
import {
  previewSound,
  SOUND_SETTINGS,
  startAmbient,
  type AmbientHandle,
  type ThemeAmbient,
  type ThemeSounds,
} from "../../../core/sound/themeSounds";
import { THEME_MOMENTS } from "../../../core/theme/moments";

/** Quanto dura "Ascolta" dell'ambiente, se non lo si ferma prima. */
const AMBIENT_PREVIEW_MS = 10_000;

function defOf(key: SettingKey, description?: string): SettingDef {
  const def = SETTING_DEFS.find((d) => d.key === key)!;
  return description ? { ...def, description } : def;
}

function AmbientField({ ambient, volume }: { ambient: ThemeAmbient; volume: number }) {
  const { settings } = useSettings();
  const [listening, setListening] = useState(false);
  const handle = useRef<AmbientHandle | null>(null);
  const on = settings.themeAmbient;
  // accendendolo l'ascolto finisce: si sente quello vero
  if (on && listening) setListening(false);
  const active = listening && !on;

  useEffect(() => {
    if (!active) return;
    const timer = window.setTimeout(() => setListening(false), AMBIENT_PREVIEW_MS);
    return () => {
      window.clearTimeout(timer);
      handle.current?.stop();
      handle.current = null;
    };
  }, [active, ambient]);

  useEffect(() => handle.current?.setVolume(volume), [volume]);

  const toggle = () => {
    if (active) return setListening(false);
    handle.current = startAmbient(ambient, volume);
    setListening(handle.current !== null);
  };

  return (
    <SettingsField
      def={defOf("themeAmbient", ambient.description)}
      action={
        // acceso si sente già
        <button type="button" className="sp-btn sp-btn--ghost" disabled={on} aria-label={active ? "Ferma: Ambiente" : "Ascolta: Ambiente"} onClick={toggle}>
          {active ? "Ferma" : "Ascolta"}
        </button>
      }
    />
  );
}

/** I suoni del tema scelto: ambiente, volume e un interruttore con "Ascolta" per ogni suono che dichiara. */
function ThemeSoundSettings({ sounds = {}, ambient }: { sounds?: ThemeSounds; ambient?: ThemeAmbient }) {
  const { settings } = useSettings();
  const volume = settings.themeSoundVolume / 100;

  return (
    <div className="settings-section">
      <h4 className="settings-section-title">Suoni del tema</h4>
      <div className="settings-fields">
        {ambient && <AmbientField ambient={ambient} volume={volume} />}
        <SettingsField def={defOf("themeSoundVolume")} />
        {THEME_MOMENTS.map((moment) => {
          const sound = sounds[moment];
          if (!sound) return null;
          const def = defOf(SOUND_SETTINGS[moment], sound.description);
          return (
            <SettingsField
              key={moment}
              def={def}
              action={
                <button type="button" className="sp-btn sp-btn--ghost" aria-label={`Ascolta: ${def.label}`} onClick={() => previewSound(sound, volume)}>
                  Ascolta
                </button>
              }
            />
          );
        })}
      </div>
    </div>
  );
}

export default ThemeSoundSettings;
