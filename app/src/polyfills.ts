/**
 * Side-effect module. Must be the first import in the app's entry point.
 *
 * React Native's Hermes engine has no streaming `ReadableStream` on the global fetch, so
 * `response.body.getReader()` — which the Gemini SDK's streaming path depends on — fails.
 * Expo's fetch does support streaming, and unlike the Anthropic SDK (which takes a `fetch`
 * option directly) `@google/genai` 2.18 exposes no injection point at all, so replacing
 * the global is the only lever available.
 *
 * The failure mode if this doesn't run is nasty precisely because it isn't an error: the
 * reply either never streams or lands all at once at the end. That reads as "the app is
 * slow", and you'd go looking at the model or the network rather than here.
 *
 * Kept as a bare side-effect import rather than a call in the entry file so that ES module
 * evaluation order guarantees it runs before anything that might construct a provider —
 * and without needing top-level `await`, which Hermes does not reliably support.
 */

import { fetch as expoFetch } from "expo/fetch";
import { installFetchPolyfill } from "@vaelen/agent";

// Expo's fetch is spec-shaped but not typed as the DOM `fetch`, hence the cast.
installFetchPolyfill(expoFetch as unknown as typeof fetch);
