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
  });

  const start = useCallback(async () => {
    setError(null);
    setPartial("");
    latest.current = "";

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
        androidIntentOptions: {
          // Google's own recommendation for short command-style utterances.
          EXTRA_LANGUAGE_MODEL: "web_search",
        },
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
  }, [settle]);

  return { status, partial, error, start, stop, cancel };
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
