/**
 * Tries providers in order until one answers.
 *
 * Built because the free tier's popular models are oversubscribed. In real use two of three
 * requests came back 503 "high demand" from `gemini-flash-latest` while
 * `gemini-flash-lite-latest` answered normally on the same key in the same second. An
 * assistant that fails more often than it works is not an assistant.
 *
 * Sits at the seam and implements `Provider` itself, so the brain has no idea it exists.
 */

import { ProviderError } from "../errors";
import type { GenerateRequest, Provider, StreamEvent } from "../types";

export class FallbackProvider implements Provider {
  readonly name: string;
  readonly #chain: Provider[];
  readonly #onFallback: ((from: string, to: string, reason: ProviderError) => void) | undefined;

  constructor(
    chain: Provider[],
    opts: { onFallback?: (from: string, to: string, reason: ProviderError) => void } = {},
  ) {
    if (chain.length === 0) {
      throw new Error("FallbackProvider needs at least one provider.");
    }
    this.#chain = chain;
    this.#onFallback = opts.onFallback;
    this.name = chain.map((p) => p.name).join(" → ");
  }

  async *generate(req: GenerateRequest, signal?: AbortSignal): AsyncIterable<StreamEvent> {
    let lastError: ProviderError | undefined;

    for (const [index, provider] of this.#chain.entries()) {
      // The rule that makes this safe. Once a single token has reached the caller, that
      // text is already on screen and already being spoken — restarting on another
      // provider would replay it from the beginning and the user would see the answer
      // twice. So a mid-stream failure is final, however retryable it looks.
      let emittedAnything = false;

      try {
        for await (const event of provider.generate(req, signal)) {
          emittedAnything = true;
          yield event;
        }
        return;
      } catch (err) {
        const error = asProviderError(err, provider.name);

        if (emittedAnything) throw error;
        if (!shouldFallOver(error)) throw error;

        const next = this.#chain[index + 1];
        if (!next) throw error;

        lastError = error;
        this.#onFallback?.(provider.name, next.name, error);
      }
    }

    // Unreachable — the loop either returns, throws, or runs out with `next` undefined,
    // which throws above. Kept so the function is total rather than falling off the end.
    throw lastError ?? new ProviderError("unknown", "No provider produced a response.", {
      provider: this.name,
    });
  }
}

/**
 * Worth moving on for?
 *
 * Only failures another provider could plausibly succeed at. A bad API key or a malformed
 * request fails identically everywhere — retrying those burns quota on a guaranteed second
 * failure and delays telling the user the real problem.
 */
function shouldFallOver(error: ProviderError): boolean {
  switch (error.kind) {
    case "overloaded": // 503 — this exact model is busy; a different one may not be
    case "rateLimit": // per-minute cap on this model
    case "quota": // daily allowance for this model spent
    case "network":
      return true;
    case "auth":
    case "badRequest":
    case "refusal":
    case "unknown":
      return false;
  }
}

function asProviderError(err: unknown, provider: string): ProviderError {
  if (err instanceof ProviderError) return err;
  if (err instanceof Error) {
    return new ProviderError("unknown", err.message, { provider, cause: err });
  }
  return new ProviderError("unknown", String(err), { provider });
}
