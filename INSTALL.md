# Getting Vaelen onto your phone

Android, no Mac, no Play Store, no developer account, nothing to pay for.

You need to do this once. After that, changing the app is a single command.

---

## What you need

- **Your Android phone** and its USB cable
- **A computer** (Windows, Mac or Linux — any of them)
- **A free Gemini API key** — [aistudio.google.com/apikey](https://aistudio.google.com/apikey),
  about a minute, no credit card
- About **20 GB of free disk space** for Android Studio. This is the annoying part and
  there's no way around it: building an Android app requires the Android SDK.

---

## One-time setup

### 1. Install Node.js

[nodejs.org](https://nodejs.org) — take the LTS version. Check it worked:

```bash
node --version
```

Anything 22 or higher is fine.

### 2. Install Android Studio

[developer.android.com/studio](https://developer.android.com/studio). Run the installer and
accept the defaults — you want the bundled **Android SDK**, **SDK Platform-Tools**, and an
**SDK Platform** (API 35 or newer).

You will never actually open Android Studio to use it. It's here for the SDK and the build
tools underneath.

**Tell your computer where the SDK is.** The build fails without this, with a message about
`ANDROID_HOME` or `sdkmanager` not being found.

- **Windows** — search "environment variables" → *Edit the system environment variables* →
  *Environment Variables* → *New* under User variables:
  - Name: `ANDROID_HOME`
  - Value: `C:\Users\YOUR_NAME\AppData\Local\Android\Sdk`
- **macOS / Linux** — add to `~/.zshrc` or `~/.bashrc`:
  ```bash
  export ANDROID_HOME=$HOME/Library/Android/sdk      # macOS
  export ANDROID_HOME=$HOME/Android/Sdk              # Linux
  export PATH=$PATH:$ANDROID_HOME/platform-tools
  ```
  Then open a new terminal.

### 3. Turn on developer mode on your phone

1. **Settings → About phone**
2. Tap **Build number** seven times. It'll say "You are now a developer."
3. Go back → **System → Developer options**
4. Turn on **USB debugging**

### 4. Plug the phone in

Use the cable. When the phone asks *"Allow USB debugging?"*, tap **Allow** — and tick
"always allow from this computer" so it stops asking.

Check the computer can see it:

```bash
adb devices
```

You want a line ending in `device`. If it says `unauthorized`, unlock the phone and accept
the prompt. If nothing appears at all, it's usually the cable — a lot of cheap USB cables
carry power but no data. Try another one.

---

## Build and install

```bash
git clone https://github.com/Siddharth-Si/Siddharth-Si.git vaelen
cd vaelen
git checkout claude/jarvis-trending-vcvwa0
npm install
npm run android
```

The first build takes **10–20 minutes** — it downloads Gradle and compiles the native
Android project. Later builds take under a minute. Leave it alone while it works.

When it finishes, Vaelen opens on your phone by itself.

---

## First run

1. Paste your Gemini API key, tap **Save and start**. It goes into your phone's keystore,
   not into the app.
2. **Hold the big button** and say something. Release when you're done.
3. Grant the microphone permission when Android asks.

It should hear you, think, and speak the answer aloud.

The text box at the bottom always works too — useful when you're somewhere you can't talk,
or when you want to check whether a bad answer was the ears or the brain.

---

## Making changes later

Once it's installed, the dev server is enough for anything that isn't a native change:

```bash
npm start
```

Edit a file, save, and the app reloads on the phone in about a second. You only need
`npm run android` again if you add a package with native code.

---

## When it goes wrong

**`adb devices` shows nothing**
Nine times out of ten it's the cable. Try a different one — many are charge-only. Otherwise
check USB debugging is still on.

**"SDK location not found"**
`ANDROID_HOME` isn't set, or you set it and didn't open a new terminal. Step 2 above.

**Build fails on `licenses`**
```bash
"$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" --licenses
```
Accept all of them.

**It hears me but says nothing**
The phone has no text-to-speech voice installed. **Settings → Accessibility →
Text-to-speech output** → install the Google engine's voice data. Worth doing regardless:
the high-quality voices are free and sound markedly less robotic than the default.

**It doesn't hear me**
Check the mic permission was granted: **Settings → Apps → Vaelen → Permissions**.
Speech recognition needs a network connection — it uses Google's free recogniser.

**"That model's busy right now"**
The free tier's popular models get oversubscribed and return 503 for a few minutes. Wait,
or switch to a lighter model in `agent/src/config.ts`. Not your fault and not a bug.

**"That's today's free quota used up"**
Exactly what it says. Free tier, daily limit, resets tomorrow.

---

## What it can and can't do yet

**Can:** hear you, think, talk back, remember the conversation while the app is open.

**Can't yet:** anything on your phone. No reminders, no calendar, no messages, no opening
apps — and it forgets everything when you close it. Those are Tiers 2, 4 and 5.

Right now it is a voice you can have a conversation with. The parts that make it useful
come next.
