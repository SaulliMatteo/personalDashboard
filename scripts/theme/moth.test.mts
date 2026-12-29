// Pixy di Ipogeo (la falena): ogni posa, espressione e simbolo ha il suo disegno, e nessun tracciato è rotto.
// npx rolldown scripts/theme/moth.test.mts --file node_modules/.tmp/theme-moth.test.mjs --platform node
// node node_modules/.tmp/theme-moth.test.mjs   (dalla radice del progetto)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FaceAnimator } from "../../src/core/pixy/engine/animator";
import { EMOTION_IDS, EMOTIONS, GLYPH_IDS } from "../../src/core/pixy/engine/face";
import { COSTUME_IDS, POSES, type PoseId } from "../../src/core/pixy/engine/poses";
import { PERSONALITIES, type PersonalityId } from "../../src/core/pixy/engine/personalities";
import { poseSnapshot } from "../../src/core/pixy/engine/poseSnapshot";
import { drawMoth } from "../../src/core/pixy/render/mothRenderer";
import type { DeskPose } from "../../src/widgets/companion/desk/deskApi";
import { DESK_STANCES } from "../../src/widgets/companion/desk/stance";
import { MOTH_EXPRESSIONS, MOTH_GLYPHS, MOTH_OBJECTS, MOTH_POSE_OBJECTS, MOTH_TOKENS, type Ink, type MothBrush } from "../../src/core/pixy/render/mothParts";

for (const id of EMOTION_IDS) assert.ok(MOTH_EXPRESSIONS[id], `manca l'espressione "${id}"`);
for (const id of GLYPH_IDS) assert.ok(MOTH_GLYPHS[id]?.length, `manca il simbolo "${id}"`);

const colors = new Set<string>([...MOTH_TOKENS, "light"]);
const BAD = /NaN|undefined|Infinity/;
let painted = 0;
const check = (parts: readonly Ink[]) => {
  for (const p of parts) {
    painted++;
    assert.match(p.d, /^M/);
    assert.doesNotMatch(p.d, BAD);
    assert.ok(p.fill || p.stroke, "un tracciato senza colore non si vede");
    for (const c of [p.fill, p.stroke]) if (c) assert.ok(colors.has(c), `colore sconosciuto: ${c}`);
  }
};
const finite = (o: object) => Object.values(o).flat().forEach((n) => assert.ok(Number.isFinite(n), JSON.stringify(o)));
const brush: MothBrush = {
  ink: (parts, alpha = 1) => {
    assert.ok(Number.isFinite(alpha) && alpha >= -1e-9 && alpha <= 1.0001, `trasparenza ${alpha}`);
    check(parts);
  },
  at: (move, paint) => {
    finite(move);
    paint();
  },
  halo: (...n) => finite(n),
};

// Oggetti: fermi, in movimento e con ogni avanzamento del video.
for (const [id, object] of [...COSTUME_IDS.map((c) => [c, MOTH_OBJECTS[c]] as const), ...Object.entries(MOTH_POSE_OBJECTS)]) {
  const before = painted;
  for (const drawing of [object.head, object.body, object.under]) {
    if (!drawing) continue;
    if (typeof drawing !== "function") check(drawing);
    else for (const value of [null, 0, 0.5, 1, 1.4]) for (let t = 0; t < 60; t += 0.37) drawing(brush, t, value);
  }
  assert.ok(painted > before, `"${id}" non disegna niente`);
}

// Il fotogramma dice posa, espressione e ritocco giusti per ogni posa e personalità.
for (const pose of Object.keys(POSES) as PoseId[]) {
  for (const personality of Object.keys(PERSONALITIES) as PersonalityId[]) {
    const snapshot = poseSnapshot(pose, personality);
    const frame = new FaceAnimator(() => 0.5).advance(1000, snapshot, { blinkMs: [1000, 2000], pointer: null, still: false });
    assert.equal(frame.pose, pose);
    assert.equal(frame.emotion, snapshot.mood);
    if (frame.emotion === "sleep") assert.deepEqual(frame.tweak, {});
  }
}

