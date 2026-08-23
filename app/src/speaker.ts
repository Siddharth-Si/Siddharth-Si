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

export interface AppSpeaker extends Speaker {
  setVoice(voiceId: string | undefined): void;
  setRate(rate: number): void;
  listVoices(): Promise<Speech.Voice[]>;
}

export function createSpeaker(): AppSpeaker {
  // expo-speech queues utterances natively, so sentences can be handed over one at a
  // time as they complete. What it does not give us is "is the queue empty", so we count.
  let outstanding = 0;
  let voiceId: string | undefined;
  let rate = 1.0;

  const settle = () => {
    outstanding = Math.max(0, outstanding - 1);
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
      }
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
