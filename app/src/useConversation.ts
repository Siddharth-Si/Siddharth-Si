/**
 * Wires the shared brain to the phone's voice.
 *
 * The important thing this file does NOT do is implement any agent logic. A spoken turn
 * and a typed turn both call `send()`, which calls the same `converse()` used by the Node
 * CLI. Voice is a layer on the edges — transcribed text in, spoken text out — and the
 * brain in the middle is untouched. If agent behaviour ever starts appearing in here,
 * something has gone wrong.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  DEFAULT_CONFIG,
  ProviderError,
  SentenceSplitter,
  ToolRegistry,
  allowAllConfirmer,
  buildSystemPrompt,
  converse,
  createConversationProvider,
  nullAuditLog,
  type Turn,
} from "@vaelen/agent";

import type { AppSpeaker } from "./speaker";

export interface Message {
  id: string;
  role: "you" | "vaelen";
  text: string;
  /** Set on your turns when it came from speech, so a misheard word is diagnosable. */
  heardAsSpeech?: boolean;
  error?: boolean;
}

export interface UseConversation {
  messages: Message[];
  thinking: boolean;
  /** True from the first spoken sentence until the speech queue drains. */
  speaking: boolean;
  /** Requests spent this session — feeds the free-tier readout on the HUD rail. */
  requests: number;
  send(text: string, opts?: { spoken?: boolean; speak?: boolean }): Promise<void>;
  reset(): void;
}

export function useConversation(apiKey: string, speaker: AppSpeaker): UseConversation {
  const [messages, setMessages] = useState<Message[]>([]);
  const [thinking, setThinking] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [requests, setRequests] = useState(0);
  const history = useRef<Turn[]>([]);
  const counter = useRef(0);

  // The speaker knows when its queue drains; the face needs to know so it can stop
  // moving its mouth. Subscribing here keeps that single source of truth rather than
  // having the screen guess from `thinking`.
  useEffect(() => speaker.onSpeechEnd(() => setSpeaking(false)), [speaker]);

  // The chain, not a bare provider. On the free tier flash returns 503 often enough that
  // a single-model setup fails more often than it works.
  const provider = useMemo(
    () => createConversationProvider(DEFAULT_CONFIG, { gemini: apiKey }),
    [apiKey],
  );

  // Tier 2 fills this in. The loop already dispatches tools, so adding them changes
  // nothing here.
  const registry = useMemo(() => new ToolRegistry(), []);

  const nextId = useCallback(() => {
    counter.current += 1;
    return `m${counter.current}`;
  }, []);

  const send = useCallback(
    async (text: string, opts: { spoken?: boolean; speak?: boolean } = {}) => {
      const input = text.trim();
      if (!input || thinking) return;

      const shouldSpeak = opts.speak ?? opts.spoken ?? false;
      const replyId = nextId();

      setMessages((prev) => [
        ...prev,
        {
          id: nextId(),
          role: "you",
          text: input,
          ...(opts.spoken ? { heardAsSpeech: true } : {}),
        },
        { id: replyId, role: "vaelen", text: "" },
      ]);
      setThinking(true);

      const splitter = new SentenceSplitter();
      // Counted here rather than inside the provider because a turn can cost several
      // requests once tools land — each tool round-trip is another one against the
      // free tier's daily allowance.
      setRequests((n) => n + 1);

      const appendToReply = (chunk: string, isError = false) =>
        setMessages((prev) =>
          prev.map((m) =>
            m.id === replyId
              ? { ...m, text: m.text + chunk, ...(isError ? { error: true } : {}) }
              : m,
          ),
        );

      try {
        const stream = converse(input, history.current, {
          provider,
          registry,
          confirmer: allowAllConfirmer, // Tier 6 replaces this with the real modal.
          audit: nullAuditLog,
          policy: DEFAULT_CONFIG.confirmation,
          system: () =>
            buildSystemPrompt({
              name: DEFAULT_CONFIG.name,
              now: new Date(),
              confirmsBeforeActing: DEFAULT_CONFIG.confirmation.confirmWrites,
            }),
          maxToolIterations: DEFAULT_CONFIG.maxToolIterations,
        });

        let next = await stream.next();
        while (!next.done) {
          const event = next.value;

          if (event.type === "text") {
            appendToReply(event.text);
            // Hand each finished sentence to the speaker the moment it completes, so
            // playback of sentence one overlaps generation of sentence three. This is
            // what buys back the latency that free, non-streaming TTS would otherwise
            // cost — and latency is the whole experience of a voice assistant.
            if (shouldSpeak) {
              for (const sentence of splitter.push(event.text)) {
                setSpeaking(true);
                void speaker.speak(sentence);
              }
            }
          } else if (event.type === "error") {
            appendToReply(event.message, true);
            if (shouldSpeak) void speaker.speak(event.message);
          }

          next = await stream.next();
        }

        history.current = next.value;

        // Whatever is left in the buffer — very often the actual answer, since a final
        // sentence usually has no trailing space to mark it complete.
        if (shouldSpeak) {
          const tail = splitter.flush();
          if (tail) void speaker.speak(tail);
        }
      } catch (err) {
        const message =
          err instanceof ProviderError
            ? err.userMessage()
            : "Something went wrong on my side.";
        appendToReply(message, true);
        if (shouldSpeak) void speaker.speak(message);
      } finally {
        setThinking(false);
      }
    },
    [nextId, provider, registry, speaker, thinking],
  );

  const reset = useCallback(() => {
    history.current = [];
    setMessages([]);
    setSpeaking(false);
    void speaker.stop();
  }, [speaker]);

  return { messages, thinking, speaking, requests, send, reset };
}
