# Vaelen

A voice-first personal assistant for Android. Talk to it, and it can act on your phone.

Both halves of the voice pipeline are the phone's own — Android's `SpeechRecognizer` for
listening and `TextToSpeech` for speaking — so there is no Deepgram bill and no ElevenLabs
bill. The brain runs on Google's Gemini free tier by default: no credit card anywhere in
the stack.

**Read [`AGENT.md`](./AGENT.md) first.** It's the spec — what Vaelen is, how it's meant to
behave, and the tradeoffs that were accepted knowingly (including the privacy cost of the
free tier, which is real).

## Status

Built in tiers, each one runnable and verified before the next starts.

| Tier | | Status |
|---|---|---|
| 0 | Spec (`AGENT.md`) | ✅ |
| 1 | The brain — streaming text conversation | ✅ verified against the live API |
| 3 | Ears and mouth — push-to-talk voice, Android app | ✅ built, **untested on a device** |
| 2 | The hands — tool registry and the five families | next |
| 4 | Memory — facts that survive a restart | — |
| 5 | The heartbeat — it reaches out first | — |
| 6 | The rails — confirmation gate, config, audit log, kill switch | — |

Tier 3 was brought forward ahead of Tier 2 deliberately — having something on the phone
sooner beat having something more capable on a laptop.

**To put it on your phone: [`INSTALL.md`](./INSTALL.md)** — built in the cloud by GitHub
Actions and downloaded as an `.apk` straight to the phone. No computer needed.

## Layout

```
agent/    The core. Plain TypeScript, no React Native, no Node-only imports.
          Runs unchanged in Node and on the phone.
cli/      Node harness. This is where the core actually gets tested.
app/      The Expo app — screens, and the phone's voice wired to the core.
```

The app contains no agent logic. A spoken turn and a typed turn both call the same
`converse()` the CLI calls; voice is transcription on the way in and speech on the way out.
If agent behaviour ever starts appearing in `app/`, that's the bug to fix.

The core talks to the outside world only through the interfaces in
[`agent/src/ports.ts`](./agent/src/ports.ts). The CLI supplies fakes (console speaker,
terminal confirmer, a clock you can fast-forward); the app will supply the real device.

That isn't architecture for its own sake. There's no Android emulator in the environment
this is built in, so without that indirection nothing could be tested until an APK was on
a phone — and a scheduler you can only test by waiting fifteen real minutes never gets
tested properly.

## Running it

```bash
npm install

# Offline: drives the whole harness against a scripted provider.
# No key, no network, no quota spent.
npm run cli -- --demo

# For real, you need a key.
cp .env.example .env      # then paste in a Gemini key
npm run cli
npm run cli -- --verbose  # shows the audit trail as it happens
```

A free Gemini key takes about a minute at
[aistudio.google.com/apikey](https://aistudio.google.com/apikey) — no card required.

Switching providers is a config change, not a rewrite — there's a test that keeps it that
way:

```bash
ANTHROPIC_API_KEY=... VAELEN_PROVIDER=claude npm run cli
```

## Checks

```bash
npm test                 # 62 tests, all offline
npm run typecheck        # core
cd app && npx tsc --noEmit
cd app && npx expo export --platform android   # runs Metro
```

**That last one is not optional before pushing app or core changes.** `tsc`, `vitest` and
`expo prebuild` each use a different module resolver, and none of them is Metro — the one
that actually bundles the app. Two cloud builds died fifteen minutes into Gradle on an
import Metro couldn't resolve while all three other checks stayed green. CI now runs it
before the native build for the same reason.

A concrete instance, worth knowing about: relative imports must **not** carry a `.js`
extension. TypeScript maps `./types.js` onto `./types.ts`; Metro takes it literally and
fails.

The suite runs entirely against a scripted provider. That's deliberate: the default brain
is a rate-limited free tier, and a test suite that spent real requests would make the tier
unusable for the thing it's actually for.

Two of the tests aren't about behaviour at all — they enforce that no vendor SDK is
imported above the provider seam, and that the core stays free of React Native imports.
Both claims are load-bearing and both are the kind that rot silently, so they're tests
rather than comments.
