import type { WidgetDefinition } from "../../core/widgets/types";
import { SIZE_S, SIZE_W, SIZE_M, SIZE_L, SIZE_XL } from "../../core/widgets/sizes";
import StudyWidget from "./StudyWidget";
import StudyDetail from "./StudyDetail";
import StudyProviders from "./StudyProviders";
import StudyMini from "./mini/StudyMini";
import RoomTimerControls from "./room/RoomTimerControls";
import { inviteChatAction } from "./chat";
import GuardSettings from "./guard/GuardSettings";

export const studyWidget: WidgetDefinition = {
  id: "study",
  name: "Studio",
  description: "Timer pomodoro e tempo di studio per materia, con report periodico.",
  component: StudyWidget,
  sizes: [SIZE_M, SIZE_S, SIZE_L, SIZE_XL],
  // sul telefono anche larga: solo il timer, su una riga
  phoneSizes: [SIZE_W],
  defaultPlacement: { x: 0, y: 0, w: 2, h: 2 },
  detailComponent: StudyDetail,
  settingsGroup: "study",
  // il Guardiano della concentrazione ha controlli suoi (chip, livello, app consentite)
  settingsPanel: GuardSettings,
  mini: StudyMini,
  // nella Stanza comune: avviare e fermare il timer senza uscire
  roomControls: RoomTimerControls,
  // nella chat degli amici: invito a studiare insieme
  chatActions: [inviteChatAction],
  // Il timer deve continuare a girare anche se il widget non è in dashboard (e con lui la progressione).
  provider: StudyProviders,
};
