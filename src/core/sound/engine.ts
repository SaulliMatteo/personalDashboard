/**
 * Il motore dei suoni: un solo AudioContext per tutta la finestra, creato al primo suono, sospeso
 * quando tace e chiuso se il silenzio dura. I suoni
 * sono sintetizzati, mai file né rete. Chi suona riceve un palco (`SoundStage`) e ci collega i suoi nodi; volume, fine e
 * sospensione li cura il motore.
 */

export interface SoundStage {
  ctx: AudioContext;
  /** Dove collegare i nodi: è già al volume giusto. */
  out: AudioNode;
  /** Quando comincia, nel tempo di `ctx`. */
  at: number;
}

export interface Sound {
  /** Quanto dura in tutto, code comprese: dopo, il palco si smonta. */
  seconds: number;
  /** Programma i nodi a partire da `stage.at` e li ferma (`stop`) entro `seconds`. */
  play: (stage: SoundStage) => void;
}

export interface Voice {
  stage: SoundStage;
  setGain: (gain: number) => void;
  /** Sfuma in `fadeSeconds` e smonta il palco. Chiamarla due volte non fa niente. */
  close: (fadeSeconds?: number) => void;
}

/** Tocchi ravvicinati non devono sospendere e riaprire l'audio ogni volta. */
const IDLE_MS = 2000;
/** In silenzio da così tanto il contesto si chiude: il prossimo suono ne apre uno sulla scheda audio di quel momento. */
const FORGET_MS = 30_000;
/** Margine prima di smontare un suono: svegliare la scheda audio può richiedere un attimo. */
const TAIL_MS = 500;
/** Se dopo così tanto il tempo del contesto è ancora fermo, è bloccato (scheda staccata, PC sospeso, gesto mancante). */
const STUCK_MS = 1000;

interface Output {
  ctx: AudioContext;
  voices: number;
  /** Chi va avvisato se il contesto si perde mentre suona. */
  lost: Set<() => void>;
  idle: ReturnType<typeof setTimeout> | undefined;
}

let current: Output | null = null;
let waitingForGesture = false;

const ignore = () => undefined;

/** Non si usa più: chi ci suona ancora finisce, il prossimo suono ne apre uno nuovo. */
function abandon(output: Output) {
  if (current === output) current = null;
  const lost = [...output.lost];
  output.lost.clear();
  for (const tell of lost) tell();
  if (output.voices === 0 && output.ctx.state !== "closed") output.ctx.close().catch(ignore);
}

function openOutput(): Output {
  if (current && current.ctx.state !== "closed") return current;
  const output: Output = { ctx: new AudioContext(), voices: 0, lost: new Set(), idle: undefined };
  output.ctx.addEventListener("error", () => abandon(output));
  return (current = output);
}

function wake(output: Output) {
  const { ctx } = output;
  const before = ctx.currentTime;
  ctx.resume().catch(ignore);
  setTimeout(() => {
    if (output.voices > 0 && ctx.currentTime === before) abandon(output);
  }, STUCK_MS);
  if (ctx.state === "running" || waitingForGesture) return;
  // Se la WebView vuole prima un gesto dell'utente, si riprova al primo.
  waitingForGesture = true;
  const retry = () => {
    waitingForGesture = false;
    window.removeEventListener("pointerdown", retry, true);
    window.removeEventListener("keydown", retry, true);
    // intanto può esserne nato un altro (chi era bloccato è ripartito)
    for (const o of new Set([output, current])) if (o && o.voices > 0) o.ctx.resume().catch(ignore);
  };
  window.addEventListener("pointerdown", retry, true);
  window.addEventListener("keydown", retry, true);
}

function rest(output: Output) {
  if (current !== output) return abandon(output);
  output.idle = setTimeout(() => {
    output.ctx.suspend().catch(ignore);
    output.idle = setTimeout(() => abandon(output), FORGET_MS);
  }, IDLE_MS);
}

/** Apre un palco al volume `gain` (0..1). Chi lo apre lo chiude. `onLost`: l'audio si è bloccato, qui non si sente più. */
export function openVoice(gain: number, onClosed?: () => void, onLost?: () => void): Voice {
  const output = openOutput();
  const { ctx } = output;
  const out = ctx.createGain();
  out.gain.value = gain;
  out.connect(ctx.destination);
  output.voices++;
  if (onLost) output.lost.add(onLost);
  clearTimeout(output.idle);
  wake(output);

  let closing = false;
  const dispose = () => {
    out.disconnect();
    output.voices--;
    if (onLost) output.lost.delete(onLost);
    if (output.voices === 0) rest(output);
    onClosed?.();
  };
  return {
    stage: { ctx, out, at: ctx.currentTime },
    setGain: (value) => {
      if (!closing) out.gain.setTargetAtTime(value, ctx.currentTime, 0.03);
    },
    close: (fadeSeconds = 0) => {
      if (closing) return;
      closing = true;
      if (fadeSeconds <= 0) return dispose();
      const now = ctx.currentTime;
      out.gain.cancelScheduledValues(now);
      out.gain.setValueAtTime(out.gain.value, now);
      out.gain.linearRampToValueAtTime(0, now + fadeSeconds);
      setTimeout(dispose, fadeSeconds * 1000 + 50);
    },
  };
}

/** Suona una volta. Un suono che non riesce non ferma mai chi lo ha chiesto: scrive l'errore e restituisce null. */
export function playSound(sound: Sound, gain: number, onClosed?: () => void): Voice | null {
  let voice: Voice | null = null;
  try {
    voice = openVoice(gain, onClosed);
    sound.play(voice.stage);
    // A orologio, non alla fine dei nodi: se l'audio resta bloccato, il suono non deve uscire minuti dopo.
    setTimeout(voice.close, sound.seconds * 1000 + TAIL_MS);
    return voice;
  } catch (error) {
    console.error("Suono non riuscito:", error);
    voice?.close();
    return null;
  }
}
