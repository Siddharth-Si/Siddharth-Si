/**
 * A scripted provider for tests.
 *
 * The entire agent — the loop, the tool dispatch, the confirmation gate, the memory
 * round-trip — can be exercised deterministically and offline with this, with no API key
 * and no network. That matters more than usual here: the default provider is a rate-limited
 * free tier, so a test suite that burned real quota would be self-defeating.
 */

import { ProviderError } from "../errors.js";
import type { GenerateRequest, Provider, StreamEvent } from "../types.js";

/** One scripted model response: what it says, and what tools it asks for. */
export interface ScriptedResponse {
  text?: string;
  toolCalls?: { name: string; input: Record<string, unknown>; id?: string }[];
  /** Throw instead of responding, to exercise error handling. */
  error?: ProviderError;
}

export class FakeProvider implements Provider {
  readonly name = "fake";
  /** Every request it was given, for asserting on what the brain actually sent. */
  readonly requests: GenerateRequest[] = [];
  #script: ScriptedResponse[];
  #index = 0;

  constructor(script: ScriptedResponse[] = []) {
    this.#script = [...script];
  }

  /** Queue more responses mid-test. */
  push(...responses: ScriptedResponse[]): void {
    this.#script.push(...responses);
  }

  get remaining(): number {
    return this.#script.length - this.#index;
  }

  // Takes the signal it never uses, so it satisfies `Provider` exactly. A fake with a
  // narrower signature than the thing it stands in for is a fake that lets real bugs past.
  async *generate(req: GenerateRequest, _signal?: AbortSignal): AsyncIterable<StreamEvent> {
    this.requests.push(structuredClone(req));

    const step = this.#script[this.#index++];
    if (!step) {
      // Running off the end of the script means the loop iterated more times than the test
      // expected — usually a runaway tool loop. Failing loudly beats hanging.
      throw new ProviderError(
        "unknown",
        `FakeProvider script exhausted after ${this.#index - 1} responses.`,
        { provider: "fake" },
      );
    }

    if (step.error) throw step.error;

    if (step.text) {
      // Emit in chunks so callers that assemble deltas are actually exercised, rather
      // than accidentally passing because the whole reply arrived in one piece.
      for (const chunk of chunkText(step.text)) {
        yield { type: "text", text: chunk };
      }
    }

    for (const [i, call] of (step.toolCalls ?? []).entries()) {
      yield {
        type: "tool_call",
        id: call.id ?? `fake-${this.#index}-${i}`,
        name: call.name,
        input: call.input,
      };
    }

    yield {
      type: "done",
      stopReason: step.toolCalls?.length ? "tool_use" : "end",
    };
  }
}

function chunkText(text: string, size = 8): string[] {
  const chunks: string[] = [];
  for (let i = 0; i < text.length; i += size) chunks.push(text.slice(i, i + size));
  return chunks.length > 0 ? chunks : [""];
}
