/**
 * The animation maths is the only part of the HUD that can be checked without a phone,
 * so it's the part that gets tests. Everything these assert is something that would
 * otherwise only show up as "the face looks wrong" on a device I can't see.
 */

import { describe, expect, it } from "vitest";

import {
  LevelSmoother,
  MouthEnvelope,
  nextBlinkDelayMs,
  normaliseLevel,
} from "./voiceLevel.js";

describe("normaliseLevel", () => {
  it("treats sub-zero as silence, since that's what the recogniser means by it", () => {
    expect(normaliseLevel(-2)).toBe(0);
    expect(normaliseLevel(-0.5)).toBe(0);
    expect(normaliseLevel(0)).toBe(0);
  });

  it("pins at the top rather than overshooting", () => {
    expect(normaliseLevel(8)).toBe(1);
    expect(normaliseLevel(50)).toBe(1);
  });

  it("survives rubbish input without producing NaN", () => {
    // A NaN reaching an Animated.Value doesn't throw — it silently freezes the animation,
    // which is a horrible thing to debug from a bug report reading "face stopped moving".
    expect(normaliseLevel(NaN)).toBe(0);
    expect(normaliseLevel(Infinity)).toBe(0);
  });

  it("gives normal speech room to move, instead of hugging zero", () => {
    // The reason for the non-linear curve. Ordinary talking sits low in the raw range;
    // a linear map would leave the face almost still until you shouted.
    const quiet = normaliseLevel(2);
    expect(quiet).toBeGreaterThan(0.4);
    expect(quiet).toBeLessThan(0.6);
  });

  it("increases monotonically", () => {
    let previous = -1;
    for (let raw = 0; raw <= 8; raw += 0.5) {
      const value = normaliseLevel(raw);
      expect(value).toBeGreaterThanOrEqual(previous);
      previous = value;
    }
  });
});

describe("LevelSmoother", () => {
  it("catches the start of a word quickly", () => {
    const smoother = new LevelSmoother();
    // Two samples at 100ms intervals is 200ms — the face must already be visibly moving.
    smoother.push(6);
    const after = smoother.push(6);
    expect(after).toBeGreaterThan(0.5);
  });

  it("falls more slowly than it rises", () => {
    const rising = new LevelSmoother();
    rising.push(6);
    const upAfterOne = rising.value;

    const falling = new LevelSmoother();
    for (let i = 0; i < 20; i++) falling.push(6);
    const peak = falling.value;
    falling.push(0);
    const dropped = peak - falling.value;

    // Asymmetry is the point: snap up, ease down, so the face doesn't flicker between
    // syllables.
    expect(upAfterOne).toBeGreaterThan(dropped);
  });

  it("settles to exactly zero in a silent room", () => {
    const smoother = new LevelSmoother();
    for (let i = 0; i < 10; i++) smoother.push(6);
    for (let i = 0; i < 200; i++) smoother.push(-2);
    // Not "close to zero" — exactly zero, or the face twitches forever in silence.
    expect(smoother.value).toBe(0);
  });

  it("never leaves the 0..1 range whatever it is fed", () => {
    const smoother = new LevelSmoother();
    for (const raw of [-100, 0, 3, 999, NaN, -1, 8]) {
      const value = smoother.push(raw);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
    }
  });

  it("resets", () => {
    const smoother = new LevelSmoother();
    smoother.push(8);
    smoother.reset();
    expect(smoother.value).toBe(0);
  });
});

describe("MouthEnvelope", () => {
  it("opens when a word starts", () => {
    const mouth = new MouthEnvelope();
    expect(mouth.wordStarted(5)).toBeGreaterThan(0.4);
  });

  it("opens wider for longer words", () => {
    const short = new MouthEnvelope();
    const long = new MouthEnvelope();
    expect(long.wordStarted(11)).toBeGreaterThan(short.wordStarted(3));
  });

  it("closes over roughly a syllable", () => {
    const mouth = new MouthEnvelope();
    mouth.wordStarted(4);
    // ~16ms frames for 180ms.
    for (let i = 0; i < 12; i++) mouth.decay(16);
    expect(mouth.openness).toBeLessThan(0.3);
  });

  it("does not snap shut between consecutive words", () => {
    // Otherwise fast speech reads as a stutter rather than continuous talking.
    const mouth = new MouthEnvelope();
    mouth.wordStarted(6);
    mouth.decay(40);
    const between = mouth.openness;
    mouth.wordStarted(3);
    expect(mouth.openness).toBeGreaterThanOrEqual(between);
  });

  it("is frame-rate independent", () => {
    // A slow phone must not close the mouth at a different speed than a fast one.
    const fast = new MouthEnvelope();
    const slow = new MouthEnvelope();
    fast.wordStarted(6);
    slow.wordStarted(6);

    for (let i = 0; i < 10; i++) fast.decay(8); // 80ms in 8ms frames
    for (let i = 0; i < 5; i++) slow.decay(16); // 80ms in 16ms frames

    expect(Math.abs(fast.openness - slow.openness)).toBeLessThan(0.01);
  });

  it("never goes negative", () => {
    const mouth = new MouthEnvelope();
    mouth.wordStarted(4);
    for (let i = 0; i < 100; i++) mouth.decay(16);
    expect(mouth.openness).toBe(0);
  });

  it("handles a missing charLength", () => {
    const mouth = new MouthEnvelope();
    // Not every platform reports charLength; the mouth must still open.
    expect(mouth.wordStarted()).toBeGreaterThan(0);
  });
});

describe("nextBlinkDelayMs", () => {
  it("stays in a human range", () => {
    for (let i = 0; i < 50; i++) {
      const delay = nextBlinkDelayMs();
      expect(delay).toBeGreaterThanOrEqual(3000);
      expect(delay).toBeLessThanOrEqual(7000);
    }
  });

  it("varies, because a metronome blink reads as a machine", () => {
    const seen = new Set(Array.from({ length: 20 }, () => nextBlinkDelayMs()));
    expect(seen.size).toBeGreaterThan(1);
  });
});
