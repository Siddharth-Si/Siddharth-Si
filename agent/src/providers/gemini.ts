/**
 * Gemini implementation of the provider seam. This is the default brain.
 *
 * Chosen because the free tier needs no credit card. The privacy cost of that choice is
 * documented in AGENT.md and is not re-litigated here — but note that everything in
 * `req.system` and `req.history` goes to Google on every call, and on the free tier that
 * includes stored memory, calendar entries and contact names.
 */

import { GoogleGenAI, ApiError } from "@google/genai";
import type { Content, FunctionDeclaration, Part as GeminiPart } from "@google/genai";

import { ProviderError, kindFromStatus } from "../errors.js";
import type {
  GenerateRequest,
  Provider,
  StopReason,
  StreamEvent,
  ToolSpec,
  Turn,
} from "../types.js";

export interface GeminiOptions {
  apiKey: string;
  model: string;
  maxOutputTokens: number;
}

/**
 * Make streaming work on React Native, where Hermes' global `fetch` has no streaming
 * `ReadableStream` and so `response.body.getReader()` fails.
 *
 * Unlike the Anthropic SDK, `@google/genai` (checked against 2.18.0) exposes **no**
 * injection point for a custom fetch — not on the constructor, not on `httpOptions`. The
 * only lever is the global. So on device, call this once at app startup with Expo's fetch,
 * *before* constructing any provider:
 *
 * ```ts
 * import { fetch as expoFetch } from "expo/fetch";
 * installFetchPolyfill(expoFetch as unknown as typeof fetch);
 * ```
 *
 * Node needs none of this — its global fetch streams correctly, which is why the CLI never
 * calls it. If a future SDK version adds a proper option, this should go.
 */
export function installFetchPolyfill(fetchImpl: typeof fetch): void {
  globalThis.fetch = fetchImpl;
}

export class GeminiProvider implements Provider {
  readonly name: string;
  readonly #client: GoogleGenAI;
  readonly #model: string;
  readonly #maxOutputTokens: number;

  constructor(opts: GeminiOptions) {
    if (!opts.apiKey) {
      throw new ProviderError("auth", "No Gemini API key configured.", { provider: "gemini" });
    }
    this.name = `gemini:${opts.model}`;
    this.#model = opts.model;
    this.#maxOutputTokens = opts.maxOutputTokens;
    this.#client = new GoogleGenAI({ apiKey: opts.apiKey });
  }

  async *generate(req: GenerateRequest, signal?: AbortSignal): AsyncIterable<StreamEvent> {
    let stream: AsyncGenerator<import("@google/genai").GenerateContentResponse>;
    try {
      stream = await this.#client.models.generateContentStream({
        model: this.#model,
        contents: toGeminiContents(req.history),
        config: {
          systemInstruction: req.system,
          maxOutputTokens: this.#maxOutputTokens,
          ...(req.tools.length > 0
            ? { tools: [{ functionDeclarations: req.tools.map(toFunctionDeclaration) }] }
            : {}),
          ...(signal ? { abortSignal: signal } : {}),
        },
      });
    } catch (err) {
      throw translateGeminiError(err);
    }

    // Gemini normally emits a function call whole, in a single chunk, but the id is
    // optional in the wire format. Track what we've emitted so a call repeated across
    // chunks doesn't get dispatched twice — running a tool twice is a real-world bug
    // (two calendar entries, two messages), not a cosmetic one.
    const emitted = new Set<string>();
    let sawToolCall = false;
    let finishReason: string | undefined;
    let index = 0;

    try {
      for await (const chunk of stream) {
        const text = chunk.text;
        if (text) yield { type: "text", text };

        for (const call of chunk.functionCalls ?? []) {
          if (!call.name) continue;
          const id = call.id ?? `${call.name}-${index++}`;
          if (emitted.has(id)) continue;
          emitted.add(id);
          sawToolCall = true;
          yield { type: "tool_call", id, name: call.name, input: call.args ?? {} };
        }

        const candidateFinish = chunk.candidates?.[0]?.finishReason;
        if (candidateFinish) finishReason = candidateFinish;
      }
    } catch (err) {
      throw translateGeminiError(err);
    }

    yield { type: "done", stopReason: toStopReason(finishReason, sawToolCall) };
  }
}

