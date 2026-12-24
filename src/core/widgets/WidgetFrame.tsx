import { createElement, useContext } from "react";
import BorderGlow, { type BorderGlowProps } from "../../ui/BorderGlow";
import { useSettings } from "../settings/useSettings";
import { GLOW_PALETTES } from "../settings/schema";
import { useTheme } from "../theme/useTheme";
import { useThemeVariant } from "../theme/variants";
import { CARD_FRAMES } from "../../themes/frames";
import { WidgetIdContext } from "./widgetId";

/**
 * Cornice comune di tutti i widget. Sfondo, bordo e raggio vengono dai token
 * del tema; il glow si accende solo nei temi che lo prevedono (Notte) e se
 * l'utente non l'ha spento. Un tema può aggiungere un suo fregio (`themes/frames.ts`). Un widget può comunque sovrascrivere qualunque
 * prop: <WidgetFrame colors={[...]}>.
 */
function WidgetFrame({ children, ...overrides }: BorderGlowProps) {
  const { settings } = useSettings();
  const theme = useTheme();
  const glow = theme.glow && settings.glowEnabled;
  const frame = useThemeVariant(CARD_FRAMES);
  const widget = useContext(WidgetIdContext);

  const colors =
    settings.glowPalette === "accent"
      ? [theme.accent]
      : [...GLOW_PALETTES[settings.glowPalette].colors];

  return (
    <BorderGlow
      colors={colors}
      enabled={glow}
      glowColor={`${settings.glowHue} 80 80`}
      glowIntensity={settings.glowIntensity}
      glowRadius={settings.glowRadius}
      edgeSensitivity={settings.glowEdgeSensitivity}
      coneSpread={settings.glowConeSpread}
      fillOpacity={settings.glowFillOpacity}
      animated={glow && settings.animationsEnabled && settings.glowSweepOnLoad}
      ornament={frame && createElement(frame, { widget })}
      {...overrides}
    >
      {children}
    </BorderGlow>
  );
}

export default WidgetFrame;
