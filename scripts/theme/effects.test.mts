// Momenti dell'app ed effetti dichiarati dai temi.
// npx rolldown scripts/theme/effects.test.mts --file node_modules/.tmp/theme-effects.test.mjs --platform node --module-types .css=empty
// node node_modules/.tmp/theme-effects.test.mjs
import assert from "node:assert/strict";
import { backgroundMotion, layerRuns } from "../../src/app/effectRules";
import { emitActivityEvent, reportActionError, type ActivityEvent } from "../../src/core/activity/activityBus";
import { DEFAULT_SETTINGS } from "../../src/core/settings/schema";
import { subscribeActivityMoments, THEME_MOMENTS, type ThemeMoment } from "../../src/core/theme/moments";
import { THEME_EFFECTS } from "../../src/themes/effects";

// Ogni evento della bacheca dà il momento giusto, o nessuno.
const heard: { moment: ThemeMoment; at: unknown }[] = [];
const off = subscribeActivityMoments((moment, at) => heard.push({ moment, at }));
const expected: [ActivityEvent, ThemeMoment | null][] = [
  [{ type: "studyStarted" }, "timerStarted"],
  [{ type: "timerResumed" }, "timerStarted"],
  [{ type: "timerPaused" }, "timerPaused"],
  [{ type: "studyStopped", seconds: 60 }, null],
  [{ type: "taskDone" }, "taskDone"],
  [{ type: "goalReached" }, "taskDone"],
  [{ type: "pomodoroDone" }, "cycleDone"],
  [{ type: "breakOver" }, null],
  [{ type: "notificationSent", kind: "calendarReminder" }, "notification"],
  // la stessa cosa non fa partire due effetti
  [{ type: "notificationSent", kind: "pomodoroDone" }, null],
  [{ type: "notificationSent", kind: "breakOver" }, "notification"],
  [{ type: "actionFailed" }, "error"],
];
for (const [event, moment] of expected) {
  heard.length = 0;
  emitActivityEvent(event);
  assert.deepEqual(heard.map((h) => h.moment), moment ? [moment] : [], JSON.stringify(event));
}
heard.length = 0;
emitActivityEvent({ type: "taskDone", at: { x: 3, y: 4 } });
assert.deepEqual(heard, [{ moment: "taskDone", at: { x: 3, y: 4 } }]);

const logged: unknown[][] = [];
const consoleError = console.error;
console.error = (...args) => void logged.push(args);
heard.length = 0;
reportActionError("Prova:", "guasto");
console.error = consoleError;
assert.deepEqual(logged, [["Prova:", "guasto"]]);
assert.deepEqual(heard.map((h) => h.moment), ["error"]);

off();
heard.length = 0;
emitActivityEvent({ type: "studyStarted" });
assert.equal(heard.length, 0);

// Le impostazioni che accendono i pezzi esistono e sono interruttori; le reazioni sono legate a momenti dell'elenco.
const all = { animations: true, reducedMotion: false, visible: true, phone: false };
assert.equal(backgroundMotion("moving", true, all), "moving");
assert.equal(backgroundMotion("moving", false, all), "still");
assert.equal(backgroundMotion("moving", true, { ...all, visible: false }), "paused");
assert.equal(backgroundMotion("moving", false, { ...all, visible: false }), "still");
assert.equal(backgroundMotion("moving", true, { ...all, animations: false }), "still");
assert.equal(backgroundMotion("moving", true, { ...all, reducedMotion: true }), "still");
const phone = { ...all, phone: true };
assert.deepEqual((["moving", "still", "none"] as const).map((p) => backgroundMotion(p, true, phone)), ["moving", "still", null]);
assert.equal(backgroundMotion("none", true, all), "moving");
assert.equal(layerRuns(false, all), true);
assert.deepEqual([layerRuns(true, phone), layerRuns(false, phone)], [true, false]);
for (const off of [{ animations: false }, { reducedMotion: true }, { visible: false }]) assert.equal(layerRuns(true, { ...all, ...off }), false);

let pieces = 0;
for (const [id, effects] of Object.entries(THEME_EFFECTS)) {
  for (const key of [effects.background?.movesWith, effects.pointer?.onlyWith]) {
    if (key === undefined) continue;
    pieces++;
    assert.equal(typeof DEFAULT_SETTINGS[key], "boolean", `${id}: ${key}`);
  }
  for (const moment of Object.keys(effects.reactions ?? {})) assert.ok((THEME_MOMENTS as readonly string[]).includes(moment), `${id}: ${moment}`);
}
assert.ok(pieces >= 2, "Vetro deve avere sfondo e puntatore");
console.log(`ok: ${expected.length} eventi, ${Object.keys(THEME_EFFECTS).length} temi`);
