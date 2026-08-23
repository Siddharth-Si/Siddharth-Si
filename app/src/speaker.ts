/**
 * The mouth. Android's TextToSpeech, via expo-speech.
 *
 * Free, offline, no API key — this is what stands in for ElevenLabs. The tradeoff is
 * voice quality: the stock Android voice is more robotic. Installing Google's
 * high-quality voice data (free, from Play Store) closes most of the gap, and
 * `listVoices` feeds the picker in settings.
 */

import * as Speech from "expo-speech";

import type { Speaker } from "@vaelen/agent";

/**
 * Shape of the native word-boundary event.
 *
 * Declared here rather than imported because expo-speech does not re-export
 * `NativeBoundaryEvent` from its public entry point — it's only reachable through the
 * package's build directory, and reaching into that would break on any internal
 * reshuffle. Two fields, stable across platforms; a local declaration is the safer bet.
 */
type BoundaryEvent = { charIndex: number; charLength: number };

export interface AppSpeaker extends Speaker {
  setVoice(voiceId: string | undefined): void;
  setRate(rate: number): void;
  listVoices(): Promise<Speech.Voice[]>;
  /**
   * Fires as each word begins, so the HUD mouth can move in time with actual speech
   * rather than flapping on a loop. `charLength` is the length of the word being spoken;
   * not every TTS engine reports it, hence the optional.
   */
  onWord(listener: (charLength: number) => void): () => void;
  /** Fires when the queue empties or is stopped, so the mouth closes. */
  onSpeechEnd(listener: () => void): () => void;
}

export function createSpeaker(): AppSpeaker {
  // expo-speech queues utterances natively, so sentences can be handed over one at a
  // time as they complete. What it does not give us is "is the queue empty", so we count.
  let outstanding = 0;
  let voiceId: string | undefined;
  let rate = 1.0;

  const wordListeners = new Set<(charLength: number) => void>();
  const endListeners = new Set<() => void>();

  const emitEnd = () => {
    for (const listener of endListeners) listener();
  };

  const settle = () => {
    outstanding = Math.max(0, outstanding - 1);
    // Only when the whole queue drains — otherwise the mouth would slam shut between
    // every sentence of a multi-sentence reply.
    if (outstanding === 0) emitEnd();
  };

  return {
    async speak(text: string): Promise<void> {
      const trimmed = text.trim();
      if (!trimmed) return;

      outstanding += 1;
      Speech.speak(trimmed, {
        ...(voiceId ? { voice: voiceId } : {}),
        rate,
        // Fire-and-forget by design. Awaiting each sentence would serialise synthesis
        // against generation and give back the dead pause this whole approach exists to
        // remove — the queue is the native layer's job.
        onDone: settle,
        onError: settle,
        // stop() zeroes the counter itself; without this a barge-in would leave the
        // count permanently non-zero and isSpeaking() would lie forever after.
        onStopped: () => {
          outstanding = 0;
          emitEnd();
        },
        // Per-word, which is what lets the mouth move in time with real speech. The
        // event carries a char offset and length into the utterance, not the word
        // itself — length is enough to size the mouth opening.
        onBoundary: (event: BoundaryEvent) => {
          // Not every TTS engine populates charLength; fall back to an average-ish word
          // rather than dropping the event, so the mouth still moves.
          const charLength = Number(event?.charLength ?? 4);
          for (const listener of wordListeners) {
            listener(Number.isFinite(charLength) && charLength > 0 ? charLength : 4);
          }
        },
      });
    },

    /** Barge-in. Drops everything queued, not just the sentence being spoken. */
    async stop(): Promise<void> {
      outstanding = 0;
      try {
        await Speech.stop();
      } catch {
        // Stopping when nothing is playing throws on some Android TTS engines. Harmless.
      } finally {
        // In the `finally` so the mouth closes even if stop() threw — otherwise a
        // barge-in on a fussy TTS engine leaves the face talking silently.
        emitEnd();
      }
    },

    onWord(listener: (charLength: number) => void): () => void {
      wordListeners.add(listener);
      return () => wordListeners.delete(listener);
    },

    onSpeechEnd(listener: () => void): () => void {
      endListeners.add(listener);
      return () => endListeners.delete(listener);
    },

    isSpeaking(): boolean {
      return outstanding > 0;
    },

    setVoice(id: string | undefined): void {
      voiceId = id;
    },

    setRate(next: number): void {
      rate = next;
    },

    listVoices(): Promise<Speech.Voice[]> {
      return Speech.getAvailableVoicesAsync();
    },
  };
}
