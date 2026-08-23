/**
 * Owns every animated value the face uses, and the state machine that drives them.
 *
 * The hard rule in here: **nothing animates a layout property.** Only `transform` and
 * `opacity` are on React Native's native-driver allowlist, and anything else runs on the
 * JS thread — which is exactly the thread that's busy parsing a token stream while the
 * face is meant to be talking. A mouth animated with `height` would stutter precisely
 * when it matters most. So the mouth is a fixed-height bar scaled with `scaleY`, rings
 * grow with `scale`, and the arc spins with `rotate`.
 */

import { useEffect, useMemo, useRef } from "react";
import { Animated, Easing } from "react-native";

import { MouthEnvelope, nextBlinkDelayMs, type FaceState } from "@vaelen/agent";

export interface FaceAnimation {
  /** 0..1 — how far the mouth bars are open. */
  mouth: Animated.Value;
  /** Eyelid position: 1 open, 0 shut. */
  eyelid: Animated.Value;
  /** Slow breathing scale on the outer ring. */
  breath: Animated.Value;
  /** Continuous 0..1 ramp for the thinking arc's rotation. */
  spin: Animated.Value;
  /** Overall glow intensity, lifts when active. */
  glow: Animated.Value;
  /** One per mesh band. Twinkles the dots on offset phases. */
  shimmer: Animated.Value[];
  /** Continuous 0..1 ramp driving the background rain. */
  rain: Animated.Value;
}

const SHIMMER_BANDS = 3;

export interface FaceSignals {
  state: FaceState;
  /** Subscribe to smoothed mic level while listening. */
  onLevel(listener: (level: number) => void): () => void;
  /** Subscribe to word starts while speaking. */
  onWord(listener: (charLength: number) => void): () => void;
  /** Subscribe to the speech queue draining. */
  onSpeechEnd(listener: () => void): () => void;
}

export function useFaceAnimation(signals: FaceSignals): FaceAnimation {
  const values = useMemo<FaceAnimation>(
    () => ({
      mouth: new Animated.Value(0),
      eyelid: new Animated.Value(1),
      breath: new Animated.Value(0),
      spin: new Animated.Value(0),
      glow: new Animated.Value(0.35),
      shimmer: Array.from({ length: SHIMMER_BANDS }, () => new Animated.Value(0.65)),
      rain: new Animated.Value(0),
    }),
    [],
  );

  const { state } = signals;

  // Keep the latest subscribe functions without re-running the effects that use them —
  // otherwise every render would tear down and rebuild the animation loops.
  const subs = useRef(signals);
  subs.current = signals;

  // ---- Mic level → mouth, while listening -------------------------------------------
  useEffect(() => {
    if (state !== "listening") return;
    return subs.current.onLevel((level) => {
      // Set directly rather than animating to it. The level is already smoothed upstream,
      // and starting a new spring on every one of ten samples a second would queue
      // animations faster than they finish.
      values.mouth.setValue(level);
    });
  }, [state, values.mouth]);

  // ---- Word boundaries → mouth, while speaking --------------------------------------
  useEffect(() => {
    if (state !== "speaking") return;

    const envelope = new MouthEnvelope();
    let frame: ReturnType<typeof setInterval> | undefined;
    let last = Date.now();

    const unsubscribeWord = subs.current.onWord((charLength) => {
      values.mouth.setValue(envelope.wordStarted(charLength));
    });

    const unsubscribeEnd = subs.current.onSpeechEnd(() => {
      envelope.reset();
      Animated.timing(values.mouth, {
        toValue: 0,
        duration: 180,
        useNativeDriver: true,
      }).start();
    });

    // Decay between words. A 30ms tick rather than requestAnimationFrame: this only
    // writes to an Animated.Value, so it doesn't need to be frame-locked, and a slower
    // tick leaves the JS thread free for the token stream. The envelope is frame-rate
    // independent, so the exact interval doesn't change how the mouth looks.
    frame = setInterval(() => {
      const now = Date.now();
      const dt = now - last;
      last = now;
      const openness = envelope.decay(dt);
      if (openness >= 0) values.mouth.setValue(openness);
    }, 30);

    return () => {
      unsubscribeWord();
      unsubscribeEnd();
      if (frame) clearInterval(frame);
      values.mouth.setValue(0);
    };
  }, [state, values.mouth]);

  // ---- Mouth closes when neither listening nor speaking ------------------------------
  useEffect(() => {
    if (state === "listening" || state === "speaking") return;
    Animated.timing(values.mouth, {
      toValue: 0,
      duration: 250,
      useNativeDriver: true,
    }).start();
  }, [state, values.mouth]);

  // ---- Breathing, always ------------------------------------------------------------
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(values.breath, {
          toValue: 1,
          duration: 2600,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(values.breath, {
          toValue: 0,
          duration: 2600,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [values.breath]);

  // ---- Thinking arc ------------------------------------------------------------------
  useEffect(() => {
    if (state !== "thinking") {
      values.spin.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(values.spin, {
        toValue: 1,
        duration: 1400,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [state, values.spin]);

  // ---- Glow tracks how active it is --------------------------------------------------
  useEffect(() => {
    const target = state === "idle" ? 0.35 : state === "thinking" ? 0.6 : 1;
    Animated.timing(values.glow, {
      toValue: target,
      duration: 400,
      useNativeDriver: true,
    }).start();
  }, [state, values.glow]);

  // ---- Mesh shimmer -------------------------------------------------------------------
  useEffect(() => {
    // Bands twinkle out of phase so the mesh looks alive rather than pulsing as one slab.
    const loops = values.shimmer.map((band, index) => {
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(band, {
            toValue: 1,
            duration: 1500 + index * 260,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(band, {
            toValue: 0.42,
            duration: 1500 + index * 260,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ]),
      );
      // Stagger the starts too, or same-length bands would drift into sync eventually.
      const timer = setTimeout(() => loop.start(), index * 420);
      return { loop, timer };
    });

    return () => {
      for (const { loop, timer } of loops) {
        clearTimeout(timer);
        loop.stop();
      }
    };
  }, [values.shimmer]);

  // ---- Background rain ------------------------------------------------------------------
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(values.rain, {
        toValue: 1,
        duration: 4200,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [values.rain]);

  // ---- Blinking ----------------------------------------------------------------------
  useEffect(() => {
    // Suppressed while speaking: a face that blinks mid-sentence on a timer looks like
    // two unrelated animations running over each other rather than one creature.
    if (state === "speaking") return;

    let timer: ReturnType<typeof setTimeout>;

    const scheduleBlink = () => {
      timer = setTimeout(() => {
        Animated.sequence([
          Animated.timing(values.eyelid, {
            toValue: 0,
            duration: 70,
            useNativeDriver: true,
          }),
          Animated.timing(values.eyelid, {
            toValue: 1,
            duration: 110, // opening slower than closing is what real eyelids do
            useNativeDriver: true,
          }),
        ]).start(scheduleBlink);
      }, nextBlinkDelayMs());
    };

    scheduleBlink();
    return () => clearTimeout(timer);
  }, [state, values.eyelid]);

  return values;
}
