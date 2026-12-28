// Suoni dei temi: regole contro gli ammassi, motore (con un AudioContext finto), suono di fine fase dello Studio.
// npx rolldown scripts/theme/sounds.test.mts --file node_modules/.tmp/theme-sounds.test.mjs --platform node --module-types .css=empty
// node node_modules/.tmp/theme-sounds.test.mjs
import assert from "node:assert/strict";
import { mock } from "node:test";
import { DEFAULT_SETTINGS, isValidSetting, PER_DEVICE_SETTINGS, SETTING_DEFS } from "../../src/core/settings/schema";
import { admit, MAX_SOUNDS, minGapMs } from "../../src/core/sound/crowd";
import {
  isThemeSoundOn,
  playMoment,
  previewSound,
  setActiveSounds,
  SOUND_SETTINGS,
  startAmbient,
  type ThemeSound,
} from "../../src/core/sound/themeSounds";
import { momentOf, THEME_MOMENTS, type ThemeMoment } from "../../src/core/theme/moments";
import { THEME_EFFECTS } from "../../src/themes/effects";
import { playChime } from "../../src/widgets/study/timer/alerts";

// ---------- Regole ----------
const p = (moment: ThemeMoment) => ({ moment });
assert.equal(admit("tap", minGapMs("tap") - 1, []), false);
assert.deepEqual(admit("tap", minGapMs("tap"), []), { drop: null });
assert.equal(admit("notification", 499, []), false);
const full = [p("cycleDone"), p("taskDone"), p("error"), p("notification")];
assert.equal(full.length, MAX_SOUNDS);
assert.equal(admit("tap", Infinity, full), false, "il tocco rinuncia");
assert.deepEqual(admit("pageChange", Infinity, full), { drop: full[0] }, "gli altri tolgono il più vecchio");
assert.deepEqual(admit("error", Infinity, full), { drop: full[2] }, "prima quello uguale");

// ---------- Impostazioni ----------
const soundKeys = [...Object.values(SOUND_SETTINGS), "themeAmbient"] as const;
assert.equal(new Set(soundKeys).size, THEME_MOMENTS.length + 1);
for (const key of soundKeys) assert.equal(DEFAULT_SETTINGS[key], false, `${key} spento di default`);
for (const key of [...soundKeys, "themeSoundVolume"] as const) {
  assert.ok(PER_DEVICE_SETTINGS.has(key), `${key} per dispositivo`);
  assert.ok(SETTING_DEFS.some((d) => d.key === key && d.custom), `${key} nello schema`);
}
assert.ok(isValidSetting("themeSoundVolume", DEFAULT_SETTINGS.themeSoundVolume));
// i temi di oggi non hanno suoni: niente si sente e niente compare in Aspetto
for (const id of ["notte", "opaco", "quaderno", "fosforo", "vetro"] as const) {
  assert.equal(THEME_EFFECTS[id].sounds, undefined, id);
  assert.equal(THEME_EFFECTS[id].ambient, undefined, id);
}
assert.equal(momentOf({ type: "pomodoroDone" }), "cycleDone");
assert.equal(momentOf({ type: "pomodoroDone", late: true }), null);

// ---------- Motore ----------
let contexts = 0;
let connected = 0;
let oscillators = 0;
const made: FakeContext[] = [];
const state = () => made[0]?.state;
class FakeContext {
  state = "suspended";
  currentTime = 0;
  destination = {};
  constructor() {
    contexts++;
    made.push(this);
  }
  resume() {
    if (this.stuck) return Promise.resolve();
    this.state = "running";
    return Promise.resolve();
  }
  stuck = false;
  addEventListener() {}
  close() {
    this.state = "closed";
    return Promise.resolve();
  }
  suspend() {
    this.state = "suspended";
    return Promise.resolve();
  }
  param() {
    const f = () => undefined;
    return { value: 0, setValueAtTime: f, linearRampToValueAtTime: f, exponentialRampToValueAtTime: f, setTargetAtTime: f, cancelScheduledValues: f };
  }
  createGain() {
    let on = false;
    return {
      gain: this.param(),
      connect: (to: unknown) => {
        if (to === this.destination && !on) connected++;
        on ||= to === this.destination;
        return to;
      },
      disconnect: () => {
        if (on) connected--;
        on = false;
      },
    };
  }
  createOscillator() {
    oscillators++;
    return { type: "", frequency: this.param(), connect: (to: unknown) => to, start() {}, stop() {} };
  }
}
Object.assign(globalThis, { AudioContext: FakeContext, window: globalThis, addEventListener() {}, removeEventListener() {} });
mock.timers.enable({ apis: ["setTimeout"] });
let clock = 10_000;
performance.now = () => clock;
const pass = (ms: number) => {
  // a passi: un timer nato dentro un altro parte dall'ora giusta
  for (let done = 0; done < ms; done += 10) {
    clock += 10;
    for (const c of made) if (c.state === "running") c.currentTime += 0.01;
    mock.timers.tick(10);
  }
};

const heard: string[] = [];
const sound = (name: string, seconds = 1): ThemeSound => ({ description: name, seconds, play: () => void heard.push(name) });
const listen = () => heard.splice(0);

playMoment("tap");
pass(100);
assert.deepEqual([contexts, listen()], [0, []], "senza suoni del tema non nasce nemmeno il contesto");

