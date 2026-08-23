# Vaelen — what it is now

## The pivot

Vaelen started as a standalone app you open and hold a button in. That was the wrong
product. What it needs to be is a **system-wide assistant**: it floats over whatever app
you're using, you call it, it appears, it answers, and it can act on your phone.

Those are different applications. The standalone version is superseded.

## Why native Kotlin

Three of the four things this needs are Android platform features that React Native cannot
reach on its own:

| Capability | How | Why not React Native |
|---|---|---|
| Float over other apps | `SYSTEM_ALERT_WINDOW` + a foreground service adding a view to `WindowManager` | Hosting a React Native root view in an overlay window is fragile; a plain `View` is not |
| Know which app you're in, read the screen, act in other apps | `AccessibilityService` | Native-only, no bridge |
| Respond when called | Assist gesture, then a wake word | Needs a always-available native service |
| Talk and listen | `SpeechRecognizer`, `TextToSpeech` | Available either way |

Keeping a JavaScript runtime alive all day to drive native services is the worst of both:
the bridge is another thing to break, and it costs battery for no benefit.

## The rule everything answers to

`core/Capabilities.kt` is the control surface, and it is not a settings screen bolted on at
the end — it landed before the capabilities it gates.

Every capability is a separate switch, and every switch defaults to the cautious answer:

- **Float over other apps** — off until enabled
- **Listen** / **Speak** — separate
- **Know which app I'm in** — the app's name only
- **Read what's on screen** — separate again, and off
- **Send screen text to the AI** — separate a *third* time, and off

That last split is the important one. Vaelen can be allowed to read your screen and act on
it locally **without that text ever leaving the phone**. On the free Gemini tier, Google's
terms permit training on what it receives — so "read my screen" and "send my screen to
Google" must never be the same switch.

Banking, payment and password apps are excluded whatever the switches say.

## Layout

```
android/                     The app.
  app/src/main/kotlin/com/siddharth/vaelen/
    MainActivity.kt          Settings: every capability, individually switchable
    core/Capabilities.kt     The gate. Nothing acts without checking it
    overlay/OverlayService.kt Foreground service; draws the HUD over other apps
    hud/FaceView.kt          The holographic face, on a Canvas
    hud/Geometry.kt          Face coordinates, ported from the tuned TypeScript version
    hud/Mesh.kt              Sphere-projected wireframe
    hud/SvgPath.kt           Minimal SVG path parser (M/L/C/Z)
  app/src/test/kotlin/       JVM unit tests — the only thing CI can run without a device
```

## The constraint that shapes how this gets built

**There is no Android SDK in the environment this is written in** — `dl.google.com` is
blocked by the network policy, so Kotlin cannot be compiled locally. CI is the only
compiler, and each cycle is several minutes.

Two consequences, both deliberate:

1. CI compiles and runs unit tests **before** packaging the APK, so a syntax error fails in
   about a minute instead of fifteen.
2. Risky logic is written as pure Kotlin with no Android types, so it can be unit-tested on
   the JVM in CI. `SvgPath.segments()` is split from `SvgPath.toPath()` for exactly this
   reason — the parsing is testable, only the thin `Path`-building loop is not.

## Where it's going

1. ✅ Overlay HUD over other apps, with the capability toggles gating it
2. Voice — `SpeechRecognizer` in, `TextToSpeech` out
3. The brain — Gemini behind a provider seam, ported from the TypeScript version
4. `AccessibilityService` — app awareness, then screen reading, then actions
5. Being called — assist gesture first; a true "Vaelen" wake word last

Wake word is last on purpose. Picovoice Porcupine's free licence is x86-only, so it will not
run on a phone, and the free alternatives need ONNX work that cannot be verified from here.
The assist gesture summons it from any app today, with no always-on microphone and no
battery cost.
