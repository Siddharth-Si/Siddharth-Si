/**
 * Public surface of the agent core.
 *
 * Everything exported here is pure TypeScript with no React Native and no Node-only
 * imports, so the same module powers the CLI harness and the Expo app.
 */

export * from "./types.js";
export * from "./errors.js";
export * from "./config.js";
export * from "./ports.js";
export * from "./registry.js";
export * from "./brain.js";
export * from "./systemPrompt.js";
export * from "./sentences.js";
export * from "./voiceLevel.js";

export { createProvider } from "./providers/factory.js";
export type { ProviderKeys, CreateProviderOptions } from "./providers/factory.js";
export { GeminiProvider, installFetchPolyfill } from "./providers/gemini.js";
export type { GeminiOptions } from "./providers/gemini.js";
export { ClaudeProvider } from "./providers/claude.js";
export type { ClaudeOptions } from "./providers/claude.js";
export { FakeProvider } from "./providers/fake.js";
export type { ScriptedResponse } from "./providers/fake.js";
