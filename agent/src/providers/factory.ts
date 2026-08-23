/**
 * Builds a provider from config. The only place in the codebase that decides which vendor
 * SDK gets loaded — everything else takes a `Provider` and doesn't care.
 */

import { ProviderError } from "../errors.js";
import type { ModelConfig } from "../config.js";
import type { Provider } from "../types.js";
import { ClaudeProvider } from "./claude.js";
import { GeminiProvider } from "./gemini.js";

export interface ProviderKeys {
  gemini?: string | undefined;
  claude?: string | undefined;
}

export interface CreateProviderOptions {
  /** React Native only: Expo's fetch, so streaming works under Hermes. */
  fetchImpl?: typeof fetch;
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
