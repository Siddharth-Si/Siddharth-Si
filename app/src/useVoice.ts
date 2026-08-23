/**
 * The ears. Android's SpeechRecognizer, via expo-speech-recognition.
 *
 * Free, no API key — this is what stands in for Deepgram.
 *
 * Push-to-talk, not a wake word. Holding a button means we never have to guess when you
 * started or stopped speaking, which removes an entire class of "is it listening?" bugs.
 * It also side-steps the assistant hearing itself: you can't be holding the mic and
 * listening to a reply at the same time.
 */

import { useCallback, useRef, useState } from "react";
import {
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent,
} from "expo-speech-recognition";

import { LevelSmoother } from "@vaelen/agent";

/**
 * Words the recogniser would otherwise never produce.
 *
 * "Vaelen" isn't in any language model, so the recogniser reaches for the nearest real
 * phrase — it produced "high villain" for "Hi Vaelen". Biasing costs nothing, needs no
 * permission, and is the difference between the assistant answering to its name or not.
 * Kept short: every extra string dilutes the bias.
 */
const BIASED_WORDS = ["Vaelen", "Siddharth"];

export type VoiceStatus = "idle" | "listening" | "denied" | "unavailable";

export interface UseVoice {
  status: VoiceStatus;
  /** What it thinks it's hearing, updated live while you hold the button. */
  partial: string;
  error: string | null;
  start(): Promise<void>;
  /** Stop and return the final transcript, or null if nothing was understood. */
  stop(): Promise<string | null>;
  cancel(): void;
  /**
   * Subscribe to the smoothed mic level, 0..1.
   *
   * A subscription rather than state on purpose: this updates ten times a second, and
   * putting it through `useState` would re-render the whole screen at 10Hz while you're
   * talking. The HUD feeds it straight into an `Animated.Value` instead, which never
   * touches React's render cycle.
   */
  onLevel(listener: (level: number) => void): () => void;
}

export function useVoice(): UseVoice {
  const [status, setStatus] = useState<VoiceStatus>("idle");
  const [partial, setPartial] = useState("");
  const [error, setError] = useState<string | null>(null);

  // The final transcript arrives on an event *after* stop() is called, so stop() has to
  // hand back a promise that a later event resolves.
  const pending = useRef<{
    resolve: (value: string | null) => void;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);
  const latest = useRef("");

  const smoother = useRef(new LevelSmoother());
  const levelListeners = useRef(new Set<(level: number) => void>());

  const emitLevel = useCallback((level: number) => {
    for (const listener of levelListeners.current) listener(level);
  }, []);

  const onLevel = useCallback((listener: (level: number) => void) => {
    levelListeners.current.add(listener);
    return () => {
      levelListeners.current.delete(listener);
    };
  }, []);

  useSpeechRecognitionEvent("volumechange", (event) => {
    emitLevel(smoother.current.push(event.value));
  });

  const settle = useCallback((value: string | null) => {
    const waiter = pending.current;
    if (!waiter) return;
    pending.current = null;
    clearTimeout(waiter.timer);
    waiter.resolve(value);
  }, []);

  useSpeechRecognitionEvent("result", (event) => {
    const transcript = event.results[0]?.transcript ?? "";
    if (transcript) latest.current = transcript;
    setPartial(transcript);
    if (event.isFinal) settle(transcript.trim() || null);
  });

  useSpeechRecognitionEvent("error", (event) => {
    // "no-speech" just means you held the button and said nothing. Not worth an error
    // banner — it's a normal thing to do by accident.
    if (event.error !== "no-speech" && event.error !== "aborted") {
      setError(describeError(event.error));
    }
    setStatus("idle");
    settle(latest.current.trim() || null);
  });

  useSpeechRecognitionEvent("end", () => {
    setStatus("idle");
    settle(latest.current.trim() || null);
    // Drop the meter to zero when recognition ends, or the face is left frozen at
    // whatever level the last sample happened to be.
    smoother.current.reset();
    emitLevel(0);
  });

  const start = useCallback(async () => {
    setError(null);
    setPartial("");
    latest.current = "";
    smoother.current.reset();

    const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (!permission.granted) {
      setStatus("denied");
      setError("Microphone permission is needed to talk to Vaelen.");
      return;
    }

    try {
      ExpoSpeechRecognitionModule.start({
        lang: "en-IN",
        // Live partials are what make holding the button feel responsive rather than
        // dead — you can see it hearing you.
        interimResults: true,
        continuous: false,
        // Network recognition, which is free and markedly more accurate than the
        // on-device recogniser. On-device would work offline but handles connected
        // speech poorly, so it belongs behind a setting rather than as the default.
        requiresOnDeviceRecognition: false,
        // Bias the recogniser towards words it would otherwise never guess. Without this
        // it heard "Hi Vaelen" as "high villain" — an invented name has no chance against
        // a general language model unless you tell the recogniser it exists.
        contextualStrings: BIASED_WORDS,
        androidIntentOptions: {
          // Google's own recommendation for short command-style utterances.
          EXTRA_LANGUAGE_MODEL: "web_search",
          // Lets the recogniser lean on contacts and other on-device context, which helps
          // with names it would otherwise mangle.
          EXTRA_ENABLE_BIASING_DEVICE_CONTEXT: true,
        },
        // Off by default; this is what lets the face react to your actual voice rather
        // than animate on a loop. 100ms is ten updates a second — enough to look alive,
        // and the smoother fills the gaps between samples.
        volumeChangeEventOptions: { enabled: true, intervalMillis: 100 },
      });
      setStatus("listening");
    } catch (err) {
      setStatus("unavailable");
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  const stop = useCallback(async (): Promise<string | null> => {
    if (status !== "listening") return null;

    return new Promise<string | null>((resolve) => {
      // Belt and braces: if neither `result` nor `end` ever arrives — which happens on
      // some Android recognisers — fall back to the last partial rather than leaving the
      // UI stuck on "listening" forever.
      const timer = setTimeout(() => {
        pending.current = null;
        resolve(latest.current.trim() || null);
      }, 4000);

      pending.current = { resolve, timer };
      ExpoSpeechRecognitionModule.stop();
    });
  }, [status]);

  const cancel = useCallback(() => {
    ExpoSpeechRecognitionModule.abort();
    settle(null);
    setStatus("idle");
    setPartial("");
    smoother.current.reset();
    emitLevel(0);
  }, [emitLevel, settle]);

  return { status, partial, error, start, stop, cancel, onLevel };
}

function describeError(code: string): string {
  switch (code) {
    case "not-allowed":
    case "service-not-allowed":
      return "Microphone permission was refused. Enable it in Android settings.";
    case "network":
      return "Speech recognition needs a network connection.";
    case "language-not-supported":
      return "That language isn't supported by the speech recogniser.";
    case "audio-capture":
      return "Couldn't access the microphone.";
    default:
      return `Speech recognition failed (${code}).`;
  }
}
