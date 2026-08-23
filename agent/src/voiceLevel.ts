/**
 * The maths behind the face.
 *
 * Two raw signals drive the HUD, and neither is usable as it arrives:
 *
 *  - Mic level from `expo-speech-recognition`'s `volumechange` — a float from about -2 to
 *    10, where anything below 0 is inaudible. Jumpy between samples.
 *  - Word boundaries from `expo-speech`'s `onBoundary` — an instant, not a level.
 *
 * Both need shaping before a face can move to them convincingly. That shaping lives here,
 * in the core, rather than inside a component, for one blunt reason: there is no device in
 * this environment and no way to watch the face move. Pure functions can at least be
 * tested. A judder that only shows up on a phone is a judder nobody catches.
 */

/** Below this, `volumechange` is reporting silence rather than quiet speech. */
const INAUDIBLE = 0;
/** Shouting. Anything above this pins the meter. */
const LOUD = 8;

/**
 * Map a raw `volumechange` value onto 0…1.
 *
 * Deliberately not linear. Perceived loudness is roughly logarithmic, and a linear map
 * leaves the face nearly motionless during normal speech and then slamming to full at a
 * cough. The square root opens up the quiet end, which is where ordinary talking lives.
 */
export function normaliseLevel(raw: number): number {
  if (!Number.isFinite(raw)) return 0;
  const clamped = Math.min(Math.max(raw, INAUDIBLE), LOUD);
  return Math.sqrt((clamped - INAUDIBLE) / (LOUD - INAUDIBLE));
}

/**
 * An asymmetric low-pass filter.
 *
 * Rises fast and falls slow, which is how anything that reacts to audio should behave: the
 * face should catch the attack of a word immediately, but decay smoothly rather than
 * flickering off between syllables. Symmetric smoothing makes it either sluggish on the
 * way up or twitchy on the way down — there's no single constant that's good for both.
 */
export class LevelSmoother {
  #value = 0;

  constructor(
    private readonly attack = 0.5,
    private readonly release = 0.12,
  ) {}

  push(rawLevel: number): number {
    const target = normaliseLevel(rawLevel);
    const rate = target > this.#value ? this.attack : this.release;
    this.#value += (target - this.#value) * rate;
    // Park very small values at exactly zero, or the face keeps twitching in a silent room.
    if (this.#value < 0.01) this.#value = 0;
    return this.#value;
  }

  get value(): number {
    return this.#value;
  }

  reset(): void {
    this.#value = 0;
  }
}

/**
 * Turns word-boundary events into a mouth-openness value.
 *
 * `onBoundary` says "a word starts now" and nothing else — no duration, no amplitude. So
 * the mouth is driven as an envelope: snap open when a word begins, decay until the next.
 * Long words are given a wider opening than short ones, which is crude but reads
 * surprisingly well, because longer words really do take longer to say.
 *
 * `decay()` is called each animation frame; `wordStarted()` when the event fires.
 */
export class MouthEnvelope {
  #openness = 0;

  /** @param charLength length of the word about to be spoken, when known. */
  wordStarted(charLength = 4): number {
    // 3 characters → a fairly closed mouth; 10+ → wide. Beyond that it stops meaning much.
    const size = Math.min(Math.max(charLength, 2), 12);
    const target = 0.45 + (size / 12) * 0.55;
    // Never snap shut between words — take the louder of the two so consecutive short
    // words read as continuous speech rather than a stutter.
    this.#openness = Math.max(this.#openness, target);
    return this.#openness;
  }

  /**
   * @param dtMs milliseconds since the last frame. Taken as a parameter rather than
   * assumed to be 16ms so the decay is frame-rate independent — on a slower phone an
   * assumed frame time would make the mouth close at the wrong speed.
   */
  decay(dtMs: number): number {
    if (this.#openness <= 0) return 0;
    // Roughly a 180ms fall to closed, which is about the length of a spoken syllable.
    this.#openness -= dtMs / 180;
    if (this.#openness < 0.01) this.#openness = 0;
    return this.#openness;
  }

  get openness(): number {
    return this.#openness;
  }

  reset(): void {
    this.#openness = 0;
  }
}

/** What the face is doing. Drives which animations run. */
export type FaceState = "idle" | "listening" | "thinking" | "speaking";

/**
 * How long to wait before the next blink.
 *
 * Randomised on purpose. A perfectly periodic blink is one of those details that reads as
 * wrong long before anyone can say why — real blinking is irregular, and a metronome makes
 * the face look like a machine pretending.
 */
export function nextBlinkDelayMs(random: () => number = Math.random): number {
  return 3000 + random() * 4000;
}
