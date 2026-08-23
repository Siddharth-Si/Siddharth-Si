/**
 * Public surface of the agent core.
 *
 * Everything exported here is pure TypeScript with no React Native and no Node-only
 * imports, so the same module powers the CLI harness and the Expo app.
 */

export * from "./types";
export * from "./errors";
export * from "./config";
export * from "./ports";
export * from "./registry";
export * from "./brain";
export * from "./systemPrompt";
export * from "./sentences";
export * from "./voiceLevel";
export * from "./mesh";

export { createProvider, createConversationProvider } from "./providers/factory";
export type { ProviderKeys, CreateProviderOptions } from "./providers/factory";
export { FallbackProvider } from "./providers/fallback";
export { GeminiProvider, installFetchPolyfill } from "./providers/gemini";
export type { GeminiOptions } from "./providers/gemini";
export { ClaudeProvider } from "./providers/claude";
export type { ClaudeOptions } from "./providers/claude";
export { FakeProvider } from "./providers/fake";
export type { ScriptedResponse } from "./providers/fake";