setActiveSounds({ sounds: { tap: sound("tocco", 4), pageChange: sound("pagina"), cycleDone: sound("ciclo"), error: { ...sound("x"), play: () => { throw new Error("rotto apposta"); } } }, volume: 0.5 });
playMoment("tap");
assert.deepEqual(listen(), [], "il tocco aspetta");
pass(60);
assert.deepEqual(listen(), ["tocco"]);
pass(1000);
playMoment("tap");
playMoment("pageChange");
pass(100);
assert.deepEqual(listen(), ["pagina"], "stesso clic: un suono solo");
playMoment("tap");
playMoment("timerStarted");
pass(100);
assert.deepEqual(listen(), ["tocco"], "un momento senza suono non zittisce il tocco");
for (let i = 0; i < 10; i++) {
  playMoment("tap");
  pass(100);
}
assert.equal(listen().length, 10, "i tocchi continuano anche con le code lunghe");
pass(200);
assert.ok(connected <= MAX_SOUNDS, `${connected} insieme`);
pass(10_000);
assert.deepEqual([contexts, connected, state()], [1, 0, "suspended"], "in silenzio il contesto si sospende");

const consoleError = console.error;
let errors = 0;
console.error = () => void errors++;
playMoment("error");
console.error = consoleError;
assert.deepEqual([errors, connected], [1, 0], "un suono rotto si smonta e non ferma niente");

// ---------- Fine fase dello Studio: mai due suoni ----------
oscillators = 0;
playChime(50, "cycleDone");
assert.equal(oscillators, 0, "acceso il ciclo finito del tema, lo Studio tace");
playChime(50, "notification");
playChime(50, null);
assert.equal(oscillators, 4, "altrimenti il suono di sempre");
playChime(0, null);
assert.equal(oscillators, 4);
setActiveSounds(null);
assert.equal(isThemeSoundOn("cycleDone"), false);
playChime(50, "cycleDone");
assert.equal(oscillators, 6);

// ---------- Ascolta e ambiente ----------
pass(5000);
listen();
previewSound(sound("uno", 9), 0.5);
previewSound(sound("due", 9), 0.5);
pass(200);
assert.deepEqual([listen(), connected], [["uno", "due"], 1], "un ascolto sostituisce l'altro");
pass(20_000);
let running = 0;
const ambient = startAmbient({ description: "", start: () => (running++, () => void running--) }, 0.3)!;
pass(60_000);
assert.deepEqual([running, connected, state()], [1, 1, "running"]);
ambient.stop();
ambient.stop();
assert.equal(connected, 1, "sfuma");
pass(700);
assert.deepEqual([running, connected], [0, 0]);
pass(3000);
assert.equal(state(), "suspended");

// ---------- Obiettivo raggiunto insieme alla fine del pomodoro ----------
setActiveSounds({ sounds: { taskDone: sound("fatto", 5), cycleDone: sound("ciclo") }, volume: 1 });
playMoment("cycleDone");
playMoment("taskDone");
assert.deepEqual(listen(), ["ciclo"], "obiettivo subito dopo: tace");
pass(6000);
playMoment("taskDone");
pass(50);
playMoment("cycleDone");
pass(200);
assert.deepEqual([listen(), connected], [["fatto", "ciclo"], 1], "obiettivo subito prima: si interrompe");
pass(6000);
setActiveSounds({ sounds: { taskDone: sound("fatto") }, volume: 1 });
oscillators = 0;
playChime(50, "cycleDone");
playMoment("taskDone");
assert.deepEqual([listen(), oscillators], [[], 2], "vale anche col suono dello Studio");
pass(6000);
playMoment("taskDone");
assert.deepEqual(listen(), ["fatto"], "da sola si sente");

// ---------- Contesto chiuso dopo un lungo silenzio, o bloccato ----------
assert.equal(contexts, 1);
pass(40_000);
assert.equal(state(), "closed");
playChime(50, null);
assert.deepEqual([contexts, made[1].state], [2, "running"], "il suono dopo ore ha un contesto nuovo");
pass(1600);
made[1].stuck = true;
made[1].state = "suspended";
playChime(50, null);
pass(1600);
assert.equal(made[1].state, "closed", "bloccato: si butta");
playChime(50, null);
assert.deepEqual([contexts, made[2].state], [3, "running"]);
pass(3000);

// L'audio si blocca mentre l'ambiente suona: chi lo ospita lo sa una volta sola, e può farlo ripartire.
{
  let lost = 0;
  const first = startAmbient({ description: "", start: () => (running++, () => void running--) }, 0.3, () => void lost++)!;
  pass(3000);
  assert.equal(lost, 0);
  const broken = made.at(-1)!;
  broken.state = "suspended";
  broken.stuck = true;
  previewSound(sound("x"), 0.5);
  pass(1500);
  assert.equal(lost, 1);
  const before = contexts;
  first.stop();
  const again = startAmbient({ description: "", start: () => (running++, () => void running--) }, 0.3)!;
  pass(3000);
  assert.deepEqual([contexts, running, made.at(-1)!.state, broken.state], [before + 1, 1, "running", "closed"]);
  again.stop();
  pass(3000);
  assert.deepEqual([running, connected, lost], [0, 0, 1]);
  listen();
}
console.log("ok: suoni dei temi");
