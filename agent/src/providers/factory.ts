/**
 * Builds a provider from config. The only place in the codebase that decides which vendor
 * SDK gets loaded — everything else takes a `Provider` and doesn't care.
 */

import { ProviderError } from "../errors";
import type { Config, ModelConfig } from "../config";
import type { Provider } from "../types";
import { ClaudeProvider } from "./claude";
import { FallbackProvider } from "./fallback";
import { GeminiProvider } from "./gemini";

export interface ProviderKeys {
  gemini?: string | undefined;
  claude?: string | undefined;
}

export interface CreateProviderOptions {
  /** React Native only: Expo's fetch, so streaming works under Hermes. */
  fetchImpl?: typeof fetch;
  /** Called when one model is skipped for another, so it can be logged. */
  onFallback?: (from: string, to: string, reason: ProviderError) => void;
}

/**
 * The conversation provider plus its fallback chain.
 *
 * This is what the app and CLI should use. Building the bare `createProvider` on its own
 * leaves you one 503 away from a dead turn, and on the free tier that happens constantly.
 */
export function createConversationProvider(
  config: Config,
  keys: ProviderKeys,
  opts: CreateProviderOptions = {},
): Provider {
  const chain = [config.conversation, ...config.fallbacks].map((model) =>
    createProvider(model, keys, opts),
  );

  // A single-entry chain would still work, but wrapping it adds a layer of indirection to
  // every stack trace for no benefit.
  if (chain.length === 1) return chain[0] as Provider;

  return new FallbackProvider(chain, {
    ...(opts.onFallback ? { onFallback: opts.onFallback } : {}),
  });
}

export function createProvider(
  config: ModelConfig,
  keys: ProviderKeys,
  opts: CreateProviderOptions = {},
): Provider {
  switch (config.provider) {
    case "gemini": {
      if (!keys.gemini) {
        throw new ProviderError(
          "auth",
          "No Gemini API key. Get one free (no card needed) at https://aistudio.google.com/apikey " +
            "and set GEMINI_API_KEY.",
          { provider: "gemini" },
        );
      }
      // Note: Gemini's SDK has no custom-fetch hook, so `fetchImpl` can't be threaded in
      // here. React Native must call `installFetchPolyfill` at startup instead.
      return new GeminiProvider({
        apiKey: keys.gemini,
        model: config.model,
        maxOutputTokens: config.maxOutputTokens,
      });
    }

    case "claude": {
      if (!keys.claude) {
        throw new ProviderError(
          "auth",
          "No Anthropic API key. Set ANTHROPIC_API_KEY, or switch back to the free Gemini " +
            "tier with VAELEN_PROVIDER=gemini.",
          { provider: "claude" },
        );
      }
      return new ClaudeProvider({
        apiKey: keys.claude,
        model: config.model,
        maxOutputTokens: config.maxOutputTokens,
        ...(opts.fetchImpl ? { fetchImpl: opts.fetchImpl } : {}),
      });
    }
  }
}
