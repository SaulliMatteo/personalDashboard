// Ipogeo: i conti della lanterna dello Studio.
// npx rolldown scripts/theme/lantern.test.mts --file node_modules/.tmp/theme-lantern.test.mjs --platform node
// node node_modules/.tmp/theme-lantern.test.mjs
import assert from "node:assert/strict";
import { lanternLevel, liquidLevel, litBugs, MAX_BUGS } from "../../src/widgets/study/components/dial/lanternLevel";

const phase = (progress: number) => lanternLevel({ isIdle: false, isStopwatch: false, displaySeconds: 10, progress });
const stopwatch = (displaySeconds: number) => lanternLevel({ isIdle: false, isStopwatch: true, displaySeconds, progress: 0 });

// Fase: segue l'avanzamento, senza uscire dal vetro.
assert.deepEqual([0, 0.5, 1, 1.4, -1, NaN].map(phase), [0, 0.5, 1, 1, 0, 0]);
// Cronometro: pieno in un'ora, poi resta pieno.
assert.deepEqual([0, 1800, 3600, 9000].map(stopwatch), [0, 0.5, 1, 1]);
// Timer spento: vuota, anche se resta un tempo scritto.
assert.equal(lanternLevel({ isIdle: true, isStopwatch: true, displaySeconds: 1500, progress: 0.7 }), 0);

// Il liquido sale: più livello, meno discesa; pieno = 0.
assert.equal(liquidLevel(1), 0);
assert.ok(liquidLevel(0) > liquidLevel(0.5) && liquidLevel(0.5) > liquidLevel(1));

// Lucciole: una per ciclo, al massimo quattro.
assert.deepEqual([0, 1, 3, 4, 5, 12, -1, NaN].map(litBugs), [0, 1, 3, 4, MAX_BUGS, MAX_BUGS, 0, 0]);

console.log("lanterna: ok");