// La pittura vera, su un canvas finto che rifiuta numeri e tracciati rotti: ogni posa ed espressione, a ogni misura, ferma
// e in movimento, anche mentre passa da una reazione all'altra.
let calls = 0;
/** Cosa è stato dipinto nell'ultimo disegno: tracciati riempiti ed ellissi. */
let seen: string[] = [];
const context = new Proxy({ globalAlpha: 1 } as Record<string, unknown>, {
  get: (o, key: string) =>
    key in o
      ? o[key]
      : (...args: unknown[]) => {
          calls++;
          for (const a of args) if (typeof a === "number") assert.ok(Number.isFinite(a), `${key}(${args.join(", ")})`);
          if (key === "fill" && args[0]) seen.push((args[0] as { d: string }).d);
          if (key === "ellipse") seen.push(`ellipse ${args.slice(0, 4).join(" ")}`);
          if (key === "ellipse") assert.ok((args[2] as number) >= 0 && (args[3] as number) >= 0, "raggio negativo");
          return key === "createRadialGradient" ? { addColorStop() {} } : undefined;
        },
  set: (o, key: string, value) => {
    if (typeof value === "number") assert.ok(Number.isFinite(value), key);
    if (key === "globalAlpha") assert.ok(value >= 0 && value <= 1, `globalAlpha ${value}`);
    o[key] = value;
    return true;
  },
});
const canvasOf = (width: number, height: number) => ({ width, height, isConnected: false, getContext: () => context }) as unknown as HTMLCanvasElement;
Object.assign(globalThis, {
  document: { documentElement: { dataset: {} }, createElement: () => canvasOf(1, 1) },
  getComputedStyle: () => ({ getPropertyValue: () => "red" }),
  Path2D: class {
    d: string;
    constructor(d = "M0 0") {
      this.d = d;
      assert.doesNotMatch(d, BAD);
    }
    moveTo(...n: number[]) { finite(n); this.d += ` ${n}`; }
    lineTo(...n: number[]) { finite(n); this.d += ` ${n}`; }
    quadraticCurveTo(...n: number[]) { finite(n); this.d += ` ${n}`; }
    bezierCurveTo(...n: number[]) { finite(n); this.d += ` ${n}`; }
    closePath() {}
  },
});
const SIZES = [[2, 2], [44, 34], [76, 52], [74, 91], [110, 135], [600, 400]];
const eyes = { blinkMs: [300, 600] as [number, number], pointer: { x: 1, y: -1 } };
const START = 1.79e12;
for (const [w, h] of SIZES) {
  const canvas = canvasOf(w, h);
  const animator = new FaceAnimator(() => 0.5);
  let t = 5000;
  const run = (snapshot: ReturnType<typeof poseSnapshot>, still: boolean) => {
    for (let i = 0; i < 6; i++) {
      const frame = animator.advance((t += 60), snapshot, { ...eyes, still });
      // l'orologio delle reazioni è Date.now(), quello dei fotogrammi no: lo spostamento resta di pochi punti
      assert.ok(Math.abs(frame.offsetX) < 3 && Math.abs(frame.offsetY) < 3, `${frame.emotion}: spostamento ${frame.offsetX}, ${frame.offsetY}`);
      drawMoth(canvas, frame, { color: "red", dpr: 1, tiny: w === 600 && i % 2 === 0 });
    }
  };
  for (const pose of Object.keys(POSES) as PoseId[]) for (const still of [false, true]) run(poseSnapshot(pose, "sleepy"), still);
  EMOTION_IDS.forEach((emotion, i) => {
    const startedAt = START + i * 4000;
    run({ ...poseSnapshot("study", "grumpy"), reaction: { pose: null, emotion, glyph: EMOTIONS[emotion].glyph ?? null, startedAt, until: startedAt + 3000, priority: 1 } }, false);
  });
}
assert.ok(calls > 10000);

// Le posture del desktop: si passa dall'una all'altra a ogni misura, ferme e in movimento.
for (const [w, h] of SIZES) {
  const canvas = canvasOf(w, h);
  const animator = new FaceAnimator(() => 0.5);
  let t = 5000;
  for (const still of [false, true]) {
    for (const stance of [undefined, ...Object.values(DESK_STANCES)]) {
      for (let i = 0; i < 8; i++) drawMoth(canvas, animator.advance((t += 60), poseSnapshot("idle", "cheerful"), { ...eyes, still }), { color: "red", dpr: 1, stance });
    }
  }
}

// Ogni postura si vede davvero: ali aperte in volo, strette quando è appesa, niente ombra in aria, simbolo tolto dove serve.
const paint = (pose: DeskPose, glyph = false) => {
  seen = [];
  const frame = new FaceAnimator(() => 0.5).advance(5000, poseSnapshot("idle", "cheerful"), { ...eyes, still: true });
  drawMoth(canvasOf(600, 400), { ...frame, glyph: glyph ? { id: "heart", age: 0.5, alpha: 1 } : null }, { color: "red", dpr: 1, stance: DESK_STANCES[pose] });
  return seen;
};
const OPEN = (d: string) => d.startsWith("M78 80C52 56");
const SHADOW = (d: string) => d.startsWith("ellipse 80 171");
assert.ok(!paint("rest").some(OPEN) && paint("rest").some(SHADOW));
for (const pose of ["jump", "thrown", "fall", "dragged"] as const) assert.equal(paint(pose).filter(OPEN).length, 2, `${pose}: ali aperte`);
for (const pose of ["thread", "hang", "shake"] as const) assert.notDeepEqual(paint(pose).filter((d) => !SHADOW(d)), paint("rest").filter((d) => !SHADOW(d)), `${pose}: ali strette`);
for (const pose of Object.keys(DESK_STANCES) as DeskPose[]) assert.equal(paint(pose).some(SHADOW), pose === "land", `${pose}: ombra`);
assert.notDeepEqual(paint("rest", true), paint("rest"));
for (const pose of ["shake", "jump", "thrown", "fall", "dragged"] as const) assert.deepEqual(paint(pose, true), paint(pose), `${pose}: senza simbolo`);

// I token dei colori ci sono in tutte e due le varianti.
const css = readFileSync("src/themes/ipogeo/tokens.css", "utf8");
for (const token of MOTH_TOKENS) assert.equal(css.match(new RegExp(`--pixy-${token}:`, "g"))?.length, 2, `--pixy-${token}`);

console.log(`falena: ${Object.keys(POSES).length} pose, ${EMOTION_IDS.length} espressioni, ${COSTUME_IDS.length} oggetti, ${painted} tracciati`);