function toStopReason(finishReason: string | undefined, sawToolCall: boolean): StopReason {
  // A tool call always means "I need results before I can answer", regardless of what
  // finishReason says — Gemini reports STOP alongside function calls.
  if (sawToolCall) return "tool_use";
  if (finishReason === "MAX_TOKENS") return "truncated";
  return "end";
}

function toFunctionDeclaration(tool: ToolSpec): FunctionDeclaration {
  return {
    name: tool.name,
    description: tool.description,
    // `parametersJsonSchema` takes plain JSON Schema. The older `parameters` field wants
    // Google's own Schema type with uppercase type enums; using the JSON Schema field
    // keeps ToolSpec identical for both providers, which is the whole point of the seam.
    parametersJsonSchema: tool.parameters,
  };
}

function toGeminiContents(history: Turn[]): Content[] {
  const contents: Content[] = [];

  for (const turn of history) {
    const parts: GeminiPart[] = [];

    for (const part of turn.parts) {
      switch (part.type) {
        case "text":
          if (part.text) parts.push({ text: part.text });
          break;
        case "tool_call":
          parts.push({ functionCall: { id: part.id, name: part.name, args: part.input } });
          break;
        case "tool_result":
          parts.push({
            functionResponse: {
              id: part.id,
              name: part.name,
              // Gemini reads the "error" key as a failure signal and "output" as success.
              // Passing a declined confirmation through as an error is deliberate: the
              // model needs to know it was refused so it can respond to that, rather than
              // assuming the action happened.
              response: part.isError ? { error: part.output } : { output: part.output },
            },
          });
          break;
      }
    }

    if (parts.length === 0) continue;
    contents.push({ role: turn.role === "assistant" ? "model" : "user", parts });
  }

  return contents;
}

function translateGeminiError(err: unknown): ProviderError {
  if (err instanceof ProviderError) return err;

  if (err instanceof ApiError) {
    const message = err.message ?? "";
    // 429 covers both the per-minute limit and the daily allowance, and the status alone
    // can't tell them apart — only the message body distinguishes them. Getting this right
    // matters on a free tier: "wait 30 seconds" and "that's it until tomorrow" are very
    // different things to tell someone.
    const quotaHint = /quota|per day|daily|exhausted|PerDay/i.test(message);
    const kind = kindFromStatus(err.status, quotaHint);
    const retryAfter = parseRetryDelay(message);
    return new ProviderError(kind, message || `Gemini returned ${err.status}`, {
      provider: "gemini",
      ...(retryAfter !== undefined ? { retryAfterSeconds: retryAfter } : {}),
      cause: err,
    });
  }

  if (err instanceof Error) {
    if (err.name === "AbortError") {
      return new ProviderError("network", "Request cancelled.", { provider: "gemini", cause: err });
    }
    if (/fetch failed|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|network/i.test(err.message)) {
      return new ProviderError("network", err.message, { provider: "gemini", cause: err });
    }
    return new ProviderError("unknown", err.message, { provider: "gemini", cause: err });
  }

  return new ProviderError("unknown", String(err), { provider: "gemini" });
}

/** Gemini embeds a retry hint in the error body, e.g. `"retryDelay": "27s"`. */
function parseRetryDelay(message: string): number | undefined {
  const match = /"?retryDelay"?\s*[:=]\s*"?(\d+(?:\.\d+)?)s/i.exec(message);
  if (!match?.[1]) return undefined;
  const seconds = Number(match[1]);
  return Number.isFinite(seconds) ? seconds : undefined;
}
