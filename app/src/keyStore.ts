/**
 * API key storage.
 *
 * The key is entered by hand at first launch and lives in the Android Keystore via
 * expo-secure-store. It is never bundled into the app, never committed, and never put in
 * an `EXPO_PUBLIC_*` variable — Expo inlines those into the JS bundle in cleartext, which
 * would ship the key inside the APK for anyone to read.
 */

import * as SecureStore from "expo-secure-store";

const GEMINI_KEY = "vaelen.gemini.apiKey";
const ANTHROPIC_KEY = "vaelen.anthropic.apiKey";
const VOICE_KEY = "vaelen.voice.id";

export async function loadGeminiKey(): Promise<string | null> {
  return SecureStore.getItemAsync(GEMINI_KEY);
}

export async function saveGeminiKey(key: string): Promise<void> {
  await SecureStore.setItemAsync(GEMINI_KEY, key.trim());
}

export async function clearGeminiKey(): Promise<void> {
  await SecureStore.deleteItemAsync(GEMINI_KEY);
}

export async function loadAnthropicKey(): Promise<string | null> {
  return SecureStore.getItemAsync(ANTHROPIC_KEY);
}

/** Voice choice isn't a secret, but it lives here so there's one storage story for now. */
export async function loadVoiceId(): Promise<string | null> {
  return SecureStore.getItemAsync(VOICE_KEY);
}

export async function saveVoiceId(id: string): Promise<void> {
  await SecureStore.setItemAsync(VOICE_KEY, id);
}
